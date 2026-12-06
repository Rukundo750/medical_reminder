/**
 * HTML + plain-text email bodies in the recipient's language.
 * Table layout with inline styles because most email clients ignore <style>.
 * Every dynamic value is HTML-escaped.
 */
const { tpl, normalize } = require('../i18n');
const { humanize } = require('../utils/datetime');
const { CLINIC } = require('./messages');

const COLORS = { brand: '#0f766e', ink: '#1f2937', muted: '#6b7280', line: '#e5e7eb', bg: '#f3f4f6', panel: '#f8fafc' };
const REDACTED = '********';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * @param {object} o
 * @param {string} o.lang
 * @param {string} o.heading
 * @param {string} o.name             recipient first name
 * @param {string[]} o.paragraphs
 * @param {{label:string,value:string,secret?:boolean}[]} [o.details]
 * @param {string} [o.siteUrl]        adds an "Open GoodLife Clinics" button when set
 * @param {string} [o.note]           small print above the footer
 * @returns {{html:string,text:string,textRedacted:string}}
 */
function layout({ lang, heading, name, paragraphs, details = [], siteUrl, note }) {
  const l = normalize(lang);
  const greeting = tpl(l, 'email.greeting', { name });
  const footer = tpl(l, 'email.footer', { clinic: CLINIC });
  const button = siteUrl ? tpl(l, 'email.open') : '';

  const detailRows = details.map((d) => `
            <tr>
              <td style="padding:8px 12px;color:${COLORS.muted};font-size:13px;width:40%;border-bottom:1px solid ${COLORS.line}">${esc(d.label)}</td>
              <td style="padding:8px 12px;color:${COLORS.ink};font-size:14px;font-weight:600;border-bottom:1px solid ${COLORS.line};font-family:${d.secret ? 'Consolas,Menlo,monospace' : 'inherit'}">${esc(d.value)}</td>
            </tr>`).join('');

  const html = `<!DOCTYPE html>
<html lang="${l}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(heading)}</title></head>
<body style="margin:0;padding:0;background:${COLORS.bg};font-family:Segoe UI,Helvetica,Arial,sans-serif;color:${COLORS.ink}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bg};padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${COLORS.line};border-radius:8px">
        <tr><td style="padding:18px 24px;border-bottom:3px solid ${COLORS.brand}">
          <span style="font-size:17px;font-weight:700;color:${COLORS.brand}">${CLINIC}</span>
          <span style="font-size:13px;color:${COLORS.muted}">&nbsp;|&nbsp;Smart Medical Reminder</span>
        </td></tr>
        <tr><td style="padding:24px">
          <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:${COLORS.ink}">${esc(heading)}</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.6">${esc(greeting)}</p>
          ${paragraphs.map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6">${esc(p)}</p>`).join('\n          ')}
          ${details.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;background:${COLORS.panel};border:1px solid ${COLORS.line};border-radius:6px">${detailRows}
          </table>` : ''}
          ${siteUrl ? `<p style="margin:20px 0 4px"><a href="${esc(siteUrl)}" style="display:inline-block;background:${COLORS.brand};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:6px">${esc(button)}</a></p>` : ''}
          ${note ? `<p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:${COLORS.muted}">${esc(note)}</p>` : ''}
        </td></tr>
        <tr><td style="padding:14px 24px;border-top:1px solid ${COLORS.line};font-size:12px;line-height:1.5;color:${COLORS.muted}">${esc(footer)}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const textFor = (redact) => [
    heading, '', greeting, '',
    ...paragraphs.flatMap((p) => [p, '']),
    ...details.map((d) => `${d.label}: ${redact && d.secret ? REDACTED : d.value}`),
    ...(details.length ? [''] : []),
    ...(siteUrl ? [`${button}: ${siteUrl}`, ''] : []),
    ...(note ? [note, ''] : []),
    `-- ${footer}`,
  ].join('\n');

  return { html, text: textFor(false), textRedacted: textFor(true) };
}

/** Medication / appointment / refill reminder sent by the scheduler. */
function reminder({ lang, firstName, title, message, siteUrl }) {
  const body = layout({
    lang, heading: title, name: firstName, paragraphs: [message], siteUrl,
    note: tpl(lang, 'email.reminderNote'),
  });
  return { subject: title, ...body };
}

/** Sent once when an account is created (by staff or by self-registration). */
function welcome({ lang, firstName, role, username, tempPassword, selfRegistered, siteUrl }) {
  const l = normalize(lang);
  const paragraphs = [
    selfRegistered
      ? tpl(l, 'emailWelcome.introSelf')
      : tpl(l, 'emailWelcome.introStaff', { role: tpl(l, `role.${role}`) }),
    tpl(l, role === 'patient' ? 'emailWelcome.patientFeatures' : 'emailWelcome.staffFeatures'),
  ];
  const details = [{ label: tpl(l, 'emailWelcome.username'), value: username }];
  if (tempPassword) {
    details.push({ label: tpl(l, 'emailWelcome.tempPassword'), value: tempPassword, secret: true });
    paragraphs.push(tpl(l, 'emailWelcome.changeNote'));
  }
  return {
    subject: tpl(l, 'emailWelcome.subject'),
    ...layout({ lang: l, heading: tpl(l, 'emailWelcome.heading'), name: firstName, paragraphs, details, siteUrl }),
  };
}

/** Sent once, the very first time a user signs in. */
function firstLogin({ lang, firstName, when, siteUrl }) {
  const l = normalize(lang);
  return {
    subject: tpl(l, 'emailFirstLogin.subject'),
    ...layout({
      lang: l,
      heading: tpl(l, 'emailFirstLogin.heading'),
      name: firstName,
      paragraphs: [tpl(l, 'emailFirstLogin.body', { when: humanize(when, l) }), tpl(l, 'emailFirstLogin.next')],
      siteUrl,
      note: tpl(l, 'emailFirstLogin.security'),
    }),
  };
}

/** Administrator's delivery check. */
function test({ lang, firstName, siteUrl }) {
  const l = normalize(lang);
  return {
    subject: tpl(l, 'emailTest.subject'),
    ...layout({ lang: l, heading: tpl(l, 'emailTest.subject'), name: firstName, paragraphs: [tpl(l, 'emailTest.body')], siteUrl }),
  };
}

module.exports = { layout, reminder, welcome, firstLogin, test, esc, REDACTED };
