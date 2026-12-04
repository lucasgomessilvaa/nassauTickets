const { z } = require('zod');
const { parsePositiveId } = require('../utils/errors');

const loginSchema = z.object({
  username: z.string().trim().min(2),
  password: z.string().min(4),
});

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  username: z.string().trim().min(3).max(60).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(8),
  role: z.enum(['ATTENDANT', 'MANAGER']).default('ATTENDANT'),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  active: z.boolean().optional(),
  role: z.enum(['ATTENDANT', 'MANAGER']).optional(),
  password: z.string().min(8).optional(),
});

const createCounterSchema = z.object({
  number: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(80).optional(),
});

const updateCounterSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  active: z.boolean().optional(),
});

function createAdminController({ authService, repository, reportService, ticketService }) {
  return {
    async login(req, res, next) {
      try {
        const { username, password } = loginSchema.parse(req.body);
        const result = await authService.login({ username, password, ipAddress: req.ip });
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async me(req, res) {
      res.json({ user: req.user });
    },

    async listUsers(req, res, next) {
      try {
        const users = await repository.listUsers();
        res.json({ users });
      } catch (err) {
        next(err);
      }
    },

    async createUser(req, res, next) {
      try {
        const data = createUserSchema.parse(req.body);
        const user = await authService.createUser({
          ...data,
          actorUser: req.user,
          ipAddress: req.ip,
        });
        res.status(201).json({ user });
      } catch (err) {
        next(err);
      }
    },

    async updateUser(req, res, next) {
      try {
        const id = parsePositiveId(req.params.id);
        const data = updateUserSchema.parse(req.body);
        const user = await authService.updateUser({
          id,
          ...data,
          actorUser: req.user,
          ipAddress: req.ip,
        });
        res.json({ user });
      } catch (err) {
        next(err);
      }
    },

    async listCounters(req, res, next) {
      try {
        const counters = await repository.listCounters();
        res.json({ counters });
      } catch (err) {
        next(err);
      }
    },

    async createCounter(req, res, next) {
      try {
        const data = createCounterSchema.parse(req.body);
        const counter = await repository.createCounter(data);
        await repository.createAuditLog({
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'COUNTER_CREATED',
          entityType: 'counter',
          entityId: counter.id,
          details: counter,
          ipAddress: req.ip,
        });
        res.status(201).json({ counter });
      } catch (err) {
        next(err);
      }
    },

    async updateCounter(req, res, next) {
      try {
        const id = parsePositiveId(req.params.id);
        const data = updateCounterSchema.parse(req.body);
        const counter = await repository.updateCounter(id, data);
        await repository.createAuditLog({
          actorUserId: req.user.id,
          actorRole: req.user.role,
          action: 'COUNTER_UPDATED',
          entityType: 'counter',
          entityId: counter.id,
          details: data,
          ipAddress: req.ip,
        });
        res.json({ counter });
      } catch (err) {
        next(err);
      }
    },

    async getReports(req, res, next) {
      try {
        const { period = 'daily', date, month, type } = req.query;
        const report = await reportService.generateReport({ period, date, month, type });
        res.json(report);
      } catch (err) {
        next(err);
      }
    },

    async getAuditLogs(req, res, next) {
      try {
        const limit = Math.min(500, Math.max(1, Number(req.query.limit || 100)));
        const { period, date, month } = req.query;
        const logs = await reportService.getSystemAuditLogs({ limit, period, date, month });
        res.json({ logs });
      } catch (err) {
        next(err);
      }
    },

    async closeEndOfDay(req, res, next) {
      try {
        const result = await ticketService.closeEndOfDayQueue({
          userId: req.user.id,
          actorRole: req.user.role,
          ipAddress: req.ip,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    },

    async simulate(req, res, next) {
      try {
        const totalTickets = Math.min(2000, Math.max(10, Number(req.body?.totalTickets || 200)));
        const result = reportService.simulateScenario({ totalTickets });
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  };
}

module.exports = { createAdminController };
