/** Prescriptions list: doctors manage, pharmacists/admins view (FR-04). */
import { api } from '../core/api.js';
import {
  html, $, $$, badge, fmtDate, fullName, drName, statusLabel, t,
} from '../core/ui.js';
import { listPage, searchInput, selectFilter } from './list.js';
import { prescriptionModal, prescriptionStatusModal, refillModal } from './forms.js';

export default async function prescriptions(ctx) {
  const role = ctx.user.role;
  const isDoctor = role === 'doctor';
  const page = await listPage(ctx, {
    title: t('rx.title'),
    subtitle: isDoctor ? t('rx.subDoctor') : t('rx.subOther'),
    actions: isDoctor ? html`<button class="btn btn-primary" id="new-rx"><i class="bi bi-plus-lg me-1" aria-hidden="true"></i>${t('rx.newTitle')}</button>` : '',
    filters: html`${searchInput(t('rx.searchPh'))}
      ${selectFilter('status', t('f.status'), ['active', 'on_hold', 'completed', 'discontinued'].map((s) => [s, statusLabel(s)]))}`,
    load: (p) => api.get('/prescriptions', p),
    columns: [
      { label: t('f.patient'), render: (r) => html`<a href="${isDoctor ? `#/patients/${r.patient_id}` : '#/prescriptions'}" class="fw-semibold">${fullName(r.patient_first_name, r.patient_last_name)}</a><div class="small text-body-secondary">${r.patient_number}</div>` },
      { label: t('f.medication'), render: (r) => html`<div class="fw-medium">${r.medication_name} ${r.medication_strength || ''}</div><div class="small text-body-secondary">${r.dosage} · ${r.frequency}</div>${r.instructions ? html`<div class="small fst-italic">${r.instructions}</div>` : ''}` },
      { label: t('f.times'), render: (r) => html`<span class="small time-chip">${r.dose_times.join(', ') || t('ui.none')}</span>` },
      { label: t('f.period'), class: 'd-none d-md-table-cell', render: (r) => html`<span class="small">${fmtDate(r.start_date)}<br>${r.end_date ? t('ui.toDate', { date: fmtDate(r.end_date) }) : t('ui.ongoing')}</span>` },
      { label: t('f.prescriber'), class: 'd-none d-lg-table-cell', render: (r) => html`<span class="small">${drName(r.doctor_first_name, r.doctor_last_name)}</span>` },
      { label: t('f.status'), render: (r) => html`${badge(r.status)}<div class="small text-body-secondary">${t('rx.refillCount', { n: r.refills_allowed })}</div>` },
      {
        label: '', class: 'text-end text-nowrap',
        render: (r) => {
          const open = !['completed', 'discontinued'].includes(r.status);
          if (isDoctor && open && r.assigned_doctor_id === ctx.user.doctorId) {
            return html`<div class="btn-group btn-group-sm">
              <button class="btn btn-outline-primary" data-edit="${r.id}" title="${t('ui.edit')}" aria-label="${t('ui.edit')}"><i class="bi bi-pencil"></i></button>
              <button class="btn btn-outline-secondary" data-status="${r.id}" title="${t('rx.changeStatus')}" aria-label="${t('rx.changeStatus')}"><i class="bi bi-toggles"></i></button></div>`;
          }
          if (role === 'pharmacist' && r.status === 'active') {
            return html`<button class="btn btn-sm btn-outline-primary" data-refill="${r.id}"><i class="bi bi-arrow-repeat" aria-hidden="true"></i> ${t('rx.refillInfo')}</button>`;
          }
          return '';
        },
      },
    ],
    csv: {
      filename: 'prescriptions.csv',
      columns: [
        { label: t('f.patientNo'), value: (r) => r.patient_number }, { label: t('f.patient'), value: (r) => fullName(r.patient_first_name, r.patient_last_name) },
        { label: t('f.medication'), value: (r) => `${r.medication_name} ${r.medication_strength || ''}` }, { label: t('f.dosage'), value: (r) => r.dosage },
        { label: t('f.frequency'), value: (r) => r.frequency }, { label: t('f.times'), value: (r) => r.dose_times.join(' ') },
        { label: t('rx.start'), value: (r) => r.start_date }, { label: t('rx.end'), value: (r) => r.end_date }, { label: t('f.status'), value: (r) => statusLabel(r.status) },
      ],
    },
    onRendered: (rows, el, reload) => {
      const find = (id) => rows.find((r) => r.id === +id);
      $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => prescriptionModal({ prescription: find(b.dataset.edit), onSaved: reload })));
      $$('[data-status]', el).forEach((b) => b.addEventListener('click', () => prescriptionStatusModal(find(b.dataset.status), reload)));
      $$('[data-refill]', el).forEach((b) => b.addEventListener('click', () => refillModal({ prescriptionId: +b.dataset.refill, onSaved: reload })));
    },
  });
  $('#new-rx', ctx.el)?.addEventListener('click', () => prescriptionModal({ onSaved: page.reload }));
}
