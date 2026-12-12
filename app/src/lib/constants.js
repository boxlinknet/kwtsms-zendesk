// Shared constants for the app.
// The kwtSMS relay: turns the Basic auth login that Zendesk can send into the body login the API needs.
const RELAY_BASE = 'https://zd.kwtsms.com/API';
// The address the relay calls the kwtSMS API from (for accounts with IP Lockdown on).
const RELAY_SOURCE_IP = '72.52.146.76';
const NAME_PREFIX = 'kwtSMS:';
const WEBHOOK_NAME = 'kwtSMS: send';
const NO_SMS_TAG = 'no_sms';
const LOW_CREDIT_THRESHOLD = 50;
const USER_AGENT_NAME = 'kwtsms-zendesk';

// Event definitions: title, once-only tag (null = none). Nothing is on until the admin turns it on.
const EVENTS = {
  created: { title: 'kwtSMS: ticket created', tag: 'kwtsms_sent_created', defaultActive: false },
  solved: { title: 'kwtSMS: ticket solved', tag: 'kwtsms_sent_solved', defaultActive: false },
  reply: { title: 'kwtSMS: agent public reply', tag: null, defaultActive: false },
};

// Default templates: ticket id and status only, no free text. Placeholders are Zendesk ones.
const DEFAULT_TEMPLATES = {
  created: {
    en: 'Your support ticket #{{ticket.id}} was received. Status: {{ticket.status}}.',
    ar: 'تم استلام تذكرة الدعم رقم {{ticket.id}}. الحالة: {{ticket.status}}.',
  },
  solved: {
    en: 'Your support ticket #{{ticket.id}} is now {{ticket.status}}.',
    ar: 'تذكرة الدعم رقم {{ticket.id}} أصبحت: {{ticket.status}}.',
  },
  reply: {
    en: 'There is a new reply on your support ticket #{{ticket.id}}.',
    ar: 'يوجد رد جديد على تذكرة الدعم رقم {{ticket.id}}.',
  },
};

module.exports = {
  RELAY_BASE, RELAY_SOURCE_IP, NAME_PREFIX, WEBHOOK_NAME,
  NO_SMS_TAG, LOW_CREDIT_THRESHOLD, USER_AGENT_NAME, EVENTS, DEFAULT_TEMPLATES,
};
