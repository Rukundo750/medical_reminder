/** Prescription refills (FR-07): pharmacists manage, patients view their own. */
import { api } from '../core/api.js';
import {
  html, $, $$, badge, fmtDate, fmtDateTime, fullName, statusLabel, toast, confirmDialog, todayISO, t,
} from '../core/ui.js';
import { listPage, selectFilter } from './list.js';
import { refillModal, completeRefillModal } from './forms.js';

export default async function refills(ctx) {
  const isPharmacist = ctx.user.role === 'pharmacist';
  const isPatient = ctx.user.role === 'patient';
  if (!ctx.query.view && isPharmacist) ctx.query.view = 'pending';
  const today = todayISO();

  const statusOf = (r) => {
    if (r.status === 'pending' && r.expected_refill_date < today) return badge('overdue');
    if (r.status === 'pending') return badge('due');
    return badge(r.status);
  };

  const page = await listPage(ctx, {
    title: isPatient ? t('refill.titlePatient') : t('refill.title'),
    subtitle: isPatient ? t('refill.subPatient') : t('refill.subStaff'),
    actions: isPharmacist ? html`<button class="btn btn-primary" id="new-refill"><i class="bi bi-plus-lg me-1" aria-hidden="true"></i>${t('refill.record')}</button>` : '',
    filters: selectFilter('view', t('f.show'), [['pending', t('refill.pendingAll')], ['upcoming', statusLabel('upcoming')], ['overdue', statusLabel('overdue')], ['completed', statusLabel('completed')], ['cancelled', statusLabel('cancelled')]]),
    load: (p) => api.get('/refills', p),
    empty: t('refill.empty'),
    columns: [
      { label: t('f.expectedDate'), render: (r) => html`<span class="fw-medium text-nowrap">${fmtDate(r.expected_refill_date)}</span>` },
      ...(isPatient ? [] : [{ label: t('f.patient'), render: (r) => html`${fullName(r.patient_first_name, r.patient_last_name)}<div class="small text-body-secondary">${r.patient_number}</div>` }]),
      { label: t('f.medication'), render: (r) => html`${r.medication_name} ${r.medication_strength || ''}<div class="small text-body-secondary">${r.dosage}</div>${!isPatient && !r.medication_available ? html`<span class="badge text-bg-danger">${t('status.outOfStock')}</span>` : ''}` },
      { label: t('f.supply'), class: 'd-none d-md-table-cell', render: (r) => (r.supply_days ? t('refill.days', { n: r.supply_days }) : t('ui.none')) },
      { label: t('f.status'), render: statusOf },
      { label: t('f.record'), class: 'd-none d-lg-table-cell', render: (r) => html`<span class="small">${r.completed_at ? t('refill.completedOn', { date: fmtDateTime(r.completed_at) }) : ''}${r.quantity_dispensed ? html`<br>${t('refill.qty', { n: r.quantity_dispensed })}` : ''}
        ${r.recorded_by_last_name && !isPatient ? html`<div class="text-body-secondary">${t('refill.by', { name: fullName(r.recorded_by_first_name, r.recorded_by_last_name) })}</div>` : ''}${r.notes ? html`<div class="fst-italic">${r.notes}</div>` : ''}</span>` },
      ...(isPharmacist ? [{
        label: '', class: 'text-end text-nowrap',
        render: (r) => (r.status !== 'pending' ? '' : html`<div class="btn-group btn-group-sm">
          <button class="btn btn-success" data-complete="${r.id}" title="${t('refill.recordDispensed')}"><i class="bi bi-check2-circle" aria-hidden="true"></i> ${t('dash.dispensed')}</button>
          <button class="btn btn-outline-primary" data-edit="${r.id}" title="${t('ui.edit')}" aria-label="${t('ui.edit')}"><i class="bi bi-pencil"></i></button>
          <button class="btn btn-outline-danger" data-cancel="${r.id}" title="${t('refill.cancelTitle')}" aria-label="${t('refill.cancelTitle')}"><i class="bi bi-x-circle"></i></button></div>`),
      }] : []),
    ],
    csv: isPatient ? null : {
      filename: 'refills.csv',
      columns: [
        { label: t('f.expectedDate'), value: (r) => r.expected_refill_date }, { label: t('f.patientNo'), value: (r) => r.patient_number },
        { label: t('f.patient'), value: (r) => fullName(r.patient_first_name, r.patient_last_name) },
        { label: t('f.medication'), value: (r) => `${r.medication_name} ${r.medication_strength || ''}` }, { label: t('f.status'), value: (r) => statusLabel(r.status) },
        { label: t('f.completedAt'), value: (r) => r.completed_at }, { label: t('refill.qtyDispensed'), value: (r) => r.quantity_dispensed },
      ],
    },
    onRendered: (rows, el, reload) => {
      const find = (id) => rows.find((r) => r.id === +id);
      $$('[data-complete]', el).forEach((b) => b.addEventListener('click', () => completeRefillModal(find(b.dataset.complete), reload)));
      $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => refillModal({ refill: find(b.dataset.edit), onSaved: reload })));
      $$('[data-cancel]', el).forEach((b) => b.addEventListener('click', async () => {
        if (!(await confirmDialog({ title: t('refill.cancelTitle'), message: t('refill.cancelConfirm'), confirmLabel: t('refill.cancelTitle'), danger: true }))) return;
        const res = await api.patch(`/refills/${b.dataset.cancel}/cancel`);
        toast(res.message); reload();
      }));
    },
  });
  $('#new-refill', ctx.el)?.addEventListener('click', () => refillModal({ onSaved: page.reload }));
}
