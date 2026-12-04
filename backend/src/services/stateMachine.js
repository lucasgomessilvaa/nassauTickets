const { AppError } = require('../utils/errors');

const TICKET_STATES = Object.freeze({
  EMITIDA: 'EMITIDA',
  AGUARDANDO: 'AGUARDANDO',
  CHAMADA: 'CHAMADA',
  CHAMADA_NOVAMENTE: 'CHAMADA_NOVAMENTE',
  EM_ATENDIMENTO: 'EM_ATENDIMENTO',
  ATENDIDA: 'ATENDIDA',
  NAO_COMPARECEU: 'NÃO_COMPARECEU',
  DESCARTADA: 'DESCARTADA',
});

const TICKET_TYPES = Object.freeze({
  SP: 'SP',
  SG: 'SG',
  SE: 'SE',
});

const ACTIVE_TICKET_STATES = Object.freeze([
  TICKET_STATES.CHAMADA,
  TICKET_STATES.CHAMADA_NOVAMENTE,
  TICKET_STATES.EM_ATENDIMENTO,
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  [TICKET_STATES.EMITIDA]: [TICKET_STATES.AGUARDANDO],
  [TICKET_STATES.AGUARDANDO]: [TICKET_STATES.CHAMADA, TICKET_STATES.DESCARTADA],
  [TICKET_STATES.CHAMADA]: [TICKET_STATES.CHAMADA_NOVAMENTE, TICKET_STATES.EM_ATENDIMENTO],
  [TICKET_STATES.CHAMADA_NOVAMENTE]: [TICKET_STATES.EM_ATENDIMENTO, TICKET_STATES.NAO_COMPARECEU],
  [TICKET_STATES.EM_ATENDIMENTO]: [TICKET_STATES.ATENDIDA],
  [TICKET_STATES.ATENDIDA]: [],
  [TICKET_STATES.NAO_COMPARECEU]: [],
  [TICKET_STATES.DESCARTADA]: [],
});

function canTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  return Array.isArray(allowed) && allowed.includes(toStatus);
}

function assertTransition(fromStatus, toStatus) {
  if (!canTransition(fromStatus, toStatus)) {
    throw new AppError(
      409,
      'INVALID_STATE_TRANSITION',
      `Transição inválida de "${fromStatus}" para "${toStatus}".`,
      { fromStatus, toStatus, allowed: ALLOWED_TRANSITIONS[fromStatus] || [] }
    );
  }
}

module.exports = {
  TICKET_STATES,
  TICKET_TYPES,
  ACTIVE_TICKET_STATES,
  ALLOWED_TRANSITIONS,
  canTransition,
  assertTransition,
};
