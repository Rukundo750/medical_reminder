/** Administrator: user activity records (FR-13, SRS 4.1). */
import { api } from '../core/api.js';
import {
  html, badge, fmtDateTime, fullName, titleCase, t,
} from '../core/ui.js';
import { listPage, searchInput, dateFilters } from './list.js';

/** Translated action name; unknown actions fall back to Title Case. */
const ENTITY = {
  user: 'f.user', patient: 'status.patient', prescription: 'refill.prescription', appointment: 'status.appointment',
  refill: 'status.refill', medication: 'status.medication', reminder: 'f.reminder', settings: 'nav.settings', system: 'status.system',
};
const entityLabel = (l) => (l.entity_type ? `${ENTITY[l.entity_type] ? t(ENTITY[l.entity_type]) : l.entity_type}${l.entity_id ? ` #${l.entity_id}` : ''}` : t('ui.none'));
const actionLabel = (a) => { const k = `action.${a}`; const v = t(k); return v === k ? titleCase(a) : v; };

export default async function activity(ctx) {
  await listPage(ctx, {
    title: t('act.title'),
    subtitle: t('act.sub'),
    filters: html`${searchInput(t('act.searchPh'))}${dateFilters()}`,
    load: (p) => api.get('/admin/activity-logs', p),
    empty: t('act.empty'),
    columns: [
      { label: t('f.time'), render: (l) => html`<span class="text-nowrap small">${fmtDateTime(l.created_at)}</span>` },
      { label: t('f.user'), render: (l) => (l.username ? html`<div>${fullName(l.first_name, l.last_name)}</div><div class="small text-body-secondary">${l.username} ${badge(l.role)}</div>` : html`<span class="text-body-secondary">${t('act.anonymous')}</span>`) },
      { label: t('f.action'), render: (l) => html`<span class="${l.action.includes('failed') || l.action.includes('blocked') ? 'text-danger fw-medium' : ''}">${actionLabel(l.action)}</span>` },
      { label: t('f.record'), class: 'd-none d-md-table-cell', render: (l) => html`<span class="small">${entityLabel(l)}</span>` },
      { label: t('f.details'), render: (l) => html`<span class="small text-break">${l.details || ''}</span>` },
      { label: t('f.ip'), class: 'd-none d-lg-table-cell', render: (l) => html`<span class="small text-body-secondary">${l.ip_address || ''}</span>` },
    ],
    csv: {
      filename: 'activity-log.csv',
      columns: [
        { label: t('f.time'), value: (l) => l.created_at }, { label: t('f.username'), value: (l) => l.username }, { label: t('f.role'), value: (l) => l.role },
        { label: t('f.action'), value: (l) => actionLabel(l.action) }, { label: t('f.record'), value: (l) => (l.entity_type ? entityLabel(l) : '') }, { label: 'ID', value: (l) => l.entity_id },
        { label: t('f.details'), value: (l) => l.details }, { label: t('f.ip'), value: (l) => l.ip_address },
      ],
    },
  });
}
