import { setServers } from 'node:dns'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'

if (existsSync('.env')) {
  process.loadEnvFile('.env')
}

// Some routers advertise an IPv6 link-local DNS server that Node cannot use for the SRV lookup behind mongodb+srv:// URIs.
const dnsServers = (process.env.DNS_SERVERS ?? '').split(',').map((server) => server.trim()).filter(Boolean)
if (dnsServers.length) setServers(dnsServers)

const list = (fallback: string) => z.string().default(fallback).transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean))
const flag = z.enum(['true', 'false']).transform((value) => value === 'true')
const optionalEncryptionKey = z.preprocess(
  (value) => typeof value === 'string' && !value.trim() ? undefined : value,
  z.string().regex(/^[a-f\d]{64}$/i, 'TEAM_PAYOUT_ENCRYPTION_KEY must be 64 hexadecimal characters').optional(),
)

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().default('0.0.0.0'),
  MONGODB_URI: z.string({ error: 'Missing required environment variable: MONGODB_URI' }).regex(/^mongodb(\+srv)?:\/\//, 'MONGODB_URI must start with mongodb:// or mongodb+srv://'),
  MONGODB_DB_NAME: z.string().min(1).default('dhanvia'),
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(500).default(20),
  CORS_ORIGIN: list('http://localhost:5173'),
  TRUST_PROXY: z.string().default('1'),
  APP_TIMEZONE: z.string().default('Asia/Kolkata'),
  SESSION_TTL_DAYS: z.coerce.number().min(1).max(90).default(7),
  COOKIE_SECURE: flag.optional(),
  REMINDER_INTERVAL_MINUTES: z.coerce.number().min(1).max(1440).default(5),
  RUN_JOBS: flag.default(true),
  SERVE_FRONTEND: flag.optional(),
  FRONTEND_DIST: z.string().default('../frontend/dist'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional(),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(15_000),
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be at least 16 characters').optional(),
  KEEP_ALIVE: flag.default(true),
  KEEP_ALIVE_URL: z.url({ protocol: /^https?$/, error: 'KEEP_ALIVE_URL must be an http(s) URL' }).optional(),
  KEEP_ALIVE_INTERVAL_SECONDS: z.coerce.number().int().min(10).max(3600).default(30),
  BREVO_SMTP_HOST: z.string().trim().min(1).default('smtp-relay.brevo.com'),
  BREVO_SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  BREVO_SMTP_LOGIN: z.string().trim().min(1).optional(),
  BREVO_SMTP_KEY: z.string().trim().min(1).optional(),
  BREVO_SENDER_EMAIL: z.email().optional(),
  FIREBASE_PROJECT_ID: z.string().trim().min(1).default('pranavone-d3ec9'),
  FIREBASE_CLIENT_EMAIL: z.email().optional(),
  FIREBASE_PRIVATE_KEY: z.string().trim().min(1).optional(),
  TEAM_PAYOUT_ENCRYPTION_KEY: optionalEncryptionKey,
  /** Set automatically by Render to the service's public URL. */
  RENDER_EXTERNAL_URL: z.url().optional(),
})

const environment = {
  ...process.env,
  BREVO_SMTP_HOST: process.env.BREVO_SMTP_HOST ?? process.env.SMTP_SERVER,
  BREVO_SMTP_PORT: process.env.BREVO_SMTP_PORT ?? process.env.SMTP_PORT ?? process.env.Port,
  BREVO_SMTP_LOGIN: process.env.BREVO_SMTP_LOGIN ?? process.env.SMTP_LOGIN ?? process.env.Login,
  BREVO_SMTP_KEY: process.env.BREVO_SMTP_KEY ?? process.env.SMTP_KEY,
  TEAM_PAYOUT_ENCRYPTION_KEY: process.env.TEAM_PAYOUT_ENCRYPTION_KEY,
}

const parsed = schema.safeParse(environment)
if (!parsed.success) {
  const problems = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n')
  throw new Error(`Invalid environment configuration:\n${problems}`)
}

const values = parsed.data
const isProduction = values.NODE_ENV === 'production'
/** Set by Vercel at build and run time; the frontend is served by its own service there. */
const onVercel = Boolean(process.env.VERCEL)

try {
  new Intl.DateTimeFormat('en-IN', { timeZone: values.APP_TIMEZONE })
} catch {
  throw new Error(`Invalid environment configuration:\n  - APP_TIMEZONE: "${values.APP_TIMEZONE}" is not a valid IANA timezone`)
}

function parseTrustProxy(value: string): boolean | number | string {
  if (value === 'true') return true
  if (value === 'false') return false
  return /^\d+$/.test(value) ? Number(value) : value
}

export const env = {
  nodeEnv: values.NODE_ENV,
  isProduction,
  port: values.PORT,
  host: values.HOST,
  mongoUri: values.MONGODB_URI,
  mongoDbName: values.MONGODB_DB_NAME,
  mongoMaxPoolSize: values.MONGODB_MAX_POOL_SIZE,
  corsOrigins: values.CORS_ORIGIN,
  trustProxy: parseTrustProxy(values.TRUST_PROXY),
  timezone: values.APP_TIMEZONE,
  sessionTtlDays: values.SESSION_TTL_DAYS,
  cookieSecure: values.COOKIE_SECURE ?? isProduction,
  reminderIntervalMinutes: values.REMINDER_INTERVAL_MINUTES,
  runJobs: values.RUN_JOBS,
  serveFrontend: values.SERVE_FRONTEND ?? (isProduction && !onVercel),
  frontendDist: resolve(values.FRONTEND_DIST),
  logLevel: values.LOG_LEVEL ?? (isProduction ? 'info' : 'debug'),
  shutdownTimeoutMs: values.SHUTDOWN_TIMEOUT_MS,
  cronSecret: values.CRON_SECRET,
  keepAliveUrl: values.KEEP_ALIVE
    ? values.KEEP_ALIVE_URL ?? (values.RENDER_EXTERNAL_URL ? new URL('/api/health', values.RENDER_EXTERNAL_URL).href : undefined)
    : undefined,
  keepAliveIntervalSeconds: values.KEEP_ALIVE_INTERVAL_SECONDS,
  brevoSmtpHost: values.BREVO_SMTP_HOST,
  brevoSmtpPort: values.BREVO_SMTP_PORT,
  brevoSmtpLogin: values.BREVO_SMTP_LOGIN,
  brevoSmtpKey: values.BREVO_SMTP_KEY,
  brevoSenderEmail: values.BREVO_SENDER_EMAIL,
  firebaseProjectId: values.FIREBASE_PROJECT_ID,
  firebaseClientEmail: values.FIREBASE_CLIENT_EMAIL,
  firebasePrivateKey: values.FIREBASE_PRIVATE_KEY,
  teamPayoutEncryptionKey: values.TEAM_PAYOUT_ENCRYPTION_KEY,
}

if (isProduction && !env.cookieSecure) {
  console.warn('[config] COOKIE_SECURE=false in production: admin session cookies will be sent over plain HTTP. Only do this behind a trusted HTTPS proxy on a private network.')
}
