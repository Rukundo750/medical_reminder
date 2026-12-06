/**
 * Patient: in-app notification feed. Staff: delivery log of all channels
 * (FR-08). Simulated SMS are always labelled as simulated (rule 12).
 */
import { api } from '../core/api.js';
import {
  html, mount, $, $$, badge, fmtDateTime, fullName, statusLabel, toast, spinner, errorBox, emptyState, pager, t,
} from '../core/ui.js';
import { listPage, selectFilter, dateFilters } from './list.js';

const TYPE_ICON = {
  medication: 'capsule', appointment: 'calendar-event', refill: 'arrow-repeat', account: 'person-check', system: 'info-circle',
};
const opts = (list) => list.map((s) => [s, statusLabel(s)]);

async function patientFeed(ctx) {
  const state = { page: 1, unread: '' };
  mount(ctx.el, html`
    <div class="page-head d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
      <div><h1 class="page-title mb-1">${t('notif.title')}</h1><p class="text-body-secondary mb-0">${t('notif.sub')}</p></div>
      <div class="d-flex flex-wrap gap-2">
        <div class="btn-group" role="group" aria-label="${t('notif.filter')}">
          <button class="btn btn-outline-secondary active" data-filter="">${t('ui.all')}</button>
          <button class="btn btn-outline-secondary" data-filter="1">${t('notif.unread')}</button></div>
        <button class="btn btn-outline-primary" id="read-all"><i class="bi bi-check2-all me-1" aria-hidden="true"></i>${t('notif.readAll')}</button>
      </div></div>
    <div class="card"><div id="feed"></div></div>`);
  const feed = $('#feed', ctx.el);

  async function load() {
    mount(feed, spinner());
    try {
      const res = await api.get('/notifications', { page: state.page, unread: state.unread });
      if (!res.data.length) { mount(feed, emptyState(t('notif.none'), 'bell')); return; }
      mount(feed, html`<ul class="list-group list-group-flush">${res.data.map((n) => html`
        <li class="list-group-item notif-item ${n.read_at ? '' : 'unread'} d-flex gap-3 align-items-start">
          <i class="bi bi-${TYPE_ICON[n.notification_type] || 'info-circle'} fs-4 text-primary" aria-hidden="true"></i>
          <div class="flex-grow-1 min-w-0">
            <div class="d-flex justify-content-between gap-2"><div class="fw-medium">${n.subject || t('notif.default')}</div>
              <small class="text-body-secondary text-nowrap">${fmtDateTime(n.created_at)}</small></div>
            <div class="small">${n.message}</div>
            ${n.reminder_id && n.reminder_status === 'sent' && !n.patient_response ? html`<a href="#/dashboard" class="small">${t('notif.confirmDash')}</a>` : ''}
            ${n.patient_response ? html`<div class="mt-1">${badge(n.patient_response)}</div>` : ''}
          </div>
          ${n.read_at ? '' : html`<button class="btn btn-sm btn-link" data-read="${n.id}">${t('notif.markRead')}</button>`}
        </li>`)}</ul><div class="px-3 pb-3">${pager(res.pagination)}</div>`);
      $$('[data-read]', feed).forEach((b) => b.addEventListener('click', async () => {
        await api.patch(`/notifications/${b.dataset.read}/read`);
        ctx.refreshBell(); load();
      }));
      $$('[data-page]', feed).forEach((b) => b.addEventListener('click', () => { state.page = +b.dataset.page; load(); }));
    } catch (err) { mount(feed, errorBox(err)); }
  }

  $$('[data-filter]', ctx.el).forEach((b) => b.addEventListener('click', () => {
    $$('[data-filter]', ctx.el).forEach((x) => x.classList.toggle('active', x === b));
    state.unread = b.dataset.filter; state.page = 1; load();
  }));
  $('#read-all', ctx.el).addEventListener('click', async () => {
    const res = await api.patch('/notifications/read-all');
    toast(res.message); ctx.refreshBell(); load();
  });
  await load();
}

async function deliveryLog(ctx) {
  await listPage(ctx, {
    title: t('notif.logTitle'),
    subtitle: t('notif.logSub'),
    filters: html`${selectFilter('channel', t('f.channel'), [['in_app', statusLabel('in_app')], ['sms', t('notif.smsSim')], ['email', statusLabel('email')]])}
      ${selectFilter('status', t('f.status'), opts(['sent', 'failed', 'skipped', 'pending']))}
      ${selectFilter('type', t('f.type'), opts(['medication', 'appointment', 'refill', 'account', 'system']))}
      ${dateFilters()}`,
    load: (p) => api.get('/notifications', p),
    empty: t('notif.empty'),
    columns: [
      { label: t('f.created'), render: (n) => html`<span class="text-nowrap small">${fmtDateTime(n.created_at)}</span>` },
      { label: t('f.recipient'), render: (n) => html`${fullName(n.patient_first_name, n.patient_last_name)}<div class="small text-body-secondary">${n.patient_number || ''}</div><div class="small text-body-secondary text-break">${n.recipient || ''}</div>` },
      { label: t('f.channel'), render: (n) => html`${badge(n.channel)}${n.is_simulated ? html`<div><span class="badge text-bg-warning simulated-tag">${t('status.simulated')}</span></div>` : ''}` },
      { label: t('f.type'), render: (n) => badge(n.notification_type) },
      { label: t('f.message'), render: (n) => html`<div class="small">${n.message}</div>` },
      { label: t('f.status'), render: (n) => html`${badge(n.status)}${n.error_message ? html`<div class="small text-danger">${n.error_message}</div>` : ''}` },
    ],
    csv: {
      filename: 'notification-history.csv',
      columns: [
        { label: t('f.created'), value: (n) => n.created_at }, { label: t('f.patientNo'), value: (n) => n.patient_number },
        { label: t('f.channel'), value: (n) => statusLabel(n.channel) }, { label: t('status.simulated'), value: (n) => (n.is_simulated ? t('ui.yes') : t('ui.no')) },
        { label: t('f.type'), value: (n) => statusLabel(n.notification_type) }, { label: t('f.recipient'), value: (n) => n.recipient },
        { label: t('f.message'), value: (n) => n.message }, { label: t('f.status'), value: (n) => statusLabel(n.status) }, { label: t('f.details'), value: (n) => n.error_message },
      ],
    },
  });
}

export default async function notifications(ctx) {
  return ctx.user.role === 'patient' ? patientFeed(ctx) : deliveryLog(ctx);
}
