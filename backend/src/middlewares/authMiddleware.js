const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { AppError } = require('../utils/errors');

function createAuthMiddleware(repository) {
  async function requireAuth(req, res, next) {
    try {
      const header = req.headers.authorization || '';
      if (!header.startsWith('Bearer ')) {
        throw new AppError(401, 'UNAUTHORIZED', 'Token de autenticação não informado.');
      }

      const token = header.slice(7).trim();
      let payload;
      try {
        payload = jwt.verify(token, config.jwt.secret);
      } catch {
        throw new AppError(401, 'INVALID_TOKEN', 'Sessão expirada ou token inválido.');
      }

      const user = await repository.findUserById(payload.sub);
      if (!user || !user.active) {
        throw new AppError(401, 'USER_INACTIVE', 'Usuário inativo ou não encontrado.');
      }

      req.user = {
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  }

  function requireManager(req, res, next) {
    if (!req.user || req.user.role !== 'MANAGER') {
      return next(
        new AppError(403, 'FORBIDDEN', 'Acesso restrito ao perfil de gestor.')
      );
    }
    return next();
  }

  return { requireAuth, requireManager };
}

module.exports = { createAuthMiddleware };
