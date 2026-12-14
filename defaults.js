// Starting texts, templates and settings for a new install (moved out of store.js in 3.9.9, no change).
const REVIEW = `Hi {first}, this is Ruhwell Med!

Thank you for choosing Ruhwell Med! We're grateful for the opportunity to provide your care.

As a growing practice, your feedback means a lot to us and helps others learn about our services. If you'd like to share your experience, you're welcome to leave us a Google review here: {review_link}

Please avoid sharing personal health information in your public review.`;
const REMINDER = `Hi {first}, this is a reminder of your appointment with Ruhwell Med tomorrow, {date} at {time}. Reply C to confirm or call us if you need to reschedule.`;
const WELCOME = `Hi {first}, welcome to Ruhwell Med! Your appointment is set for {date} at {time}. We look forward to meeting you. Reply here if you have any questions.`;
const RESCHEDULE = `Hi {first}, we're sorry we missed you. We'd be happy to find a new time. We have openings {slots}. Reply with what works best, or let us know another day.`;
// Maria's own texts (Nov 2026). Missed-call wording adapted from her voicemail text.
const MISSED = `Hello! This is Ruhwell Med. We saw we missed your call and wanted to follow up. How can we help you today?

If you'd like to schedule an appointment or have any questions, you're welcome to reply directly to this text. We're happy to assist you here!
If you'd prefer a phone call, simply reply CALL, and we'll give you a call back.
We look forward to helping you!
— Ruhwell Med
ruhwellmed.com`;
const VOICEMAIL = `Hello! This is Ruhwell Med. We received your voicemail and wanted to follow up. How can we help you today?

If you'd like to schedule an appointment or have any questions, you're welcome to reply directly to this text. We're happy to assist you here!
If you'd prefer a phone call, simply reply CALL, and we'll give you a call back.
We look forward to helping you!
— Ruhwell Med
ruhwellmed.com`;
const REFERRAL = `Hello! This is Ruhwell Med. We received a referral for you from your healthcare provider and wanted to reach out to help you get established with our practice.

We're a Texas-based telepsychiatry clinic providing psychiatric evaluations and medication management for children, adolescents, and adults, all from the comfort of home.

If you'd like to schedule your initial appointment, you can:
• Schedule online: ruhwellmed.com and click Get an appointment
• Call us at 979-205-5460
• Reply to this message, and we'd be happy to help you find a convenient time.

If you have any questions about our services, insurance, or the new patient process, please let us know. We look forward to meeting you!

— Ruhwell Med
ruhwellmed.com`;
const WAITING = `Hi {first}, this is Maria from Ruhwell Med. I'm online and ready for our scheduled appointment. Please join using the link below when you're ready.`;
// audience: after = checked-in visits · upcoming = booked, not yet seen · cancelled = cancelled/no-show · any = everywhere
const DEFAULT_TEMPLATES = [
  { id: 'review', name: 'Ask for a Google Review', text: REVIEW, audience: 'after' },
  { id: 'reminder', name: 'Visit Reminder', text: REMINDER, audience: 'upcoming' },
  { id: 'welcome', name: 'Welcome, New Patient', text: WELCOME, audience: 'upcoming' },
  { id: 'reschedule', name: 'Offer a New Time', text: RESCHEDULE, audience: 'cancelled' },
  { id: 'missed-call', name: 'Sorry We Missed You', text: MISSED, audience: 'missed', noSig: true },
  { id: 'voicemail-text', name: 'Got Your Voicemail', text: VOICEMAIL, audience: 'missed', forVoicemail: true, noSig: true },
  { id: 'referral-outreach', name: 'Referral Introduction', text: REFERRAL, audience: 'any', noSig: true },
  { id: 'waiting-room', name: 'Join the Waiting Room', text: WAITING, audience: 'upcoming', noSig: true },
];

const DEFAULT_SETTINGS = {
  // One shared desk. currentProfile is only the storage key for logins and personal files.
  profiles: [{ id: 'almas', name: 'Ruhwell Med' }],
  currentProfile: 'almas',
  rxntConnected: {},
  watch: { enabled: true, daysAhead: 3, smsTo: '' },
  sync: { busyStart: '08:00', busyEnd: '17:00' },   // office hours for smart sync (weekdays)
  summary: { on: true, time: '07:30' },
  nudge: { on: true, time: '17:00' },
  historyKeep: 'forever',
  // Per-event alerts: desk = notification on this computer, text = text to your cell (watch.smsTo).
  alertPrefs: {
    schedule: { desk: true, text: true },   // new bookings, cancellations, no-shows, reschedules
    reply: { desk: true, text: true },      // patient texts and RxNT portal messages
    newpatient: { desk: true, text: true },
    rx: { desk: true, text: true },         // prescriptions waiting over an hour
    fax: { desk: true, text: true },        // new faxes (Doximity); texts say only "New fax"
    nudge: { desk: true },                   // wrap-up and chart-this-visit pop-ups
    task: { desk: true, text: true }, soon: { desk: true, text: true, minutes: 15 },
  },

  autoBackup: true,
  signature: '- Ruhwell Med',
  signatureOn: true,
  openAtLogin: true,
  closeToTray: true,
  minimizeToTray: false,
  sound: true,
  reviewLink: 'https://g.page/r/CW229TaZjdKhEBM/review',
  defaultTemplate: 'review',
  templates: DEFAULT_TEMPLATES,
  defaultByType: { missed: 'missed-call' },   // the template each type starts with (★ in Settings)
};

const WELCOME_EMAIL_HTML = `<p>Hello {first},</p>
<p>Welcome to <b><span style="color:#93c47d">Ruhwell Med!</span></b> We're glad you've chosen us for your care and look forward to meeting you.</p>
<p>Attached is your <b><u><span style="color:#45818e">New Patient Welcome Packet</span></u></b>, which walks you through everything you need to know before your first appointment.</p>
<p><b><span style="color:#45818e">Before your visit, please:</span></b></p>
<ol>
<li><span style="color:#45818e">Look for an email from RXNT to activate your patient portal.</span></li>
<li><span style="color:#45818e">Complete your intake and consent forms.</span></li>
<li><span style="color:#45818e">Upload your photo ID and insurance card through the portal.</span></li>
</ol>
<p>Please review the attached packet for additional details about your appointment, telehealth instructions, and office policies.</p>
<p>If you have any questions or need assistance, feel free to reply to this email or text us at <a href="tel:+19792055460">(979) 205-5460</a>.</p>`;
const OLD_NAMES = {"review": ["Google Review Request", "Ask for a Google Review"], "reminder": ["Appointment reminder", "Visit Reminder"], "welcome": ["Welcome", "Welcome, New Patient"], "reschedule": ["Reschedule offer", "Offer a New Time"], "missed-call": ["Missed Call", "Sorry We Missed You"], "voicemail-text": ["Voicemail", "Got Your Voicemail"], "referral-outreach": ["Referral Outreach", "Referral Introduction"], "waiting-room": ["Waiting Room Message", "Join the Waiting Room"], "welcome-email": ["Welcome", "Welcome & Next Steps"]};
const DEFAULT_EMAIL_TEMPLATES = [{ id: 'welcome-email', name: 'Welcome & Next Steps', subject: 'Welcome to Ruhwell Med | Next Steps Before Your Appointment', html: WELCOME_EMAIL_HTML, packet: true }];

module.exports = { DEFAULT_TEMPLATES, DEFAULT_SETTINGS, OLD_NAMES, DEFAULT_EMAIL_TEMPLATES };
