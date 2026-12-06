/** Appointments (FR-06): admin/doctor manage, patient views own. */
import { api } from '../core/api.js';
import {
  html, $, $$, badge, fmtDateTime, fullName, drName, statusLabel, toast, confirmDialog, t,
} from '../core/ui.js';
import { listPage, selectFilter, dateFilters } from './list.js';
import { appointmentModal, cancelAppointmentModal } from './forms.js';

export default async function appointments(ctx) {
  const role = ctx.user.role;
  const canManage = role === 'admin' || role === 'doctor';
  if (!ctx.query.view) ctx.query.view = 'upcoming';

  const page = await listPage(ctx, {
    title: role === 'patient' ? t('appt.titlePatient') : t('appt.title'),
    subtitle: role === 'patient' ? t('appt.subPatient') : t('appt.subStaff'),
    actions: canManage ? html`<button class="btn btn-primary" id="new-appt"><i class="bi bi-calendar-plus me-1" aria-hidden="true"></i>${t('appt.schedule')}</button>` : '',
    filters: html`${selectFilter('view', t('f.show'), [['upcoming', statusLabel('upcoming')], ['past', t('appt.past')], ['all', t('ui.all')]])}
      ${selectFilter('status', t('f.status'), ['scheduled', 'completed', 'cancelled'].map((s) => [s, statusLabel(s)]))}
      ${dateFilters()}`,
    load: (p) => api.get('/appointments', p),
    empty: t('appt.empty'),
    columns: [
      { label: t('f.dateTime'), render: (a) => html`<span class="fw-medium text-nowrap">${fmtDateTime(a.appointment_datetime)}</span>` },
      ...(role === 'patient' ? [] : [{ label: t('f.patient'), render: (a) => html`<a href="#/patients/${a.patient_id}">${fullName(a.patient_first_name, a.patient_last_name)}</a><div class="small text-body-secondary">${a.patient_number}</div>` }]),
      { label: t('f.doctor'), render: (a) => drName(a.doctor_first_name, a.doctor_last_name) },
      { label: t('f.reason'), render: (a) => html`${a.reason}${a.notes ? html`<div class="small text-body-secondary">${a.notes}</div>` : ''}${a.cancellation_reason ? html`<div class="small text-danger">${t('appt.cancelledReason', { reason: a.cancellation_reason })}</div>` : ''}` },
      { label: t('f.status'), render: (a) => badge(a.status) },
      ...(canManage ? [{
        label: '', class: 'text-end text-nowrap',
        render: (a) => (a.status !== 'scheduled' ? '' : html`<div class="btn-group btn-group-sm">
          <button class="btn btn-outline-primary" data-edit="${a.id}" title="${t('ui.edit')}" aria-label="${t('ui.edit')}"><i class="bi bi-pencil"></i></button>
          <button class="btn btn-outline-success" data-complete="${a.id}" title="${t('appt.markCompleted')}" aria-label="${t('appt.markCompleted')}"><i class="bi bi-check2"></i></button>
          <button class="btn btn-outline-danger" data-cancel="${a.id}" title="${t('appt.cancelTitle')}" aria-label="${t('appt.cancelTitle')}"><i class="bi bi-x-circle"></i></button></div>`),
      }] : []),
    ],
    csv: {
      filename: 'appointments.csv',
      columns: [
        { label: t('f.dateTime'), value: (a) => a.appointment_datetime }, { label: t('f.patientNo'), value: (a) => a.patient_number },
        { label: t('f.patient'), value: (a) => fullName(a.patient_first_name, a.patient_last_name) },
        { label: t('f.doctor'), value: (a) => fullName(a.doctor_first_name, a.doctor_last_name) }, { label: t('f.reason'), value: (a) => a.reason },
        { label: t('f.status'), value: (a) => statusLabel(a.status) }, { label: t('appt.cancelReason'), value: (a) => a.cancellation_reason },
      ],
    },
    onRendered: (rows, el, reload) => {
      const find = (id) => rows.find((r) => r.id === +id);
      $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => appointmentModal({ user: ctx.user, appointment: find(b.dataset.edit), onSaved: reload })));
      $$('[data-cancel]', el).forEach((b) => b.addEventListener('click', () => cancelAppointmentModal(find(b.dataset.cancel), reload)));
      $$('[data-complete]', el).forEach((b) => b.addEventListener('click', async () => {
        const a = find(b.dataset.complete);
        if (!(await confirmDialog({ title: t('appt.completeTitle'), message: t('appt.completeConfirm', { name: fullName(a.patient_first_name, a.patient_last_name) }), confirmLabel: t('appt.markCompleted') }))) return;
        const res = await api.patch(`/appointments/${a.id}/complete`);
        toast(res.message); reload();
      }));
    },
  });
  $('#new-appt', ctx.el)?.addEventListener('click', () => appointmentModal({ user: ctx.user, onSaved: page.reload }));
}
