import dotenv from 'dotenv';

dotenv.config();

const parseBoolean = (val: string | undefined, fallback = false): boolean => {
  if (val === undefined) return fallback;
  return val.toLowerCase() === 'true';
};

const rawClientUrls = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const DEV_JWT_SECRET = 'caresync-dev-secret-change-in-production';
const isProduction = process.env.NODE_ENV === 'production';
const rawJwtSecret = process.env.JWT_SECRET?.trim() || '';

if (isProduction && (!rawJwtSecret || rawJwtSecret === DEV_JWT_SECRET)) {
  throw new Error(
    '[ENV] FATAL: JWT_SECRET must be set to a strong non-default secret in production.',
  );
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  port: Number(process.env.PORT) || 5000,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/caresync',
  jwtSecret: rawJwtSecret || DEV_JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrl: rawClientUrls[0] || 'http://localhost:3000',
  serverUrl: (process.env.SERVER_URL || 'http://localhost:5000').replace(
    /\/+$/,
    '',
  ),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  sslcommerz: {
    storeId:
      process.env.SSL_COMMERZ_STORE_ID ||
      process.env.SSLCOMMERZ_STORE_ID ||
      '',
    storePass:
      process.env.SSL_COMMERZ_STORE_PASSWORD ||
      process.env.SSL_COMMERZ_STORE_PASS ||
      process.env.SSLCOMMERZ_STORE_PASS ||
      process.env.SSLCOMMERZ_STORE_PASSWD ||
      '',
    isLive: parseBoolean(
      process.env.SSL_COMMERZ_IS_LIVE ?? process.env.SSLCOMMERZ_IS_LIVE,
      false,
    ),
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  },
  admin: {
    email: (process.env.ADMIN_EMAIL || 'admin@caresync.com').toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'Admin@1234',
  },
  imgbbApiKey: process.env.IMGBB_API_KEY || '',
};

export const allowedOrigins = [
  'http://localhost:3000',
  'https://caresync-health.vercel.app',
  'https://caresync-frontend-rho.vercel.app',
  'https://caresync-frontend-rakibhasanshuvo712-hub.vercel.app',
  ...rawClientUrls,
].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i);
