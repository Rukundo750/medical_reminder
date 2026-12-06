/** Reminder history (FR-05, FR-13). Patients can confirm delivered reminders here. */
import { api } from '../core/api.js';
import {
  html, badge, fmtDateTime, fullName, statusLabel, t,
} from '../core/ui.js';
import { listPage, selectFilter, dateFilters } from './list.js';
import { responseButtons, bindResponses } from './dashboard.js';

const opts = (list) => list.map((s) => [s, statusLabel(s)]);

export default async function reminders(ctx) {
  const isPatient = ctx.user.role === 'patient';
  await listPage(ctx, {
    title: isPatient ? t('rem.titlePatient') : t('rem.titleStaff'),
    subtitle: t('rem.sub'),
    filters: html`${selectFilter('type', t('f.type'), opts(['medication', 'appointment', 'refill']))}
      ${selectFilter('status', t('f.delivery'), opts(['pending', 'sent', 'failed', 'cancelled', 'expired']))}
      ${selectFilter('response', t('f.patientResponse'), [...opts(['taken', 'not_taken', 'acknowledged']), ['none', t('rem.noResponse')]])}
      ${dateFilters()}`,
    load: (p) => api.get('/reminders', p),
    empty: t('rem.empty'),
    columns: [
      { label: t('f.scheduled'), render: (r) => html`<span class="text-nowrap">${fmtDateTime(r.scheduled_for)}</span>` },
      ...(isPatient ? [] : [{ label: t('f.patient'), render: (r) => html`<a href="#/patients/${r.patient_id}">${fullName(r.patient_first_name, r.patient_last_name)}</a><div class="small text-body-secondary">${r.patient_number}</div>` }]),
      { label: t('f.type'), render: (r) => badge(r.reminder_type) },
      { label: t('f.reminder'), render: (r) => html`<div class="fw-medium">${r.title}</div><div class="small text-body-secondary">${r.message}</div>` },
      { label: t('f.delivery'), render: (r) => html`${badge(r.status)}${r.sent_at ? html`<div class="small text-body-secondary">${fmtDateTime(r.sent_at)}</div>` : ''}` },
      {
        label: t('f.response'),
        render: (r) => {
          if (isPatient) return responseButtons(r);
          if (r.patient_response) return html`${badge(r.patient_response)}<div class="small text-body-secondary">${fmtDateTime(r.responded_at)}</div>`;
          return r.display_status === 'unconfirmed' ? badge('unconfirmed') : html`<span class="text-body-secondary">${t('ui.none')}</span>`;
        },
      },
    ],
    csv: {
      filename: 'reminder-history.csv',
      columns: [
        { label: t('f.scheduled'), value: (r) => r.scheduled_for }, { label: t('f.patientNo'), value: (r) => r.patient_number },
        { label: t('f.type'), value: (r) => statusLabel(r.reminder_type) }, { label: t('f.reminder'), value: (r) => r.title },
        { label: t('f.delivery'), value: (r) => statusLabel(r.status) }, { label: t('status.sent'), value: (r) => r.sent_at },
        { label: t('f.patientResponse'), value: (r) => (r.patient_response ? statusLabel(r.patient_response) : '') }, { label: t('f.date'), value: (r) => r.responded_at },
      ],
    },
    onRendered: (rows, el, reload) => { if (isPatient) bindResponses({ ...ctx, el }, reload); },
  });
}
