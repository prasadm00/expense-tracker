import 'dotenv/config';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

export const config = {
  isProd,
  isTest: env.NODE_ENV === 'test',
  port: Number(env.PORT) || 4000,
  mongoUri: env.MONGODB_URI,
  jwtSecret: env.JWT_SECRET || (isProd ? undefined : 'dev-only-secret-dev-only-secret-0000'),
  allowRegistration: env.ALLOW_REGISTRATION !== 'false',
  setupToken: env.SETUP_TOKEN || '', // required to create the first (owner) account in production
  sessionDays: 7,
};

export function assertConfig() {
  const problems = [];
  if (!config.jwtSecret || config.jwtSecret.length < 32) problems.push('JWT_SECRET must be set and at least 32 characters');
  if (!config.mongoUri) problems.push('MONGODB_URI must be set');
  if (problems.length) {
    throw new Error(`Invalid configuration:\n - ${problems.join('\n - ')}`);
  }
}
