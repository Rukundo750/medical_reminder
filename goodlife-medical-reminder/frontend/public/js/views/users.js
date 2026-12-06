/**
 * User management (admin, FR-02): every account of the clinic in one sortable,
 * searchable, paginated table with role tabs. Staff accounts are created here;
 * patients are registered from the Patients page or register themselves.
 */
import { api } from '../core/api.js';
import {
  html, $$, badge, fmtDateTime, fullName, formModal, toast, compact, confirmDialog, showSecret, statusLabel, t, raw,
} from '../core/ui.js';
import { LANGUAGES } from '../core/i18n.js';
import { listPage, searchInput, selectFilter } from './list.js';

const ROLE_ICON = { admin: 'shield-lock', doctor: 'heart-pulse', pharmacist: 'capsule', patient: 'person' };

const languageOptions = (selected = 'en') => LANGUAGES.map((l) => html`<option value="${l.code}" ${l.code === selected ? 'selected' : ''}>${l.name}</option>`);

function staffForm(u = {}) {
  const editing = Boolean(u.id);
  return html`<div class="row g-3">
    ${editing ? '' : html`<div class="col-md-6"><label class="form-label" for="sf-role">${t('f.role')} *</label>
      <select class="form-select" id="sf-role" name="role" required>
        <option value="doctor">${statusLabel('doctor')}</option><option value="pharmacist">${statusLabel('pharmacist')}</option><option value="admin">${statusLabel('admin')}</option>
      </select></div>`}
    <div class="col-md-6"><label class="form-label" for="sf-lang">${t('f.language')}</label>
      <select class="form-select" id="sf-lang" name="language">${languageOptions(u.language)}</select>
      <div class="form-text">${t('users.languageHelp')}</div></div>
    <div class="col-md-6"><label class="form-label" for="sf-fn">${t('f.firstName')} *</label><input class="form-control" id="sf-fn" name="first_name" required maxlength="80" value="${u.first_name || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="sf-ln">${t('f.lastName')} *</label><input class="form-control" id="sf-ln" name="last_name" required maxlength="80" value="${u.last_name || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="sf-un">${t('f.username')} *</label><input class="form-control" id="sf-un" name="username" required maxlength="50" autocomplete="off" value="${u.username || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="sf-em">${t('f.email')} *</label><input type="email" class="form-control" id="sf-em" name="email" required maxlength="150" value="${u.email || ''}"></div>
    <div class="col-md-6"><label class="form-label" for="sf-ph">${t('f.phone')}</label><input class="form-control" id="sf-ph" name="phone" maxlength="20" value="${u.phone || ''}" placeholder="+250 7xx xxx xxx"></div>
    <div class="col-md-6 staff-doctor"><label class="form-label" for="sf-sp">${t('f.specialization')}</label><input class="form-control" id="sf-sp" name="specialization" maxlength="100" value="${u.specialization || ''}"></div>
    <div class="col-md-6 staff-license"><label class="form-label" for="sf-li">${t('f.license')}</label><input class="form-control" id="sf-li" name="license_number" maxlength="50" value="${u.doctor_license || u.pharmacist_license || ''}"></div>
  </div>`;
}

function toggleRoleFields(form, role) {
  $$('.staff-doctor', form).forEach((el) => el.classList.toggle('d-none', role !== 'doctor'));
  $$('.staff-license', form).forEach((el) => el.classList.toggle('d-none', role === 'admin' || role === 'patient'));
}

const initials = (u) => `${u.first_name?.[0] || ''}${u.last_name?.[0] || ''}`.toUpperCase();
const langName = (code) => LANGUAGES.find((l) => l.code === code)?.short || '';

function summaryStrip(summary) {
  const tile = (label, value, sub, icon) => html`<div class="col-6 col-lg">
    <div class="card h-100"><div class="card-body py-3 d-flex align-items-center gap-3">
      <span class="stat-icon bg-primary-subtle text-primary-emphasis"><i class="bi bi-${icon}" aria-hidden="true"></i></span>
      <div><div class="fs-5 fw-semibold lh-1">${value}</div><div class="small text-body-secondary mt-1">${label}</div>
      ${sub ? html`<div class="small text-body-secondary">${sub}</div>` : ''}</div></div></div></div>`;
  const r = (role) => summary.roles[role] || { total: 0, active: 0 };
  return html`<div class="row g-3 mb-3">
    ${tile(t('users.total'), summary.total, t('users.activeCount', { n: summary.active }), 'people')}
    ${['admin', 'doctor', 'pharmacist', 'patient'].map((role) => tile(statusLabel(role), r(role).total, t('users.activeCount', { n: r(role).active }), ROLE_ICON[role]))}
  </div>`;
}

export default async function users(ctx) {
  let page;
  const openCreate = () => formModal({
    title: t('users.createTitle'),
    size: 'modal-lg',
    submitLabel: t('users.create'),
    body: staffForm(),
    onOpen: (form) => {
      toggleRoleFields(form, form.elements.role.value);
      form.elements.role.addEventListener('change', (e) => toggleRoleFields(form, e.target.value));
    },
    onSubmit: async (data) => {
      const res = await api.post('/users', compact(data));
      page.reload();
      showSecret(t('users.createdTitle'), t('users.createdIntro', { username: res.data.username }), t('status.tempPassword'), res.temporaryPassword);
    },
  });

  page = await listPage(ctx, {
    title: t('users.title'),
    subtitle: t('users.subtitle'),
    actions: html`<button class="btn btn-primary" id="new-user"><i class="bi bi-person-plus me-1" aria-hidden="true"></i>${t('users.new')}</button>`,
    tabs: {
      name: 'role',
      items: [['', t('users.tabAll')], ['admin', statusLabel('admin')], ['doctor', statusLabel('doctor')], ['pharmacist', statusLabel('pharmacist')], ['patient', statusLabel('patient')]],
    },
    tabCounts: (res) => ({
      '': res.summary.total,
      ...Object.fromEntries(Object.entries(res.summary.roles).map(([k, v]) => [k, v.total])),
    }),
    summary: (res) => summaryStrip(res.summary),
    filters: html`${searchInput(t('users.searchPh'))}
      ${selectFilter('status', t('f.status'), [['active', statusLabel('active')], ['inactive', statusLabel('inactive')]])}`,
    sort: { key: 'created', dir: 'desc' },
    pageSize: 10,
    load: (p) => api.get('/users', p),
    empty: t('users.empty'),
    columns: [
      {
        label: t('f.name'), sort: 'name',
        render: (u) => html`<div class="d-flex align-items-center gap-2 min-w-0">
          <span class="avatar flex-shrink-0" aria-hidden="true">${initials(u)}</span>
          <div class="min-w-0"><div class="fw-semibold text-truncate">${fullName(u.first_name, u.last_name)}
            ${u.id === ctx.user.id ? html`<span class="badge text-bg-light border fw-normal ms-1">${t('users.you')}</span>` : ''}</div>
          <div class="small text-body-secondary text-truncate">@${u.username}</div></div></div>`,
      },
      {
        label: t('f.role'), sort: 'role', class: 'd-none d-sm-table-cell',
        render: (u) => html`${badge(u.role)}${u.specialization ? html`<div class="small text-body-secondary">${u.specialization}</div>` : ''}
          ${u.self_registered ? html`<div class="small text-body-secondary">${t('users.selfRegistered')}</div>` : ''}`,
      },
      {
        label: t('f.contact'), class: 'd-none d-md-table-cell',
        render: (u) => html`<div class="small text-break">${u.email}</div><div class="small text-body-secondary">${u.phone || ''}</div>`,
      },
      { label: t('f.language'), class: 'd-none d-xl-table-cell', render: (u) => html`<span class="badge text-bg-light border fw-normal">${langName(u.language)}</span>` },
      {
        label: t('f.status'), sort: 'status',
        render: (u) => html`${badge(u.is_active ? 'active' : 'inactive')}${u.must_change_password ? html`<div class="small text-body-secondary">${t('status.tempPassword')}</div>` : ''}`,
      },
      {
        label: t('f.lastLogin'), sort: 'last_login', class: 'd-none d-lg-table-cell',
        render: (u) => html`<span class="small text-nowrap">${u.last_login_at ? fmtDateTime(u.last_login_at) : t('ui.never')}</span>`,
      },
      {
        label: t('f.created'), sort: 'created', class: 'd-none d-xxl-table-cell',
        render: (u) => html`<span class="small text-nowrap">${fmtDateTime(u.created_at)}</span>`,
      },
      {
        label: raw(`<span class="visually-hidden">${t('ui.actions')}</span>`), class: 'text-end',
        render: (u) => html`<div class="dropdown">
          <button class="btn btn-sm btn-light" data-bs-toggle="dropdown" data-bs-popper-config='{"strategy":"fixed"}' aria-expanded="false" aria-label="${t('ui.actions')}: ${u.username}">
            <i class="bi bi-three-dots" aria-hidden="true"></i></button>
          <ul class="dropdown-menu dropdown-menu-end">
            ${u.role !== 'patient'
              ? html`<li><button class="dropdown-item" data-edit="${u.id}"><i class="bi bi-pencil me-2" aria-hidden="true"></i>${t('ui.edit')}</button></li>`
              : html`<li><a class="dropdown-item" href="#/patients/${u.patient_id}"><i class="bi bi-box-arrow-up-right me-2" aria-hidden="true"></i>${t('users.openPatient')}</a></li>`}
            <li><button class="dropdown-item" data-reset="${u.id}"><i class="bi bi-key me-2" aria-hidden="true"></i>${t('users.reset')}</button></li>
            ${u.id === ctx.user.id ? '' : html`<li><hr class="dropdown-divider"></li>
              <li><button class="dropdown-item ${u.is_active ? 'text-danger' : 'text-success'}" data-toggle="${u.id}">
                <i class="bi bi-${u.is_active ? 'person-x' : 'person-check'} me-2" aria-hidden="true"></i>${u.is_active ? t('users.deactivate') : t('users.activate')}</button></li>`}
          </ul></div>`,
      },
    ],
    csv: {
      filename: 'users.csv',
      columns: [
        { label: t('f.username'), value: (u) => u.username }, { label: t('f.name'), value: (u) => fullName(u.first_name, u.last_name) },
        { label: t('f.role'), value: (u) => statusLabel(u.role) }, { label: t('f.email'), value: (u) => u.email }, { label: t('f.phone'), value: (u) => u.phone },
        { label: t('f.language'), value: (u) => u.language },
        { label: t('f.status'), value: (u) => statusLabel(u.is_active ? 'active' : 'inactive') }, { label: t('f.lastLogin'), value: (u) => u.last_login_at },
        { label: t('f.created'), value: (u) => u.created_at },
      ],
    },
    onRendered: (rows, el, reload) => {
      const find = (id) => rows.find((r) => r.id === +id);
      $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => {
        const u = find(b.dataset.edit);
        formModal({
          title: t('users.editTitle', { name: u.username }), size: 'modal-lg', body: staffForm(u),
          onOpen: (form) => toggleRoleFields(form, u.role),
          onSubmit: async (data) => { const res = await api.put(`/users/${u.id}`, data); toast(res.message); reload(); },
        });
      }));
      $$('[data-toggle]', el).forEach((b) => b.addEventListener('click', async () => {
        const u = find(b.dataset.toggle);
        const ok = await confirmDialog({
          title: u.is_active ? t('users.deactivateTitle') : t('users.activateTitle'),
          message: u.is_active ? t('users.deactivateConfirm', { username: u.username }) : t('users.activateConfirm', { username: u.username }),
          confirmLabel: u.is_active ? t('users.deactivate') : t('users.activate'), danger: Boolean(u.is_active),
        });
        if (!ok) return;
        const res = await api.patch(`/users/${u.id}/status`, { is_active: !u.is_active });
        toast(res.message); reload();
      }));
      $$('[data-reset]', el).forEach((b) => b.addEventListener('click', async () => {
        const u = find(b.dataset.reset);
        const ok = await confirmDialog({ title: t('users.resetTitle'), message: t('users.resetConfirm', { username: u.username }), confirmLabel: t('users.reset'), danger: true });
        if (!ok) return;
        const res = await api.post(`/users/${u.id}/reset-password`);
        reload();
        showSecret(t('users.resetTitle'), t('users.resetDone', { username: u.username }), t('status.tempPassword'), res.temporaryPassword);
      }));
    },
  });
  document.getElementById('new-user').addEventListener('click', openCreate);
}
