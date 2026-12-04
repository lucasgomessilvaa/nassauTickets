const { z } = require('zod');

const issueTicketSchema = z.object({
  type: z.enum(['SP', 'SG', 'SE']),
});

function createPublicController({ ticketService, pingDbFn }) {
  return {
    async health(req, res) {
      let dbConnected = false;
      try {
        dbConnected = await pingDbFn();
      } catch {
        dbConnected = false;
      }

      const status = dbConnected ? 200 : 503;
      res.status(status).json({
        status: dbConnected ? 'ok' : 'degraded',
        database: dbConnected ? 'connected' : 'disconnected',
        operatingHours: ticketService.getOperatingStatus(),
        timestamp: new Date().toISOString(),
      });
    },

    async issueTicket(req, res, next) {
      try {
        const { type } = issueTicketSchema.parse(req.body);
        const result = await ticketService.issueTicket({
          type,
          ipAddress: req.ip,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    },

    async getPanel(req, res, next) {
      try {
        const panel = await ticketService.getPanelSnapshot();
        res.json(panel);
      } catch (err) {
        next(err);
      }
    },
  };
}

module.exports = { createPublicController };
