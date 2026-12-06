/**
 * Website sharing: QR code + copy / download / native share / WhatsApp / email.
 * The address always comes from the server (/api/public/config), which only
 * returns a public URL, never localhost.
 */
import { t, applyTranslations } from './i18n.js';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let configPromise = null;
export function loadPublicConfig() {
  if (!configPromise) {
    configPromise = fetch('/api/public/config', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : { data: {} }))
      .then((r) => r.data || {})
      .catch(() => ({}));
  }
  return configPromise;
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers without the async clipboard API / insecure origins.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.className = 'position-fixed top-0 start-0 opacity-0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/**
 * @param {{qrHost:HTMLElement, actionsHost:HTMLElement, siteUrl:string|null}} o
 */
export function renderShare({ qrHost, actionsHost, siteUrl }) {
  if (!siteUrl) {
    qrHost.innerHTML = `
      <div class="qr-frame"><div class="qr-placeholder"><div>
        <i class="bi bi-qr-code fs-1 d-block mb-2" aria-hidden="true"></i>
        <span data-i18n="share.notConfigured"></span></div></div></div>`;
    actionsHost.innerHTML = '<p class="small text-body-secondary mb-0" data-i18n="share.adminHint"></p>';
    applyTranslations(qrHost);
    applyTranslations(actionsHost);
    return;
  }

  qrHost.innerHTML = `<div class="qr-frame"><img src="/api/public/qr.svg" width="200" height="200" data-i18n-aria="share.qrAlt" alt=""></div>`;
  const img = qrHost.querySelector('img');
  const setAlt = () => { img.alt = t('share.qrAlt'); };
  setAlt();

  const canShare = typeof navigator.share === 'function';
  actionsHost.innerHTML = `
    <div class="input-group mb-3">
      <span class="input-group-text"><i class="bi bi-link-45deg" aria-hidden="true"></i></span>
      <input type="text" class="form-control" value="${esc(siteUrl)}" readonly aria-label="URL" data-share-url>
      <button class="btn btn-outline-primary" type="button" data-share-copy>
        <i class="bi bi-clipboard me-1" aria-hidden="true"></i><span data-i18n="share.copy"></span>
      </button>
    </div>
    <div class="d-flex flex-wrap gap-2">
      <a class="btn btn-primary" href="/api/public/qr.png?download=1" download="goodlife-clinics-qr.png">
        <i class="bi bi-download me-1" aria-hidden="true"></i><span data-i18n="share.download"></span></a>
      ${canShare ? '<button type="button" class="btn btn-outline-primary" data-share-native><i class="bi bi-share me-1" aria-hidden="true"></i><span data-i18n="share.native"></span></button>' : ''}
      <a class="btn btn-ghost border" target="_blank" rel="noopener noreferrer" data-share-whatsapp>
        <i class="bi bi-whatsapp me-1" aria-hidden="true"></i><span data-i18n="share.whatsapp"></span></a>
      <a class="btn btn-ghost border" data-share-email>
        <i class="bi bi-envelope me-1" aria-hidden="true"></i><span data-i18n="share.email"></span></a>
    </div>
    <div class="small text-success mt-2 d-none" role="status" data-share-status></div>`;

  const status = actionsHost.querySelector('[data-share-status]');
  const updateLinks = () => {
    const text = `${t('share.message')} ${siteUrl}`;
    actionsHost.querySelector('[data-share-whatsapp]').href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    actionsHost.querySelector('[data-share-email]').href = `mailto:?subject=${encodeURIComponent(t('share.emailSubject'))}&body=${encodeURIComponent(text)}`;
    setAlt();
  };
  updateLinks();
  window.addEventListener('glmr:langchange', updateLinks);

  actionsHost.querySelector('[data-share-copy]').addEventListener('click', async () => {
    if (await copy(siteUrl)) {
      status.textContent = t('share.copied');
      status.classList.remove('d-none');
      setTimeout(() => status.classList.add('d-none'), 2500);
    }
  });
  actionsHost.querySelector('[data-share-url]').addEventListener('focus', (e) => e.target.select());
  const nativeBtn = actionsHost.querySelector('[data-share-native]');
  if (nativeBtn) {
    nativeBtn.addEventListener('click', () => {
      navigator.share({ title: 'GoodLife Clinics', text: t('share.message'), url: siteUrl }).catch(() => {});
    });
  }
  applyTranslations(actionsHost);
}

/** Modal version used inside the signed-in app (top bar "Share website"). */
export async function openShareModal() {
  let modalEl = document.getElementById('share-modal');
  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.className = 'modal fade';
    modalEl.id = 'share-modal';
    modalEl.tabIndex = -1;
    modalEl.setAttribute('aria-labelledby', 'share-modal-title');
    modalEl.innerHTML = `
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h2 class="modal-title h5" id="share-modal-title" data-i18n="share.title"></h2>
            <button type="button" class="btn-close" data-bs-dismiss="modal" data-i18n-aria="share.close"></button>
          </div>
          <div class="modal-body">
            <p class="text-body-secondary small" data-i18n="share.lead"></p>
            <div class="text-center mb-3" data-qr></div>
            <div data-actions></div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modalEl);
    applyTranslations(modalEl);
    const { siteUrl } = await loadPublicConfig();
    renderShare({ qrHost: modalEl.querySelector('[data-qr]'), actionsHost: modalEl.querySelector('[data-actions]'), siteUrl });
  }
  window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
}
