import 'process';

function bool(v: string | undefined, def = false): boolean {
  if (v === undefined) return def;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
}

function str(v: string | undefined, def = ''): string {
  return v === undefined || v === '' ? def : v;
}

export const config = {
  env: str(process.env.NODE_ENV, 'development'),
  port: Number(process.env.API_PORT || process.env.PORT || 8787),

  // Security
  jwtSecret: str(process.env.JWT_SECRET, 'insecure-dev-secret-change-me'),
  jwtExpiresIn: str(process.env.JWT_EXPIRES_IN, '30d'),

  // Cookies
  cookieName: str(process.env.COOKIE_NAME, 'checkersgame_session'),
  cookieSecure: bool(process.env.COOKIE_SECURE, false),
  trustProxy: bool(process.env.TRUST_PROXY, false),
  publicBaseUrl: str(process.env.PUBLIC_BASE_URL, ''),

  // Access control
  allowOpenRegistration: bool(process.env.ALLOW_OPEN_REGISTRATION, false),

  // Persistence
  dbPath: str(process.env.DB_PATH, './data/checkersgame.sqlite'),
  logLevel: str(process.env.LOG_LEVEL, 'info'),
};

export type AppConfig = typeof config;
