// Pure builders for the Zendesk webhook and trigger payloads.
const {
  RELAY_BASE, WEBHOOK_NAME, NO_SMS_TAG, EVENTS,
} = require('./constants');

const ARABIC_COND = "{% if ticket.requester.language contains 'Arabic' %}";

// JSON-escape a string without the surrounding quotes (safe inside a hand-built JSON body).
function jsonInner(s) {
  return JSON.stringify(String(s)).slice(1, -1);
}

// Request options that carry the login as Basic auth. Zendesk fills the secure-setting placeholders
// on its own servers, so the browser never sees the login.
function kwtAuth() {
  return {
    secure: true,
    basic_auth: { username: '{{setting.kwtsms_username}}', password: '{{setting.kwtsms_password}}' },
    headers: { Authorization: 'Basic {{basic_auth.token}}' },
  };
}

// Zendesk POST /api/v2/webhooks payload. Password is typed by the admin, never stored by the app.
function buildWebhook(username, password) {
  return {
    webhook: {
      name: WEBHOOK_NAME,
      status: 'active',
      endpoint: `${RELAY_BASE}/send/`,
      http_method: 'POST',
      request_format: 'json',
      authentication: {
        type: 'basic_auth',
        add_position: 'header',
        data: { username, password },
      },
    },
  };
}

// Trigger action body (Liquid inside). templates = { en, ar }; picks by requester language.
function buildTriggerBody({ sender, test, template }) {
  const en = jsonInner(template.en);
  const ar = jsonInner(template.ar);
  const message = template.ar && template.ar.trim()
    ? `${ARABIC_COND}${ar}{% else %}${en}{% endif %}`
    : en;
  return `{"sender": "${jsonInner(sender)}", "mobile": "{{ticket.requester.phone}}", "message": "${message}", "test": "${test ? '1' : '0'}"}`;
}

// Zendesk trigger payload for one event. cfg = { sender, test, templates:{created,solved,reply} }.
function buildTrigger(eventKey, webhookId, cfg, active = false) {
  const ev = EVENTS[eventKey];
  const all = [];
  if (eventKey === 'created') {
    all.push({ field: 'update_type', operator: 'is', value: 'Create' });
  } else if (eventKey === 'solved') {
    all.push({ field: 'status_id', operator: 'is', value: '3' });
  } else if (eventKey === 'reply') {
    all.push({ field: 'update_type', operator: 'is', value: 'Change' });
    all.push({ field: 'comment_is_public', operator: 'is', value: 'true' });
    all.push({ field: 'role', operator: 'is', value: 'agent' });
  }
  all.push({ field: 'current_tags', operator: 'not_includes', value: NO_SMS_TAG });
  if (ev.tag) all.push({ field: 'current_tags', operator: 'not_includes', value: ev.tag });
  const actions = [{
    field: 'notification_webhook',
    value: [String(webhookId), buildTriggerBody({
      sender: cfg.sender, test: cfg.test, template: cfg.templates[eventKey],
    })],
  }];
  if (ev.tag) actions.push({ field: 'current_tags', value: ev.tag });
  return {
    trigger: {
      title: ev.title,
      active,
      // Config is kept in the description so the app can reload it (no server, no storage).
      description: JSON.stringify({ kwtsms: 1, sender: cfg.sender, test: !!cfg.test, templates: cfg.templates[eventKey] }),
      conditions: { all, any: [] },
      actions,
    },
  };
}

// Read the config back from a trigger description; returns null if it is not ours.
function parseTriggerConfig(trigger) {
  try {
    const d = JSON.parse(trigger.description || '');
    if (d && d.kwtsms === 1) return d;
  } catch (e) { /* not ours */ }
  return null;
}

module.exports = {
  jsonInner, kwtAuth, buildWebhook, buildTriggerBody, buildTrigger, parseTriggerConfig,
};
