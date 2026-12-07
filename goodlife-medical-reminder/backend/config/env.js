const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 5000,
  timezone: process.env.APP_TIMEZONE || 'Africa/Kigali',

  session: {
    secret: required('SESSION_SECRET'),
    maxAgeMs: (Number(process.env.SESSION_MAX_AGE_HOURS) || 8) * 60 * 60 * 1000,
  },

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'goodlife_medical_reminder',
    // Hosted MySQL (Aiven, TiDB Cloud, Railway...) usually requires TLS: set DB_SSL=true.
    // DB_SSL_CA: the provider's CA certificate (PEM text) when it is not a public CA.
    // DB_SSL_REJECT_UNAUTHORIZED=false: encrypt without verifying the certificate (last resort).
    ssl: process.env.DB_SSL === 'true'
      ? {
        rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
        ...(process.env.DB_SSL_CA ? { ca: process.env.DB_SSL_CA.replace(/\\n/g, '\n') } : {}),
      }
      : undefined,
  },

  scheduler: {
    enabled: process.env.SCHEDULER_ENABLED !== 'false',
    cron: process.env.SCHEDULER_CRON || '* * * * *',
  },

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
  },

  email: {
    // Brevo transactional REST API key (starts with "xkeysib-"). Takes priority over SMTP.
    brevoApiKey: process.env.BREVO_API_KEY || '',
    fromAddress: process.env.EMAIL_FROM_ADDRESS || parseFrom(process.env.EMAIL_FROM).address || '',
    fromName: process.env.EMAIL_FROM_NAME || parseFrom(process.env.EMAIL_FROM).name || 'GoodLife Clinics',
    replyTo: process.env.EMAIL_REPLY_TO || '',
  },

  // Public address of the deployed site (default for the admin "public_site_url" setting).
  publicSiteUrl: process.env.PUBLIC_SITE_URL || '',
};

/** Which email transport is usable: 'brevo-api', 'smtp' or 'none'. */
env.email.provider = (() => {
  if (env.email.brevoApiKey) return 'brevo-api';
  if (env.smtp.host && env.smtp.user && env.smtp.password) return 'smtp';
  return 'none';
})();

function parseFrom(value) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value || '');
  if (m) return { name: m[1].trim(), address: m[2].trim() };
  return { name: '', address: (value || '').trim() };
}

// Validate the time zone early so a typo fails loudly at startup.
try {
  new Intl.DateTimeFormat('en-US', { timeZone: env.timezone });
} catch {
  throw new Error(`APP_TIMEZONE "${env.timezone}" is not a valid IANA time zone`);
}

module.exports = env;
