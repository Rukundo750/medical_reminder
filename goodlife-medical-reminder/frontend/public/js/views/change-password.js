/** Change own password; required after a temporary password was issued. */
import { api } from '../core/api.js';
import {
  html, mount, $, card, toast, showErrors, clearErrors, busy, formData, t,
} from '../core/ui.js';

export default async function changePassword(ctx) {
  const forced = ctx.user.must_change_password;
  mount(ctx.el, html`<div class="row justify-content-center"><div class="col-md-8 col-lg-6">
    ${forced ? html`<div class="alert alert-warning"><i class="bi bi-shield-lock me-2" aria-hidden="true"></i>
      ${t('pw.forced')}</div>` : ''}
    ${card(t('pw.title'), html`<form id="pw-form" novalidate>
      <div class="mb-3"><label class="form-label" for="cur">${t('pw.current')}</label>
        <input type="password" class="form-control" id="cur" name="current_password" autocomplete="current-password" required></div>
      <div class="mb-3"><label class="form-label" for="new">${t('pw.new')}</label>
        <input type="password" class="form-control" id="new" name="new_password" autocomplete="new-password" required minlength="8" maxlength="72">
        <div class="form-text">${t('pw.help')}</div></div>
      <div class="mb-3"><label class="form-label" for="conf">${t('pw.confirm')}</label>
        <input type="password" class="form-control" id="conf" name="confirm_password" autocomplete="new-password" required></div>
      <button class="btn btn-primary" type="submit"><i class="bi bi-key me-1" aria-hidden="true"></i>${t('pw.title')}</button>
    </form>`, { icon: 'key' })}</div></div>`);

  const form = $('#pw-form', ctx.el);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const data = formData(form);
    // formData trims values; passwords must be sent exactly as typed.
    for (const name of ['current_password', 'new_password', 'confirm_password']) data[name] = form.elements[name].value;
    try {
      await busy($('button[type=submit]', form), async () => {
        const res = await api.post('/auth/change-password', data);
        toast(res.message);
      });
      ctx.setUser({ must_change_password: false });
      if (window.location.hash === '#/dashboard') window.dispatchEvent(new HashChangeEvent('hashchange'));
      else window.location.hash = '#/dashboard';
      ctx.refreshBell();
    } catch (err) { showErrors(form, err); }
  });
}
