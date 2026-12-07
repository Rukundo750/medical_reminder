/** Administrator: system settings, email delivery check and manual scheduler run (SRS 2.1, 9). */
import { api } from '../core/api.js';
import {
  html, mount, $, card, toast, showErrors, clearErrors, busy, fmtDateTime, t,
} from '../core/ui.js';

const REMINDER_FIELDS = {
  appointment_reminder_hours: { label: 'set.apptHours', help: 'set.apptHoursHelp', type: 'text' },
  refill_reminder_days: { label: 'set.refillDays', help: 'set.refillDaysHelp', type: 'text' },
  refill_reminder_time: { label: 'set.refillTime', help: 'set.refillTimeHelp', type: 'time' },
  reminder_grace_minutes: { label: 'set.grace', help: 'set.graceHelp', type: 'number' },
  unconfirmed_after_minutes: { label: 'set.unconfirmed', help: 'set.unconfirmedHelp', type: 'number' },
  sms_enabled: { label: 'set.sms', type: 'switch' },
  email_enabled: { label: 'set.email', type: 'switch' },
};
const SITE_FIELDS = {
  public_site_url: { label: 'set.siteUrl', help: 'set.siteUrlHelp', type: 'url', optional: true },
  self_registration_enabled: { label: 'set.selfReg', type: 'switch' },
};
const PROVIDER = { smtp: 'set.providerSmtp', 'brevo-api': 'set.providerApi', none: 'set.providerNone' };

function fieldsHtml(fields, values) {
  return Object.entries(fields).map(([key, f]) => {
    const v = values[key]?.setting_value ?? '';
    if (f.type === 'switch') {
      return html`<div class="form-check form-switch mb-3"><input class="form-check-input" type="checkbox" role="switch" id="${key}" name="${key}" ${v === '1' ? 'checked' : ''}>
        <label class="form-check-label" for="${key}">${t(f.label)}</label></div>`;
    }
    return html`<div class="mb-3"><label class="form-label" for="${key}">${t(f.label)}</label>
      <input class="form-control" type="${f.type}" id="${key}" name="${key}" value="${v}" ${f.optional ? '' : 'required'} placeholder="${f.type === 'url' ? 'https://' : ''}">
      ${f.help ? html`<div class="form-text">${t(f.help)}</div>` : ''}</div>`;
  });
}

function bindSettingsForm(form, fields) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const body = {};
    for (const [key, f] of Object.entries(fields)) {
      body[key] = f.type === 'switch' ? (form.elements[key].checked ? '1' : '0') : form.elements[key].value.trim();
    }
    try {
      await busy($('button[type=submit]', form), async () => {
        const res = await api.put('/admin/settings', body);
        toast(res.message);
      });
    } catch (err) { showErrors(form, err); }
  });
}

function emailCardBody(s, adminEmail) {
  return html`<dl class="row small mb-3">
      <dt class="col-5">${t('set.emailStatus')}</dt>
      <dd class="col-7">${s.configured
        ? html`<span class="badge text-bg-success">${t('set.emailReady')}</span>`
        : html`<span class="badge text-bg-warning">${t('set.emailNotReady')}</span>`}</dd>
      <dt class="col-5">${t('set.emailProvider')}</dt><dd class="col-7">${t(PROVIDER[s.provider] || 'set.providerNone')}</dd>
      <dt class="col-5">${t('set.emailSender')}</dt><dd class="col-7 text-break">${s.fromName} &lt;${s.fromAddress || t('ui.none')}&gt;</dd>
    </dl>
    ${s.problem ? html`<div class="alert alert-warning small py-2">${s.problem}</div>` : ''}
    <div id="email-verify-result"></div>
    <button class="btn btn-outline-secondary btn-sm mb-3" id="email-verify" type="button"><i class="bi bi-plug me-1" aria-hidden="true"></i>${t('set.emailVerify')}</button>
    <form id="email-test-form" novalidate>
      <label class="form-label" for="email-test-to">${t('set.emailTestTo')}</label>
      <div class="input-group">
        <input type="email" class="form-control" id="email-test-to" name="to" maxlength="150" value="${adminEmail || ''}" required>
        <button class="btn btn-primary" type="submit" ${s.configured ? '' : 'disabled'}><i class="bi bi-send me-1" aria-hidden="true"></i>${t('set.emailTestSend')}</button>
      </div>
    </form>
    <p class="form-text mb-0 mt-2">${t('set.emailHelp')}</p>`;
}

export default async function settings(ctx) {
  const [{ data }, { data: email }] = await Promise.all([
    api.get('/admin/settings'),
    api.get('/admin/email/status'),
  ]);
  const values = Object.fromEntries(data.map((s) => [s.setting_key, s]));
  const lastUpdated = data.map((s) => s.updated_at).filter(Boolean).sort().pop();

  mount(ctx.el, html`
    <h1 class="page-title mb-1">${t('set.title')}</h1>
    <p class="text-body-secondary">${t('set.sub')}</p>
    <div class="row g-3">
      <div class="col-lg-7 d-flex flex-column gap-3">
        ${card(t('set.reminders'), html`<form id="settings-form" novalidate>
          ${fieldsHtml(REMINDER_FIELDS, values)}
          <button class="btn btn-primary" type="submit"><i class="bi bi-save me-1" aria-hidden="true"></i>${t('set.saveSettings')}</button>
          ${lastUpdated ? html`<div class="small text-body-secondary mt-2">${t('ui.updated', { date: fmtDateTime(lastUpdated) })}</div>` : ''}
        </form>`, { icon: 'sliders' })}
        ${card(t('set.website'), html`<form id="site-form" novalidate>
          ${fieldsHtml(SITE_FIELDS, values)}
          <button class="btn btn-primary" type="submit"><i class="bi bi-save me-1" aria-hidden="true"></i>${t('ui.save')}</button>
        </form>`, { icon: 'globe2' })}
      </div>
      <div class="col-lg-5 d-flex flex-column gap-3">
        ${card(t('set.emailCard'), html`<div id="email-card">${emailCardBody(email, ctx.user.email)}</div>`, { icon: 'envelope' })}
        ${card(t('set.scheduler'), html`
          <p class="small">${t('set.schedulerText')}</p>
          <button class="btn btn-outline-primary" id="run-scheduler"><i class="bi bi-play-circle me-1" aria-hidden="true"></i>${t('set.runNow')}</button>
          <pre class="small bg-body-tertiary border rounded p-2 mt-3 mb-0 d-none" id="run-result"></pre>`, { icon: 'cpu' })}
      </div>
    </div>`);

  bindSettingsForm($('#settings-form', ctx.el), REMINDER_FIELDS);
  bindSettingsForm($('#site-form', ctx.el), SITE_FIELDS);

  $('#email-verify', ctx.el).addEventListener('click', async (e) => {
    const out = $('#email-verify-result', ctx.el);
    try {
      await busy(e.currentTarget, async () => {
        const res = await api.get('/admin/email/status', { verify: '1' });
        const v = res.data.verification || {};
        out.className = `alert small py-2 ${v.ok ? 'alert-success' : 'alert-danger'}`;
        out.textContent = v.ok ? t('set.emailVerifyOk') : t('set.emailVerifyFail', { error: v.error || '' });
      });
    } catch (err) { toast(err.message, 'error'); }
  });

  const testForm = $('#email-test-form', ctx.el);
  testForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(testForm);
    const to = testForm.elements.to.value.trim();
    try {
      await busy($('button[type=submit]', testForm), async () => {
        await api.post('/admin/email/test', { to });
        toast(t('set.emailTestSent', { to }));
      });
    } catch (err) {
      if (err.errors?.length) showErrors(testForm, err);
      else toast(err.detail ? `${err.message} ${err.detail}` : err.message, 'error');
    }
  });

  $('#run-scheduler', ctx.el).addEventListener('click', async (e) => {
    const out = $('#run-result', ctx.el);
    try {
      await busy(e.currentTarget, async () => {
        const res = await api.post('/admin/scheduler/run');
        const d = res.data;
        out.textContent = d.skipped ? t('set.runBusy') : t('set.runResult', {
          at: fmtDateTime(d.ranAt),
          med: d.generated.medication,
          appt: d.generated.appointment,
          refill: d.generated.refill,
          sent: d.dispatched.sent,
          cancelled: d.dispatched.cancelled,
          expired: d.dispatched.expired,
          failed: d.dispatched.failed,
        });
        out.classList.remove('d-none');
        toast(res.message);
      });
    } catch (err) { toast(err.message, 'error'); }
  });
}
