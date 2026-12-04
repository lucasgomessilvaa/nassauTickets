const bcrypt = require('bcryptjs');
const { getPool, closePool } = require('../config/database');
const { migrate } = require('./migrate');

async function seed() {
  await migrate();
  const pool = getPool();

  const managerPassword = process.env.SEED_MANAGER_PASSWORD || '';
  const attendantPassword = process.env.SEED_ATTENDANT_PASSWORD || '';

  const users = [
    {
      name: 'Gestor do Laboratório',
      username: 'gestor',
      password: managerPassword,
      envVar: 'SEED_MANAGER_PASSWORD',
      role: 'MANAGER',
    },
    {
      name: 'Atendente 01',
      username: 'atendente1',
      password: attendantPassword,
      envVar: 'SEED_ATTENDANT_PASSWORD',
      role: 'ATTENDANT',
    },
    {
      name: 'Atendente 02',
      username: 'atendente2',
      password: attendantPassword,
      envVar: 'SEED_ATTENDANT_PASSWORD',
      role: 'ATTENDANT',
    },
  ];

  for (const user of users) {
    const [existing] = await pool.query('SELECT id FROM users WHERE username = ?', [user.username]);
    if (existing.length === 0) {
      if (!user.password || user.password.length < 8) {
        throw new Error(
          `[seed] Variável ${user.envVar} não definida ou menor que 8 caracteres para criar "${user.username}". Defina ${user.envVar} no terminal ou .env antes de executar db:seed.`
        );
      }
      const hash = await bcrypt.hash(user.password, 10);
      await pool.query(
        'INSERT INTO users (name, username, password_hash, role, active) VALUES (?, ?, ?, ?, 1)',
        [user.name, user.username, hash, user.role]
      );
      console.log(`[seed] Usuário criado: ${user.username} (${user.role})`);
    }
  }

  const counters = [
    { number: 1, name: 'Guichê 1' },
    { number: 2, name: 'Guichê 2' },
    { number: 3, name: 'Guichê 3' },
    { number: 4, name: 'Guichê 4' },
  ];

  for (const counter of counters) {
    await pool.query(
      'INSERT IGNORE INTO counters (number, name, active) VALUES (?, ?, 1)',
      [counter.number, counter.name]
    );
  }

  await pool.query('INSERT IGNORE INTO queue_state (id, last_slot_type, last_ticket_type) VALUES (1, NULL, NULL)');
  console.log('[seed] Dados iniciais garantidos com sucesso.');
}

if (require.main === module) {
  seed()
    .then(() => closePool())
    .catch(async (err) => {
      console.error('[seed] Erro ao popular banco:', err.message);
      await closePool();
      process.exit(1);
    });
}

module.exports = { seed };
