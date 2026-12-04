const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { WebSocket } = require('ws');

const { InMemoryRepository } = require('./helpers/inMemoryRepository');
const { createApp } = require('../src/app');
const { TicketService } = require('../src/services/ticketService');
const { ReportService } = require('../src/services/reportService');
const { AuthService } = require('../src/services/authService');
const { WebSocketHub } = require('../src/websocket/wsHub');
const { TICKET_STATES } = require('../src/services/stateMachine');

function createTestHarness({ initialNow = new Date('2026-12-04T13:00:00Z'), pingDbFn = async () => true } = {}) {
  let currentNow = initialNow;
  const repository = new InMemoryRepository();
  const wsHub = new WebSocketHub();
  const scheduleConfig = {
    timezone: 'America/Recife',
    startHour: 7,
    endHour: 17,
    enforceOperatingHours: true,
  };
  const ticketService = new TicketService({
    repository,
    wsHub,
    nowFn: () => currentNow,
    scheduleConfig,
  });
  const reportService = new ReportService({ repository });
  const authService = new AuthService({ repository });

  const app = createApp({
    repository,
    ticketService,
    reportService,
    authService,
    pingDbFn,
  });

  const server = http.createServer(app);
  wsHub.attach(server);

  return {
    repository,
    ticketService,
    reportService,
    authService,
    wsHub,
    server,
    setNow(nextDate) {
      currentNow = nextDate;
    },
    async start() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      return {
        baseUrl: `http://127.0.0.1:${port}/api`,
        wsUrl: `ws://127.0.0.1:${port}/ws`,
      };
    },
    async stop() {
      if (wsHub.wss) {
        for (const client of wsHub.wss.clients) {
          client.terminate();
        }
        wsHub.wss.close();
      }
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

async function seedTestUsers(authService) {
  const manager = await authService.createUser({
    name: 'Gestor Teste',
    username: 'gestor',
    password: 'Password123',
    role: 'MANAGER',
  });
  const attendant = await authService.createUser({
    name: 'Atendente Teste',
    username: 'atendente1',
    password: 'Password123',
    role: 'ATTENDANT',
  });
  return { manager, attendant };
}

test('API REST + RBAC + WebSocket em fluxo completo sem MySQL', async () => {
  const harness = createTestHarness();
  await seedTestUsers(harness.authService);
  const { baseUrl, wsUrl } = await harness.start();

  const receivedEvents = [];
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });
  ws.on('message', (raw) => {
    receivedEvents.push(JSON.parse(raw.toString()));
  });

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.database, 'connected');
    assert.equal(health.operatingHours.open, true);

    // 2. Validação no totem e emissão LGPD
    const badTicket = await fetch(`${baseUrl}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'INVALID' }),
    });
    assert.equal(badTicket.status, 400);

    const spRes = await fetch(`${baseUrl}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'SP' }),
    });
    assert.equal(spRes.status, 201);
    const spData = await spRes.json();
    assert.equal(spData.ticket.code, '261204-SP001');

    const seRes = await fetch(`${baseUrl}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'SE' }),
    });
    assert.equal(seRes.status, 201);

    const sgRes = await fetch(`${baseUrl}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'SG' }),
    });
    assert.equal(sgRes.status, 201);

    // 3. Autenticação e RBAC
    const badLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'gestor', password: 'WrongPassword' }),
    });
    assert.equal(badLogin.status, 401);

    const managerLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'gestor', password: 'Password123' }),
    });
    assert.equal(managerLogin.status, 200);
    const { token: managerToken, user: managerUser } = await managerLogin.json();

    const attendantLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'atendente1', password: 'Password123' }),
    });
    const { token: attendantToken } = await attendantLogin.json();

    // Atendente não pode acessar rota administrativa
    const forbiddenAdmin = await fetch(`${baseUrl}/admin/users`, {
      headers: { Authorization: `Bearer ${attendantToken}` },
    });
    assert.equal(forbiddenAdmin.status, 403);

    // 4. Proteções de gestor único e validação de ID
    const secondManager = await fetch(`${baseUrl}/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        name: 'Outro Gestor',
        username: 'gestor2',
        password: 'Password123',
        role: 'MANAGER',
      }),
    });
    assert.equal(secondManager.status, 409);

    const selfDeactivate = await fetch(`${baseUrl}/admin/users/${managerUser.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({ active: false }),
    });
    assert.equal(selfDeactivate.status, 409);

    const invalidId = await fetch(`${baseUrl}/admin/users/abc`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({ name: 'Teste' }),
    });
    assert.equal(invalidId.status, 400);

    // 5. Fluxo completo de chamada, última chamada, não compareceu e atendimento
    const call1Res = await fetch(`${baseUrl}/tickets/call-next`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${attendantToken}`,
      },
      body: JSON.stringify({ counterId: 1 }),
    });
    assert.equal(call1Res.status, 200);
    const { ticket: calledSp } = await call1Res.json();
    assert.equal(calledSp.type, 'SP');

    const recallRes = await fetch(`${baseUrl}/tickets/${calledSp.id}/recall`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${attendantToken}` },
    });
    assert.equal(recallRes.status, 200);
    const recallData = await recallRes.json();
    assert.equal(recallData.isLastCall, true);
    assert.equal(recallData.ticket.status, TICKET_STATES.CHAMADA_NOVAMENTE);

    const noShowRes = await fetch(`${baseUrl}/tickets/${calledSp.id}/no-show`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${attendantToken}` },
    });
    assert.equal(noShowRes.status, 200);

    // Próxima chamada deve respeitar alternância e chamar SE001
    const call2Res = await fetch(`${baseUrl}/tickets/call-next`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${attendantToken}`,
      },
      body: JSON.stringify({ counterId: 1 }),
    });
    const { ticket: calledSe } = await call2Res.json();
    assert.equal(calledSe.type, 'SE');

    await fetch(`${baseUrl}/tickets/${calledSe.id}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${attendantToken}` },
    });
    const finishRes = await fetch(`${baseUrl}/tickets/${calledSe.id}/finish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${attendantToken}` },
    });
    assert.equal(finishRes.status, 200);

    // 6. Painel público e encerramento do expediente (SG001 restante descartada)
    const panelRes = await fetch(`${baseUrl}/panel`);
    assert.equal(panelRes.status, 200);
    const panelData = await panelRes.json();
    assert.equal(panelData.currentCall.code, calledSe.code);

    const closeRes = await fetch(`${baseUrl}/admin/close-day`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(closeRes.status, 200);
    const closeData = await closeRes.json();
    assert.equal(closeData.discardedCount, 1);

    // 7. Relatórios, auditoria e simulação via HTTP
    const reportRes = await fetch(`${baseUrl}/admin/reports?period=daily&date=2026-12-04`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(reportRes.status, 200);
    const reportData = await reportRes.json();
    assert.equal(reportData.summary.totalEmitted, 3);
    assert.equal(reportData.summary.totalAttended, 1);
    assert.equal(reportData.summary.totalNoShow, 1);
    assert.equal(reportData.summary.totalDiscarded, 1);

    const auditRes = await fetch(`${baseUrl}/admin/audit-logs?limit=20`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(auditRes.status, 200);
    const auditData = await auditRes.json();
    assert.ok(auditData.logs.length >= 5);

    const simRes = await fetch(`${baseUrl}/admin/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({ totalTickets: 120 }),
    });
    assert.equal(simRes.status, 200);
    const simData = await simRes.json();
    assert.equal(simData.totalTickets, 120);

    // Aguarda propagação WS
    await new Promise((r) => setTimeout(r, 50));
    const eventNames = receivedEvents.map((e) => e.event);
    assert.ok(eventNames.includes('queue:update'));
    assert.ok(eventNames.includes('ticket:called'));
    assert.ok(eventNames.includes('panel:update'));
  } finally {
    ws.close();
    await harness.stop();
  }
});

test('Saúde degradada (503), isolamento diário do painel e descarte de fila residual no startup', async () => {
  const harness = createTestHarness({
    initialNow: new Date('2026-12-04T13:00:00Z'),
    pingDbFn: async () => false,
  });
  const { baseUrl } = await harness.start();

  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 503);

    // Emite duas senhas no dia 04/12 e chama apenas uma
    await harness.ticketService.issueTicket({ type: 'SP' });
    await harness.ticketService.issueTicket({ type: 'SG' });
    await harness.ticketService.callNextTicket({ attendantId: 1, counterId: 1 });

    // Avança para o dia seguinte 05/12
    harness.setNow(new Date('2026-12-05T11:00:00Z'));

    // Painel do dia 05/12 não deve exibir chamadas do dia 04/12
    const panelNextDay = await harness.ticketService.getPanelSnapshot();
    assert.equal(panelNextDay.currentCall, null);

    // Startup no dia 05/12 descarta automaticamente senha AGUARDANDO do dia 04/12
    const staleResult = await harness.ticketService.discardStaleQueueOnStartup();
    assert.equal(staleResult.discardedCount, 1);
  } finally {
    await harness.stop();
  }
});

test('Concorrência HTTP de dois atendentes, CRUD de usuários/guichês e bloqueio das 17h', async () => {
  const harness = createTestHarness({ initialNow: new Date('2026-12-04T19:50:00Z') }); // 16:50 Recife
  await seedTestUsers(harness.authService);
  const { baseUrl } = await harness.start();

  try {
    const mgrLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'gestor', password: 'Password123' }),
    });
    const { token: managerToken } = await mgrLogin.json();

    // Cria segundo atendente e redefine senha
    const createAtt2 = await fetch(`${baseUrl}/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        name: 'Atendente 02',
        username: 'atendente2',
        password: 'InitialPass123',
        role: 'ATTENDANT',
      }),
    });
    assert.equal(createAtt2.status, 201);
    const { user: att2 } = await createAtt2.json();

    const resetAtt2 = await fetch(`${baseUrl}/admin/users/${att2.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ password: 'RotatedPass123' }),
    });
    assert.equal(resetAtt2.status, 200);

    // Gerenciamento de guichês
    const createCounter = await fetch(`${baseUrl}/admin/counters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ number: 5, name: 'Guichê 5 Especial' }),
    });
    assert.equal(createCounter.status, 201);
    const { counter: createdCounter } = await createCounter.json();

    const dupCounter = await fetch(`${baseUrl}/admin/counters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ number: 5 }),
    });
    assert.equal(dupCounter.status, 409);

    const renameCounter = await fetch(`${baseUrl}/admin/counters/${createdCounter.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ name: 'Guichê 5 Atualizado' }),
    });
    assert.equal(renameCounter.status, 200);

    // Login dos dois atendentes
    const [l1, l2] = await Promise.all([
      fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'atendente1', password: 'Password123' }),
      }).then((r) => r.json()),
      fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'atendente2', password: 'RotatedPass123' }),
      }).then((r) => r.json()),
    ]);

    // Emite 2 senhas e chama simultaneamente pelos dois atendentes
    await fetch(`${baseUrl}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'SP' }),
    });
    await fetch(`${baseUrl}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'SG' }),
    });

    const [c1Res, c2Res] = await Promise.all([
      fetch(`${baseUrl}/tickets/call-next`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l1.token}` },
        body: JSON.stringify({ counterId: 1 }),
      }),
      fetch(`${baseUrl}/tickets/call-next`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l2.token}` },
        body: JSON.stringify({ counterId: 2 }),
      }),
    ]);
    assert.equal(c1Res.status, 200);
    assert.equal(c2Res.status, 200);
    const { ticket: t1 } = await c1Res.json();
    const { ticket: t2 } = await c2Res.json();
    assert.notEqual(t1.code, t2.code);

    // Atendente 1 inicia antes das 17h
    await fetch(`${baseUrl}/tickets/${t1.id}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${l1.token}` },
    });

    // Passa das 17h (20:05Z = 17:05 Recife)
    harness.setNow(new Date('2026-12-04T20:05:00Z'));

    // Novas emissões e novas chamadas são bloqueadas
    const blockedIssue = await fetch(`${baseUrl}/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'SE' }),
    });
    assert.equal(blockedIssue.status, 403);

    const blockedCall = await fetch(`${baseUrl}/tickets/call-next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ counterId: 3 }),
    });
    assert.equal(blockedCall.status, 403);

    // Atendimento já iniciado pode ser concluído após 17h
    const finishAfterHours = await fetch(`${baseUrl}/tickets/${t1.id}/finish`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${l1.token}` },
    });
    assert.equal(finishAfterHours.status, 200);
  } finally {
    await harness.stop();
  }
});
