/** Role dashboards (FR-09 patient, FR-10 doctor, FR-11 pharmacist, FR-12 admin). */
import { api } from '../core/api.js';
import {
  html, mount, $$, badge, card, statCard, table, emptyState, fmtDate, fmtDateTime, fullName, drName, statusLabel, toast, t,
  barList, applyBars, todayISO,
} from '../core/ui.js';
import { completeRefillModal, refillModal } from './forms.js';

const patientCell = (r) => html`<div class="fw-medium">${fullName(r.patient_first_name, r.patient_last_name)}</div>
  <div class="small text-body-secondary">${r.patient_number}</div>`;

/** Welcome banner: greeting, today's date and the role's quick actions ([href, icon, labelKey]). */
const header = (title, subtitle, actions = []) => html`<section class="dash-hero mb-4">
  <div class="dash-hero-text">
    <div class="dash-hero-date"><i class="bi bi-calendar3" aria-hidden="true"></i> ${fmtDate(todayISO())}</div>
    <h1 class="dash-hero-title">${title}</h1>
    <p class="dash-hero-sub">${subtitle}</p>
  </div>
  ${actions.length ? html`<nav class="dash-hero-actions" aria-label="${t('dash.quick')}">${actions.map(([href, icon, key]) => html`
    <a class="btn btn-hero" href="${href}"><i class="bi bi-${icon}" aria-hidden="true"></i><span>${t(key)}</span></a>`)}</nav>` : ''}
</section>`;

const viewAll = (href, key = 'ui.viewAll') => html`<a href="${href}" class="small">${t(key)}</a>`;
const actionLabel = (action) => { const k = `action.${action}`; const v = t(k); return v === k ? statusLabel(action) : v; };

// ------------------------------------------------------------------ patient
function responseButtons(r) {
  if (r.status !== 'sent' || r.patient_response) return badge(r.display_status);
  if (r.reminder_type === 'medication') {
    return html`<div class="btn-group btn-group-sm" role="group" aria-label="${t('dash.confirmDose')}">
      <button class="btn btn-success" data-respond="${r.id}" data-value="taken"><i class="bi bi-check2" aria-hidden="true"></i> ${t('dash.taken')}</button>
      <button class="btn btn-outline-danger" data-respond="${r.id}" data-value="not_taken">${t('dash.notTaken')}</button></div>`;
  }
  return html`<button class="btn btn-sm btn-outline-primary" data-respond="${r.id}" data-value="acknowledged"><i class="bi bi-check2" aria-hidden="true"></i> ${t('dash.acknowledge')}</button>`;
}

function doseState(s) {
  if (s.patient_response === 'taken') return ['done', badge('taken')];
  if (s.patient_response === 'not_taken') return ['', badge('not_taken')];
  if (s.reminder_status === 'sent') return ['missed-check', badge('unconfirmed', t('dash.awaitingYou'))];
  if (s.reminder_status === 'expired') return ['', badge('expired', t('dash.reminderExpired'))];
  return ['', badge('upcoming', t('dash.upcoming'))];
}

async function patientDashboard(ctx, d) {
  const p = d.profile;
  const sub = [t('dash.patientSub', { no: p.patient_number })];
  if (p.doctor_first_name) sub.push(t('dash.patientDoctor', { doctor: drName(p.doctor_first_name, p.doctor_last_name) }));
  mount(ctx.el, html`
    ${header(t('dash.hello', { name: p.first_name }), sub.join(' · '), [['#/my-medications', 'capsule', 'nav.myMedications'], ['#/refills', 'arrow-repeat', 'nav.refills'], ['#/appointments', 'calendar-event', 'nav.appointments']])}
    <div class="row g-3 mb-4">
      <div class="col-6 col-xl-3">${statCard(t('dash.todayDoses'), d.todaySchedule.length, 'capsule', 'primary', '#/my-medications')}</div>
      <div class="col-6 col-xl-3">${statCard(t('dash.awaiting'), d.awaitingResponse.length, 'hourglass-split', 'warning')}</div>
      <div class="col-6 col-xl-3">${statCard(t('dash.upcomingAppts'), d.upcomingAppointments.length, 'calendar-event', 'info', '#/appointments')}</div>
      <div class="col-6 col-xl-3">${statCard(t('dash.unread'), d.unreadNotifications, 'bell', 'danger', '#/notifications')}</div>
    </div>

    ${d.awaitingResponse.length ? html`<div class="card border-warning mb-4">
      <div class="card-header bg-warning-subtle"><h2 class="h6 mb-0"><i class="bi bi-hourglass-split me-2" aria-hidden="true"></i>${t('dash.pleaseConfirm')}</h2></div>
      <ul class="list-group list-group-flush">${d.awaitingResponse.map((r) => html`
        <li class="list-group-item d-flex flex-wrap gap-2 justify-content-between align-items-center">
          <div class="min-w-0"><div class="fw-medium">${r.title}</div><div class="small text-body-secondary">${fmtDateTime(r.scheduled_for)}</div></div>
          ${responseButtons(r)}</li>`)}</ul></div>` : ''}

    <div class="row g-3">
      <div class="col-lg-7">${card(t('dash.todaySchedule'), d.todaySchedule.length ? html`
        <ul class="list-group list-group-flush">${d.todaySchedule.map((s) => {
          const [cls, state] = doseState(s);
          return html`<li class="list-group-item dose-row ${cls} d-flex justify-content-between align-items-center gap-2">
            <div class="d-flex align-items-center gap-3 min-w-0"><span class="fs-5 fw-semibold time-chip">${s.dose_time}</span>
              <div class="min-w-0"><div class="fw-medium">${s.medication_name} ${s.medication_strength || ''}</div>
              <div class="small text-body-secondary">${s.dosage}${s.instructions ? ` · ${s.instructions}` : ''}</div></div></div>
            <div class="text-end">${state}</div></li>`;
        })}</ul>` : emptyState(t('dash.noMedsToday'), 'capsule'), { icon: 'capsule' })}</div>

      <div class="col-lg-5 d-flex flex-column gap-3">
        ${card(t('dash.upcomingAppts'), d.upcomingAppointments.length ? html`<ul class="list-unstyled mb-0">${d.upcomingAppointments.map((a) => html`
          <li class="mb-3"><div class="fw-medium"><i class="bi bi-calendar-event me-1 text-primary" aria-hidden="true"></i>${fmtDateTime(a.appointment_datetime)}</div>
          <div class="small text-body-secondary">${a.reason} · ${drName(a.doctor_first_name, a.doctor_last_name)}</div></li>`)}</ul>`
          : emptyState(t('dash.noAppts'), 'calendar'), { icon: 'calendar-event' })}
        ${card(t('dash.refills'), d.upcomingRefills.length ? html`<ul class="list-unstyled mb-0">${d.upcomingRefills.map((r) => html`
          <li class="mb-3 d-flex justify-content-between align-items-start gap-2"><div><div class="fw-medium">${r.medication_name} ${r.medication_strength || ''}</div>
          <div class="small text-body-secondary">${t('dash.dueOn', { date: fmtDate(r.expected_refill_date) })}</div></div>
          ${r.is_overdue ? badge('overdue') : badge('upcoming')}</li>`)}</ul>`
          : emptyState(t('dash.noRefills'), 'arrow-repeat'), { icon: 'arrow-repeat' })}
      </div>

      <div class="col-lg-6">${card(t('dash.upcomingReminders'), d.upcomingReminders.length ? table([
        { label: t('f.when'), class: 'text-nowrap', render: (r) => fmtDateTime(r.scheduled_for) },
        { label: t('f.reminder'), render: (r) => r.title },
      ], d.upcomingReminders) : emptyState(t('dash.noReminders')), { icon: 'alarm' })}</div>

      <div class="col-lg-6">${card(t('dash.recentHistory'), table([
        { label: t('f.when'), class: 'text-nowrap', render: (r) => fmtDateTime(r.scheduled_for) },
        { label: t('f.type'), render: (r) => badge(r.reminder_type) },
        { label: t('f.status'), render: (r) => badge(r.display_status) },
      ], d.reminderHistory, { empty: t('dash.noRemindersYet') }), { icon: 'clock-history', action: viewAll('#/reminders') })}</div>
    </div>`);

  bindResponses(ctx, () => render(ctx));
}

/** Wire "Taken / Not taken / Acknowledge" buttons inside ctx.el. */
export function bindResponses(ctx, after) {
  $$('[data-respond]', ctx.el).forEach((btn) => btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      const res = await api.post(`/reminders/${btn.dataset.respond}/respond`, { response: btn.dataset.value });
      toast(res.message);
      ctx.refreshBell();
      after();
    } catch (err) {
      btn.disabled = false;
      toast(err.message, 'error');
    }
  }));
}

export { responseButtons };

// ------------------------------------------------------------------ doctor
function doctorDashboard(ctx, d) {
  mount(ctx.el, html`
    ${header(t('dash.welcomeDr', { name: ctx.user.last_name }), t('dash.doctorSub'), [['#/patients', 'person-vcard', 'nav.myPatients'], ['#/prescriptions', 'prescription2', 'nav.prescriptions'], ['#/appointments', 'calendar-event', 'nav.appointments']])}
    <div class="row g-3 mb-4">
      <div class="col-sm-4">${statCard(t('dash.assignedPatients'), d.stats.assignedPatients, 'people', 'primary', '#/patients')}</div>
      <div class="col-sm-4">${statCard(t('dash.activeRx'), d.stats.activePrescriptions, 'prescription2', 'success', '#/prescriptions')}</div>
      <div class="col-sm-4">${statCard(t('dash.upcomingAppts'), d.stats.upcomingAppointments, 'calendar-event', 'info', '#/appointments')}</div>
    </div>
    <div class="row g-3">
      <div class="col-xl-7">${card(t('dash.upcomingAppts'), table([
        { label: t('f.dateTime'), class: 'text-nowrap', render: (a) => fmtDateTime(a.appointment_datetime) },
        { label: t('f.patient'), render: patientCell },
        { label: t('f.reason'), render: (a) => a.reason },
      ], d.upcomingAppointments, { empty: t('dash.noAppts') }), { icon: 'calendar-event', action: viewAll('#/appointments') })}</div>
      <div class="col-xl-5">${card(t('dash.recentPatients'), d.recentPatients.length ? html`<div class="list-group list-group-flush">
        ${d.recentPatients.map((p) => html`<a class="list-group-item list-group-item-action" href="#/patients/${p.id}">
          <div class="fw-medium">${fullName(p.first_name, p.last_name)}</div><div class="small text-body-secondary">${p.patient_number} · ${t('dash.updatedOn', { date: fmtDate(p.updated_at) })}</div></a>`)}</div>`
        : emptyState(t('dash.noPatients'), 'people'), { icon: 'person-vcard' })}</div>
      <div class="col-xl-7">${card(t('dash.todaySchedules'), table([
        { label: t('f.time'), render: (s) => html`<span class="time-chip fw-semibold">${s.dose_time}</span>` },
        { label: t('f.patient'), render: patientCell },
        { label: t('f.medication'), render: (s) => html`${s.medication_name} ${s.medication_strength || ''}<div class="small text-body-secondary">${s.dosage}</div>` },
        { label: t('dash.patientReport'), render: (s) => (s.patient_response ? badge(s.patient_response) : html`<span class="text-body-secondary small">${s.reminder_status ? statusLabel(s.reminder_status) : t('dash.upcoming')}</span>`) },
      ], d.todaySchedule, { empty: t('dash.noDosesToday') }), { icon: 'capsule' })}</div>
      <div class="col-xl-5">${card(t('dash.recentReminderRecords'), table([
        { label: t('f.patient'), render: patientCell },
        { label: t('f.reminder'), render: (r) => html`${badge(r.reminder_type)}<div class="small text-body-secondary">${fmtDateTime(r.scheduled_for)}</div>` },
        { label: t('f.status'), render: (r) => badge(r.display_status) },
      ], d.recentReminders, { empty: t('dash.noRemindersYet') }), { icon: 'alarm' })}</div>
    </div>
    <p class="small text-body-secondary mt-3 mb-0"><i class="bi bi-info-circle" aria-hidden="true"></i> ${t('dash.notConfirmedNote')}</p>`);
}

// ------------------------------------------------------------------ pharmacist
function pharmacistDashboard(ctx, d) {
  const s = d.stats;
  const refillTable = (rows, empty, withAction) => table([
    { label: t('f.due'), render: (r) => fmtDate(r.expected_refill_date) },
    { label: t('f.patient'), render: patientCell },
    { label: t('f.medication'), render: (r) => html`${r.medication_name} ${r.medication_strength || ''}${r.medication_available ? '' : html` <span class="badge badge-dot text-bg-danger">${t('status.outOfStock')}</span>`}` },
    ...(withAction ? [{ label: '', class: 'text-end', render: (r) => html`<button class="btn btn-sm btn-success" data-complete="${r.id}"><i class="bi bi-check2-circle" aria-hidden="true"></i> ${t('dash.dispensed')}</button>` }] : []),
  ], rows, { empty });

  mount(ctx.el, html`
    ${header(t('dash.welcome', { name: ctx.user.first_name }), t('dash.pharmacistSub'), [['#/refills', 'arrow-repeat', 'nav.refills'], ['#/prescriptions', 'prescription2', 'nav.prescriptions'], ['#/medications', 'capsule', 'nav.medications']])}
    <div class="row g-3 mb-4">
      <div class="col-6 col-xl">${statCard(t('dash.availableMeds'), `${s.availableMedications}/${s.medications}`, 'capsule', 'primary', '#/medications')}</div>
      <div class="col-6 col-xl">${statCard(t('dash.needingReview'), s.prescriptionsNeedingReview, 'clipboard-check', 'info')}</div>
      <div class="col-6 col-xl">${statCard(t('dash.upcomingRefills'), s.upcomingRefills, 'arrow-repeat', 'warning', '#/refills?view=upcoming')}</div>
      <div class="col-6 col-xl">${statCard(t('dash.overdueRefills'), s.overdueRefills, 'exclamation-octagon', 'danger', '#/refills?view=overdue')}</div>
      <div class="col-6 col-xl">${statCard(t('dash.completedRefills'), s.completedRefills, 'check2-circle', 'success', '#/refills?view=completed')}</div>
    </div>
    <div class="row g-3">
      <div class="col-xl-6">${card(t('dash.upcomingRefills'), refillTable(d.upcomingRefills, t('dash.noUpcomingRefills'), true), { icon: 'arrow-repeat', action: viewAll('#/refills', 'dash.manageRefills') })}</div>
      <div class="col-xl-6">${card(t('dash.overduePending'), refillTable(d.overdueRefills, t('dash.nothingOverdue'), true), { icon: 'exclamation-octagon' })}</div>
      <div class="col-xl-6">${card(t('dash.rxReview'), table([
        { label: t('f.patient'), render: patientCell },
        { label: t('f.medication'), render: (p) => html`${p.medication_name} ${p.medication_strength || ''}<div class="small text-body-secondary">${p.dosage} · ${p.frequency}</div>` },
        { label: '', class: 'text-end', render: (p) => html`<button class="btn btn-sm btn-outline-primary" data-setup="${p.id}">${t('dash.setRefill')}</button>` },
      ], d.prescriptionsNeedingReview, { empty: t('dash.allHaveRefills') }), { icon: 'clipboard-check' })}</div>
      <div class="col-xl-6">${card(t('dash.recentlyCompleted'), table([
        { label: t('f.completedAt'), render: (r) => fmtDateTime(r.completed_at) },
        { label: t('f.patient'), render: patientCell },
        { label: t('f.medication'), render: (r) => r.medication_name },
      ], d.recentlyCompleted, { empty: t('dash.noCompleted') }), { icon: 'check2-circle' })}</div>
    </div>`);

  const all = [...d.upcomingRefills, ...d.overdueRefills];
  $$('[data-complete]', ctx.el).forEach((b) => b.addEventListener('click', () => {
    completeRefillModal(all.find((r) => r.id === +b.dataset.complete), () => render(ctx));
  }));
  $$('[data-setup]', ctx.el).forEach((b) => b.addEventListener('click', () => {
    refillModal({ prescriptionId: +b.dataset.setup, onSaved: () => render(ctx) });
  }));
}

// ------------------------------------------------------------------ admin
async function adminDashboard(ctx, d) {
  const s = d.stats;
  const statusRows = Object.entries(d.remindersByStatus).map(([status, total]) => ({ status, total }));
  mount(ctx.el, html`
    ${header(t('dash.adminTitle'), t('dash.adminSub'), [['#/users', 'people', 'nav.users'], ['#/patients', 'person-vcard', 'nav.patients'], ['#/settings', 'gear', 'nav.settings']])}
    ${d.emailConfigured ? '' : html`<div class="alert alert-info d-flex gap-2 align-items-start py-2"><i class="bi bi-envelope-exclamation mt-1" aria-hidden="true"></i>
      <div>${t('dash.emailOff')} <a href="#/settings" class="alert-link">${t('nav.settings')}</a></div></div>`}
    <div class="row g-3 mb-4">
      <div class="col-6 col-lg-3">${statCard(t('dash.users'), s.totalUsers, 'people', 'primary', '#/users')}</div>
      <div class="col-6 col-lg-3">${statCard(t('dash.patients'), s.patients, 'person-vcard', 'success', '#/patients')}</div>
      <div class="col-6 col-lg-3">${statCard(t('dash.doctors'), s.doctors, 'heart-pulse', 'info', '#/users?role=doctor')}</div>
      <div class="col-6 col-lg-3">${statCard(t('dash.pharmacists'), s.pharmacists, 'capsule', 'warning', '#/users?role=pharmacist')}</div>
      <div class="col-6 col-lg-3">${statCard(t('dash.activeRx'), s.activePrescriptions, 'prescription2', 'success')}</div>
      <div class="col-6 col-lg-3">${statCard(t('dash.upcomingAppts'), s.upcomingAppointments, 'calendar-event', 'info', '#/appointments')}</div>
      <div class="col-6 col-lg-3">${statCard(t('dash.reminders30'), s.remindersLast30Days, 'alarm', 'primary', '#/reminders')}</div>
      <div class="col-6 col-lg-3">${statCard(t('dash.failedNotifs'), s.failedNotifications, 'exclamation-triangle', 'danger', '#/notifications?status=failed')}</div>
    </div>
    <div class="row g-3">
      <div class="col-lg-4">${card(t('dash.remindersByStatus'), barList(statusRows.map((r) => ({ label: badge(r.status), value: r.total, title: `${statusLabel(r.status)}: ${r.total}` })), { empty: t('dash.noRemindersYet') }), { icon: 'alarm' })}</div>
      <div class="col-lg-4">${card(t('dash.notifAttempts'), table([
        { label: t('f.channel'), render: (r) => badge(r.channel) }, { label: t('f.status'), render: (r) => badge(r.status) },
        { label: t('f.count'), class: 'text-end', render: (r) => r.total },
      ], d.notificationsByChannel, { empty: t('dash.noNotifs') }), { icon: 'send' })}</div>
      <div class="col-lg-4">${card(t('dash.activity7'), barList(d.activitySummary.map((r) => ({ label: actionLabel(r.action), value: r.total, title: `${actionLabel(r.action)}: ${r.total}` })), { empty: t('dash.noActivity') }), { icon: 'bar-chart' })}</div>
      <div class="col-12">${card(t('dash.recentActivity'), table([
        { label: t('f.time'), class: 'text-nowrap', render: (l) => fmtDateTime(l.created_at) },
        { label: t('f.user'), render: (l) => (l.username ? html`${l.username} ${badge(l.role)}` : html`<span class="text-body-secondary">${t('ui.system')}</span>`) },
        { label: t('f.action'), render: (l) => actionLabel(l.action) },
        { label: t('f.details'), render: (l) => html`<span class="small">${l.details || ''}</span>` },
      ], d.recentActivity), { icon: 'journal-text', action: viewAll('#/activity') })}</div>
    </div>`);
  applyBars(ctx.el);
}

async function render(ctx) {
  const { data } = await api.get('/dashboard');
  const builders = { patient: patientDashboard, doctor: doctorDashboard, pharmacist: pharmacistDashboard, admin: adminDashboard };
  await builders[ctx.user.role](ctx, data);
}

export default render;
