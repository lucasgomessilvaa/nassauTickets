const http = require('node:http');
const config = require('./config/env');
const { pingDatabase, closePool } = require('./config/database');
const { MySQLRepository } = require('./models/mysqlRepository');
const { TicketService } = require('./services/ticketService');
const { ReportService } = require('./services/reportService');
const { AuthService } = require('./services/authService');
const { WebSocketHub } = require('./websocket/wsHub');
const { createApp } = require('./app');
const { getZonedParts } = require('./utils/time');

function startServer() {
  const repository = new MySQLRepository();
  const wsHub = new WebSocketHub();
  const ticketService = new TicketService({ repository, wsHub });
  const reportService = new ReportService({ repository });
  const authService = new AuthService({ repository });

  const app = createApp({
    repository,
    ticketService,
    reportService,
    authService,
    pingDbFn: pingDatabase,
  });

  const server = http.createServer(app);
  wsHub.attach(server);

  // Verificação periódica para descarte automático das senhas em fila após o encerramento do expediente (17h)
  let lastClosedDateKey = null;
  const eodTimer = setInterval(async () => {
    try {
      const { hour, dateKey } = getZonedParts(new Date(), config.schedule.timezone);
      if (config.schedule.enforceOperatingHours && hour >= config.schedule.endHour && lastClosedDateKey !== dateKey) {
        const result = await ticketService.closeEndOfDayQueue({ userId: null, actorRole: 'SYSTEM' });
        lastClosedDateKey = dateKey;
        if (result.discardedCount > 0) {
          console.log(`[expediente] ${result.discardedCount} senha(s) em fila descartada(s) após 17h.`);
        }
      }
    } catch (err) {
      console.error('[expediente] Falha na verificação automática de encerramento:', err.message);
    }
  }, 60000);

  server.listen(config.port, () => {
    console.log(`[nassauTickets] Backend rodando na porta ${config.port}`);
    ticketService
      .discardStaleQueueOnStartup()
      .then((res) => {
        if (res.discardedCount > 0) {
          console.log(`[expediente] ${res.discardedCount} senha(s) residual(is) de dia anterior descartada(s).`);
        }
      })
      .catch((err) => {
        console.warn('[expediente] Não foi possível verificar fila residual na inicialização:', err.message);
      });
  });

  async function shutdown() {
    clearInterval(eodTimer);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };
