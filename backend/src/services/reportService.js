const { TICKET_STATES, TICKET_TYPES } = require('./stateMachine');
const { runExpedienteSimulation, HISTORICAL_NO_SHOW_RATE } = require('./simulationService');
const { AppError } = require('../utils/errors');
const { getZonedParts, zonedMidnightToUtc } = require('../utils/time');
const config = require('../config/env');

function buildDateRange({ period = 'daily', date, month, timeZone = config.schedule.timezone }) {
  if (period === 'monthly') {
    const targetMonth = month || getZonedParts(new Date(), timeZone).monthKey;
    if (!/^\d{4}-\d{2}$/.test(targetMonth)) {
      throw new AppError(400, 'INVALID_MONTH', 'Formato de mês inválido. Use YYYY-MM.');
    }
    const [year, m] = targetMonth.split('-').map(Number);
    const startDate = zonedMidnightToUtc(year, m, 1, timeZone);
    const endDate = zonedMidnightToUtc(year, m + 1, 1, timeZone);
    return { startDate, endDate, label: targetMonth };
  }

  const targetDate = date || getZonedParts(new Date(), timeZone).isoDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    throw new AppError(400, 'INVALID_DATE', 'Formato de data inválido. Use YYYY-MM-DD.');
  }
  const [year, m, d] = targetDate.split('-').map(Number);
  const startDate = zonedMidnightToUtc(year, m, d, timeZone);
  const endDate = zonedMidnightToUtc(year, m, d + 1, timeZone);
  return { startDate, endDate, label: targetDate };
}

class ReportService {
  constructor({ repository }) {
    this.repo = repository;
  }

  async generateReport({ period = 'daily', date, month, type }) {
    const { startDate, endDate, label } = buildDateRange({ period, date, month });
    const tickets = await this.repo.getTicketsByDateRange({ startDate, endDate, type });

    const byType = {
      SP: { emitted: 0, attended: 0, noShow: 0, discarded: 0, totalServiceMs: 0, avgServiceMinutes: 0 },
      SE: { emitted: 0, attended: 0, noShow: 0, discarded: 0, totalServiceMs: 0, avgServiceMinutes: 0 },
      SG: { emitted: 0, attended: 0, noShow: 0, discarded: 0, totalServiceMs: 0, avgServiceMinutes: 0 },
    };

    const attendantMap = new Map();
    const hourlyMap = new Map();

    let totalAttended = 0;
    let totalNoShow = 0;
    let totalDiscarded = 0;
    let totalServiceMs = 0;
    let totalWaitMs = 0;
    let waitSamples = 0;

    for (const t of tickets) {
      if (byType[t.type]) {
        byType[t.type].emitted += 1;
      }

      if (t.status === TICKET_STATES.ATENDIDA) {
        totalAttended += 1;
        if (byType[t.type]) {
          byType[t.type].attended += 1;
        }
        if (t.service_started_at && t.finished_at) {
          const durationMs = Math.max(0, new Date(t.finished_at) - new Date(t.service_started_at));
          totalServiceMs += durationMs;
          if (byType[t.type]) {
            byType[t.type].totalServiceMs += durationMs;
          }

          const attendantKey = t.attendant_name || `Atendente #${t.attendant_id || 'N/A'}`;
          const prev = attendantMap.get(attendantKey) || { attendant: attendantKey, attended: 0, totalServiceMs: 0 };
          prev.attended += 1;
          prev.totalServiceMs += durationMs;
          attendantMap.set(attendantKey, prev);

          const zonedHour = getZonedParts(new Date(t.finished_at), config.schedule.timezone).hour;
          const hour = String(zonedHour).padStart(2, '0') + 'h';
          hourlyMap.set(hour, (hourlyMap.get(hour) || 0) + 1);
        }
      } else if (t.status === TICKET_STATES.NAO_COMPARECEU) {
        totalNoShow += 1;
        if (byType[t.type]) {
          byType[t.type].noShow += 1;
        }
      } else if (t.status === TICKET_STATES.DESCARTADA) {
        totalDiscarded += 1;
        if (byType[t.type]) {
          byType[t.type].discarded += 1;
        }
      }

      if (t.issued_at && t.first_called_at) {
        totalWaitMs += Math.max(0, new Date(t.first_called_at) - new Date(t.issued_at));
        waitSamples += 1;
      }
    }

    for (const key of Object.keys(byType)) {
      const b = byType[key];
      b.avgServiceMinutes = b.attended > 0 ? Number((b.totalServiceMs / b.attended / 60000).toFixed(2)) : 0;
    }

    const totalEmitted = tickets.length;
    const avgServiceMinutes = totalAttended > 0 ? Number((totalServiceMs / totalAttended / 60000).toFixed(2)) : 0;
    const avgWaitMinutes = waitSamples > 0 ? Number((totalWaitMs / waitSamples / 60000).toFixed(2)) : 0;
    const attendanceRate = totalEmitted > 0 ? Number(((totalAttended / totalEmitted) * 100).toFixed(1)) : 0;
    const noShowRate = totalEmitted > 0 ? Number(((totalNoShow / totalEmitted) * 100).toFixed(1)) : 0;

    // Regra obrigatória: para senhas não atendidas, os campos referentes ao atendimento permanecem vazios (null)
    const detailed = tickets.map((t) => {
      const isAttended = t.status === TICKET_STATES.ATENDIDA;
      return {
        id: t.id,
        code: t.code,
        type: t.type,
        status: t.status,
        issuedAt: t.issued_at,
        attendedAt: isAttended ? t.service_started_at : null,
        finishedAt: isAttended ? t.finished_at : null,
        counterName: isAttended ? (t.counter_name || (t.counter_number ? `Guichê ${t.counter_number}` : null)) : null,
      };
    });

    const audit = tickets
      .filter((t) => t.first_called_at !== null || t.status !== TICKET_STATES.AGUARDANDO)
      .map((t) => ({
        id: t.id,
        attendantName: t.attendant_name || null,
        counterName: t.counter_name || (t.counter_number ? `Guichê ${t.counter_number}` : null),
        code: t.code,
        type: t.type,
        status: t.status,
        firstCalledAt: t.first_called_at || null,
        secondCalledAt: t.second_called_at || null,
        serviceStartedAt: t.service_started_at || null,
        finishedAt: t.finished_at || null,
      }));

    const attendantPerformance = Array.from(attendantMap.values()).map((item) => ({
      attendant: item.attendant,
      attended: item.attended,
      avgServiceMinutes: item.attended > 0 ? Number((item.totalServiceMs / item.attended / 60000).toFixed(2)) : 0,
    }));

    const hourlyDistribution = Array.from(hourlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([hour, count]) => ({ hour, count }));

    return {
      period,
      label,
      filterType: type || 'ALL',
      summary: {
        totalEmitted,
        totalAttended,
        totalNoShow,
        totalDiscarded,
        avgServiceMinutes,
        avgWaitMinutes,
        attendanceRate,
        noShowRate,
        historicalNoShowBenchmarkPercent: HISTORICAL_NO_SHOW_RATE * 100,
        expectedTmBenchmarksMinutes: {
          [TICKET_TYPES.SP]: { mean: 15, min: 10, max: 20 },
          [TICKET_TYPES.SG]: { mean: 5, min: 2, max: 8 },
          [TICKET_TYPES.SE]: { p95: 1, p5: 5, weightedMean: 1.2 },
        },
        byType,
        attendantPerformance,
        hourlyDistribution,
      },
      detailed,
      audit,
    };
  }

  async getSystemAuditLogs({ limit = 100, period, date, month }) {
    if (period) {
      const { startDate, endDate } = buildDateRange({ period, date, month });
      return this.repo.listAuditLogs({ limit, startDate, endDate });
    }
    return this.repo.listAuditLogs({ limit });
  }

  simulateScenario(params) {
    return runExpedienteSimulation(params);
  }
}

module.exports = { ReportService, buildDateRange };
