const { TICKET_TYPES } = require('./stateMachine');

/**
 * Regra de priorização do projeto:
 * [SP] -> [SE|SG] -> [SP] -> [SE|SG]
 *
 * - SP possui maior prioridade.
 * - SE possui prioridade operacional especial (chamada após SP, antes de SG).
 * - SG possui menor prioridade.
 * - Se uma fila estiver vazia, o sistema decide pela próxima prioridade disponível.
 */
function getPriorityOrder(lastSlotType) {
  if (lastSlotType === 'SP') {
    return [TICKET_TYPES.SE, TICKET_TYPES.SG, TICKET_TYPES.SP];
  }
  return [TICKET_TYPES.SP, TICKET_TYPES.SE, TICKET_TYPES.SG];
}

function getNextSlotType(selectedTicketType) {
  return selectedTicketType === TICKET_TYPES.SP ? 'SP' : 'NON_SP';
}

module.exports = {
  getPriorityOrder,
  getNextSlotType,
};
