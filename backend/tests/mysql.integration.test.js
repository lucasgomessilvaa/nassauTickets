const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const mysql = require('mysql2/promise');

const RUN_MYSQL_TESTS = process.env.RUN_MYSQL_TESTS === 'true';
const TEST_DB_NAME = 'nassau_tickets_test';

test('Integração real com MySQL 8.0 (InnoDB, SKIP LOCKED, gestor único, relatórios e REST)', { skip: !RUN_MYSQL_TESTS }, async () => {
  const config = require('../src/config/env');
  const { pingDatabase, closePool } = require('../src/config/database');
  const { MySQLRepository } = require('../src/models/mysqlRepository');
  const { TicketService } = require('../src/services/ticketService');
  const { ReportService } = require('../src/services/reportService');
  const { AuthService } = require('../src/services/authService');
  const { createApp } = require('../src/app');

  const originalDbName = config.db.database;
  await closePool();
  config.db.database = TEST_DB_NAME;

  const adminConn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    allowPublicKeyRetrieval: config.db.allowPublicKeyRetrieval,
    multipleStatements: true,
  });

  const schemaSql = fs
    .readFileSync(path.join(__dirname, '../src/database/schema.sql'), 'utf8')
    .replaceAll('nassau_tickets', TEST_DB_NAME);

  await adminConn.query(`DROP DATABASE IF EXISTS ${TEST_DB_NAME}`);
  await adminConn.query(schemaSql);

  const repository = new MySQLRepository();
  const ticketService = new TicketService({
    repository,
    nowFn: () => new Date('2026-12-04T13:00:00Z'), // 10:00 America/Recife
    scheduleConfig: { timezone: 'America/Recife', startHour: 7, endHour: 17, enforceOperatingHours: true },
  });
  const reportService = new ReportService({ repository });
  const authService = new AuthService({ repository });
  const app = createApp({ repository, ticketService, reportService, authService, pingDbFn: pingDatabase });
  const server = http.createServer(app);

  try {
    assert.equal(await pingDatabase(), true);

    await repository.createCounter({ number: 1, name: 'Guichê 1' });
    await repository.createCounter({ number: 2, name: 'Guichê 2' });

    const manager = await authService.createUser({
      name: 'Gestor DB',
      username: 'gestor_db',
      password: 'TestOnlyPassword#1',
      role: 'MANAGER',
    });
    const att1 = await authService.createUser({
      name: 'Atendente DB 1',
      username: 'att_db_1',
      password: 'TestOnlyPassword#2',
      role: 'ATTENDANT',
    });
    const att2 = await authService.createUser({
      name: 'Atendente DB 2',
      username: 'att_db_2',
      password: 'TestOnlyPassword#3',
      role: 'ATTENDANT',
    });

    // Trava de gestor único no MySQL
    await assert.rejects(
      () =>
        authService.createUser({
          name: 'Segundo Gestor',
          username: 'gestor_db_2',
          password: 'TestOnlyPassword#4',
          role: 'MANAGER',
        }),
      (err) => err.code === 'SINGLE_MANAGER_LIMIT'
    );

    // Emissão concorrente no MySQL (daily_sequences)
    const [sp1, sp2, se1, sg1] = await Promise.all([
      ticketService.issueTicket({ type: 'SP' }),
      ticketService.issueTicket({ type: 'SP' }),
      ticketService.issueTicket({ type: 'SE' }),
      ticketService.issueTicket({ type: 'SG' }),
    ]);
    assert.notEqual(sp1.ticket.code, sp2.ticket.code);
    assert.equal(se1.ticket.code, '261204-SE001');
    assert.equal(sg1.ticket.code, '261204-SG001');

    // Chamada concorrente com FOR UPDATE SKIP LOCKED + alternância [SP] -> [SE|SG]
    const [call1, call2] = await Promise.all([
      ticketService.callNextTicket({ attendantId: att1.id, counterId: 1 }),
      ticketService.callNextTicket({ attendantId: att2.id, counterId: 2 }),
    ]);
    assert.notEqual(call1.id, call2.id);
    assert.deepEqual([call1.type, call2.type].sort(), ['SE', 'SP']);

    // Finaliza uma e marca a outra como NÃO_COMPARECEU após 2ª chamada
    await ticketService.startService({ ticketId: call1.id, attendantId: att1.id });
    await ticketService.finishService({ ticketId: call1.id, attendantId: att1.id });

    await ticketService.recallTicket({ ticketId: call2.id, attendantId: att2.id });
    await ticketService.markNoShow({ ticketId: call2.id, attendantId: att2.id });

    // Verifica relatório diretamente no MySQL
    const report = await reportService.generateReport({ period: 'daily', date: '2026-12-04' });
    assert.equal(report.summary.totalEmitted, 4);
    assert.equal(report.summary.totalAttended, 1);
    assert.equal(report.summary.totalNoShow, 1);
    const noShowRow = report.detailed.find((r) => r.code === call2.code);
    assert.equal(noShowRow.attendedAt, null);
    assert.equal(noShowRow.counterName, null);

    // Verifica API REST real conectada ao MySQL
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api`;

    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.database, 'connected');

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: manager.username, password: 'TestOnlyPassword#1' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();

    const repRes = await fetch(`${baseUrl}/admin/reports?period=daily&date=2026-12-04`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(repRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await closePool();
    config.db.database = originalDbName;
    await adminConn.query(`DROP DATABASE IF EXISTS ${TEST_DB_NAME}`);
    await adminConn.end();
  }
});
