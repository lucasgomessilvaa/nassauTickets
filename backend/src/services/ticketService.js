const config = require('../config/env');
const { AppError } = require('../utils/errors');
const { getZonedParts, isWithinOperatingHours } = require('../utils/time');
const { TICKET_STATES, TICKET_TYPES, assertTransition } = require('./stateMachine');

class TicketService {
  constructor({ repository, wsHub = null, nowFn = () => new Date(), scheduleConfig = config.schedule }) {
    this.repo = repository;
    this.wsHub = wsHub;
    this.nowFn = nowFn;
    this.scheduleConfig = scheduleConfig;
  }

  getCurrentDateKey() {
    return getZonedParts(this.nowFn(), this.scheduleConfig.timezone).dateKey;
  }

  broadcast(event, payload) {
    if (this.wsHub && typeof this.wsHub.broadcast === 'function') {
      this.wsHub.broadcast(event, payload);
    }
  }

  getOperatingStatus() {
    return isWithinOperatingHours(this.nowFn(), this.scheduleConfig);
  }

  async issueTicket({ type, ipAddress = null }) {
    if (!Object.values(TICKET_TYPES).includes(type)) {
      throw new AppError(400, 'INVALID_TICKET_TYPE', 'Tipo de senha inválido. Use SP, SG ou SE.');
    }

    const opStatus = this.getOperatingStatus();
    if (!opStatus.open) {
      throw new AppError(
        403,
        'OUTSIDE_OPERATING_HOURS',
        `Emissão indisponível fora do horário de expediente (${opStatus.startHour}h às ${opStatus.endHour}h).`
      );
    }

    const now = this.nowFn();
    const { ticket, waitingAheadSameType } = await this.repo.issueTicket({
      type,
      now,
      timeZone: this.scheduleConfig.timezone,
    });

    await this.repo.createAuditLog({
      actorUserId: null,
      actorRole: 'CLIENT_TOTEM',
      action: 'TICKET_ISSUED',
      entityType: 'ticket',
      entityId: ticket.code,
      details: { type: ticket.type, status: ticket.status },
      ipAddress,
      now,
    });

    const dateKey = this.getCurrentDateKey();
    const queue = await this.repo.getQueueSummary({ dateKey });
    this.broadcast('queue:update', { queue });

    return {
      ticket,
      waitingAheadSameType,
    };
  }

  async callNextTicket({ attendantId, counterId, actorRole = 'ATTENDANT', ipAddress = null }) {
    const opStatus = this.getOperatingStatus();
    if (!opStatus.open) {
      throw new AppError(
        403,
        'OUTSIDE_OPERATING_HOURS',
        `Novas chamadas não são permitidas fora do expediente (${opStatus.startHour}h às ${opStatus.endHour}h). Conclua apenas os atendimentos já iniciados.`
      );
    }

    const now = this.nowFn();
    const dateKey = this.getCurrentDateKey();
    const called = await this.repo.callNextTicket({ attendantId, counterId, now, dateKey });
    if (!called) {
      return null;
    }

    await this.repo.createAuditLog({
      actorUserId: attendantId,
      actorRole,
      action: 'TICKET_CALLED',
      entityType: 'ticket',
      entityId: called.code,
      details: { counterId, counterNumber: called.counter_number, callCount: 1 },
      ipAddress,
      now,
    });

    const panel = await this.getPanelSnapshot();
    const queue = await this.repo.getQueueSummary({ dateKey });
    this.broadcast('ticket:called', {
      ticket: called,
      isLastCall: false,
      panel,
      queue,
    });

    return called;
  }

  async recallTicket({ ticketId, attendantId, actorRole = 'ATTENDANT', ipAddress = null }) {
    const now = this.nowFn();
    const updated = await this.repo.transitionTicket({
      ticketId,
      attendantId,
      expectedFromStatuses: [TICKET_STATES.CHAMADA],
      toStatus: TICKET_STATES.CHAMADA_NOVAMENTE,
      updateSql: 'status = ?, call_count = 2, second_called_at = ?',
      updateParams: [TICKET_STATES.CHAMADA_NOVAMENTE, now],
      reason: 'Segunda chamada (Última chamada)',
      now,
    });

    await this.repo.createAuditLog({
      actorUserId: attendantId,
      actorRole,
      action: 'TICKET_RECALLED',
      entityType: 'ticket',
      entityId: updated.code,
      details: { counterId: updated.counter_id, callCount: 2, lastCall: true },
      ipAddress,
      now,
    });

    const panel = await this.getPanelSnapshot();
    this.broadcast('ticket:called', {
      ticket: updated,
      isLastCall: true,
      panel,
    });

    return updated;
  }

  async startService({ ticketId, attendantId, actorRole = 'ATTENDANT', ipAddress = null }) {
    const now = this.nowFn();
    // Permite iniciar atendimento tanto após 1ª chamada quanto após 2ª chamada
    assertTransition(TICKET_STATES.CHAMADA, TICKET_STATES.EM_ATENDIMENTO);
    assertTransition(TICKET_STATES.CHAMADA_NOVAMENTE, TICKET_STATES.EM_ATENDIMENTO);

    const updated = await this.repo.transitionTicket({
      ticketId,
      attendantId,
      expectedFromStatuses: [TICKET_STATES.CHAMADA, TICKET_STATES.CHAMADA_NOVAMENTE],
      toStatus: TICKET_STATES.EM_ATENDIMENTO,
      updateSql: 'status = ?, service_started_at = ?',
      updateParams: [TICKET_STATES.EM_ATENDIMENTO, now],
      reason: 'Atendimento iniciado no guichê',
      now,
    });

    await this.repo.createAuditLog({
      actorUserId: attendantId,
      actorRole,
      action: 'SERVICE_STARTED',
      entityType: 'ticket',
      entityId: updated.code,
      details: { counterId: updated.counter_id },
      ipAddress,
      now,
    });

    const panel = await this.getPanelSnapshot();
    this.broadcast('panel:update', { panel });

    return updated;
  }

  async finishService({ ticketId, attendantId, actorRole = 'ATTENDANT', ipAddress = null }) {
    const now = this.nowFn();
    // Nota: atendimentos já iniciados podem ser concluídos mesmo após as 17h!
    const updated = await this.repo.transitionTicket({
      ticketId,
      attendantId,
      expectedFromStatuses: [TICKET_STATES.EM_ATENDIMENTO],
      toStatus: TICKET_STATES.ATENDIDA,
      updateSql: 'status = ?, finished_at = ?',
      updateParams: [TICKET_STATES.ATENDIDA, now],
      reason: 'Atendimento finalizado pelo atendente',
      now,
    });

    await this.repo.createAuditLog({
      actorUserId: attendantId,
      actorRole,
      action: 'SERVICE_FINISHED',
      entityType: 'ticket',
      entityId: updated.code,
      details: { counterId: updated.counter_id },
      ipAddress,
      now,
    });

    const panel = await this.getPanelSnapshot();
    const queue = await this.repo.getQueueSummary({ dateKey: this.getCurrentDateKey() });
    this.broadcast('panel:update', { panel, queue });

    return updated;
  }

  async markNoShow({ ticketId, attendantId, actorRole = 'ATTENDANT', ipAddress = null }) {
    const now = this.nowFn();
    // Só pode ser marcada como NÃO_COMPARECEU após 2 chamadas (estado CHAMADA_NOVAMENTE)
    const updated = await this.repo.transitionTicket({
      ticketId,
      attendantId,
      expectedFromStatuses: [TICKET_STATES.CHAMADA_NOVAMENTE],
      toStatus: TICKET_STATES.NAO_COMPARECEU,
      updateSql: 'status = ?',
      updateParams: [TICKET_STATES.NAO_COMPARECEU],
      reason: 'Cliente não compareceu após 2 chamadas',
      now,
    });

    await this.repo.createAuditLog({
      actorUserId: attendantId,
      actorRole,
      action: 'TICKET_NO_SHOW',
      entityType: 'ticket',
      entityId: updated.code,
      details: { counterId: updated.counter_id, callCount: updated.call_count },
      ipAddress,
      now,
    });

    const panel = await this.getPanelSnapshot();
    const queue = await this.repo.getQueueSummary({ dateKey: this.getCurrentDateKey() });
    this.broadcast('panel:update', { panel, queue });

    return updated;
  }

  async closeEndOfDayQueue({ userId, actorRole = 'MANAGER', ipAddress = null }) {
    const now = this.nowFn();
    const discardedCount = await this.repo.discardPendingTickets({ now, userId });

    await this.repo.createAuditLog({
      actorUserId: userId,
      actorRole,
      action: 'END_OF_DAY_QUEUE_CLOSED',
      entityType: 'queue',
      entityId: null,
      details: { discardedCount },
      ipAddress,
      now,
    });

    const queue = await this.repo.getQueueSummary({ dateKey: this.getCurrentDateKey() });
    this.broadcast('queue:update', { queue, endOfDayClosed: true });

    return { discardedCount };
  }

  async discardStaleQueueOnStartup() {
    const now = this.nowFn();
    const currentDateKey = this.getCurrentDateKey();
    const discardedCount = await this.repo.discardPendingTickets({
      now,
      userId: null,
      beforeDateKey: currentDateKey,
      reason: 'Descarte automático de fila remanescente de dia anterior',
    });
    if (discardedCount > 0) {
      await this.repo.createAuditLog({
        actorUserId: null,
        actorRole: 'SYSTEM',
        action: 'STALE_QUEUE_DISCARDED',
        entityType: 'queue',
        entityId: currentDateKey,
        details: { discardedCount },
        now,
      });
    }
    return { discardedCount };
  }

  async getPanelSnapshot() {
    const dateKey = this.getCurrentDateKey();
    const recentCalls = await this.repo.getRecentCalls(5, { dateKey });
    const currentCall = recentCalls[0] || null;
    const previousCalls = recentCalls.slice(1, 5);
    return {
      currentCall,
      previousCalls,
      recentCalls,
      operatingHours: this.getOperatingStatus(),
      serverTime: this.nowFn().toISOString(),
    };
  }

  async getAttendantWorkspace(attendantId) {
    const dateKey = this.getCurrentDateKey();
    const [activeTicket, queue, recentCalls, counters] = await Promise.all([
      this.repo.getActiveTicketForAttendant(attendantId),
      this.repo.getQueueSummary({ dateKey }),
      this.repo.getRecentCalls(5, { dateKey }),
      this.repo.listCounters(),
    ]);

    return {
      activeTicket,
      queue,
      recentCalls,
      counters: counters.filter((c) => c.active),
      operatingHours: this.getOperatingStatus(),
    };
  }
}

module.exports = { TicketService };
