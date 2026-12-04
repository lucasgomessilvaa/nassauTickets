try {
  // Carrega .env quando dotenv estiver instalado (ambiente padrão Node/Express)
  require('dotenv').config();
} catch {
  // Segue com variáveis de ambiente já definidas quando executado sem node_modules
}

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : 'nassau_tickets_dev_secret_change_in_prod');

if (nodeEnv === 'production' && (!jwtSecret || jwtSecret.length < 32)) {
  throw new Error('[env] Em produção, defina JWT_SECRET com pelo menos 32 caracteres no ambiente.');
}

const config = {
  port: Number(process.env.PORT || 3001),
  nodeEnv,
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'nassau_tickets',
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL
      ? process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true'
      : ['localhost', '127.0.0.1'].includes(process.env.DB_HOST || 'localhost'),
  },
  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '10h',
  },
  schedule: {
    timezone: process.env.APP_TIMEZONE || 'America/Recife',
    startHour: Number(process.env.OPERATING_HOUR_START ?? 7),
    endHour: Number(process.env.OPERATING_HOUR_END ?? 17),
    enforceOperatingHours: process.env.ENFORCE_OPERATING_HOURS !== 'false',
  },
};

module.exports = config;
