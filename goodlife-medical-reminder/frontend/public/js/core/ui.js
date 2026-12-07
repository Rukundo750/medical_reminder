/**
 * UI helpers. All dynamic text goes through the `html` tagged template, which
 * HTML-escapes every interpolated value (XSS protection, SRS 4.1). Only
 * values wrapped with raw() - fragments we built ourselves - are inserted as-is.
 */

import { t, formatDate, formatDateTime } from './i18n.js';

export { t };

// ---------------------------------------------------------------- templating
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);

export function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderValue(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(renderValue).join('');
  return esc(v);
}

export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => { out += s + (i < values.length ? renderValue(values[i]) : ''); });
  return new Raw(out);
}

export function mount(el, content) {
  el.innerHTML = renderValue(content);
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------------------------------------------------------------- formatting
// Values from the API are clinic-local strings 'YYYY-MM-DD HH:MM:SS'; they are
// formatted in the user's language without time-zone conversion.
export function fmtDate(value) {
  return value ? formatDate(value, { weekday: true }) : t('ui.none');
}

export function fmtDateTime(value) {
  return value ? formatDateTime(value) : t('ui.none');
}

const parts = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(value || '');
  return m ? { time: m[4] ? `${m[4]}:${m[5]}` : null } : null;
};

export const fmtTime = (value) => parts(value)?.time || (value || '').slice(0, 5) || '—';
export const fullName = (first, last) => [first, last].filter(Boolean).join(' ');
export const titleCase = (s) => String(s || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const drName = (first, last) => t('ui.dr', { name: fullName(first, last) });

/** Local 'YYYY-MM-DD' of the browser (forms only; the server validates). */
export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- badges
const BADGE = {
  active: 'success', scheduled: 'primary', pending: 'warning', sent: 'success', completed: 'secondary',
  cancelled: 'secondary', discontinued: 'dark', on_hold: 'warning', failed: 'danger', expired: 'secondary',
  skipped: 'light', taken: 'success', not_taken: 'danger', acknowledged: 'info', unconfirmed: 'warning',
  processing: 'info', inactive: 'secondary', overdue: 'danger', upcoming: 'primary',
  admin: 'dark', doctor: 'primary', pharmacist: 'info', patient: 'success',
  medication: 'primary', appointment: 'info', refill: 'warning', system: 'secondary', account: 'secondary',
  sms: 'dark', email: 'primary', in_app: 'success', due: 'warning',
};

/** Translated label of a status / role / type value. */
export function statusLabel(status) {
  const key = `status.${status}`;
  const label = t(key);
  return label === key ? titleCase(status) : label;
}

export function badge(status, label) {
  const color = BADGE[status] || 'secondary';
  return html`<span class="badge badge-dot text-bg-${color}">${label || statusLabel(status)}</span>`;
}

// ---------------------------------------------------------------- feedback
export function toast(message, type = 'success') {
  let box = $('#toast-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast-box';
    box.className = 'toast-container position-fixed top-0 end-0 p-3';
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  const color = { success: 'success', error: 'danger', info: 'primary', warning: 'warning' }[type] || 'primary';
  el.className = `toast align-items-center text-bg-${color} border-0`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  mount(el, html`<div class="d-flex"><div class="toast-body">${message}</div>
    <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="${t('ui.close')}"></button></div>`);
  box.appendChild(el);
  const bsToast = new window.bootstrap.Toast(el, { delay: type === 'error' ? 7000 : 4000 });
  el.addEventListener('hidden.bs.toast', () => el.remove());
  bsToast.show();
}

export const spinner = () => html`<div class="text-center py-5 text-body-secondary"><div class="spinner-border spinner-border-sm" role="status"></div>
  <div class="mt-2 small">${t('ui.loading')}</div></div>`;

export const emptyState = (text, icon = 'inbox') => html`<div class="empty-state">
  <span class="empty-icon"><i class="bi bi-${icon}" aria-hidden="true"></i></span><div>${text}</div></div>`;

export function errorBox(err) {
  return html`<div class="alert alert-danger"><i class="bi bi-exclamation-triangle me-2"></i>${err.message || err}</div>`;
}

// ---------------------------------------------------------------- forms
export function formData(form) {
  const data = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') data[el.name] = el.checked;
    else if (el.type === 'number') data[el.name] = el.value === '' ? null : Number(el.value);
    else data[el.name] = el.value.trim();
  }
  return data;
}

/** Drop empty strings so optional fields are not sent. */
export function compact(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== null && v !== undefined));
}

export function clearErrors(form) {
  $$('.is-invalid', form).forEach((el) => el.classList.remove('is-invalid'));
  $$('.invalid-feedback.dynamic', form).forEach((el) => el.remove());
  const alert = $('.form-alert', form);
  if (alert) alert.remove();
}

/** Show API validation errors next to the matching fields. */
export function showErrors(form, err) {
  clearErrors(form);
  const unmatched = [];
  for (const e of err.errors || []) {
    const field = form.elements[e.field] || $(`[data-field="${e.field}"]`, form);
    if (field && field.classList) {
      field.classList.add('is-invalid');
      const fb = document.createElement('div');
      fb.className = 'invalid-feedback dynamic';
      fb.textContent = e.message;
      (field.closest('.input-group') || field).insertAdjacentElement('afterend', fb);
    } else unmatched.push(e.message);
  }
  if (!err.errors?.length || unmatched.length) {
    const div = document.createElement('div');
    div.className = 'alert alert-danger form-alert py-2';
    div.textContent = unmatched.length ? unmatched.join(' ') : err.message;
    form.prepend(div);
  }
  const first = $('.is-invalid', form);
  if (first) first.focus();
}

/** Disable a submit button while a request runs. */
export async function busy(button, work) {
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>${esc(t('ui.saving'))}`;
  try { return await work(); } finally { button.disabled = false; button.innerHTML = original; }
}

// ---------------------------------------------------------------- modals
/**
 * Open a modal with a form. onSubmit(data, form) should return a promise;
 * the modal closes when it resolves, and shows field errors when it rejects.
 */
export function formModal({ title, body, submitLabel = t('ui.save'), size = '', onSubmit, onOpen }) {
  const wrap = document.createElement('div');
  mount(wrap, html`<div class="modal fade" tabindex="-1" aria-labelledby="modal-title">
    <div class="modal-dialog modal-dialog-scrollable ${size}"><form class="modal-content" novalidate>
      <div class="modal-header"><h5 class="modal-title" id="modal-title">${title}</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="${t('ui.close')}"></button></div>
      <div class="modal-body">${body}</div>
      <div class="modal-footer">
        <button type="button" class="btn btn-light" data-bs-dismiss="modal">${submitLabel ? t('ui.cancel') : t('ui.close')}</button>
        ${submitLabel ? html`<button type="submit" class="btn btn-primary">${submitLabel}</button>` : ''}
      </div></form></div></div>`);
  const modalEl = wrap.firstElementChild;
  document.body.appendChild(modalEl);
  const modal = new window.bootstrap.Modal(modalEl);
  const form = $('form', modalEl);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button[type=submit]', form);
    try {
      await busy(btn, () => onSubmit(formData(form), form));
      modal.hide();
    } catch (err) {
      if (err?.status !== undefined || err?.errors) showErrors(form, err);
      else showErrors(form, { message: err.message || String(err) });
    }
  });
  modalEl.addEventListener('hidden.bs.modal', () => modalEl.remove());
  modalEl.addEventListener('shown.bs.modal', () => {
    const first = $('input:not([type=hidden]),select,textarea', form);
    if (first) first.focus();
  });
  if (onOpen) onOpen(form, modal);
  modal.show();
  return { modal, form };
}

export function confirmDialog({ title, message, confirmLabel = t('ui.confirm'), danger = false, extra }) {
  return new Promise((resolve) => {
    let confirmed = false;
    const { form } = formModal({
      title,
      body: html`<p class="mb-2">${message}</p>${extra || ''}`,
      submitLabel: confirmLabel,
      onSubmit: async (data) => { confirmed = data; },
      onOpen: (f, modal) => {
        if (danger) $('button[type=submit]', f).className = 'btn btn-danger';
        f.closest('.modal').addEventListener('hidden.bs.modal', () => resolve(confirmed || null));
        return modal;
      },
    });
    return form;
  });
}

/** Show a one-time secret (temporary password) to the administrator. */
export function showSecret(title, intro, label, secret) {
  formModal({
    title,
    submitLabel: '',
    body: html`<p>${intro}</p>
      <div class="input-group"><span class="input-group-text">${label}</span>
        <input class="form-control font-monospace" readonly value="${secret}" aria-label="${label}">
        <button type="button" class="btn btn-outline-primary copy-btn"><i class="bi bi-clipboard"></i> ${t('ui.copy')}</button></div>
      <div class="form-text text-danger mt-2"><i class="bi bi-shield-lock"></i> ${t('ui.secretOnce')}</div>`,
    onOpen: (form) => {
      $('.copy-btn', form).addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(secret); toast(t('ui.copied'), 'info'); } catch { $('input', form).select(); }
      });
    },
  });
}

// ---------------------------------------------------------------- tables
/**
 * Render a table. columns: [{ label, render(row) -> html|string, class, sort }]
 * A column with `sort` (a server sort key) gets a clickable header when
 * options.sort is given: { key, dir } of the current sort.
 */
export function table(columns, rows, { empty, rowAttrs, sort } = {}) {
  if (!rows.length) return emptyState(empty || t('ui.noRecords'));
  const head = (c) => {
    if (!c.sort || !sort) return html`<th scope="col" class="${c.class || ''}">${c.label}</th>`;
    const active = sort.key === c.sort;
    const icon = active ? (sort.dir === 'asc' ? 'sort-up' : 'sort-down') : 'chevron-expand';
    return html`<th scope="col" class="${c.class || ''}" aria-sort="${active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}">
      <button type="button" class="btn btn-link p-0 text-reset text-decoration-none fw-semibold th-sort" data-sort="${c.sort}"
        aria-label="${t('ui.sortBy', { col: c.label })}">${c.label} <i class="bi bi-${icon} ${active ? '' : 'opacity-50'}" aria-hidden="true"></i></button></th>`;
  };
  return html`<div class="table-responsive"><table class="table table-hover align-middle mb-0">
    <thead class="table-light"><tr>${columns.map(head)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr ${rowAttrs ? raw(rowAttrs(r)) : ''}>${columns.map((c) => html`<td class="${c.class || ''}">${c.render(r)}</td>`)}</tr>`)}</tbody>
  </table></div>`;
}

/** Page numbers to show: 1 … 4 5 [6] 7 8 … 20 */
function pageList(page, pages) {
  const set = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => set.add(n));
  if (page >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach((n) => set.add(n));
  const list = [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  list.forEach((n, i) => { if (i && n - list[i - 1] > 1) out.push(null); out.push(n); });
  return out;
}

/**
 * Pagination bar: "Showing 1–25 of 132", page size selector, numbered pages.
 * Buttons carry data-page; the size selector has data-page-size.
 */
export function pager(p, { sizes } = {}) {
  if (!p) return '';
  const from = p.total ? (p.page - 1) * p.limit + 1 : 0;
  const to = Math.min(p.page * p.limit, p.total);
  const item = (n, label, { disabled, active, aria, cls = '' } = {}) => html`<li class="page-item ${cls} ${disabled ? 'disabled' : ''} ${active ? 'active' : ''}">
    <button type="button" class="page-link" data-page="${n}" ${disabled ? 'disabled' : ''} ${active ? raw('aria-current="page"') : ''}
      aria-label="${aria || t('ui.page', { n })}">${label}</button></li>`;
  return html`<div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2 mt-3 pt-3 border-top">
    <div class="d-flex align-items-center gap-3 small text-body-secondary">
      <span>${t('ui.showing', { from, to, total: p.total })}</span>
      ${sizes ? html`<label class="d-flex align-items-center gap-2 mb-0"><span class="text-nowrap">${t('ui.rowsPerPage')}</span>
        <select class="form-select form-select-sm w-auto" data-page-size>${sizes.map((n) => html`<option value="${n}" ${n === p.limit ? 'selected' : ''}>${n}</option>`)}</select></label>` : ''}
    </div>
    ${p.pages > 1 ? html`<nav aria-label="${t('ui.pagination')}"><ul class="pagination pagination-sm mb-0 flex-wrap">
      ${item(1, raw('<i class="bi bi-chevron-double-left"></i>'), { disabled: p.page <= 1, aria: t('ui.first') })}
      ${item(p.page - 1, raw('<i class="bi bi-chevron-left"></i>'), { disabled: p.page <= 1, aria: t('ui.prev') })}
      ${pageList(p.page, p.pages).map((n) => (n === null
        ? html`<li class="page-item disabled d-none d-sm-block"><span class="page-link">…</span></li>`
        : item(n, n, { active: n === p.page, cls: Math.abs(n - p.page) > 1 && n !== 1 && n !== p.pages ? 'd-none d-sm-block' : '' })))}
      ${item(p.page + 1, raw('<i class="bi bi-chevron-right"></i>'), { disabled: p.page >= p.pages, aria: t('ui.next') })}
      ${item(p.pages, raw('<i class="bi bi-chevron-double-right"></i>'), { disabled: p.page >= p.pages, aria: t('ui.last') })}
    </ul></nav>` : ''}
  </div>`;
}

/** Export rows to a CSV file (reports, FR-13). */
export function exportCsv(filename, columns, rows) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // prevent spreadsheet formula injection
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => cell(c.label)).join(','), ...rows.map((r) => columns.map((c) => cell(c.value(r))).join(','))];
  const blob = new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function statCard(label, value, icon, color = 'primary', href) {
  const inner = html`<div class="card stat-card stat-${color} h-100${href ? ' stat-link' : ''}"><div class="card-body d-flex align-items-center">
      <div class="stat-icon me-3"><i class="bi bi-${icon}" aria-hidden="true"></i></div>
      <div class="min-w-0 flex-grow-1"><div class="stat-value">${value ?? 0}</div><div class="stat-label">${label}</div></div>
      ${href ? html`<i class="bi bi-arrow-up-right stat-go" aria-hidden="true"></i>` : ''}
    </div></div>`;
  return href ? html`<a href="${href}" class="text-reset text-decoration-none d-block h-100">${inner}</a>` : inner;
}

export function card(title, body, { action, icon } = {}) {
  return html`<div class="card h-100">
    <div class="card-header d-flex justify-content-between align-items-center gap-2">
      <h2 class="card-title-sm mb-0">${icon ? html`<span class="card-icon"><i class="bi bi-${icon}" aria-hidden="true"></i></span>` : ''}${title}</h2>${action || ''}</div>
    <div class="card-body">${body}</div></div>`;
}

/**
 * Horizontal bar list (one series, one hue): label, thin bar, value.
 * rows: [{ label (html|string), value, title }]. Values are in text colour;
 * the label carries identity, so colour is never the only cue.
 */
export function barList(rows, { empty } = {}) {
  if (!rows.length) return emptyState(empty || t('ui.noRecords'));
  const max = Math.max(...rows.map((r) => Number(r.value) || 0), 1);
  return html`<ul class="bar-list">${rows.map((r) => html`<li title="${r.title || ''}">
    <div class="bar-head"><span class="bar-label">${r.label}</span><span class="bar-value">${r.value}</span></div>
    <div class="bar-track"><span class="bar-fill w-pct" data-pct="${Math.round(((Number(r.value) || 0) / max) * 100)}"></span></div></li>`)}</ul>`;
}

/** Apply data-pct widths (CSP forbids inline style attributes, but CSSOM is allowed). */
export function applyBars(root) {
  root.querySelectorAll('.bar-fill[data-pct]').forEach((el) => { el.style.width = `${Math.max(2, +el.dataset.pct)}%`; });
}
