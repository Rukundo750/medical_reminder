/**
 * Reminder engine (SRS section 9, FR-05/06/07).
 *
 * Each scheduler cycle:
 *   1. GENERATE reminder rows for upcoming events (medication doses for today
 *      and tomorrow, appointments and refills inside their reminder windows).
 *      The unique key on reminders(type, reference_id, scheduled_for)
 *      guarantees an event is never generated twice (rule 10).
 *   2. DISPATCH every pending reminder whose time has come: claim it
 *      atomically, re-check that its source is still valid (rules 8 and 9),
 *      then deliver it on each channel and record every attempt (rule 11).
 */
const reminderModel = require('../models/reminderModel');
const patientModel = require('../models/patientModel');
const settingsService = require('./settingsService');
const notificationService = require('./notificationService');
const templates = require('../templates/messages');
const dt = require('../utils/datetime');

// Events whose reminder time passed more than this long ago are not generated
// (avoids e.g. a reminder for this morning's dose when a prescription is
// created in the afternoon).
const GENERATION_LOOKBACK_MINUTES = 10;

/**
 * Pick which of an event's reminder times to generate.
 * Future (or just-due) times are always generated. Of the times that already
 * passed, only the latest one is generated, so an appointment booked at short
 * notice still gets exactly one reminder. The result is deterministic, so
 * repeated runs never create extra reminders.
 */
function pickReminderTimes(candidateTimes, lookbackStart) {
  const sorted = [...new Set(candidateTimes)].sort();
  const future = sorted.filter((t) => t >= lookbackStart);
  const passed = sorted.filter((t) => t < lookbackStart);
  return passed.length ? [passed[passed.length - 1], ...future] : future;
}

async function insertNew(type, candidates, lookbackStart) {
  if (!candidates.length) return 0;
  const existing = await reminderModel.existingKeys(
    type, [...new Set(candidates.map((c) => c.reference_id))], lookbackStart.slice(0, 10),
  );
  let created = 0;
  for (const c of candidates) {
    if (existing.has(`${c.reference_id}|${c.scheduled_for}`)) continue;
    if (await reminderModel.createIfAbsent({ ...c, reminder_type: type })) created += 1;
  }
  return created;
}

async function generateMedicationReminders(now, { prescriptionId } = {}) {
  const today = now.slice(0, 10);
  const days = [today, dt.addDays(today, 1)];
  const lookbackStart = dt.addMinutes(now, -GENERATION_LOOKBACK_MINUTES);
  const sources = await reminderModel.medicationSources(days[0], days[1], prescriptionId);
  const candidates = [];
  for (const s of sources) {
    for (const day of days) {
      if (s.start_date > day || (s.end_date && s.end_date < day)) continue;
      const scheduledFor = dt.combine(day, s.dose_time);
      if (scheduledFor < lookbackStart) continue; // a dose time that already passed
      const msg = templates.medication({
        medicationName: s.medication_name, strength: s.strength, dosage: s.dosage,
        instructions: s.instructions, scheduledFor, lang: s.language,
      });
      candidates.push({ patient_id: s.patient_id, reference_id: s.schedule_id, scheduled_for: scheduledFor, ...msg });
    }
  }
  return insertNew('medication', candidates, lookbackStart);
}

async function generateAppointmentReminders(now, settings, { appointmentId } = {}) {
  const hours = settings.appointmentReminderHours;
  if (!hours.length) return 0;
  const lookbackStart = dt.addMinutes(now, -GENERATION_LOOKBACK_MINUTES);
  const windowEnd = dt.addHours(now, Math.max(...hours) + 24);
  const sources = await reminderModel.appointmentSources(now, windowEnd, appointmentId);
  const candidates = [];
  for (const a of sources) {
    const times = pickReminderTimes(hours.map((h) => dt.addHours(a.appointment_datetime, -h)), lookbackStart);
    const msg = templates.appointment({
      appointmentDatetime: a.appointment_datetime,
      doctorName: `${a.doctor_first_name} ${a.doctor_last_name}`,
      reason: a.reason,
      lang: a.language,
    });
    for (const t of times) candidates.push({ patient_id: a.patient_id, reference_id: a.id, scheduled_for: t, ...msg });
  }
  return insertNew('appointment', candidates, dt.addDays(now.slice(0, 10), -30));
}

async function generateRefillReminders(now, settings, { refillId } = {}) {
  const days = settings.refillReminderDays;
  if (!days.length) return 0;
  const today = now.slice(0, 10);
  const lookbackStart = dt.addMinutes(now, -GENERATION_LOOKBACK_MINUTES);
  const sources = await reminderModel.refillSources(today, dt.addDays(today, Math.max(...days) + 1), refillId);
  const candidates = [];
  for (const r of sources) {
    const times = pickReminderTimes(
      days.map((d) => dt.combine(dt.addDays(r.expected_refill_date, -d), settings.refillReminderTime)),
      lookbackStart,
    );
    const msg = templates.refill({
      medicationName: r.medication_name, strength: r.strength, expectedDate: r.expected_refill_date, today, lang: r.language,
    });
    for (const t of times) candidates.push({ patient_id: r.patient_id, reference_id: r.id, scheduled_for: t, ...msg });
  }
  return insertNew('refill', candidates, dt.addDays(today, -30));
}

async function dispatchOne(reminder, now, settings) {
  if (!(await reminderModel.claim(reminder.id))) return 'skipped'; // another worker has it
  try {
    if (!(await reminderModel.isSourceValid(reminder, now))) {
      await reminderModel.setStatus(reminder.id, 'cancelled');
      return 'cancelled';
    }
    // A dose reminder delivered hours late would be misleading: expire it instead.
    if (reminder.reminder_type === 'medication'
        && reminder.scheduled_for < dt.addMinutes(now, -settings.graceMinutes)) {
      await reminderModel.setStatus(reminder.id, 'expired');
      return 'expired';
    }
    const contact = await patientModel.findContact(reminder.patient_id);
    if (!contact || !contact.is_active) {
      await reminderModel.setStatus(reminder.id, 'cancelled');
      return 'cancelled';
    }
    await notificationService.deliver({
      patientId: reminder.patient_id,
      reminderId: reminder.id,
      type: reminder.reminder_type,
      title: reminder.title,
      message: reminder.message,
      scheduledFor: reminder.scheduled_for,
      contact,
      settings,
    });
    await reminderModel.setStatus(reminder.id, 'sent', dt.nowLocal());
    return 'sent';
  } catch (err) {
    console.error(`[reminders] failed to dispatch reminder ${reminder.id}:`, err.message);
    await reminderModel.setStatus(reminder.id, 'failed').catch(() => {});
    return 'failed';
  }
}

async function dispatchDue(now, settings) {
  const due = await reminderModel.findDue(now);
  const stats = { sent: 0, cancelled: 0, expired: 0, failed: 0, skipped: 0 };
  for (const r of due) {
    stats[await dispatchOne(r, now, settings)] += 1;
  }
  return stats;
}

let running = false;

/** One full scheduler cycle. Safe to call concurrently: overlapping calls are skipped. */
async function runCycle() {
  if (running) return { skipped: true };
  running = true;
  try {
    const now = dt.nowLocal();
    const settings = await settingsService.get();
    await reminderModel.releaseStuck(dt.addMinutes(now, -10));
    const generated = {
      medication: await generateMedicationReminders(now),
      appointment: await generateAppointmentReminders(now, settings),
      refill: await generateRefillReminders(now, settings),
    };
    const dispatched = await dispatchDue(now, settings);
    return { ranAt: now, generated, dispatched };
  } finally {
    running = false;
  }
}

// ---- Hooks called by controllers so changes take effect immediately -------

async function refreshPrescription(prescriptionId) {
  const ids = await reminderModel.scheduleIdsForPrescription(prescriptionId);
  await reminderModel.deletePending('medication', ids);
  await generateMedicationReminders(dt.nowLocal(), { prescriptionId });
}

async function cancelPrescription(prescriptionId, conn) {
  const ids = await reminderModel.scheduleIdsForPrescription(prescriptionId, conn);
  await reminderModel.deletePending('medication', ids, conn);
}

async function refreshAppointment(appointmentId) {
  await reminderModel.deletePending('appointment', [appointmentId]);
  await generateAppointmentReminders(dt.nowLocal(), await settingsService.get(), { appointmentId });
}

async function refreshRefill(refillId) {
  await reminderModel.deletePending('refill', [refillId]);
  await generateRefillReminders(dt.nowLocal(), await settingsService.get(), { refillId });
}

/**
 * Re-create a patient's upcoming reminders, e.g. after they switch language,
 * so that texts not yet delivered use the new language.
 */
async function regenerateForPatient(patientId) {
  const now = dt.nowLocal();
  const removed = await reminderModel.deletePendingFutureForPatient(patientId, now);
  if (!removed) return 0;
  const settings = await settingsService.get();
  await generateMedicationReminders(now);
  await generateAppointmentReminders(now, settings);
  await generateRefillReminders(now, settings);
  return removed;
}

/**
 * Status shown to users. An unanswered dose reminder is shown as
 * "unconfirmed", never as "missed" (FR-05: no response is not proof of a
 * missed dose).
 */
function displayStatus(reminder, now, settings) {
  if (reminder.patient_response === 'taken') return 'taken';
  if (reminder.patient_response === 'not_taken') return 'not_taken';
  if (reminder.patient_response === 'acknowledged') return 'acknowledged';
  if (reminder.status === 'sent' && reminder.reminder_type === 'medication'
      && reminder.scheduled_for < dt.addMinutes(now, -settings.unconfirmedAfterMinutes)) {
    return 'unconfirmed';
  }
  return reminder.status;
}

module.exports = {
  runCycle, refreshPrescription, cancelPrescription, refreshAppointment, refreshRefill,
  regenerateForPatient, displayStatus, pickReminderTimes,
};
