const { getPool, withTransaction } = require('../config/database');
const { formatTicketCode, getZonedParts } = require('../utils/time');
const { AppError } = require('../utils/errors');
const { TICKET_STATES, ACTIVE_TICKET_STATES } = require('../services/stateMachine');
const { getPriorityOrder, getNextSlotType } = require('../services/queuePolicy');

class MySQLRepository {
  // === USUÁRIOS ===
  async findUserByUsername(username) {
    const [rows] = await getPool().query(
      'SELECT id, name, username, password_hash, role, active, created_at FROM users WHERE username = ? LIMIT 1',
      [username]
    );
    return rows[0] || null;
  }

  async findUserById(id) {
    const [rows] = await getPool().query(
      'SELECT id, name, username, role, active, created_at FROM users WHERE id = ? LIMIT 1',
      [id]
    );
    return rows[0] || null;
  }

  async listUsers() {
    const [rows] = await getPool().query(
      'SELECT id, name, username, role, active, created_at, updated_at FROM users ORDER BY role DESC, name ASC'
    );
    return rows.map((r) => ({ ...r, active: Boolean(r.active) }));
  }

  async createUser({ name, username, passwordHash, role }) {
    return withTransaction(async (conn) => {
      if (role === 'MANAGER') {
        const [managers] = await conn.query(
          "SELECT id FROM users WHERE role = 'MANAGER' AND active = 1 FOR UPDATE"
        );
        if (managers.length > 0) {
          throw new AppError(
            409,
            'SINGLE_MANAGER_LIMIT',
            'O sistema permite apenas um usuário gestor ativo por vez.'
          );
        }
      }

      const [existing] = await conn.query('SELECT id FROM users WHERE username = ?', [username]);
      if (existing.length > 0) {
        throw new AppError(409, 'USERNAME_ALREADY_EXISTS', 'Login já está em uso.');
      }

      const [res] = await conn.query(
        'INSERT INTO users (name, username, password_hash, role, active) VALUES (?, ?, ?, ?, 1)',
        [name, username, passwordHash, role]
      );
      const [rows] = await conn.query(
        'SELECT id, name, username, role, active, created_at FROM users WHERE id = ?',
        [res.insertId]
      );
      return { ...rows[0], active: Boolean(rows[0].active) };
    });
  }

  async updateUser(id, { name, active, role, passwordHash }) {
    return withTransaction(async (conn) => {
      const [rows] = await conn.query('SELECT * FROM users WHERE id = ? FOR UPDATE', [id]);
      const current = rows[0];
      if (!current) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
      }

      const nextRole = role ?? current.role;
      const nextActive = active !== undefined ? (active ? 1 : 0) : current.active;

      if (nextRole === 'MANAGER' && nextActive === 1) {
        const [managers] = await conn.query(
          "SELECT id FROM users WHERE role = 'MANAGER' AND active = 1 AND id <> ? FOR UPDATE",
          [id]
        );
        if (managers.length > 0) {
          throw new AppError(
            409,
            'SINGLE_MANAGER_LIMIT',
            'O sistema permite apenas um usuário gestor ativo por vez.'
          );
        }
      }

      const fields = [];
      const values = [];
      if (name !== undefined) {
        fields.push('name = ?');
        values.push(name);
      }
      if (role !== undefined) {
        fields.push('role = ?');
        values.push(nextRole);
      }
      if (active !== undefined) {
        fields.push('active = ?');
        values.push(nextActive);
      }
      if (passwordHash !== undefined) {
        fields.push('password_hash = ?');
        values.push(passwordHash);
      }

      if (fields.length > 0) {
        values.push(id);
        await conn.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
      }

      const [updated] = await conn.query(
        'SELECT id, name, username, role, active, created_at, updated_at FROM users WHERE id = ?',
        [id]
      );
      return { ...updated[0], active: Boolean(updated[0].active) };
    });
  }

  // === GUICHÊS ===
  async listCounters() {
    const [rows] = await getPool().query(
      'SELECT id, number, name, active, created_at, updated_at FROM counters ORDER BY number ASC'
    );
    return rows.map((r) => ({ ...r, active: Boolean(r.active) }));
  }

  async findCounterById(id) {
    const [rows] = await getPool().query('SELECT id, number, name, active FROM counters WHERE id = ?', [id]);
    return rows[0] ? { ...rows[0], active: Boolean(rows[0].active) } : null;
  }

  async createCounter({ number, name }) {
    const [existing] = await getPool().query('SELECT id FROM counters WHERE number = ?', [number]);
    if (existing.length > 0) {
      throw new AppError(409, 'COUNTER_EXISTS', `O Guichê ${number} já está cadastrado.`);
    }
    const [res] = await getPool().query(
      'INSERT INTO counters (number, name, active) VALUES (?, ?, 1)',
      [number, name || `Guichê ${number}`]
    );
    return this.findCounterById(res.insertId);
  }

  async updateCounter(id, { name, active }) {
    const current = await this.findCounterById(id);
    if (!current) {
      throw new AppError(404, 'COUNTER_NOT_FOUND', 'Guichê não encontrado.');
    }
    const fields = [];
    const values = [];
    if (name !== undefined) {
      fields.push('name = ?');
      values.push(name);
    }
    if (active !== undefined) {
      fields.push('active = ?');
      values.push(active ? 1 : 0);
    }
    if (fields.length > 0) {
      values.push(id);
      await getPool().query(`UPDATE counters SET ${fields.join(', ')} WHERE id = ?`, values);
    }
    return this.findCounterById(id);
  }

  // === SENHAS E FILAS ===
  async issueTicket({ type, now = new Date(), timeZone }) {
    const { dateKey } = getZonedParts(now, timeZone);

    return withTransaction(async (conn) => {
      await conn.query(
        'INSERT INTO daily_sequences (date_key, ticket_type, last_seq) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE last_seq = last_seq + 1',
        [dateKey, type]
      );
      const [seqRows] = await conn.query(
        'SELECT last_seq FROM daily_sequences WHERE date_key = ? AND ticket_type = ?',
        [dateKey, type]
      );
      const seq = seqRows[0].last_seq;
      const code = formatTicketCode(dateKey, type, seq);

      const [res] = await conn.query(
        `INSERT INTO tickets (code, date_key, type, seq, status, call_count, issued_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
        [code, dateKey, type, seq, TICKET_STATES.AGUARDANDO, now]
      );
      const ticketId = res.insertId;

      await conn.query(
        `INSERT INTO ticket_state_history (ticket_id, from_status, to_status, reason, changed_at)
         VALUES (?, NULL, ?, 'Emissão no totem', ?), (?, ?, ?, 'Entrada na fila de espera', ?)`,
        [
          ticketId,
          TICKET_STATES.EMITIDA,
          now,
          ticketId,
          TICKET_STATES.EMITIDA,
          TICKET_STATES.AGUARDANDO,
          now,
        ]
      );

      const [aheadRows] = await conn.query(
        `SELECT COUNT(*) AS cnt FROM tickets
         WHERE status = ? AND type = ? AND id < ?`,
        [TICKET_STATES.AGUARDANDO, type, ticketId]
      );

      const [ticketRows] = await conn.query('SELECT * FROM tickets WHERE id = ?', [ticketId]);
      return {
        ticket: ticketRows[0],
        waitingAheadSameType: aheadRows[0].cnt,
      };
    });
  }

  async callNextTicket({ attendantId, counterId, now = new Date(), dateKey = null }) {
    return withTransaction(async (conn) => {
      const [counterRows] = await conn.query('SELECT * FROM counters WHERE id = ? FOR UPDATE', [counterId]);
      const counter = counterRows[0];
      if (!counter || !counter.active) {
        throw new AppError(400, 'INVALID_COUNTER', 'Guichê inválido ou inativo.');
      }

      const [busyCounter] = await conn.query(
        `SELECT id, code FROM tickets WHERE counter_id = ? AND status IN (?, ?, ?) LIMIT 1 FOR UPDATE`,
        [counterId, ...ACTIVE_TICKET_STATES]
      );
      if (busyCounter.length > 0) {
        throw new AppError(
          409,
          'COUNTER_BUSY',
          `O ${counter.name} já possui a senha ${busyCounter[0].code} em atendimento/chamada.`
        );
      }

      const [busyAttendant] = await conn.query(
        `SELECT id, code FROM tickets WHERE attendant_id = ? AND status IN (?, ?, ?) LIMIT 1 FOR UPDATE`,
        [attendantId, ...ACTIVE_TICKET_STATES]
      );
      if (busyAttendant.length > 0) {
        throw new AppError(
          409,
          'ATTENDANT_BUSY',
          `Você já possui a senha ${busyAttendant[0].code} ativa em seu terminal.`
        );
      }

      // Lock global da fila para garantir alternância [SP] -> [SE|SG] sem condição de corrida
      const [qRows] = await conn.query('SELECT * FROM queue_state WHERE id = 1 FOR UPDATE');
      const lastSlotType = qRows[0]?.last_slot_type || null;
      const priorityOrder = getPriorityOrder(lastSlotType);

      let chosen = null;
      for (const candidateType of priorityOrder) {
        const dateFilterSql = dateKey ? ' AND date_key = ?' : '';
        const queryParams = dateKey
          ? [TICKET_STATES.AGUARDANDO, candidateType, dateKey]
          : [TICKET_STATES.AGUARDANDO, candidateType];
        const [found] = await conn.query(
          `SELECT * FROM tickets
           WHERE status = ? AND type = ?${dateFilterSql}
           ORDER BY issued_at ASC, id ASC
           LIMIT 1
           FOR UPDATE SKIP LOCKED`,
          queryParams
        );
        if (found.length > 0) {
          chosen = found[0];
          break;
        }
      }

      if (!chosen) {
        return null;
      }

      await conn.query(
        `UPDATE tickets
         SET status = ?, call_count = 1, counter_id = ?, attendant_id = ?, first_called_at = ?
         WHERE id = ?`,
        [TICKET_STATES.CHAMADA, counterId, attendantId, now, chosen.id]
      );

      await conn.query(
        'UPDATE queue_state SET last_slot_type = ?, last_ticket_type = ? WHERE id = 1',
        [getNextSlotType(chosen.type), chosen.type]
      );

      await conn.query(
        `INSERT INTO ticket_state_history (ticket_id, from_status, to_status, changed_by_user_id, counter_id, reason, changed_at)
         VALUES (?, ?, ?, ?, ?, 'Primeira chamada no painel', ?)`,
        [chosen.id, TICKET_STATES.AGUARDANDO, TICKET_STATES.CHAMADA, attendantId, counterId, now]
      );

      const [updated] = await conn.query(
        `SELECT t.*, c.number AS counter_number, c.name AS counter_name, u.name AS attendant_name
         FROM tickets t
         LEFT JOIN counters c ON c.id = t.counter_id
         LEFT JOIN users u ON u.id = t.attendant_id
         WHERE t.id = ?`,
        [chosen.id]
      );
      return updated[0];
    });
  }

  async findTicketByIdForUpdate(conn, ticketId) {
    const [rows] = await conn.query('SELECT * FROM tickets WHERE id = ? FOR UPDATE', [ticketId]);
    return rows[0] || null;
  }

  async transitionTicket({
    ticketId,
    attendantId,
    expectedFromStatuses,
    toStatus,
    updateSql,
    updateParams,
    reason,
    now = new Date(),
  }) {
    return withTransaction(async (conn) => {
      const ticket = await this.findTicketByIdForUpdate(conn, ticketId);
      if (!ticket) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Senha não encontrada.');
      }

      if (ticket.attendant_id !== attendantId) {
        throw new AppError(
          403,
          'TICKET_OWNERSHIP_MISMATCH',
          'Esta senha está vinculada a outro atendente.'
        );
      }

      if (!expectedFromStatuses.includes(ticket.status)) {
        throw new AppError(
          409,
          'INVALID_STATE_TRANSITION',
          `Transição inválida a partir do estado "${ticket.status}" para "${toStatus}".`
        );
      }

      await conn.query(`UPDATE tickets SET ${updateSql} WHERE id = ?`, [...updateParams, ticketId]);

      await conn.query(
        `INSERT INTO ticket_state_history (ticket_id, from_status, to_status, changed_by_user_id, counter_id, reason, changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [ticketId, ticket.status, toStatus, attendantId, ticket.counter_id, reason, now]
      );

      const [updated] = await conn.query(
        `SELECT t.*, c.number AS counter_number, c.name AS counter_name, u.name AS attendant_name
         FROM tickets t
         LEFT JOIN counters c ON c.id = t.counter_id
         LEFT JOIN users u ON u.id = t.attendant_id
         WHERE t.id = ?`,
        [ticketId]
      );
      return updated[0];
    });
  }

  async discardPendingTickets({
    now = new Date(),
    userId = null,
    beforeDateKey = null,
    reason = 'Descarte automático ao encerrar expediente (17h)',
  }) {
    return withTransaction(async (conn) => {
      const dateFilterSql = beforeDateKey ? ' AND date_key < ?' : '';
      const queryParams = beforeDateKey
        ? [TICKET_STATES.AGUARDANDO, beforeDateKey]
        : [TICKET_STATES.AGUARDANDO];

      const [pending] = await conn.query(
        `SELECT id, status FROM tickets WHERE status = ?${dateFilterSql} FOR UPDATE`,
        queryParams
      );
      if (pending.length === 0) {
        return 0;
      }
      await conn.query(`UPDATE tickets SET status = ? WHERE status = ?${dateFilterSql}`, [
        TICKET_STATES.DESCARTADA,
        ...queryParams,
      ]);

      for (const item of pending) {
        await conn.query(
          `INSERT INTO ticket_state_history (ticket_id, from_status, to_status, changed_by_user_id, reason, changed_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [item.id, item.status, TICKET_STATES.DESCARTADA, userId, reason, now]
        );
      }
      return pending.length;
    });
  }

  async getQueueSummary({ dateKey = null } = {}) {
    const dateFilterSql = dateKey ? ' AND date_key = ?' : '';
    const params = dateKey ? [TICKET_STATES.AGUARDANDO, dateKey] : [TICKET_STATES.AGUARDANDO];
    const [rows] = await getPool().query(
      `SELECT type, COUNT(*) AS count
       FROM tickets
       WHERE status = ?${dateFilterSql}
       GROUP BY type`,
      params
    );
    const counts = { SP: 0, SE: 0, SG: 0 };
    for (const row of rows) {
      counts[row.type] = Number(row.count);
    }
    return counts;
  }

  async getActiveTicketForAttendant(attendantId) {
    const [rows] = await getPool().query(
      `SELECT t.*, c.number AS counter_number, c.name AS counter_name, u.name AS attendant_name
       FROM tickets t
       LEFT JOIN counters c ON c.id = t.counter_id
       LEFT JOIN users u ON u.id = t.attendant_id
       WHERE t.attendant_id = ? AND t.status IN (?, ?, ?)
       ORDER BY t.id DESC
       LIMIT 1`,
      [attendantId, ...ACTIVE_TICKET_STATES]
    );
    return rows[0] || null;
  }

  async getRecentCalls(limit = 5, { dateKey = null } = {}) {
    const dateFilterSql = dateKey ? ' AND t.date_key = ?' : '';
    const params = dateKey ? [dateKey, limit] : [limit];
    const [rows] = await getPool().query(
      `SELECT t.id, t.code, t.type, t.status, t.call_count, t.counter_id,
              c.number AS counter_number, c.name AS counter_name,
              t.first_called_at, t.second_called_at, t.service_started_at,
              COALESCE(t.second_called_at, t.first_called_at) AS last_called_at
       FROM tickets t
       LEFT JOIN counters c ON c.id = t.counter_id
       WHERE t.first_called_at IS NOT NULL${dateFilterSql}
       ORDER BY COALESCE(t.second_called_at, t.first_called_at) DESC, t.id DESC
       LIMIT ?`,
      params
    );
    return rows;
  }

  async getTicketsByDateRange({ startDate, endDate, type }) {
    const params = [startDate, endDate];
    let typeFilter = '';
    if (type && ['SP', 'SG', 'SE'].includes(type)) {
      typeFilter = ' AND t.type = ?';
      params.push(type);
    }
    const [rows] = await getPool().query(
      `SELECT t.*, c.number AS counter_number, c.name AS counter_name, u.name AS attendant_name
       FROM tickets t
       LEFT JOIN counters c ON c.id = t.counter_id
       LEFT JOIN users u ON u.id = t.attendant_id
       WHERE t.issued_at >= ? AND t.issued_at < ?${typeFilter}
       ORDER BY t.issued_at DESC, t.id DESC`,
      params
    );
    return rows;
  }

  async createAuditLog({ actorUserId = null, actorRole = 'SYSTEM', action, entityType, entityId = null, details = null, ipAddress = null, now = new Date() }) {
    await getPool().query(
      `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, details, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        actorUserId,
        actorRole,
        action,
        entityType,
        entityId ? String(entityId) : null,
        details ? JSON.stringify(details) : null,
        ipAddress,
        now,
      ]
    );
  }

  async listAuditLogs({ limit = 100, startDate = null, endDate = null }) {
    const where = [];
    const params = [];
    if (startDate && endDate) {
      where.push('a.created_at >= ? AND a.created_at < ?');
      params.push(startDate, endDate);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit);

    const [rows] = await getPool().query(
      `SELECT a.*, u.name AS actor_name, u.username AS actor_username
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id
       ${whereSql}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT ?`,
      params
    );
    return rows;
  }
}

module.exports = { MySQLRepository };
