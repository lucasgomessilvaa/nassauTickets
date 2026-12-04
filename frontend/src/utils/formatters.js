export const TICKET_TYPE_META = {
  SP: {
    code: 'SP',
    label: 'Senha Prioritária',
    shortLabel: 'Prioritária',
    description: 'Idosos, gestantes, lactantes, pessoas com deficiência e demais casos previstos em lei.',
  },
  SG: {
    code: 'SG',
    label: 'Senha Geral',
    shortLabel: 'Geral',
    description: 'Atendimento geral para coleta de exames, cadastros e orçamentos.',
  },
  SE: {
    code: 'SE',
    label: 'Retirada de Exames',
    shortLabel: 'Retirada de Exames',
    description: 'Atendimento rápido exclusivo para entrega de resultados de exames.',
  },
};

export const STATUS_LABELS = {
  EMITIDA: 'Emitida',
  AGUARDANDO: 'Aguardando',
  CHAMADA: 'Chamada (1ª)',
  CHAMADA_NOVAMENTE: 'Última Chamada (2ª)',
  EM_ATENDIMENTO: 'Em Atendimento',
  ATENDIDA: 'Atendida',
  'NÃO_COMPARECEU': 'Não Compareceu',
  DESCARTADA: 'Descartada (17h)',
};

export function shortTicketCode(fullCode) {
  if (!fullCode) return '—';
  const parts = fullCode.split('-');
  return parts[1] || fullCode;
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDurationSeconds(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function getLocalIsoDate(date = new Date(), timeZone = 'America/Recife') {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getLocalMonthKey(date = new Date(), timeZone = 'America/Recife') {
  return getLocalIsoDate(date, timeZone).slice(0, 7);
}
