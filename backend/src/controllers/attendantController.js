const { z } = require('zod');
const { AppError } = require('../utils/errors');

const callNextSchema = z.object({
  counterId: z.coerce.number().int().positive(),
});

function parsePositiveId(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'INVALID_ID', 'Identificador numérico inválido.');
  }
  return id;
}

function createAttendantController({ ticketService }) {
  return {
    async getWorkspace(req, res, next) {
      try {
        const data = await ticketService.getAttendantWorkspace(req.user.id);
        res.json(data);
      } catch (err) {
        next(err);
      }
    },

    async callNext(req, res, next) {
      try {
        const { counterId } = callNextSchema.parse(req.body);
        const ticket = await ticketService.callNextTicket({
          attendantId: req.user.id,
          counterId,
          actorRole: req.user.role,
          ipAddress: req.ip,
        });
        if (!ticket) {
          return res.status(200).json({ ticket: null, message: 'Não há senhas aguardando na fila.' });
        }
        return res.status(200).json({ ticket });
      } catch (err) {
        return next(err);
      }
    },

    async recall(req, res, next) {
      try {
        const ticketId = parsePositiveId(req.params.id);
        const ticket = await ticketService.recallTicket({
          ticketId,
          attendantId: req.user.id,
          actorRole: req.user.role,
          ipAddress: req.ip,
        });
        res.json({ ticket, isLastCall: true });
      } catch (err) {
        next(err);
      }
    },

    async startService(req, res, next) {
      try {
        const ticketId = parsePositiveId(req.params.id);
        const ticket = await ticketService.startService({
          ticketId,
          attendantId: req.user.id,
          actorRole: req.user.role,
          ipAddress: req.ip,
        });
        res.json({ ticket });
      } catch (err) {
        next(err);
      }
    },

    async finishService(req, res, next) {
      try {
        const ticketId = parsePositiveId(req.params.id);
        const ticket = await ticketService.finishService({
          ticketId,
          attendantId: req.user.id,
          actorRole: req.user.role,
          ipAddress: req.ip,
        });
        res.json({ ticket });
      } catch (err) {
        next(err);
      }
    },

    async markNoShow(req, res, next) {
      try {
        const ticketId = parsePositiveId(req.params.id);
        const ticket = await ticketService.markNoShow({
          ticketId,
          attendantId: req.user.id,
          actorRole: req.user.role,
          ipAddress: req.ip,
        });
        res.json({ ticket });
      } catch (err) {
        next(err);
      }
    },
  };
}

module.exports = { createAttendantController };
