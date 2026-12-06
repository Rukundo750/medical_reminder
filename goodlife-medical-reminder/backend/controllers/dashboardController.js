/** Role-specific dashboards (FR-09 to FR-12). */
const userModel = require('../models/userModel');
const patientModel = require('../models/patientModel');
const prescriptionModel = require('../models/prescriptionModel');
const appointmentModel = require('../models/appointmentModel');
const refillModel = require('../models/refillModel');
const reminderModel = require('../models/reminderModel');
const notificationModel = require('../models/notificationModel');
const medicationModel = require('../models/medicationModel');
const activityLogModel = require('../models/activityLogModel');
const reminderService = require('../services/reminderService');
const settingsService = require('../services/settingsService');
const notificationService = require('../services/notificationService');
const dt = require('../utils/datetime');

const sumStatus = (rows, status) => rows.filter((r) => !status || r.status === status).reduce((a, r) => a + r.total, 0);

async function patientDashboard(user) {
  const now = dt.nowLocal();
  const today = now.slice(0, 10);
  const settings = await settingsService.get();
  const decorate = (rows) => rows.map((r) => ({ ...r, display_status: reminderService.displayStatus(r, now, settings) }));
  const pid = user.patientId;
  const [profile, todaySchedule, upcomingReminders, awaiting, appointments, refills, unread, notifications, history] = await Promise.all([
    patientModel.findById(pid),
    prescriptionModel.schedulesForDate(today, { patientId: pid }),
    reminderModel.upcomingForPatient(pid, now, 8),
    reminderModel.awaitingResponse(pid, 10),
    appointmentModel.list({ patientId: pid, upcomingOnly: true, now, limit: 5, offset: 0 }),
    refillModel.list({ patientId: pid, view: 'pending', today, limit: 5, offset: 0 }),
    notificationModel.countUnread(pid),
    notificationModel.listInApp(pid, { unreadOnly: true, limit: 5, offset: 0 }),
    reminderModel.list({ patientId: pid, limit: 10, offset: 0 }),
  ]);
  return {
    profile,
    todaySchedule,
    upcomingReminders: decorate(upcomingReminders),
    awaitingResponse: decorate(awaiting),
    upcomingAppointments: appointments.rows,
    upcomingRefills: refills.rows.map((r) => ({ ...r, is_overdue: r.expected_refill_date < today })),
    unreadNotifications: unread,
    recentNotifications: notifications.rows,
    reminderHistory: decorate(history.rows),
  };
}

async function doctorDashboard(user) {
  const now = dt.nowLocal();
  const doctorId = user.doctorId;
  const [patients, prescriptionCounts, upcomingCount, upcoming, recentPatients, todaySchedule, recentReminders] = await Promise.all([
    patientModel.countForDoctor(doctorId),
    prescriptionModel.countByStatus({ assignedDoctorId: doctorId }),
    appointmentModel.countUpcoming(now, { doctorScopeId: doctorId }),
    appointmentModel.list({ doctorScopeId: doctorId, upcomingOnly: true, now, limit: 8, offset: 0 }),
    patientModel.recentForDoctor(doctorId, 5),
    prescriptionModel.schedulesForDate(now.slice(0, 10), { assignedDoctorId: doctorId }),
    reminderModel.list({ assignedDoctorId: doctorId, limit: 8, offset: 0 }),
  ]);
  const settings = await settingsService.get();
  return {
    stats: {
      assignedPatients: patients,
      activePrescriptions: sumStatus(prescriptionCounts, 'active'),
      upcomingAppointments: upcomingCount,
    },
    upcomingAppointments: upcoming.rows,
    recentPatients,
    todaySchedule,
    recentReminders: recentReminders.rows.map((r) => ({ ...r, display_status: reminderService.displayStatus(r, now, settings) })),
  };
}

async function pharmacistDashboard() {
  const today = dt.todayLocal();
  const [meds, summary, needingReview, upcoming, overdue, completed] = await Promise.all([
    medicationModel.countAvailable(),
    refillModel.countSummary(today),
    prescriptionModel.needingRefillReview(8),
    refillModel.list({ view: 'upcoming', today, limit: 8, offset: 0 }),
    refillModel.list({ view: 'overdue', today, limit: 8, offset: 0 }),
    refillModel.list({ view: 'completed', today, limit: 5, offset: 0 }),
  ]);
  return {
    stats: {
      medications: meds.total,
      availableMedications: Number(meds.available) || 0,
      upcomingRefills: Number(summary.upcoming) || 0,
      overdueRefills: Number(summary.overdue) || 0,
      pendingRefills: Number(summary.pending) || 0,
      completedRefills: Number(summary.completed) || 0,
      prescriptionsNeedingReview: needingReview.length,
    },
    prescriptionsNeedingReview: needingReview,
    upcomingRefills: upcoming.rows,
    overdueRefills: overdue.rows,
    recentlyCompleted: completed.rows,
  };
}

async function adminDashboard() {
  const now = dt.nowLocal();
  const since30 = dt.addDays(now.slice(0, 10), -30);
  const since7 = dt.addDays(now.slice(0, 10), -7);
  const [roles, prescriptionCounts, upcoming, reminders, notifications, activitySummary, recentActivity] = await Promise.all([
    userModel.countByRole(),
    prescriptionModel.countByStatus(),
    appointmentModel.countUpcoming(now),
    reminderModel.countSummary({ since: since30 }),
    notificationModel.countSummary(),
    activityLogModel.summary(since7),
    activityLogModel.list({ limit: 10, offset: 0 }),
  ]);
  const role = (r) => roles.find((x) => x.role === r)?.total || 0;
  const remindersByStatus = {};
  const remindersByType = {};
  for (const r of reminders) {
    remindersByStatus[r.status] = (remindersByStatus[r.status] || 0) + r.total;
    remindersByType[r.reminder_type] = (remindersByType[r.reminder_type] || 0) + r.total;
  }
  return {
    stats: {
      totalUsers: roles.reduce((a, r) => a + r.total, 0),
      patients: role('patient'),
      doctors: role('doctor'),
      pharmacists: role('pharmacist'),
      admins: role('admin'),
      activePrescriptions: sumStatus(prescriptionCounts, 'active'),
      upcomingAppointments: upcoming,
      remindersLast30Days: reminders.reduce((a, r) => a + r.total, 0),
      failedNotifications: notifications.filter((n) => n.status === 'failed').reduce((a, n) => a + n.total, 0),
    },
    remindersByStatus,
    remindersByType,
    notificationsByChannel: notifications,
    activitySummary,
    recentActivity: recentActivity.rows,
    emailConfigured: notificationService.isEmailConfigured(),
  };
}

async function get(req, res) {
  const builders = {
    patient: patientDashboard,
    doctor: doctorDashboard,
    pharmacist: pharmacistDashboard,
    admin: adminDashboard,
  };
  const data = await builders[req.user.role](req.user);
  res.json({ success: true, role: req.user.role, generatedAt: dt.nowLocal(), data });
}

module.exports = { get };
