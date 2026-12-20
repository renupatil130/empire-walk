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
  smsProvider: (process.env.SMS_PROVIDER ?? 'console') as 'console' | 'twilio',
  twilio: {
    sid: process.env.TWILIO_ACCOUNT_SID ?? '',
    token: process.env.TWILIO_AUTH_TOKEN ?? '',
    from: process.env.TWILIO_FROM ?? '',
  },
  publicUrl: process.env.PUBLIC_URL ?? 'http://localhost:4000',
  uploadDir: process.env.UPLOAD_DIR ?? './uploads',
  runJobs: (process.env.RUN_JOBS ?? 'true') === 'true',
};

if (isProd && config.smsProvider === 'console') {
  // Never log OTP codes in production.
  throw new Error('SMS_PROVIDER=console is not allowed in production');
}
