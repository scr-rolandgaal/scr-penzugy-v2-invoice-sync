import dotenv from 'dotenv';

dotenv.config();

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env: ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT || 8787),
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:5173',
  invoiceBucket: process.env.INVOICE_BUCKET || 'expense-invoices',
  manifestPrefix: process.env.MANIFEST_PREFIX || 'manifests',
  oauthStateTtlMs: Number(process.env.OAUTH_STATE_TTL_MS || 10 * 60 * 1000),
  queryChunkDays: Number(process.env.GMAIL_QUERY_CHUNK_DAYS || 31),
  dailySyncEnabled: String(process.env.DAILY_SYNC_ENABLED || 'true').toLowerCase() !== 'false',
  dailySyncHourUtc: Number(process.env.DAILY_SYNC_HOUR_UTC || 5),
  trustedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  supabaseUrl: required('SUPABASE_URL'),
  supabaseServiceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  googleClientId: required('GOOGLE_CLIENT_ID'),
  googleClientSecret: required('GOOGLE_CLIENT_SECRET'),
  googleRedirectUri: required('GOOGLE_REDIRECT_URI'),
  gmailScopes: [
    'openid',
    'email',
    'profile',
    'https://www.googleapis.com/auth/gmail.readonly',
  ],
  providerHints: (process.env.PROVIDER_HINTS || 'billingo,szamlazz,invoice,szamla')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean),
  providerSenders: (process.env.PROVIDER_SENDERS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean),
};
