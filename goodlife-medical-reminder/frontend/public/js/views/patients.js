/** Patient list, registration (admin) and patient record detail (FR-03). */
import { api } from '../core/api.js';
import {
  html, mount, $, $$, badge, card, table, fmtDate, fmtDateTime, fullName, drName, formModal, toast, compact,
  showSecret, todayISO, t,
} from '../core/ui.js';
import { LANGUAGES } from '../core/i18n.js';
import { listPage, searchInput } from './list.js';
import {
  prescriptionModal, prescriptionStatusModal, appointmentModal, cancelAppointmentModal, refillModal,
} from './forms.js';

async function doctorOptions(selected) {
  const { data } = await api.get('/doctors');
  return html`<option value="">${t('pat.notAssigned')}</option>${data.map((d) => html`<option value="${d.id}" ${d.id === selected ? 'selected' : ''}>
    ${drName(d.first_name, d.last_name)}${d.specialization ? ` · ${d.specialization}` : ''} (${t('pat.patientsCount', { n: d.patient_count })})</option>`)}`;
}

function patientForm(p, doctors, { creating }) {
  return html`<div class="row g-3">
    <div class="col-md-6"><label class="form-label" for="pf-fn">${t('f.firstName')} *</label><input class="form-control" id="pf-fn" name="first_name" required maxlength="80" value="${p.first_name || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="pf-ln">${t('f.lastName')} *</label><input class="form-control" id="pf-ln" name="last_name" required maxlength="80" value="${p.last_name || ''}"></div>
    ${creating ? html`<div class="col-md-6"><label class="form-label" for="pf-un">${t('f.username')} *</label>
      <input class="form-control" id="pf-un" name="username" required maxlength="50" autocomplete="off"><div class="form-text">${t('pat.usernameHelp')}</div></div>` : ''}
    <div class="col-md-6"><label class="form-label" for="pf-em">${t('f.email')} *</label><input type="email" class="form-control" id="pf-em" name="email" required maxlength="150" value="${p.email || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="pf-ph">${t('f.phoneSms')}</label><input class="form-control" id="pf-ph" name="phone" maxlength="20" value="${p.phone || ''}" placeholder="+250 7xx xxx xxx"></div>
    <div class="col-md-6"><label class="form-label" for="pf-lang">${t('f.language')}</label>
      <select class="form-select" id="pf-lang" name="language">${LANGUAGES.map((l) => html`<option value="${l.code}" ${l.code === (p.language || 'en') ? 'selected' : ''}>${l.name}</option>`)}</select>
      <div class="form-text">${t('users.languageHelp')}</div></div>
    <div class="col-md-3"><label class="form-label" for="pf-dob">${t('f.dob')}</label><input type="date" class="form-control" id="pf-dob" name="date_of_birth" max="${todayISO()}" value="${p.date_of_birth || ''}"></div>
    <div class="col-md-3"><label class="form-label" for="pf-g">${t('f.gender')}</label><select class="form-select" id="pf-g" name="gender">
      <option value="">${t('ui.none')}</option>${['female', 'male', 'other'].map((g) => html`<option value="${g}" ${p.gender === g ? 'selected' : ''}>${t(`gender.${g}`)}</option>`)}</select></div>
    <div class="col-12"><label class="form-label" for="pf-ad">${t('f.address')}</label><input class="form-control" id="pf-ad" name="address" maxlength="255" value="${p.address || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="pf-en">${t('f.emergencyName')}</label><input class="form-control" id="pf-en" name="emergency_contact_name" maxlength="120" value="${p.emergency_contact_name || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="pf-ep">${t('f.emergencyPhone')}</label><input class="form-control" id="pf-ep" name="emergency_contact_phone" maxlength="20" value="${p.emergency_contact_phone || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="pf-dr">${t('f.doctor')}</label><select class="form-select" id="pf-dr" name="assigned_doctor_id">${doctors}</select>
      <div class="form-text">${t('pat.assignedHelp')}</div></div>
    <div class="col-md-6"><span class="form-label d-block">${t('pat.channels')}</span>
      <div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="nsms" name="notify_sms" ${p.notify_sms === 0 ? '' : 'checked'}>
        <label class="form-check-label" for="nsms">${t('pat.smsSim')}</label></div>
      <div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="nemail" name="notify_email" ${p.notify_email === 0 ? '' : 'checked'}>
        <label class="form-check-label" for="nemail">${t('status.email')}</label></div>
      <div class="form-text">${t('pat.inAppAlways')}</div></div>
  </div>`;
}

async function registerPatient(onDone) {
  formModal({
    title: t('pat.register'),
    size: 'modal-lg',
    submitLabel: t('pat.register'),
    body: patientForm({}, await doctorOptions(), { creating: true }),
    onSubmit: async (data) => {
      const res = await api.post('/patients', compact(data));
      onDone(res.data);
      showSecret(t('pat.registeredTitle'), t('pat.registeredIntro', { no: res.data.patient_number, username: res.data.username }),
        t('status.tempPassword'), res.temporaryPassword);
    },
  });
}

async function listView(ctx) {
  const isAdmin = ctx.user.role === 'admin';
  await listPage(ctx, {
    title: isAdmin ? t('pat.title') : t('pat.titleDoctor'),
    subtitle: isAdmin ? t('pat.subAdmin') : t('pat.subDoctor'),
    actions: isAdmin ? html`<button class="btn btn-primary" id="new-patient"><i class="bi bi-person-plus me-1" aria-hidden="true"></i>${t('pat.register')}</button>` : '',
    filters: searchInput(t('pat.searchPh')),
    load: (p) => api.get('/patients', p),
    empty: isAdmin ? t('pat.empty') : t('pat.emptyDoctor'),
    columns: [
      { label: t('f.patient'), render: (p) => html`<a href="#/patients/${p.id}" class="fw-semibold">${fullName(p.first_name, p.last_name)}</a><div class="small text-body-secondary">${p.patient_number}</div>` },
      { label: t('f.contact'), render: (p) => html`<div class="small">${p.phone || t('ui.none')}</div><div class="small text-body-secondary text-break">${p.email}</div>` },
      { label: t('f.dob'), class: 'd-none d-md-table-cell', render: (p) => html`<span class="small">${p.date_of_birth ? fmtDate(p.date_of_birth) : t('ui.none')}</span>` },
      { label: t('f.doctor'), render: (p) => (p.doctor_last_name ? drName(p.doctor_first_name, p.doctor_last_name) : html`<span class="text-body-secondary">${t('pat.notAssigned')}</span>`) },
      { label: t('f.account'), render: (p) => badge(p.is_active ? 'active' : 'inactive') },
      { label: '', class: 'text-end', render: (p) => html`<a class="btn btn-sm btn-light" href="#/patients/${p.id}">${t('ui.open')}</a>` },
    ],
    csv: {
      filename: 'patients.csv',
      columns: [
        { label: t('f.patientNo'), value: (p) => p.patient_number }, { label: t('f.name'), value: (p) => fullName(p.first_name, p.last_name) },
        { label: t('f.email'), value: (p) => p.email }, { label: t('f.phone'), value: (p) => p.phone }, { label: t('f.dob'), value: (p) => p.date_of_birth },
        { label: t('f.doctor'), value: (p) => fullName(p.doctor_first_name, p.doctor_last_name) },
      ],
    },
  });
  const btn = $('#new-patient', ctx.el);
  if (btn) btn.addEventListener('click', () => registerPatient((p) => { window.location.hash = `#/patients/${p.id}`; }));
}

// ---------------------------------------------------------------- detail
const period = (r) => html`<span class="small">${fmtDate(r.start_date)}<br>${r.end_date ? t('ui.toDate', { date: fmtDate(r.end_date) }) : t('ui.ongoing')}</span>`;

async function detailView(ctx, id) {
  const { data: p } = await api.get(`/patients/${id}`);
  const isDoctor = ctx.user.role === 'doctor' && p.assigned_doctor_id === ctx.user.doctorId;
  const isAdmin = ctx.user.role === 'admin';
  const reload = () => detailView(ctx, id);
  const reminders = await api.get('/reminders', { patient_id: id, limit: 15 });
  const channels = [t('pat.inApp'), p.notify_sms ? t('pat.smsSimShort') : null, p.notify_email ? t('status.email') : null].filter(Boolean).join(', ');

  mount(ctx.el, html`
    <nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="#/patients">${isAdmin ? t('pat.title') : t('pat.titleDoctor')}</a></li>
      <li class="breadcrumb-item active" aria-current="page">${p.patient_number}</li></ol></nav>
    <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
      <div><h1 class="page-title mb-1">${fullName(p.first_name, p.last_name)}</h1>
        <div class="text-body-secondary">${p.patient_number} · ${badge(p.is_active ? 'active' : 'inactive')}</div></div>
      <div class="d-flex flex-wrap gap-2">
        ${isAdmin ? html`<button class="btn btn-light" id="edit-patient"><i class="bi bi-pencil me-1" aria-hidden="true"></i>${t('pat.editDetails')}</button>` : ''}
        ${isDoctor ? html`<button class="btn btn-primary" id="new-rx"><i class="bi bi-prescription2 me-1" aria-hidden="true"></i>${t('rx.newTitle')}</button>` : ''}
        ${isDoctor || isAdmin ? html`<button class="btn btn-outline-primary" id="new-appt"><i class="bi bi-calendar-plus me-1" aria-hidden="true"></i>${t('appt.schedule')}</button>` : ''}
      </div>
    </div>
    <div class="row g-3">
      <div class="col-lg-4">${card(t('pat.profile'), html`<dl class="row mb-0 small">
        <dt class="col-5">${t('f.dob')}</dt><dd class="col-7">${p.date_of_birth ? fmtDate(p.date_of_birth) : t('ui.none')}</dd>
        <dt class="col-5">${t('f.gender')}</dt><dd class="col-7">${p.gender ? t(`gender.${p.gender}`) : t('ui.none')}</dd>
        <dt class="col-5">${t('f.phone')}</dt><dd class="col-7">${p.phone || t('ui.none')}</dd>
        <dt class="col-5">${t('f.email')}</dt><dd class="col-7 text-break">${p.email}</dd>
        <dt class="col-5">${t('f.address')}</dt><dd class="col-7">${p.address || t('ui.none')}</dd>
        <dt class="col-5">${t('f.emergency')}</dt><dd class="col-7">${p.emergency_contact_name || t('ui.none')}<div class="text-body-secondary">${p.emergency_contact_phone || ''}</div></dd>
        <dt class="col-5">${t('f.doctor')}</dt><dd class="col-7">${p.doctor_last_name ? drName(p.doctor_first_name, p.doctor_last_name) : t('pat.notAssigned')}</dd>
        <dt class="col-5">${t('f.channels')}</dt><dd class="col-7">${channels}</dd>
        <dt class="col-5">${t('f.registered')}</dt><dd class="col-7">${fmtDate(p.created_at)}</dd></dl>`, { icon: 'person-vcard' })}</div>

      <div class="col-lg-8">
        <ul class="nav nav-tabs" role="tablist">
          ${[['rx', t('pat.tabRx'), p.prescriptions.length], ['appt', t('pat.tabAppt'), p.appointments.length], ['refill', t('pat.tabRefill'), p.refills.length], ['rem', t('pat.tabRem'), reminders.pagination.total]]
            .map(([k, label, n], i) => html`<li class="nav-item" role="presentation"><button class="nav-link ${i === 0 ? 'active' : ''}" data-bs-toggle="tab" data-bs-target="#tab-${k}" type="button" role="tab">${label} <span class="badge rounded-pill text-bg-light border fw-normal">${n}</span></button></li>`)}
        </ul>
        <div class="tab-content card border-top-0 rounded-top-0"><div class="card-body">
          <div class="tab-pane fade show active" id="tab-rx" role="tabpanel">${table([
            { label: t('f.medication'), render: (r) => html`<div class="fw-medium">${r.medication_name} ${r.medication_strength || ''}</div><div class="small text-body-secondary">${r.dosage} · ${r.frequency}</div>` },
            { label: t('f.times'), render: (r) => html`<span class="small time-chip">${r.dose_times.join(', ') || t('ui.none')}</span>` },
            { label: t('f.period'), render: period },
            { label: t('f.status'), render: (r) => badge(r.status) },
            ...(isDoctor ? [{ label: '', class: 'text-end text-nowrap', render: (r) => (['completed', 'discontinued'].includes(r.status) ? '' : html`<div class="btn-group btn-group-sm">
              <button class="btn btn-outline-primary" data-edit-rx="${r.id}" title="${t('ui.edit')}" aria-label="${t('ui.edit')}"><i class="bi bi-pencil"></i></button>
              <button class="btn btn-outline-secondary" data-status-rx="${r.id}" title="${t('rx.changeStatus')}" aria-label="${t('rx.changeStatus')}"><i class="bi bi-toggles"></i></button>
              <button class="btn btn-outline-secondary" data-refill-rx="${r.id}" title="${t('rx.recordRefill')}" aria-label="${t('rx.recordRefill')}"><i class="bi bi-arrow-repeat"></i></button></div>`) }] : []),
          ], p.prescriptions, { empty: t('pat.noRx') })}</div>

          <div class="tab-pane fade" id="tab-appt" role="tabpanel">${table([
            { label: t('f.dateTime'), render: (a) => fmtDateTime(a.appointment_datetime) },
            { label: t('f.reason'), render: (a) => html`${a.reason}${a.cancellation_reason ? html`<div class="small text-body-secondary">${t('appt.cancelledReason', { reason: a.cancellation_reason })}</div>` : ''}` },
            { label: t('f.doctor'), render: (a) => drName(a.doctor_first_name, a.doctor_last_name) },
            { label: t('f.status'), render: (a) => badge(a.status) },
            ...(isDoctor || isAdmin ? [{ label: '', class: 'text-end text-nowrap', render: (a) => (a.status !== 'scheduled' ? '' : html`<div class="btn-group btn-group-sm">
              <button class="btn btn-outline-primary" data-edit-appt="${a.id}" title="${t('ui.edit')}" aria-label="${t('ui.edit')}"><i class="bi bi-pencil"></i></button>
              <button class="btn btn-outline-danger" data-cancel-appt="${a.id}" title="${t('appt.cancelTitle')}" aria-label="${t('appt.cancelTitle')}"><i class="bi bi-x-circle"></i></button></div>`) }] : []),
          ], p.appointments, { empty: t('pat.noAppt') })}</div>

          <div class="tab-pane fade" id="tab-refill" role="tabpanel">${table([
            { label: t('f.expected'), render: (r) => fmtDate(r.expected_refill_date) },
            { label: t('f.medication'), render: (r) => `${r.medication_name} ${r.medication_strength || ''}` },
            { label: t('f.status'), render: (r) => badge(r.status) },
            { label: t('f.completedAt'), render: (r) => (r.completed_at ? fmtDateTime(r.completed_at) : t('ui.none')) },
          ], p.refills, { empty: t('pat.noRefill') })}</div>

          <div class="tab-pane fade" id="tab-rem" role="tabpanel">${table([
            { label: t('f.scheduled'), render: (r) => fmtDateTime(r.scheduled_for) },
            { label: t('f.reminder'), render: (r) => html`${badge(r.reminder_type)} <span class="small">${r.title}</span>` },
            { label: t('f.status'), render: (r) => badge(r.display_status) },
          ], reminders.data, { empty: t('dash.noRemindersYet') })}
          ${reminders.pagination.total > 15 ? html`<a class="small" href="#/reminders?patient_id=${p.id}">${t('pat.fullHistory')}</a>` : ''}</div>
        </div></div>
      </div>
    </div>`);

  const byId = (list, rid) => list.find((x) => x.id === +rid);
  $('#edit-patient', ctx.el)?.addEventListener('click', async () => {
    formModal({
      title: t('pat.editTitle'), size: 'modal-lg', body: patientForm(p, await doctorOptions(p.assigned_doctor_id), { creating: false }),
      onSubmit: async (data) => { const res = await api.put(`/patients/${p.id}`, data); toast(res.message); reload(); },
    });
  });
  $('#new-rx', ctx.el)?.addEventListener('click', () => prescriptionModal({ patientId: p.id, onSaved: reload }));
  $('#new-appt', ctx.el)?.addEventListener('click', () => appointmentModal({ user: ctx.user, patientId: p.id, onSaved: reload }));
  $$('[data-edit-rx]', ctx.el).forEach((b) => b.addEventListener('click', () => prescriptionModal({ prescription: byId(p.prescriptions, b.dataset.editRx), onSaved: reload })));
  $$('[data-status-rx]', ctx.el).forEach((b) => b.addEventListener('click', () => prescriptionStatusModal(byId(p.prescriptions, b.dataset.statusRx), reload)));
  $$('[data-refill-rx]', ctx.el).forEach((b) => b.addEventListener('click', () => refillModal({ prescriptionId: +b.dataset.refillRx, onSaved: reload })));
  $$('[data-edit-appt]', ctx.el).forEach((b) => b.addEventListener('click', () => appointmentModal({ user: ctx.user, appointment: byId(p.appointments, b.dataset.editAppt), onSaved: reload })));
  $$('[data-cancel-appt]', ctx.el).forEach((b) => b.addEventListener('click', () => cancelAppointmentModal(byId(p.appointments, b.dataset.cancelAppt), reload)));
}

export default async function patients(ctx) {
  if (ctx.params[0]) return detailView(ctx, ctx.params[0]);
  return listView(ctx);
}

