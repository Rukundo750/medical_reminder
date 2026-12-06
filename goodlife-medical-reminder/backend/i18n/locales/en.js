/**
 * English (reference language). Template keys used for reminders, in-app
 * notifications and emails. Other locales translate the same keys; any key
 * missing in a locale falls back to this file.
 */
module.exports = {
  name: 'English',
  templates: {
    'medication.title': 'Medication reminder: {med}',
    'medication.message': 'It is time to take your medication: {med}, {dosage} (scheduled {time}).',
    'medication.instructions': ' Instructions: {instructions}.',
    'medication.confirm': ' Please confirm in the app once you have taken it.',

    'appointment.title': 'Upcoming clinic appointment',
    'appointment.message': 'Reminder: you have an appointment at {clinic} on {when} with Dr. {doctor} ({reason}). Please contact the clinic if you cannot attend.',

    'refill.title': 'Prescription refill due: {med}',
    'refill.today': 'today',
    'refill.on': 'on {date}',
    'refill.message': 'Your prescription refill for {med} is due {when}. Please visit the {clinic} pharmacy to collect it.',

    'welcome.title': 'Welcome to GoodLife Clinics reminders',
    'welcome.message': 'Hello {name}, your patient account is ready. Medication, appointment and refill reminders will appear here.',

    'sms.prefix': '[SIMULATED SMS - not actually sent]',

    'email.greeting': 'Hello {name},',
    'email.footer': 'This is an automated message from {clinic}. Please do not reply to this email.',
    'email.open': 'Open GoodLife Clinics',
    'email.reminderNote': 'You receive this email because email reminders are switched on in your patient profile.',

    'emailWelcome.subject': 'Welcome to GoodLife Clinics',
    'emailWelcome.heading': 'Your account is ready',
    'emailWelcome.introStaff': 'An account has been created for you on the GoodLife Clinics Smart Medical Reminder System as {role}.',
    'emailWelcome.introSelf': 'Thank you for registering with the GoodLife Clinics Smart Medical Reminder System.',
    'emailWelcome.username': 'Username',
    'emailWelcome.tempPassword': 'Temporary password',
    'emailWelcome.changeNote': 'For your security you will be asked to choose your own password the first time you sign in.',
    'emailWelcome.patientFeatures': 'You will receive reminders for your medication doses, clinic appointments and prescription refills, and you can confirm each dose from your dashboard.',
    'emailWelcome.staffFeatures': 'Sign in to manage your work in the system.',

    'emailFirstLogin.subject': 'First sign-in to your GoodLife Clinics account',
    'emailFirstLogin.heading': 'Welcome aboard',
    'emailFirstLogin.body': 'You signed in to your GoodLife Clinics account for the first time on {when}.',
    'emailFirstLogin.next': 'From your dashboard you can view your schedule, confirm doses and choose your language and appearance.',
    'emailFirstLogin.security': 'If this was not you, contact the clinic immediately so we can secure your account.',

    'emailTest.subject': 'GoodLife Clinics test email',
    'emailTest.body': 'This test message confirms that email delivery from the GoodLife Clinics reminder system is working.',

    'role.admin': 'an administrator',
    'role.doctor': 'a doctor',
    'role.pharmacist': 'a pharmacist',
    'role.patient': 'a patient',
  },
};
