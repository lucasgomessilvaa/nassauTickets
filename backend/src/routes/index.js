const express = require('express');

function createRouter({ publicController, attendantController, adminController, authMiddleware }) {
  const router = express.Router();
  const { requireAuth, requireManager } = authMiddleware;

  // Rotas públicas (Totem e Painel)
  router.get('/health', publicController.health);
  router.post('/tickets', publicController.issueTicket);
  router.get('/panel', publicController.getPanel);

  // Autenticação
  router.post('/auth/login', adminController.login);
  router.get('/auth/me', requireAuth, adminController.me);

  // Área do Atendente (e Gestor atuando como atendente)
  router.get('/attendant/workspace', requireAuth, attendantController.getWorkspace);
  router.post('/tickets/call-next', requireAuth, attendantController.callNext);
  router.post('/tickets/:id/recall', requireAuth, attendantController.recall);
  router.post('/tickets/:id/start', requireAuth, attendantController.startService);
  router.post('/tickets/:id/finish', requireAuth, attendantController.finishService);
  router.post('/tickets/:id/no-show', requireAuth, attendantController.markNoShow);

  // Gestão Administrativa (somente Gestor)
  router.get('/admin/users', requireAuth, requireManager, adminController.listUsers);
  router.post('/admin/users', requireAuth, requireManager, adminController.createUser);
  router.patch('/admin/users/:id', requireAuth, requireManager, adminController.updateUser);

  router.get('/admin/counters', requireAuth, requireManager, adminController.listCounters);
  router.post('/admin/counters', requireAuth, requireManager, adminController.createCounter);
  router.patch('/admin/counters/:id', requireAuth, requireManager, adminController.updateCounter);

  router.get('/admin/reports', requireAuth, requireManager, adminController.getReports);
  router.get('/admin/audit-logs', requireAuth, requireManager, adminController.getAuditLogs);
  router.post('/admin/close-day', requireAuth, requireManager, adminController.closeEndOfDay);
  router.post('/admin/simulate', requireAuth, requireManager, adminController.simulate);

  return router;
}

module.exports = { createRouter };
