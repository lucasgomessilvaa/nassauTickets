const test = require('node:test');
const assert = require('node:assert/strict');

const { InMemoryRepository } = require('./helpers/inMemoryRepository');
const { TicketService } = require('../src/services/ticketService');
const { ReportService } = require('../src/services/reportService');
const { TICKET_STATES, assertTransition } = require('../src/services/stateMachine');
const { sampleDurationSeconds, runExpedienteSimulation } = require('../src/services/simulationService');

function makeScheduleOpen() {
  return {
    timezone: 'America/Recife',
    startHour: 7,
    endHour: 17,
    enforceOperatingHours: true,
  };
}

test('Numeração YYMMDD-PPSQ e reinício diário por tipo sem duplicidade concorrente', async () => {
  const repo = new InMemoryRepository();
  let current = new Date('2026-12-04T13:00:00Z'); // 10:00 America/Recife
  const service = new TicketService({
    repository: repo,
    nowFn: () => current,
    scheduleConfig: makeScheduleOpen(),
  });

  // Emissões simultâneas de SP
  const [sp1, sp2, sp3] = await Promise.all([
    service.issueTicket({ type: 'SP' }),
    service.issueTicket({ type: 'SP' }),
    service.issueTicket({ type: 'SP' }),
  ]);

  const codes = [sp1.ticket.code, sp2.ticket.code, sp3.ticket.code].sort();
  assert.deepEqual(codes, ['261204-SP001', '261204-SP002', '261204-SP003']);

  const sg1 = await service.issueTicket({ type: 'SG' });
  assert.equal(sg1.ticket.code, '261204-SG001');

  // Dia seguinte reinicia sequência
  current = new Date('2026-12-05T13:00:00Z');
  const nextDaySp = await service.issueTicket({ type: 'SP' });
  assert.equal(nextDaySp.ticket.code, '261205-SP001');
});

test('Regras de prioridade [SP] -> [SE|SG] -> [SP] -> [SE|SG] e fallback quando fila vazia', async () => {
  const repo = new InMemoryRepository();
  const service = new TicketService({
    repository: repo,
    nowFn: () => new Date('2026-12-04T13:00:00Z'),
    scheduleConfig: makeScheduleOpen(),
  });

  await service.issueTicket({ type: 'SG' });
  await service.issueTicket({ type: 'SG' });
  await service.issueTicket({ type: 'SE' });
  await service.issueTicket({ type: 'SP' });
  await service.issueTicket({ type: 'SP' });

  // 1ª chamada: SP
  const c1 = await service.callNextTicket({ attendantId: 1, counterId: 1 });
  assert.equal(c1.type, 'SP');
  await service.startService({ ticketId: c1.id, attendantId: 1 });
  await service.finishService({ ticketId: c1.id, attendantId: 1 });

  // 2ª chamada: [SE|SG] -> SE tem prioridade operacional especial sobre SG
  const c2 = await service.callNextTicket({ attendantId: 1, counterId: 1 });
  assert.equal(c2.type, 'SE');
  await service.startService({ ticketId: c2.id, attendantId: 1 });
  await service.finishService({ ticketId: c2.id, attendantId: 1 });

  // 3ª chamada: SP
  const c3 = await service.callNextTicket({ attendantId: 1, counterId: 1 });
  assert.equal(c3.type, 'SP');
  await service.startService({ ticketId: c3.id, attendantId: 1 });
  await service.finishService({ ticketId: c3.id, attendantId: 1 });

  // 4ª chamada: [SE|SG] -> SE está vazia, chama SG
  const c4 = await service.callNextTicket({ attendantId: 1, counterId: 1 });
  assert.equal(c4.type, 'SG');
});

test('Concorrência entre dois atendentes chamando simultaneamente não duplica senha', async () => {
  const repo = new InMemoryRepository();
  const service = new TicketService({
    repository: repo,
    nowFn: () => new Date('2026-12-04T13:00:00Z'),
    scheduleConfig: makeScheduleOpen(),
  });

  await service.issueTicket({ type: 'SP' });
  await service.issueTicket({ type: 'SE' });

  const [callA, callB] = await Promise.all([
    service.callNextTicket({ attendantId: 1, counterId: 1 }),
    service.callNextTicket({ attendantId: 2, counterId: 2 }),
  ]);

  assert.ok(callA && callB);
  assert.notEqual(callA.id, callB.id);
  assert.notEqual(callA.code, callB.code);
});

test('Máquina de estados: bloqueia transições inválidas e exige 2 chamadas para NÃO_COMPARECEU', async () => {
  const repo = new InMemoryRepository();
  const service = new TicketService({
    repository: repo,
    nowFn: () => new Date('2026-12-04T13:00:00Z'),
    scheduleConfig: makeScheduleOpen(),
  });

  await service.issueTicket({ type: 'SG' });
  const called = await service.callNextTicket({ attendantId: 1, counterId: 1 });
  assert.equal(called.status, TICKET_STATES.CHAMADA);

  // Não pode finalizar direto de CHAMADA sem iniciar atendimento
  await assert.rejects(
    () => service.finishService({ ticketId: called.id, attendantId: 1 }),
    (err) => err.code === 'INVALID_STATE_TRANSITION'
  );

  // Não pode marcar NÃO_COMPARECEU antes da 2ª chamada
  await assert.rejects(
    () => service.markNoShow({ ticketId: called.id, attendantId: 1 }),
    (err) => err.code === 'INVALID_STATE_TRANSITION'
  );

  // 2ª chamada -> CHAMADA_NOVAMENTE -> NÃO_COMPARECEU
  const recalled = await service.recallTicket({ ticketId: called.id, attendantId: 1 });
  assert.equal(recalled.status, TICKET_STATES.CHAMADA_NOVAMENTE);
  assert.equal(recalled.call_count, 2);

  const noShow = await service.markNoShow({ ticketId: called.id, attendantId: 1 });
  assert.equal(noShow.status, TICKET_STATES.NAO_COMPARECEU);

  // Transição após estado terminal deve falhar
  assert.throws(() => assertTransition(TICKET_STATES.ATENDIDA, TICKET_STATES.CHAMADA));
});

test('Expediente 07h-17h: bloqueia novas emissões após 17h, permite concluir atendimento iniciado e descarta fila', async () => {
  const repo = new InMemoryRepository();
  let current = new Date('2026-12-04T19:50:00Z'); // 16:50 Recife
  const service = new TicketService({
    repository: repo,
    nowFn: () => current,
    scheduleConfig: makeScheduleOpen(),
  });

  await service.issueTicket({ type: 'SP' });
  await service.issueTicket({ type: 'SG' });

  const called = await service.callNextTicket({ attendantId: 1, counterId: 1 });
  await service.startService({ ticketId: called.id, attendantId: 1 });

  // Passa das 17:00 (20:05Z = 17:05 Recife)
  current = new Date('2026-12-04T20:05:00Z');

  // Nova emissão bloqueada
  await assert.rejects(
    () => service.issueTicket({ type: 'SG' }),
    (err) => err.code === 'OUTSIDE_OPERATING_HOURS'
  );

  // Atendimento já iniciado pode ser finalizado
  const finished = await service.finishService({ ticketId: called.id, attendantId: 1 });
  assert.equal(finished.status, TICKET_STATES.ATENDIDA);

  // Fila restante é descartada
  const eod = await service.closeEndOfDayQueue({ userId: 1 });
  assert.equal(eod.discardedCount, 1);
  const summary = await repo.getQueueSummary();
  assert.equal(summary.SG, 0);
});

test('Relatório detalhado mantém campos de atendimento vazios para senhas não atendidas', async () => {
  const repo = new InMemoryRepository();
  let current = new Date('2026-12-04T14:00:00Z');
  const service = new TicketService({
    repository: repo,
    nowFn: () => current,
    scheduleConfig: makeScheduleOpen(),
  });
  const reportService = new ReportService({ repository: repo });

  await service.issueTicket({ type: 'SP' });
  await service.issueTicket({ type: 'SG' });

  // Atende SP
  const t1 = await service.callNextTicket({ attendantId: 1, counterId: 1 });
  current = new Date('2026-12-04T14:02:00Z');
  await service.startService({ ticketId: t1.id, attendantId: 1 });
  current = new Date('2026-12-04T14:12:00Z');
  await service.finishService({ ticketId: t1.id, attendantId: 1 });

  // SG não comparece
  const t2 = await service.callNextTicket({ attendantId: 1, counterId: 1 });
  await service.recallTicket({ ticketId: t2.id, attendantId: 1 });
  await service.markNoShow({ ticketId: t2.id, attendantId: 1 });

  const report = await reportService.generateReport({ period: 'daily', date: '2026-12-04' });
  assert.equal(report.summary.totalEmitted, 2);
  assert.equal(report.summary.totalAttended, 1);
  assert.equal(report.summary.totalNoShow, 1);
  assert.equal(report.summary.avgServiceMinutes, 10);

  const attendedRow = report.detailed.find((r) => r.code === t1.code);
  const noShowRow = report.detailed.find((r) => r.code === t2.code);
  assert.ok(attendedRow.attendedAt !== null && attendedRow.counterName !== null);
  assert.equal(noShowRow.attendedAt, null);
  assert.equal(noShowRow.counterName, null);
});

test('Regras de simulação de TM e taxa histórica de 5% de não comparecimento', () => {
  for (let i = 0; i < 50; i += 1) {
    const sp = sampleDurationSeconds('SP');
    const sg = sampleDurationSeconds('SG');
    const se = sampleDurationSeconds('SE');
    assert.ok(sp >= 600 && sp <= 1200);
    assert.ok(sg >= 120 && sg <= 480);
    assert.ok(se === 60 || se === 300);
  }

  const sim = runExpedienteSimulation({ totalTickets: 1000, seed: 42 });
  assert.equal(sim.totalTickets, 1000);
  assert.ok(sim.noShowPercent >= 2 && sim.noShowPercent <= 8);
});
