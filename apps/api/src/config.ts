import 'dotenv/config';

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v == null || v === '') throw new Error(`Missing environment variable ${name}`);
  return v;
}

const isProd = process.env.NODE_ENV === 'production';

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL', 'postgres://empire:empire@localhost:5432/empire'),
  jwtSecret: required('JWT_SECRET', isProd ? undefined : 'dev-only-secret-change-me'),
  accessTokenTtl: '15m',
  refreshTokenDays: 30,
  googleClientIds: (process.env.GOOGLE_CLIENT_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  /** console = print codes to the log (development only); twilio = real SMS; disabled = phone login switched off. */
  smsProvider: (process.env.SMS_PROVIDER ?? (isProd ? 'disabled' : 'console')) as 'console' | 'twilio' | 'disabled',
  twilio: {
    sid: process.env.TWILIO_ACCOUNT_SID ?? '',
    token: process.env.TWILIO_AUTH_TOKEN ?? '',
    from: process.env.TWILIO_FROM ?? '',
  },
  // Render sets RENDER_EXTERNAL_URL automatically, so PUBLIC_URL is optional there.
  publicUrl: process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:4000',
  uploadDir: process.env.UPLOAD_DIR ?? './uploads',
  runJobs: (process.env.RUN_JOBS ?? 'true') === 'true',
  dbPoolMax: Number(process.env.DB_POOL_MAX ?? 10),
  /** Browser origins allowed to call the API (admin dashboard). Mobile apps send no Origin and are unaffected. */
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
};

/** Refuse to start in production with unsafe or missing settings, rather than failing later at runtime. */
export function assertProductionConfig() {
  if (!isProd) return;
  const problems: string[] = [];
  if (config.smsProvider === 'console') problems.push('SMS_PROVIDER=console would log login codes; use twilio or disabled');
  if (config.smsProvider === 'twilio' && !(config.twilio.sid && config.twilio.token && config.twilio.from)) problems.push('SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM');
  if (config.jwtSecret.length < 32 || /change-me|dev-only/i.test(config.jwtSecret)) problems.push('JWT_SECRET must be a random value of at least 32 characters');
  if ((process.env.KYC_ENCRYPTION_KEY ?? '').length < 32) problems.push('KYC_ENCRYPTION_KEY is required (32 random bytes as hex/base64, or a random string of 32+ characters)');
  if (!/^https:\/\//.test(config.publicUrl)) problems.push('PUBLIC_URL must be the https address of this API');
  if (problems.length) throw new Error('Unsafe production configuration:\n - ' + problems.join('\n - '));
}
