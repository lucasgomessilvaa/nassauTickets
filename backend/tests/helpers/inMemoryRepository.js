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
    return [...this.users];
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
      };
      this.users.push(user);
      return user;
    });
  }

  async listCounters() {
    return [...this.counters];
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

  async callNextTicket({ attendantId, counterId, now = new Date() }) {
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
          (t) => t.status === TICKET_STATES.AGUARDANDO && t.type === candidateType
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

  async discardPendingTickets({ now = new Date() }) {
    return this._withLock(async () => {
      let count = 0;
      for (const t of this.tickets) {
        if (t.status === TICKET_STATES.AGUARDANDO) {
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

  async getQueueSummary() {
    const counts = { SP: 0, SE: 0, SG: 0 };
    for (const t of this.tickets) {
      if (t.status === TICKET_STATES.AGUARDANDO) counts[t.type] += 1;
    }
    return counts;
  }

  async getRecentCalls(limit = 5) {
    return this.tickets
      .filter((t) => t.first_called_at !== null)
      .sort((a, b) => b.id - a.id)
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
    this.auditLogs.push({ id: this.auditLogs.length + 1, ...entry });
  }

  async listAuditLogs({ limit = 100 }) {
    return [...this.auditLogs].reverse().slice(0, limit);
  }
}

module.exports = { InMemoryRepository };
