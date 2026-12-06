/**
 * First-time user tour: a short role-specific walkthrough shown once after the
 * first sign-in (and after a temporary password was replaced). Finishing or
 * skipping it is saved on the account, so it never appears again.
 */
import { api } from './api.js';
import { t, applyTranslations } from './i18n.js';
import { mountSwitchers } from './prefs.js';

const ICONS = {
  patient: ['house-heart', 'check2-square', 'bell'],
  doctor: ['people', 'prescription2', 'graph-up'],
  pharmacist: ['arrow-repeat', 'clipboard2-pulse', 'capsule'],
  admin: ['person-gear', 'sliders', 'journal-text'],
};

export function startOnboarding(user, onDone) {
  const role = ICONS[user.role] ? user.role : 'patient';
  const steps = [
    { icon: 'stars', title: () => t('onb.welcome', { name: user.first_name }), text: () => t('onb.intro') },
    ...[1, 2, 3].map((n) => ({
      icon: ICONS[role][n - 1],
      title: () => t(`onb.${role}.${n}.title`),
      text: () => t(`onb.${role}.${n}.text`),
    })),
    { icon: 'palette', title: () => t('onb.prefs.title'), text: () => t('onb.prefs.text'), prefs: true },
  ];
  let index = 0;

  const el = document.createElement('div');
  el.className = 'modal fade';
  el.tabIndex = -1;
  el.setAttribute('aria-labelledby', 'onb-title');
  el.setAttribute('data-bs-backdrop', 'static');
  el.innerHTML = `
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="modal-body p-4">
          <div class="onboard-steps mb-4" aria-hidden="true">${steps.map(() => '<span></span>').join('')}</div>
          <div class="onboard-icon mb-3"><i class="bi" aria-hidden="true"></i></div>
          <p class="small text-body-secondary mb-1" data-step-of></p>
          <h2 class="h4 mb-2" id="onb-title"></h2>
          <p class="text-body-secondary mb-0" data-text></p>
          <div class="mt-3 d-none" data-prefs-host><div data-prefs></div></div>
        </div>
        <div class="modal-footer justify-content-between">
          <button type="button" class="btn btn-link text-body-secondary px-0" data-skip data-i18n="onb.skip"></button>
          <div class="d-flex gap-2">
            <button type="button" class="btn btn-light" data-back data-i18n="onb.back"></button>
            <button type="button" class="btn btn-primary" data-next></button>
          </div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(el);
  mountSwitchers(el);

  const render = () => {
    const step = steps[index];
    el.querySelectorAll('.onboard-steps span').forEach((s, i) => s.classList.toggle('on', i <= index));
    el.querySelector('.onboard-icon i').className = `bi bi-${step.icon}`;
    el.querySelector('[data-step-of]').textContent = t('onb.stepOf', { n: index + 1, total: steps.length });
    el.querySelector('#onb-title').textContent = step.title();
    el.querySelector('[data-text]').textContent = step.text();
    el.querySelector('[data-prefs-host]').classList.toggle('d-none', !step.prefs);
    el.querySelector('[data-back]').classList.toggle('invisible', index === 0);
    el.querySelector('[data-next]').textContent = t(index === steps.length - 1 ? 'onb.finish' : 'onb.next');
    applyTranslations(el);
  };

  const modal = new window.bootstrap.Modal(el);
  let finished = false;
  const finish = async () => {
    if (finished) return;
    finished = true;
    modal.hide();
    try {
      const res = await api.post('/auth/onboarding/complete');
      onDone(res.user);
    } catch { /* shown again next time; not critical */ }
  };

  el.querySelector('[data-next]').addEventListener('click', () => {
    if (index === steps.length - 1) finish();
    else { index += 1; render(); }
  });
  el.querySelector('[data-back]').addEventListener('click', () => { if (index > 0) { index -= 1; render(); } });
  el.querySelector('[data-skip]').addEventListener('click', finish);
  el.addEventListener('hidden.bs.modal', () => el.remove());
  window.addEventListener('glmr:langchange', () => { if (document.body.contains(el)) render(); });

  render();
  modal.show();
}
