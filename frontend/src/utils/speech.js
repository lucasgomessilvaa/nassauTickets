const TYPE_SPEECH = {
  SP: 'Senha prioritária',
  SE: 'Senha para retirada de exames',
  SG: 'Senha geral',
};

function playAlertChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [523.25, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.14, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
  } catch {
    // Silencia erro caso AudioContext não esteja disponível
  }
}

export function announceTicketCall(ticket, { isLastCall = false } = {}) {
  if (!ticket) return;
  playAlertChime();

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }

  window.speechSynthesis.cancel();

  const shortCode = ticket.code?.split('-')[1] || ticket.code;
  const spacedDigits = shortCode.replace(/([A-Z]+)(\d+)/, '$1, $2');
  const priorityLabel = TYPE_SPEECH[ticket.type] || 'Senha';
  const counterLabel = ticket.counter_name || (ticket.counter_number ? `Guichê ${ticket.counter_number}` : 'Guichê');

  const prefix = isLastCall ? 'Última chamada! ' : '';
  const text = `${prefix}${priorityLabel}, ${spacedDigits}, dirigir-se ao ${counterLabel}.`;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'pt-BR';
  utterance.rate = 0.95;
  utterance.pitch = 1.0;

  window.speechSynthesis.speak(utterance);
}
