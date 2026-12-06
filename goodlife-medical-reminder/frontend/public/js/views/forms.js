/**
 * Shared form dialogs used by several views (prescriptions, appointments,
 * refills). Each opens a modal, submits to the API and calls onSaved(result).
 */
import { api } from '../core/api.js';
import {
  html, $, $$, formModal, toast, compact, fullName, drName, statusLabel, todayISO, fmtDateTime, t,
} from '../core/ui.js';

// Frequency suggestions (in the user's language) with the dose times they pre-fill.
const FREQUENCIES = [
  ['freq.once', ['08:00']], ['freq.twice', ['08:00', '20:00']], ['freq.three', ['07:00', '14:00', '21:00']],
  ['freq.four', ['07:00', '12:00', '17:00', '22:00']], ['freq.8h', ['06:00', '14:00', '22:00']],
  ['freq.12h', ['08:00', '20:00']], ['freq.bedtime', ['22:00']], ['freq.directed', null],
];

const options = (items, selected, placeholder) => html`
  ${placeholder ? html`<option value="">${placeholder}</option>` : ''}
  ${items.map(([v, label]) => html`<option value="${v}" ${String(v) === String(selected ?? '') ? 'selected' : ''}>${label}</option>`)}`;

export async function loadPatientsOptions() {
  const res = await api.get('/patients', { limit: 100 });
  return res.data.map((p) => [p.id, `${fullName(p.first_name, p.last_name)} (${p.patient_number})`]);
}

export async function loadMedicationOptions() {
  const res = await api.get('/medications');
  return res.data.map((m) => [m.id, `${m.name}${m.strength ? ` ${m.strength}` : ''}${m.form ? ` · ${m.form}` : ''}${m.is_available ? '' : ` ${t('rx.unavailable')}`}`]);
}

// ------------------------------------------------------------ prescriptions
function timeRow(value = '') {
  return html`<div class="input-group input-group-sm mb-2 time-row">
    <span class="input-group-text"><i class="bi bi-clock"></i></span>
    <input type="time" class="form-control dose-time" value="${value}" required aria-label="${t('rx.doseTime')}">
    <button type="button" class="btn btn-outline-danger remove-time" aria-label="${t('rx.removeTime')}"><i class="bi bi-x-lg"></i></button></div>`;
}

/** Create (no `prescription`) or edit a prescription. Doctors only. */
export async function prescriptionModal({ patientId, prescription, onSaved }) {
  const editing = Boolean(prescription);
  const [patients, meds] = await Promise.all([
    editing || patientId ? Promise.resolve(null) : loadPatientsOptions(),
    loadMedicationOptions(),
  ]);
  const p = prescription || {};
  const times = p.dose_times?.length ? p.dose_times : ['08:00'];

  formModal({
    title: editing ? t('rx.editTitle') : t('rx.newTitle'),
    size: 'modal-lg',
    submitLabel: editing ? t('ui.saveChanges') : t('rx.saveNew'),
    body: html`
      <div class="row g-3">
        ${patients ? html`<div class="col-12"><label class="form-label">${t('f.patient')} *</label>
          <select class="form-select" name="patient_id" required>${options(patients, patientId, t('rx.selectPatient'))}</select>
          ${patients.length ? '' : html`<div class="form-text text-warning">${t('rx.noAssigned')}</div>`}</div>` : ''}
        <div class="col-md-6"><label class="form-label">${t('f.medication')} *</label>
          <select class="form-select" name="medication_id" required>${options(meds, p.medication_id, t('rx.selectMed'))}</select></div>
        <div class="col-md-6"><label class="form-label">${t('rx.dosage')} *</label>
          <input class="form-control" name="dosage" required maxlength="100" placeholder="${t('rx.dosagePh')}" value="${p.dosage || ''}"></div>
        <div class="col-md-6"><label class="form-label">${t('f.frequency')} *</label>
          <input class="form-control" name="frequency" list="freq-list" required maxlength="100" value="${p.frequency || ''}" placeholder="${t('rx.frequencyPh')}">
          <datalist id="freq-list">${FREQUENCIES.map(([key]) => html`<option value="${t(key)}">`)}</datalist></div>
        <div class="col-md-3"><label class="form-label">${t('rx.start')} *</label>
          <input type="date" class="form-control" name="start_date" required value="${p.start_date || todayISO()}"></div>
        <div class="col-md-3"><label class="form-label">${t('rx.end')}</label>
          <input type="date" class="form-control" name="end_date" value="${p.end_date || ''}"></div>
        <div class="col-md-6">
          <label class="form-label d-block">${t('rx.times')} *</label>
          <div id="time-list" data-field="dose_times">${times.map((t) => timeRow(t))}</div>
          <button type="button" class="btn btn-sm btn-outline-primary" id="add-time"><i class="bi bi-plus"></i> ${t('rx.addTime')}</button>
          <div class="form-text">${t('rx.timesHelp')}</div>
        </div>
        <div class="col-md-3"><label class="form-label">${t('rx.quantity')}</label>
          <input type="number" class="form-control" name="quantity_prescribed" min="0" value="${p.quantity_prescribed ?? ''}"></div>
        <div class="col-md-3"><label class="form-label">${t('rx.refillsAllowed')}</label>
          <input type="number" class="form-control" name="refills_allowed" min="0" max="50" value="${p.refills_allowed ?? 0}"></div>
        <div class="col-12"><label class="form-label">${t('rx.instructions')}</label>
          <textarea class="form-control" name="instructions" rows="2" maxlength="2000" placeholder="${t('rx.instructionsPh')}">${p.instructions || ''}</textarea></div>
      </div>`,
    onOpen: (form) => {
      const list = $('#time-list', form);
      $('#add-time', form).addEventListener('click', () => {
        if ($$('.time-row', list).length >= 12) return;
        list.insertAdjacentHTML('beforeend', timeRow('').toString());
      });
      list.addEventListener('click', (e) => {
        const btn = e.target.closest('.remove-time');
        if (btn && $$('.time-row', list).length > 1) btn.closest('.time-row').remove();
      });
      // Suggest times when a known frequency is chosen on a new prescription.
      form.elements.frequency.addEventListener('change', (e) => {
        const preset = FREQUENCIES.find(([key]) => t(key) === e.target.value)?.[1];
        if (!preset || editing) return;
        list.innerHTML = preset.map((t) => timeRow(t).toString()).join('');
      });
    },
    onSubmit: async (data, form) => {
      data.dose_times = [...new Set($$('.dose-time', form).map((i) => i.value).filter(Boolean))].sort();
      if (editing) {
        if (!data.end_date) data.end_date = '';
        const res = await api.put(`/prescriptions/${p.id}`, compactKeepEnd(data));
        toast(res.message);
        onSaved?.(res.data);
      } else {
        if (patientId) data.patient_id = patientId;
        const res = await api.post('/prescriptions', compact(data));
        toast(res.message);
        onSaved?.(res.data);
      }
    },
  });
}

function compactKeepEnd(data) {
  const out = compact(data);
  if (data.end_date === '') out.end_date = '';
  return out;
}

export function prescriptionStatusModal(prescription, onSaved) {
  const choices = [['active', statusLabel('active')], ['on_hold', t('rx.onHoldPause')], ['completed', statusLabel('completed')], ['discontinued', statusLabel('discontinued')]]
    .filter(([v]) => v !== prescription.status);
  formModal({
    title: t('rx.statusTitle'),
    submitLabel: t('rx.statusSubmit'),
    body: html`<p class="mb-2 fw-semibold">${t('rx.statusFor', { med: prescription.medication_name, patient: fullName(prescription.patient_first_name, prescription.patient_last_name) })}</p>
      <label class="form-label">${t('rx.newStatus')}</label>
      <select class="form-select" name="status" required>${options(choices, null, t('rx.choose'))}</select>
      <div class="form-text">${t('rx.statusHelp')}</div>`,
    onSubmit: async (data) => {
      const res = await api.patch(`/prescriptions/${prescription.id}/status`, data);
      toast(res.message);
      onSaved?.(res.data);
    },
  });
}

// ------------------------------------------------------------ appointments
function toInputDateTime(v) { return v ? v.slice(0, 16).replace(' ', 'T') : ''; }

export async function appointmentModal({ user, patientId, appointment, onSaved }) {
  const editing = Boolean(appointment);
  const a = appointment || {};
  const [patients, doctors] = await Promise.all([
    editing || patientId ? null : loadPatientsOptions(),
    user.role === 'admin' ? api.get('/doctors').then((r) => r.data.map((d) => [d.id, `${drName(d.first_name, d.last_name)}${d.specialization ? ` · ${d.specialization}` : ''}`])) : null,
  ]);
  formModal({
    title: editing ? t('appt.editTitle') : t('appt.schedule'),
    submitLabel: editing ? t('ui.saveChanges') : t('appt.scheduleShort'),
    body: html`<div class="row g-3">
      ${patients ? html`<div class="col-12"><label class="form-label">${t('f.patient')} *</label>
        <select class="form-select" name="patient_id" required>${options(patients, patientId, t('rx.selectPatient'))}</select></div>` : ''}
      ${doctors ? html`<div class="col-12"><label class="form-label">${t('f.doctor')}</label>
        <select class="form-select" name="doctor_id">${options(doctors, a.doctor_id, t('appt.assignedDoctor'))}</select></div>` : ''}
      <div class="col-12"><label class="form-label">${t('appt.dateTime')} *</label>
        <input type="datetime-local" class="form-control" name="appointment_datetime" required value="${toInputDateTime(a.appointment_datetime)}"></div>
      <div class="col-12"><label class="form-label">${t('f.reason')} *</label>
        <input class="form-control" name="reason" required maxlength="255" value="${a.reason || ''}" placeholder="${t('appt.reasonPh')}"></div>
      <div class="col-12"><label class="form-label">${t('f.notes')}</label>
        <textarea class="form-control" name="notes" rows="2" maxlength="2000">${a.notes || ''}</textarea></div>
      <div class="col-12 form-text">${t('appt.autoReminder')}</div></div>`,
    onSubmit: async (data) => {
      const body = compact(data);
      if (patientId && !editing) body.patient_id = patientId;
      const res = editing ? await api.put(`/appointments/${a.id}`, body) : await api.post('/appointments', body);
      toast(res.message);
      onSaved?.(res.data);
    },
  });
}

export function cancelAppointmentModal(appt, onSaved) {
  formModal({
    title: t('appt.cancelTitle'),
    submitLabel: t('appt.cancelTitle'),
    body: html`<p>${t('appt.cancelConfirm', { date: fmtDateTime(appt.appointment_datetime) })}</p>
      <label class="form-label">${t('appt.cancelReason')}</label>
      <input class="form-control" name="cancellation_reason" maxlength="255">`,
    onOpen: (form) => { $('button[type=submit]', form).className = 'btn btn-danger'; },
    onSubmit: async (data) => {
      const res = await api.patch(`/appointments/${appt.id}/cancel`, compact(data));
      toast(res.message);
      onSaved?.(res.data);
    },
  });
}

// ------------------------------------------------------------ refills
export async function refillModal({ prescriptionId, refill, onSaved }) {
  const editing = Boolean(refill);
  let rxOptions = null;
  if (!editing && !prescriptionId) {
    const res = await api.get('/prescriptions', { status: 'active', limit: 100 });
    rxOptions = res.data.map((p) => [p.id, `${p.medication_name} ${p.medication_strength || ''} – ${fullName(p.patient_first_name, p.patient_last_name)} (${p.patient_number})`]);
  }
  const r = refill || {};
  formModal({
    title: editing ? t('refill.editTitle') : t('refill.record'),
    submitLabel: t('ui.save'),
    body: html`<div class="row g-3">
      ${rxOptions ? html`<div class="col-12"><label class="form-label">${t('refill.prescription')} *</label>
        <select class="form-select" name="prescription_id" required>${options(rxOptions, null, t('refill.selectRx'))}</select></div>` : ''}
      <div class="col-md-6"><label class="form-label">${t('refill.expected')}</label>
        <input type="date" class="form-control" name="expected_refill_date" min="${todayISO()}" value="${r.expected_refill_date || ''}"></div>
      <div class="col-md-6"><label class="form-label">${t('refill.supplyDays')}</label>
        <input type="number" class="form-control" name="supply_days" min="1" max="365" value="${r.supply_days ?? ''}"></div>
      <div class="col-12 form-text">${t('refill.dateHelp')}</div>
      <div class="col-12"><label class="form-label">${t('f.notes')}</label>
        <textarea class="form-control" name="notes" rows="2" maxlength="1000">${r.notes || ''}</textarea></div></div>`,
    onSubmit: async (data) => {
      const body = compact(data);
      if (prescriptionId) body.prescription_id = prescriptionId;
      const res = editing ? await api.put(`/refills/${r.id}`, body) : await api.post('/refills', body);
      toast(res.message);
      onSaved?.(res.data);
    },
  });
}

export function completeRefillModal(refill, onSaved) {
  formModal({
    title: t('refill.completeTitle'),
    submitLabel: t('refill.markCompleted'),
    body: html`<p class="mb-3 fw-semibold">${t('refill.for', {
      med: `${refill.medication_name} ${refill.medication_strength || ''}`.trim(),
      patient: fullName(refill.patient_first_name, refill.patient_last_name),
      no: refill.patient_number,
    })}</p>
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label">${t('refill.qtyDispensed')}</label>
          <input type="number" class="form-control" name="quantity_dispensed" min="1"></div>
        <div class="col-md-6"><label class="form-label">${t('refill.nextDate')}</label>
          <input type="date" class="form-control" name="next_refill_date">
          <div class="form-text">${refill.supply_days ? t('refill.leaveEmpty', { n: refill.supply_days }) : t('ui.optional')}</div></div>
        <div class="col-12"><label class="form-label">${t('f.notes')}</label>
          <textarea class="form-control" name="notes" rows="2" maxlength="1000"></textarea></div>
        <div class="col-12 form-text">${t('refill.allowedNote', { n: refill.refills_allowed })}</div>
      </div>`,
    onSubmit: async (data) => {
      const res = await api.patch(`/refills/${refill.id}/complete`, compact(data));
      toast(res.message);
      onSaved?.(res);
    },
  });
}
