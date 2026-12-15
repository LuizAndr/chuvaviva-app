import crypto from 'node:crypto';
import path from 'node:path';

const DEFAULT_ORIGINS = [
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173'
];

function parseOrigins(raw) {
  if (!raw || !raw.trim()) return DEFAULT_ORIGINS;
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

const isProduction = process.env.NODE_ENV === 'production';
const configuredSalt = process.env.IP_HASH_SALT?.trim();

if (isProduction && (!configuredSalt || configuredSalt.length < 32)) {
  throw new Error('IP_HASH_SALT deve ser definido via variável de ambiente com pelo menos 32 caracteres em produção.');
}

export const config = {
  isProduction,
  port: Number(process.env.PORT || 8787),
  host: process.env.HOST || '127.0.0.1',
  dbPath: process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'chuvaviva.db'),
  allowedOrigins: parseOrigins(process.env.ALLOWED_ORIGINS),
  ipHashSalt: configuredSalt || crypto.randomBytes(32).toString('hex'),
  enableInmetSync: process.env.ENABLE_INMET_SYNC !== 'false',
  trustProxy: process.env.TRUST_PROXY === 'true'
};
