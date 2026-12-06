/** Patient: prescribed medications and today's dose schedule (SRS 2.4). */
import { api } from '../core/api.js';
import {
  html, mount, badge, card, table, fmtDate, drName, emptyState, t,
} from '../core/ui.js';

export default async function myMedications(ctx) {
  const [rx, today] = await Promise.all([
    api.get('/prescriptions', { limit: 100 }),
    api.get('/prescriptions/today'),
  ]);
  const active = rx.data.filter((p) => p.status === 'active' || p.status === 'on_hold');
  const past = rx.data.filter((p) => !active.includes(p));

  const rxCard = (p) => html`<div class="col-md-6 col-xl-4"><div class="card h-100"><div class="card-body">
    <div class="d-flex justify-content-between align-items-start mb-2">
      <h2 class="h6 mb-0">${p.medication_name} ${p.medication_strength || ''}</h2>${badge(p.status)}</div>
    <div class="mb-2"><span class="fw-medium">${p.dosage}</span> · ${p.frequency}</div>
    <div class="mb-2">${p.dose_times.map((tm) => html`<span class="badge text-bg-light border me-1 time-chip"><i class="bi bi-clock" aria-hidden="true"></i> ${tm}</span>`)}</div>
    ${p.instructions ? html`<p class="small mb-2"><i class="bi bi-info-circle text-primary" aria-hidden="true"></i> ${p.instructions}</p>` : ''}
    <div class="small text-body-secondary">${p.end_date ? t('mymed.fromTo', { from: fmtDate(p.start_date), to: fmtDate(p.end_date) }) : t('mymed.fromOngoing', { from: fmtDate(p.start_date) })}<br>
      ${t('mymed.prescribedBy', { doctor: drName(p.doctor_first_name, p.doctor_last_name) })}</div>
  </div></div></div>`;

  mount(ctx.el, html`
    <h1 class="page-title mb-1">${t('mymed.title')}</h1>
    <p class="text-body-secondary">${t('mymed.sub')}</p>
    <div class="row g-3 mb-4"><div class="col-12">${card(t('mymed.today'), table([
      { label: t('f.time'), render: (s) => html`<span class="fw-semibold time-chip">${s.dose_time}</span>` },
      { label: t('f.medication'), render: (s) => html`${s.medication_name} ${s.medication_strength || ''}<div class="small text-body-secondary">${s.dosage}${s.instructions ? ` · ${s.instructions}` : ''}</div>` },
      { label: t('mymed.yourReport'), render: (s) => (s.patient_response ? badge(s.patient_response) : html`<span class="small text-body-secondary">${s.reminder_status === 'sent' ? t('mymed.sentConfirm') : t('dash.upcoming')}</span>`) },
    ], today.data, { empty: t('dash.noDosesToday') }), { icon: 'calendar-day' })}</div></div>
    <h2 class="h5">${t('mymed.current')}</h2>
    <div class="row g-3 mb-4">${active.length ? active.map(rxCard) : html`<div class="col-12">${emptyState(t('mymed.none'), 'capsule')}</div>`}</div>
    ${past.length ? html`<h2 class="h5">${t('mymed.past')}</h2><div class="row g-3">${past.map(rxCard)}</div>` : ''}`);
}
