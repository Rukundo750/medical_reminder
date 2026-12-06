/** Medication catalogue and availability (staff). */
import { api } from '../core/api.js';
import {
  html, mount, $, $$, badge, table, formModal, toast, compact, spinner, errorBox, pager, t,
} from '../core/ui.js';

const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Inhaler', 'Cream', 'Drops'];

function medForm(m = {}, role) {
  const canStock = role !== 'doctor';
  return html`<div class="row g-3">
    <div class="col-md-6"><label class="form-label">${t('f.name')} *</label><input class="form-control" name="name" required maxlength="120" value="${m.name || ''}"></div>
    <div class="col-md-6"><label class="form-label">${t('f.genericName')}</label><input class="form-control" name="generic_name" maxlength="120" value="${m.generic_name || ''}"></div>
    <div class="col-md-6"><label class="form-label">${t('f.form')}</label><input class="form-control" name="form" maxlength="50" list="forms" value="${m.form || ''}" placeholder="${t('med.formPh')}">
      <datalist id="forms">${FORMS.map((f) => html`<option value="${f}">`)}</datalist></div>
    <div class="col-md-6"><label class="form-label">${t('f.strength')}</label><input class="form-control" name="strength" maxlength="50" value="${m.strength || ''}" placeholder="${t('med.strengthPh')}"></div>
    <div class="col-12"><label class="form-label">${t('f.description')}</label><textarea class="form-control" name="description" rows="2" maxlength="2000">${m.description || ''}</textarea></div>
    ${canStock ? html`<div class="col-md-6"><label class="form-label">${t('med.stockQty')}</label><input type="number" min="0" class="form-control" name="stock_quantity" value="${m.stock_quantity ?? ''}"></div>
    <div class="col-md-6 d-flex align-items-end"><div class="form-check form-switch">
      <input class="form-check-input" type="checkbox" role="switch" id="avail" name="is_available" ${m.is_available === 0 ? '' : 'checked'}>
      <label class="form-check-label" for="avail">${t('med.availableInPharmacy')}</label></div></div>` : ''}
  </div>`;
}

export default async function medications(ctx) {
  const role = ctx.user.role;
  const PAGE = 10;
  let search = '';
  let page = 1;
  mount(ctx.el, html`
    <div class="page-head d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
      <div><h1 class="page-title mb-1">${t('med.title')}</h1><p class="text-body-secondary mb-0">${role === 'doctor' ? t('med.sub') : t('med.subStock')}</p></div>
      <button class="btn btn-primary" id="new-med"><i class="bi bi-plus-lg me-1" aria-hidden="true"></i>${t('med.add')}</button></div>
    <div class="card"><div class="card-body">
      <div class="input-group mb-3 list-search"><span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span>
        <input class="form-control" id="med-search" type="search" placeholder="${t('med.searchPh')}" aria-label="${t('ui.search')}" maxlength="100"></div>
      <div id="med-list"></div></div></div>`);

  const listEl = $('#med-list', ctx.el);
  let all = [];
  function render() {
    const total = all.length;
    const pages = Math.max(1, Math.ceil(total / PAGE));
    page = Math.min(page, pages);
    const rows = all.slice((page - 1) * PAGE, page * PAGE);
    mount(listEl, html`${table([
      { label: t('f.medication'), render: (m) => html`<div class="fw-medium">${m.name} ${m.strength || ''}</div><div class="small text-body-secondary">${m.generic_name || ''}${m.form ? ` · ${m.form}` : ''}</div>` },
      { label: t('f.description'), class: 'd-none d-md-table-cell', render: (m) => html`<span class="small">${m.description || ''}</span>` },
      { label: t('f.stock'), render: (m) => (m.stock_quantity ?? t('ui.none')) },
      { label: t('f.availability'), render: (m) => (m.is_available ? badge('active', t('status.available')) : badge('failed', t('status.unavailable'))) },
      { label: t('f.activeRx'), class: 'd-none d-sm-table-cell', render: (m) => m.active_prescriptions },
      { label: '', class: 'text-end', render: (m) => html`<button class="btn btn-sm btn-outline-primary" data-edit="${m.id}" title="${t('ui.edit')}" aria-label="${t('ui.edit')}"><i class="bi bi-pencil"></i></button>` },
    ], rows, { empty: t('med.empty') })}
    ${total ? pager({ page, pages, total, limit: PAGE }) : ''}`);
    $$('[data-page]', listEl).forEach((b) => b.addEventListener('click', () => { page = +b.dataset.page; render(); }));
    $$('[data-edit]', listEl).forEach((b) => b.addEventListener('click', () => {
      const m = all.find((x) => x.id === +b.dataset.edit);
      formModal({
        title: t('med.editTitle', { name: m.name }), size: 'modal-lg', body: medForm(m, role),
        onSubmit: async (d) => { const res = await api.put(`/medications/${m.id}`, d); toast(res.message); load(); },
      });
    }));
  }
  async function load() {
    mount(listEl, spinner());
    try {
      ({ data: all } = await api.get('/medications', { search }));
      render();
    } catch (err) { mount(listEl, errorBox(err)); }
  }

  let timer;
  $('#med-search', ctx.el).addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { search = e.target.value.trim(); page = 1; load(); }, 300);
  });
  $('#new-med', ctx.el).addEventListener('click', () => formModal({
    title: t('med.add'), size: 'modal-lg', body: medForm({}, role),
    onSubmit: async (d) => { const res = await api.post('/medications', compact(d)); toast(res.message); load(); },
  }));
  await load();
}
