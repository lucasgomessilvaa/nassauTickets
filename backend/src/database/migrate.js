const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const config = require('../config/env');

async function migrate() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    allowPublicKeyRetrieval: config.db.allowPublicKeyRetrieval,
    multipleStatements: true,
  });

  try {
    await connection.query(sql);
    console.log('[migrate] Banco de dados e tabelas verificados/criados com sucesso.');
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  migrate().catch((err) => {
    console.error('[migrate] Erro ao executar migração:', err.message);
    process.exit(1);
  });
}

module.exports = { migrate };
