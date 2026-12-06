/**
 * Notification message templates in the recipient's language (en, rw, fr, sw).
 * Messages deliberately avoid diagnoses and never suggest dosage changes
 * (SRS 1.5): they repeat the doctor's instructions only.
 */
const { humanize, humanizeDate } = require('../utils/datetime');
const { tpl, normalize } = require('../i18n');

const CLINIC = 'GoodLife Clinics';

function medication({ medicationName, strength, dosage, instructions, scheduledFor, lang }) {
  const l = normalize(lang);
  const med = strength ? `${medicationName} ${strength}` : medicationName;
  let message = tpl(l, 'medication.message', { med, dosage, time: scheduledFor.slice(11, 16) });
  if (instructions) message += tpl(l, 'medication.instructions', { instructions });
  message += tpl(l, 'medication.confirm');
  return { title: tpl(l, 'medication.title', { med }), message };
}

function appointment({ appointmentDatetime, doctorName, reason, lang }) {
  const l = normalize(lang);
  return {
    title: tpl(l, 'appointment.title'),
    message: tpl(l, 'appointment.message', {
      clinic: CLINIC, when: humanize(appointmentDatetime, l), doctor: doctorName, reason,
    }),
  };
}

function refill({ medicationName, strength, expectedDate, today, lang }) {
  const l = normalize(lang);
  const med = strength ? `${medicationName} ${strength}` : medicationName;
  const when = expectedDate === today ? tpl(l, 'refill.today') : tpl(l, 'refill.on', { date: humanizeDate(expectedDate, l) });
  return {
    title: tpl(l, 'refill.title', { med }),
    message: tpl(l, 'refill.message', { med, when, clinic: CLINIC }),
  };
}

function welcome({ firstName, lang }) {
  const l = normalize(lang);
  return { title: tpl(l, 'welcome.title'), message: tpl(l, 'welcome.message', { name: firstName }) };
}

/** Clearly mark simulated SMS (FR-08, business rule 12). */
function smsText(title, message, lang) {
  return `${tpl(lang, 'sms.prefix')} ${CLINIC}: ${message}`;
}

module.exports = { CLINIC, medication, appointment, refill, welcome, smsText };
