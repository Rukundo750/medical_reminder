/**
 * Generic list page: header, optional tabs and summary, filter bar with live
 * search, sortable table, numbered pagination with page size, CSV export.
 *
 * listPage(ctx, {
 *   title, subtitle, actions (html),
 *   tabs: { name, items: [[value, label]] },           // e.g. role tabs
 *   filters: html of inputs/selects with name attributes,
 *   load(params) -> Promise<{ data, pagination, ...extra }>,
 *   columns: [{ label, render(row), class, sort }],
 *   sort: { key, dir },                                  // default sort (enables sortable headers)
 *   pageSize: 25, pageSizes: [10, 25, 50, 100],
 *   summary(res) -> html                                 // rendered above the table
 *   csv: { filename, columns: [{ label, value(row) }] },
 *   empty, onRendered(rows, container, reload, res),
 * })
 *
 * The current filters, page, size and sort are kept in the URL (#/route?…)
 * so a refresh or a shared link shows the same list.
 */
import {
  html, mount, $, $$, spinner, errorBox, table, pager, exportCsv, t,
} from '../core/ui.js';

const DEFAULT_SIZES = [10, 25, 50, 100];

function syncUrl(params) {
  const route = window.location.hash.split('?')[0] || '#/';
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== '' && v !== undefined && v !== null && !(k === 'page' && +v === 1)) q.set(k, v);
  }
  const s = q.toString();
  window.history.replaceState(null, '', `${route}${s ? `?${s}` : ''}`);
}

export async function listPage(ctx, opts) {
  const sizes = opts.pageSizes || DEFAULT_SIZES;
  const params = {
    page: 1,
    limit: opts.pageSize || 25,
    ...(opts.sort ? { sort: opts.sort.key, dir: opts.sort.dir } : {}),
    ...ctx.query,
  };
  params.page = Math.max(1, parseInt(params.page, 10) || 1);
  params.limit = sizes.includes(+params.limit) ? +params.limit : (opts.pageSize || 25);

  mount(ctx.el, html`
    <div class="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3">
      <div class="min-w-0"><h1 class="page-title mb-1">${opts.title}</h1>${opts.subtitle ? html`<p class="text-body-secondary mb-0">${opts.subtitle}</p>` : ''}</div>
      <div class="d-flex flex-wrap gap-2">
        ${opts.csv ? html`<button class="btn btn-light" id="csv-btn"><i class="bi bi-download me-1" aria-hidden="true"></i>${t('ui.exportCsv')}</button>` : ''}
        ${opts.actions || ''}
      </div>
    </div>
    <div id="list-summary"></div>
    <div class="card">
      ${opts.tabs ? html`<div class="card-header pb-0 border-bottom-0 bg-transparent">
        <ul class="nav nav-underline flex-nowrap overflow-x-auto list-tabs" role="tablist">${opts.tabs.items.map(([value, label]) => html`
          <li class="nav-item" role="presentation"><button type="button" class="nav-link" role="tab" data-tab="${value}">${label}
            <span class="badge rounded-pill text-bg-light border ms-1 fw-normal" data-tab-count="${value}"></span></button></li>`)}</ul></div>` : ''}
      ${opts.filters ? html`<form class="card-body border-bottom py-3" id="filter-form" role="search">
        <div class="row g-2 align-items-end">${opts.filters}
          <div class="col-auto"><button class="btn btn-link px-1" type="reset"><i class="bi bi-x-circle me-1" aria-hidden="true"></i>${t('ui.clear')}</button></div></div></form>` : ''}
      <div class="card-body" id="list-results" aria-live="polite"></div>
    </div>`);

  const results = $('#list-results', ctx.el);
  const form = $('#filter-form', ctx.el);
  let lastRows = [];
  let requestId = 0;

  if (form) {
    for (const el of form.elements) if (el.name && params[el.name] !== undefined) el.value = params[el.name];
  }

  function markTabs() {
    if (!opts.tabs) return;
    $$('[data-tab]', ctx.el).forEach((b) => {
      const active = (params[opts.tabs.name] || '') === b.dataset.tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  async function reload() {
    const id = ++requestId;
    markTabs();
    syncUrl(params);
    if (!results.children.length) mount(results, spinner());
    else results.classList.add('opacity-50');
    try {
      const res = await opts.load(params);
      if (id !== requestId) return; // a newer request is running
      // The current page may no longer exist (e.g. after a search or a deletion).
      if (res.pagination && params.page > res.pagination.pages) { params.page = res.pagination.pages; reload(); return; }
      lastRows = res.data;
      if (opts.summary) mount($('#list-summary', ctx.el), opts.summary(res));
      if (opts.tabCounts) {
        const counts = opts.tabCounts(res);
        $$('[data-tab-count]', ctx.el).forEach((el) => { el.textContent = counts[el.dataset.tabCount] ?? ''; });
      }
      mount(results, html`${table(opts.columns, res.data, {
        empty: opts.empty,
        sort: opts.sort ? { key: params.sort, dir: params.dir } : null,
      })}${res.data.length ? pager(res.pagination, { sizes }) : ''}`);
      $$('[data-page]', results).forEach((b) => b.addEventListener('click', () => {
        params.page = +b.dataset.page;
        reload();
        ctx.el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }));
      $('[data-page-size]', results)?.addEventListener('change', (e) => { params.limit = +e.target.value; params.page = 1; reload(); });
      $$('[data-sort]', results).forEach((b) => b.addEventListener('click', () => {
        const key = b.dataset.sort;
        params.dir = params.sort === key && params.dir === 'asc' ? 'desc' : 'asc';
        params.sort = key;
        params.page = 1;
        reload();
      }));
      opts.onRendered?.(res.data, results, reload, res);
    } catch (err) {
      if (id === requestId) mount(results, errorBox(err));
    } finally {
      if (id === requestId) results.classList.remove('opacity-50');
    }
  }

  function readForm() {
    for (const el of form.elements) if (el.name) params[el.name] = el.value.trim();
    params.page = 1;
  }

  if (form) {
    let timer;
    form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(timer); readForm(); reload(); });
    // Live search while typing (debounced) and instant apply for selects/dates.
    form.addEventListener('input', (e) => {
      if (e.target.type !== 'search' && e.target.name !== 'search') return;
      clearTimeout(timer);
      timer = setTimeout(() => { readForm(); reload(); }, 350);
    });
    form.addEventListener('change', (e) => {
      if (e.target.name === 'search') return;
      readForm();
      reload();
    });
    form.addEventListener('reset', () => {
      setTimeout(() => { readForm(); reload(); });
    });
  }
  if (opts.tabs) {
    $$('[data-tab]', ctx.el).forEach((b) => b.addEventListener('click', () => {
      params[opts.tabs.name] = b.dataset.tab;
      params.page = 1;
      reload();
    }));
  }
  if (opts.csv) {
    $('#csv-btn', ctx.el).addEventListener('click', async () => {
      // Export up to 100 rows matching the current filters and sort.
      const res = await opts.load({ ...params, page: 1, limit: 100 });
      exportCsv(opts.csv.filename, opts.csv.columns, res.data);
    });
  }
  await reload();
  return { reload, rows: () => lastRows, params };
}

export const searchInput = (placeholder) => html`<div class="col-12 col-md-5 col-lg-4">
  <label class="form-label small mb-1" for="list-search">${t('ui.search')}</label>
  <div class="input-group"><span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span>
  <input class="form-control" type="search" id="list-search" name="search" placeholder="${placeholder || t('ui.searchPlaceholder')}" maxlength="100" autocomplete="off"></div></div>`;

export const selectFilter = (name, label, options) => html`<div class="col-6 col-md-auto">
  <label class="form-label small mb-1" for="f-${name}">${label}</label>
  <select class="form-select" name="${name}" id="f-${name}"><option value="">${t('ui.all')}</option>
    ${options.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>`;

export const dateFilters = () => html`<div class="col-6 col-md-auto"><label class="form-label small mb-1" for="f-from">${t('ui.from')}</label>
  <input type="date" class="form-control" name="from" id="f-from"></div>
  <div class="col-6 col-md-auto"><label class="form-label small mb-1" for="f-to">${t('ui.to')}</label>
  <input type="date" class="form-control" name="to" id="f-to"></div>`;
