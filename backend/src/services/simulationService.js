const { TICKET_TYPES } = require('./stateMachine');

const HISTORICAL_NO_SHOW_RATE = 0.05;

function sampleDurationSeconds(type, rng = Math.random) {
  const u = rng();
  if (type === TICKET_TYPES.SP) {
    // Média 15 min, variação +/- 5 min em distribuição uniforme: [10, 20] min
    const minutes = 10 + u * 10;
    return Math.round(minutes * 60);
  }
  if (type === TICKET_TYPES.SG) {
    // Média 5 min, variação +/- 3 min em distribuição uniforme: [2, 8] min
    const minutes = 2 + u * 6;
    return Math.round(minutes * 60);
  }
  if (type === TICKET_TYPES.SE) {
    // 95% com 1 min (60s), 5% com 5 min (300s)
    return u < 0.95 ? 60 : 300;
  }
  return 300;
}

function createSeededRng(seed = 2026) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function runExpedienteSimulation({
  totalTickets = 200,
  ratios = { SP: 0.25, SE: 0.25, SG: 0.5 },
  noShowRate = HISTORICAL_NO_SHOW_RATE,
  seed = Date.now(),
} = {}) {
  const rng = createSeededRng(seed);
  const summary = {
    totalTickets,
    attended: 0,
    noShow: 0,
    byType: {
      SP: { emitted: 0, attended: 0, noShow: 0, totalSeconds: 0, avgMinutes: 0 },
      SE: { emitted: 0, attended: 0, noShow: 0, totalSeconds: 0, avgMinutes: 0 },
      SG: { emitted: 0, attended: 0, noShow: 0, totalSeconds: 0, avgMinutes: 0 },
    },
    overallAvgMinutes: 0,
    noShowPercent: 0,
  };

  let totalSeconds = 0;

  for (let i = 0; i < totalTickets; i += 1) {
    const rType = rng();
    let type = TICKET_TYPES.SG;
    if (rType < ratios.SP) {
      type = TICKET_TYPES.SP;
    } else if (rType < ratios.SP + ratios.SE) {
      type = TICKET_TYPES.SE;
    }

    summary.byType[type].emitted += 1;

    if (rng() < noShowRate) {
      summary.noShow += 1;
      summary.byType[type].noShow += 1;
    } else {
      const duration = sampleDurationSeconds(type, rng);
      summary.attended += 1;
      summary.byType[type].attended += 1;
      summary.byType[type].totalSeconds += duration;
      totalSeconds += duration;
    }
  }

  for (const type of Object.keys(summary.byType)) {
    const item = summary.byType[type];
    item.avgMinutes = item.attended > 0 ? Number((item.totalSeconds / item.attended / 60).toFixed(2)) : 0;
  }

  summary.overallAvgMinutes =
    summary.attended > 0 ? Number((totalSeconds / summary.attended / 60).toFixed(2)) : 0;
  summary.noShowPercent =
    totalTickets > 0 ? Number(((summary.noShow / totalTickets) * 100).toFixed(2)) : 0;

  return summary;
}

module.exports = {
  HISTORICAL_NO_SHOW_RATE,
  sampleDurationSeconds,
  createSeededRng,
  runExpedienteSimulation,
};
