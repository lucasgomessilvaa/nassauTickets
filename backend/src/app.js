const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config/env');
const { createAuthMiddleware } = require('./middlewares/authMiddleware');
const { notFoundHandler, errorHandler } = require('./middlewares/errorMiddleware');
const { createPublicController } = require('./controllers/publicController');
const { createAttendantController } = require('./controllers/attendantController');
const { createAdminController } = require('./controllers/adminController');
const { createRouter } = require('./routes');

function createApp({ repository, ticketService, reportService, authService, pingDbFn }) {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.frontendOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const authMiddleware = createAuthMiddleware(repository);
  const publicController = createPublicController({ ticketService, pingDbFn });
  const attendantController = createAttendantController({ ticketService });
  const adminController = createAdminController({
    authService,
    repository,
    reportService,
    ticketService,
  });

  app.use(
    '/api',
    createRouter({
      publicController,
      attendantController,
      adminController,
      authMiddleware,
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
