const { formatTicketCode, getZonedParts } = require('../../src/utils/time');
const { AppError } = require('../../src/utils/errors');
const { TICKET_STATES, ACTIVE_TICKET_STATES } = require('../../src/services/stateMachine');
const { getPriorityOrder, getNextSlotType } = require('../../src/services/queuePolicy');

class InMemoryRepository {
  constructor() {
    this.users = [];
    this.counters = [
      { id: 1, number: 1, name: 'Guichê 1', active: true },
      { id: 2, number: 2, name: 'Guichê 2', active: true },
      { id: 3, number: 3, name: 'Guichê 3', active: true },
    ];
    this.dailySequences = new Map();
    this.queueState = { last_slot_type: null, last_ticket_type: null };
    this.tickets = [];
    this.history = [];
    this.auditLogs = [];
    this._nextTicketId = 1;
    this._nextUserId = 1;
    this._nextCounterId = 4;
    this._lockChain = Promise.resolve();
  }

  async _withLock(fn) {
    let release;
    const next = new Promise((resolve) => {
      release = resolve;
    });
    const prev = this._lockChain;
    this._lockChain = next;
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  async findUserByUsername(username) {
    return this.users.find((u) => u.username === username) || null;
  }

  async findUserById(id) {
    return this.users.find((u) => u.id === id) || null;
  }

  async listUsers() {
    return this.users.map(({ password_hash, ...rest }) => ({ ...rest }));
  }

  async createUser({ name, username, passwordHash, role }) {
    return this._withLock(async () => {
      if (role === 'MANAGER' && this.users.some((u) => u.role === 'MANAGER' && u.active)) {
        throw new AppError(409, 'SINGLE_MANAGER_LIMIT', 'O sistema permite apenas um usuário gestor ativo por vez.');
      }
      if (this.users.some((u) => u.username === username)) {
        throw new AppError(409, 'USERNAME_ALREADY_EXISTS', 'Login já está em uso.');
      }
      const user = {
        id: this._nextUserId++,
        name,
        username,
        password_hash: passwordHash,
        role,
        active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      this.users.push(user);
      const { password_hash, ...safe } = user;
      return { ...safe };
    });
  }

  async updateUser(id, { name, active, role, passwordHash }) {
    return this._withLock(async () => {
      const user = this.users.find((u) => u.id === id);
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuário não encontrado.');
      }
      const nextRole = role ?? user.role;
      const nextActive = active !== undefined ? Boolean(active) : user.active;
      if (
        nextRole === 'MANAGER' &&
        nextActive &&
        this.users.some((u) => u.role === 'MANAGER' && u.active && u.id !== id)
      ) {
        throw new AppError(409, 'SINGLE_MANAGER_LIMIT', 'O sistema permite apenas um usuário gestor ativo por vez.');
      }
      if (name !== undefined) user.name = name;
      if (role !== undefined) user.role = nextRole;
      if (active !== undefined) user.active = nextActive;
      if (passwordHash !== undefined) user.password_hash = passwordHash;
      user.updated_at = new Date().toISOString();
      const { password_hash, ...safe } = user;
      return { ...safe };
    });
  }

  async listCounters() {
    return [...this.counters].sort((a, b) => a.number - b.number);
  }

  async findCounterById(id) {
    const found = this.counters.find((c) => c.id === id);
    return found ? { ...found } : null;
  }

  async createCounter({ number, name }) {
    return this._withLock(async () => {
      if (this.counters.some((c) => c.number === number)) {
        throw new AppError(409, 'COUNTER_EXISTS', `O Guichê ${number} já está cadastrado.`);
      }
      const counter = {
        id: this._nextCounterId++,
        number,
        name: name || `Guichê ${number}`,
        active: true,
      };
      this.counters.push(counter);
      return { ...counter };
    });
  }

  async updateCounter(id, { name, active }) {
    return this._withLock(async () => {
      const counter = this.counters.find((c) => c.id === id);
      if (!counter) {
        throw new AppError(404, 'COUNTER_NOT_FOUND', 'Guichê não encontrado.');
      }
      if (name !== undefined) counter.name = name;
      if (active !== undefined) counter.active = Boolean(active);
      return { ...counter };
    });
  }

  async issueTicket({ type, now = new Date(), timeZone }) {
    return this._withLock(async () => {
      const { dateKey } = getZonedParts(now, timeZone);
      const key = `${dateKey}:${type}`;
      const seq = (this.dailySequences.get(key) || 0) + 1;
      this.dailySequences.set(key, seq);

      const ticket = {
        id: this._nextTicketId++,
        code: formatTicketCode(dateKey, type, seq),
        date_key: dateKey,
        type,
        seq,
        status: TICKET_STATES.AGUARDANDO,
        call_count: 0,
        counter_id: null,
        counter_number: null,
        counter_name: null,
        attendant_id: null,
        attendant_name: null,
        issued_at: now,
        first_called_at: null,
        second_called_at: null,
        service_started_at: null,
        finished_at: null,
      };
      this.tickets.push(ticket);

      this.history.push(
        { ticket_id: ticket.id, from_status: null, to_status: TICKET_STATES.EMITIDA, changed_at: now },
        { ticket_id: ticket.id, from_status: TICKET_STATES.EMITIDA, to_status: TICKET_STATES.AGUARDANDO, changed_at: now }
      );

      const waitingAheadSameType = this.tickets.filter(
        (t) => t.status === TICKET_STATES.AGUARDANDO && t.type === type && t.id < ticket.id
      ).length;

      return { ticket: { ...ticket }, waitingAheadSameType };
    });
  }

  async callNextTicket({ attendantId, counterId, now = new Date(), dateKey = null }) {
    return this._withLock(async () => {
      // Simula latência assíncrona para testar corrida real entre promessas concorrentes
      await new Promise((r) => setTimeout(r, 5));

      const counter = this.counters.find((c) => c.id === counterId);
      if (!counter || !counter.active) {
        throw new AppError(400, 'INVALID_COUNTER', 'Guichê inválido ou inativo.');
      }

      if (this.tickets.some((t) => t.counter_id === counterId && ACTIVE_TICKET_STATES.includes(t.status))) {
        throw new AppError(409, 'COUNTER_BUSY', 'Guichê ocupado.');
      }
      if (this.tickets.some((t) => t.attendant_id === attendantId && ACTIVE_TICKET_STATES.includes(t.status))) {
        throw new AppError(409, 'ATTENDANT_BUSY', 'Atendente ocupado.');
      }

      const priorityOrder = getPriorityOrder(this.queueState.last_slot_type);
      let chosen = null;
      for (const candidateType of priorityOrder) {
        const found = this.tickets.find(
          (t) =>
            t.status === TICKET_STATES.AGUARDANDO &&
            t.type === candidateType &&
            (!dateKey || t.date_key === dateKey)
        );
        if (found) {
          chosen = found;
          break;
        }
      }
      if (!chosen) return null;

      const attendant = this.users.find((u) => u.id === attendantId);
      chosen.status = TICKET_STATES.CHAMADA;
      chosen.call_count = 1;
      chosen.counter_id = counter.id;
      chosen.counter_number = counter.number;
      chosen.counter_name = counter.name;
      chosen.attendant_id = attendantId;
      chosen.attendant_name = attendant ? attendant.name : `Atendente ${attendantId}`;
      chosen.first_called_at = now;

      this.queueState.last_slot_type = getNextSlotType(chosen.type);
      this.queueState.last_ticket_type = chosen.type;

      this.history.push({
        ticket_id: chosen.id,
        from_status: TICKET_STATES.AGUARDANDO,
        to_status: TICKET_STATES.CHAMADA,
        changed_at: now,
      });

      return { ...chosen };
    });
  }

  async transitionTicket({ ticketId, attendantId, expectedFromStatuses, toStatus, updateParams, now = new Date() }) {
    return this._withLock(async () => {
      const ticket = this.tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new AppError(404, 'TICKET_NOT_FOUND', 'Senha não encontrada.');
      if (ticket.attendant_id !== attendantId) {
        throw new AppError(403, 'TICKET_OWNERSHIP_MISMATCH', 'Senha vinculada a outro atendente.');
      }
      if (!expectedFromStatuses.includes(ticket.status)) {
        throw new AppError(409, 'INVALID_STATE_TRANSITION', `Transição inválida de ${ticket.status} para ${toStatus}.`);
      }

      const prev = ticket.status;
      ticket.status = toStatus;
      if (toStatus === TICKET_STATES.CHAMADA_NOVAMENTE) {
        ticket.call_count = 2;
        ticket.second_called_at = updateParams[1] || now;
      } else if (toStatus === TICKET_STATES.EM_ATENDIMENTO) {
        ticket.service_started_at = updateParams[1] || now;
      } else if (toStatus === TICKET_STATES.ATENDIDA) {
        ticket.finished_at = updateParams[1] || now;
      }

      this.history.push({
        ticket_id: ticket.id,
        from_status: prev,
        to_status: toStatus,
        changed_at: now,
      });

      return { ...ticket };
    });
  }

  async discardPendingTickets({ now = new Date(), beforeDateKey = null }) {
    return this._withLock(async () => {
      let count = 0;
      for (const t of this.tickets) {
        if (t.status === TICKET_STATES.AGUARDANDO && (!beforeDateKey || t.date_key < beforeDateKey)) {
          t.status = TICKET_STATES.DESCARTADA;
          this.history.push({
            ticket_id: t.id,
            from_status: TICKET_STATES.AGUARDANDO,
            to_status: TICKET_STATES.DESCARTADA,
            changed_at: now,
          });
          count += 1;
        }
      }
      return count;
    });
  }

  async getQueueSummary({ dateKey = null } = {}) {
    const counts = { SP: 0, SE: 0, SG: 0 };
    for (const t of this.tickets) {
      if (t.status === TICKET_STATES.AGUARDANDO && (!dateKey || t.date_key === dateKey)) {
        counts[t.type] += 1;
      }
    }
    return counts;
  }

  async getActiveTicketForAttendant(attendantId) {
    const found = [...this.tickets]
      .reverse()
      .find((t) => t.attendant_id === attendantId && ACTIVE_TICKET_STATES.includes(t.status));
    return found ? { ...found } : null;
  }

  async getRecentCalls(limit = 5, { dateKey = null } = {}) {
    return this.tickets
      .filter((t) => t.first_called_at !== null && (!dateKey || t.date_key === dateKey))
      .sort((a, b) => {
        const ta = new Date(a.second_called_at || a.first_called_at).getTime();
        const tb = new Date(b.second_called_at || b.first_called_at).getTime();
        return tb - ta || b.id - a.id;
      })
      .slice(0, limit);
  }

  async getTicketsByDateRange({ startDate, endDate, type }) {
    return this.tickets.filter((t) => {
      const dt = new Date(t.issued_at);
      const inRange = dt >= startDate && dt < endDate;
      const matchesType = !type || t.type === type;
      return inRange && matchesType;
    });
  }

  async createAuditLog(entry) {
    const actor = entry.actorUserId ? this.users.find((u) => u.id === entry.actorUserId) : null;
    this.auditLogs.push({
      id: this.auditLogs.length + 1,
      created_at: entry.now || new Date(),
      actor_user_id: entry.actorUserId ?? null,
      actor_role: entry.actorRole || 'SYSTEM',
      actor_name: actor ? actor.name : null,
      actor_username: actor ? actor.username : null,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ? String(entry.entityId) : null,
      details: entry.details || null,
      ip_address: entry.ipAddress || null,
    });
  }

  async listAuditLogs({ limit = 100, startDate = null, endDate = null } = {}) {
    return [...this.auditLogs]
      .filter((entry) => {
        if (!startDate || !endDate) return true;
        const dt = new Date(entry.created_at);
        return dt >= startDate && dt < endDate;
      })
      .reverse()
      .slice(0, limit);
  }
}

module.exports = { InMemoryRepository };
