const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { AppError } = require('../utils/errors');

class AuthService {
  constructor({ repository }) {
    this.repo = repository;
  }

  async login({ username, password, ipAddress = null }) {
    const user = await this.repo.findUserByUsername(username);
    if (!user || !user.active) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Usuário ou senha inválidos.');
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      await this.repo.createAuditLog({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'LOGIN_FAILED',
        entityType: 'user',
        entityId: user.id,
        details: { username },
        ipAddress,
      });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Usuário ou senha inválidos.');
    }

    const token = jwt.sign(
      {
        sub: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
      },
      config.jwt.secret,
      { expiresIn: config.jwt.expiresIn }
    );

    await this.repo.createAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'LOGIN_SUCCESS',
      entityType: 'user',
      entityId: user.id,
      details: { username: user.username },
      ipAddress,
    });

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
      },
    };
  }

  async createUser({ name, username, password, role = 'ATTENDANT', actorUser, ipAddress = null }) {
    if (!password || password.length < 8) {
      throw new AppError(400, 'WEAK_PASSWORD', 'A senha inicial deve possuir no mínimo 8 caracteres.');
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const created = await this.repo.createUser({ name, username, passwordHash, role });

    await this.repo.createAuditLog({
      actorUserId: actorUser?.id || null,
      actorRole: actorUser?.role || 'MANAGER',
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: created.id,
      details: { username: created.username, role: created.role },
      ipAddress,
    });

    return created;
  }

  async updateUser({ id, name, active, role, password, actorUser, ipAddress = null }) {
    if (actorUser && actorUser.id === id) {
      if (active === false) {
        throw new AppError(
          409,
          'CANNOT_DEACTIVATE_SELF',
          'O gestor ativo não pode desativar o próprio usuário.'
        );
      }
      if (role !== undefined && role !== 'MANAGER') {
        throw new AppError(
          409,
          'CANNOT_DEMOTE_SELF',
          'O gestor ativo não pode rebaixar o próprio perfil.'
        );
      }
    }

    let passwordHash;
    if (password !== undefined) {
      if (password.length < 8) {
        throw new AppError(400, 'WEAK_PASSWORD', 'A senha deve possuir no mínimo 8 caracteres.');
      }
      passwordHash = await bcrypt.hash(password, 10);
    }

    const updated = await this.repo.updateUser(id, { name, active, role, passwordHash });

    await this.repo.createAuditLog({
      actorUserId: actorUser?.id || null,
      actorRole: actorUser?.role || 'MANAGER',
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: updated.id,
      details: {
        active: updated.active,
        role: updated.role,
        passwordReset: Boolean(passwordHash),
      },
      ipAddress,
    });

    return updated;
  }
}

module.exports = { AuthService };
