/**
 * Email transport through Brevo (https://www.brevo.com).
 *
 *   BREVO_API_KEY (xkeysib-...)              -> Brevo transactional REST API
 *   SMTP_HOST + SMTP_USER + SMTP_PASSWORD    -> Brevo SMTP relay (xsmtpsib-... key)
 *   neither                                  -> nothing is sent; callers record "skipped"
 *
 * Credentials are read from environment variables only and are never logged
 * or returned to the browser.
 */
const nodemailer = require('nodemailer');
const env = require('../config/env');

const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_ACCOUNT_URL = 'https://api.brevo.com/v3/account';
const TIMEOUT_MS = 15000;

// Reserved / documentation domains (RFC 2606, RFC 6761) used by demo data: never emailed.
const RESERVED_DOMAIN = /(^|\.)(test|example|invalid|localhost|local)$|^example\.(com|net|org)$/i;

function provider() {
  return env.email.provider;
}

function isConfigured() {
  return provider() !== 'none' && Boolean(env.email.fromAddress);
}

/** Why email is not available (shown to administrators). */
function configurationProblem() {
  if (!env.email.fromAddress) return 'EMAIL_FROM_ADDRESS is not set.';
  if (provider() !== 'none') return null;
  if (env.smtp.password && !env.smtp.user) {
    return 'SMTP_USER is empty: add the Brevo SMTP login (Brevo > Settings > SMTP & API > SMTP), or set BREVO_API_KEY.';
  }
  return 'No email provider configured: set BREVO_API_KEY, or SMTP_HOST, SMTP_USER and SMTP_PASSWORD.';
}

function isDeliverableAddress(address) {
  const domain = String(address || '').split('@')[1] || '';
  return Boolean(domain) && !RESERVED_DOMAIN.test(domain);
}

let transporter = null;
function smtpTransport() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: { user: env.smtp.user, pass: env.smtp.password },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS * 2,
    });
  }
  return transporter;
}

/** Brevo error bodies look like {"code":"unauthorized","message":"Key not found"}. */
async function brevoError(res) {
  let detail = '';
  try {
    const body = await res.json();
    detail = [body.code, body.message].filter(Boolean).join(': ');
  } catch { /* not JSON */ }
  const err = new Error(`Brevo API ${res.status}${detail ? ` - ${detail}` : ''}`);
  err.retryable = res.status === 429 || res.status >= 500;
  return err;
}

async function sendViaApi(msg) {
  const res = await fetch(BREVO_SEND_URL, {
    method: 'POST',
    headers: { 'api-key': env.email.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: env.email.fromName, email: env.email.fromAddress },
      to: [{ email: msg.to, ...(msg.toName ? { name: msg.toName } : {}) }],
      ...(env.email.replyTo ? { replyTo: { email: env.email.replyTo } } : {}),
      subject: msg.subject,
      htmlContent: msg.html,
      textContent: msg.text,
      ...(msg.tag ? { tags: [msg.tag] } : {}),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw await brevoError(res);
  const body = await res.json().catch(() => ({}));
  return body.messageId || null;
}

async function sendViaSmtp(msg) {
  const info = await smtpTransport().sendMail({
    from: { name: env.email.fromName, address: env.email.fromAddress },
    to: msg.toName ? { name: msg.toName, address: msg.to } : msg.to,
    ...(env.email.replyTo ? { replyTo: env.email.replyTo } : {}),
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
    headers: msg.tag ? { 'X-Mailin-Tag': msg.tag } : undefined,
  });
  return info.messageId || null;
}

function isRetryable(err) {
  if (err.retryable !== undefined) return err.retryable;
  // Network problems / timeouts, but not authentication or rejected recipients.
  return ['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ESOCKET', 'ECONNECTION', 'EAI_AGAIN', 'TimeoutError', 'AbortError']
    .includes(err.code || err.name);
}

/**
 * Send one email.
 * @param {{to:string,toName?:string,subject:string,html:string,text:string,tag?:string}} msg
 * @returns {Promise<{status:'sent'|'skipped'|'failed', messageId?:string|null, error?:string}>}
 */
async function send(msg) {
  if (!msg.to) return { status: 'skipped', error: 'No email address on file.' };
  if (!isDeliverableAddress(msg.to)) {
    return { status: 'skipped', error: `Not sent: ${msg.to.split('@')[1]} is a reserved test domain.` };
  }
  if (!isConfigured()) return { status: 'skipped', error: `Email is not configured. ${configurationProblem()}` };

  const transport = provider() === 'brevo-api' ? sendViaApi : sendViaSmtp;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const messageId = await transport(msg);
      return { status: 'sent', messageId };
    } catch (err) {
      if (attempt < 2 && isRetryable(err)) continue;
      const error = String(err.message || err).replace(env.email.brevoApiKey || '\u0000', '***').slice(0, 500);
      console.error(`[email] delivery to ${msg.to} failed: ${error}`);
      return { status: 'failed', error };
    }
  }
}

/** Check the credentials without sending anything (admin "email status"). */
async function verify() {
  if (!isConfigured()) return { ok: false, error: configurationProblem() };
  try {
    if (provider() === 'brevo-api') {
      const res = await fetch(BREVO_ACCOUNT_URL, {
        headers: { 'api-key': env.email.brevoApiKey, accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw await brevoError(res);
    } else {
      await smtpTransport().verify();
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err).slice(0, 300) };
  }
}

function status() {
  return {
    provider: provider(),
    configured: isConfigured(),
    fromAddress: env.email.fromAddress,
    fromName: env.email.fromName,
    problem: isConfigured() ? null : configurationProblem(),
  };
}

module.exports = { send, verify, status, isConfigured, isDeliverableAddress };
