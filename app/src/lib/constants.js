// 2026-11-19 18:30 +03: new file, shared constants for the no-server app, zendesk-go
// Header names for the kwtSMS login in headers (engineer task #1566, not live yet).
// Placeholders: rename here only.
const HEADER_USERNAME = 'X-kwtSMS-Username';
const HEADER_PASSWORD = 'X-kwtSMS-Password';
// Also send the login in the JSON body (ZAF secure settings). Default off; flip to test both.
const AUTH_IN_BODY = false;
const API_BASE = 'https://www.kwtsms.com/API';
const NAME_PREFIX = 'kwtSMS:';
const WEBHOOK_NAME = 'kwtSMS: send';
const NO_SMS_TAG = 'no_sms';
const LOW_CREDIT_THRESHOLD = 50;
const USER_AGENT_NAME = 'kwtsms-zendesk';

// Event definitions: title, once-only tag (null = none), default on at Activate.
const EVENTS = {
  created: { title: 'kwtSMS: ticket created', tag: 'kwtsms_sent_created', defaultActive: true },
  solved: { title: 'kwtSMS: ticket solved', tag: 'kwtsms_sent_solved', defaultActive: true },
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
  HEADER_USERNAME, HEADER_PASSWORD, AUTH_IN_BODY, API_BASE, NAME_PREFIX, WEBHOOK_NAME,
  NO_SMS_TAG, LOW_CREDIT_THRESHOLD, USER_AGENT_NAME, EVENTS, DEFAULT_TEMPLATES,
};
