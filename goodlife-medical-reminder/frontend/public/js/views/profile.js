/** Patient: view profile and update permitted contact information (SRS 2.4). */
import { api } from '../core/api.js';
import {
  html, mount, $, card, toast, showErrors, clearErrors, busy, formData, fmtDate, fullName, drName, t,
} from '../core/ui.js';

export default async function profile(ctx) {
  const { data: p } = await api.get('/patients/me');
  const row = (label, value) => html`<dt class="col-5">${label}</dt><dd class="col-7">${value}</dd>`;
  mount(ctx.el, html`
    <h1 class="page-title mb-3">${t('prof.title')}</h1>
    <div class="row g-3">
      <div class="col-lg-5">${card(t('prof.personal'), html`<dl class="row mb-0">
        ${row(t('f.name'), fullName(p.first_name, p.last_name))}
        ${row(t('f.patientNo'), p.patient_number)}
        ${row(t('f.username'), p.username)}
        ${row(t('f.dob'), p.date_of_birth ? fmtDate(p.date_of_birth) : t('ui.none'))}
        ${row(t('f.gender'), p.gender ? t(`gender.${p.gender}`) : t('ui.none'))}
        ${row(t('f.doctor'), p.doctor_last_name ? drName(p.doctor_first_name, p.doctor_last_name) : t('ui.none'))}</dl>
        <p class="small text-body-secondary mt-3 mb-0">${t('prof.correct')}</p>`, { icon: 'person' })}</div>
      <div class="col-lg-7">${card(t('prof.contact'), html`<form id="contact-form" novalidate><div class="row g-3">
        <div class="col-md-6"><label class="form-label" for="email">${t('f.email')}</label><input type="email" class="form-control" id="email" name="email" required maxlength="150" value="${p.email}"></div>
        <div class="col-md-6"><label class="form-label" for="phone">${t('prof.phoneSms')}</label><input class="form-control" id="phone" name="phone" maxlength="20" value="${p.phone || ''}"></div>
        <div class="col-12"><label class="form-label" for="address">${t('f.address')}</label><input class="form-control" id="address" name="address" maxlength="255" value="${p.address || ''}"></div>
        <div class="col-md-6"><label class="form-label" for="ecn">${t('f.emergencyName')}</label><input class="form-control" id="ecn" name="emergency_contact_name" maxlength="120" value="${p.emergency_contact_name || ''}"></div>
        <div class="col-md-6"><label class="form-label" for="ecp">${t('f.emergencyPhone')}</label><input class="form-control" id="ecp" name="emergency_contact_phone" maxlength="20" value="${p.emergency_contact_phone || ''}"></div>
        <div class="col-12"><span class="form-label d-block">${t('prof.receiveBy')}</span>
          <div class="form-check form-check-inline"><input class="form-check-input" type="checkbox" id="in-app" checked disabled><label class="form-check-label" for="in-app">${t('prof.inAppAlways')}</label></div>
          <div class="form-check form-check-inline"><input class="form-check-input" type="checkbox" id="nsms" name="notify_sms" ${p.notify_sms ? 'checked' : ''}><label class="form-check-label" for="nsms">${t('pat.smsSimShort')}</label></div>
          <div class="form-check form-check-inline"><input class="form-check-input" type="checkbox" id="nemail" name="notify_email" ${p.notify_email ? 'checked' : ''}><label class="form-check-label" for="nemail">${t('f.email')}</label></div></div>
        <div class="col-12"><button class="btn btn-primary" type="submit"><i class="bi bi-save me-1" aria-hidden="true"></i>${t('ui.saveChanges')}</button></div>
      </div></form>`, { icon: 'telephone' })}</div>
    </div>`);

  const form = $('#contact-form', ctx.el);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    try {
      await busy($('button[type=submit]', form), async () => {
        const res = await api.put('/patients/me', formData(form));
        toast(res.message);
      });
      await profile(ctx); // show the saved values straight away
    } catch (err) { showErrors(form, err); }
  });
}
