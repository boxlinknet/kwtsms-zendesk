// 2026-11-19 18:36 +03: Zendesk object management (webhook + triggers) over an injected zd(method,path,data), zendesk-go
const { NAME_PREFIX, EVENTS, WEBHOOK_NAME } = require('./constants');
const { buildWebhook, buildTrigger, parseTriggerConfig } = require('./builders');

async function pageAll(zd, path, key) {
  let url = path;
  const out = [];
  for (let i = 0; url && i < 20; i += 1) {
    const r = await zd('GET', url);
    out.push(...(r[key] || []));
    const next = r.next_page || (r.links && r.links.meta && r.links.meta.has_more ? r.links.next : null);
    url = next ? next.replace(/^https?:\/\/[^/]+/, '') : null;
  }
  return out;
}

// Finds only objects whose title/name starts with "kwtSMS:".
async function listKwt(zd) {
  const hooks = (await pageAll(zd, '/api/v2/webhooks?page[size]=100', 'webhooks'))
    .filter((w) => (w.name || '').startsWith(NAME_PREFIX));
  const triggers = (await pageAll(zd, '/api/v2/triggers?per_page=100', 'triggers'))
    .filter((t) => (t.title || '').startsWith(NAME_PREFIX));
  return { webhook: hooks[0] || null, webhooks: hooks, triggers };
}

function triggerByEvent(triggers, key) {
  return triggers.find((t) => t.title === EVENTS[key].title) || null;
}

// Create the webhook and the three triggers, all INACTIVE.
async function createAll(zd, { username, password, cfg }) {
  const wh = await zd('POST', '/api/v2/webhooks', buildWebhook(username, password));
  const id = wh.webhook.id;
  const created = [];
  for (const key of Object.keys(EVENTS)) {
    const r = await zd('POST', '/api/v2/triggers', buildTrigger(key, id, cfg, false));
    created.push(r.trigger);
  }
  return { webhookId: id, triggers: created };
}

// Rewrite trigger bodies (sender, templates, test mode); keeps each trigger's active state.
async function updateTriggers(zd, { webhookId, triggers, cfg }) {
  for (const key of Object.keys(EVENTS)) {
    const t = triggerByEvent(triggers, key);
    if (!t) continue;
    await zd('PUT', `/api/v2/triggers/${t.id}`, buildTrigger(key, webhookId, cfg, t.active));
  }
}

async function setActive(zd, triggers, activeKeys) {
  for (const key of Object.keys(EVENTS)) {
    const t = triggerByEvent(triggers, key);
    if (!t) continue;
    const want = activeKeys.includes(key);
    if (t.active !== want) await zd('PUT', `/api/v2/triggers/${t.id}`, { trigger: { active: want } });
  }
}

async function removeAll(zd) {
  const { webhooks, triggers } = await listKwt(zd);
  for (const t of triggers) await zd('DELETE', `/api/v2/triggers/${t.id}`);
  for (const w of webhooks) await zd('DELETE', `/api/v2/webhooks/${w.id}`);
  return { triggers: triggers.length, webhooks: webhooks.length };
}

// Rebuild cfg from the existing triggers (description holds it).
function configFromTriggers(triggers, defaults) {
  const cfg = { ...defaults, templates: { ...defaults.templates } };
  for (const key of Object.keys(EVENTS)) {
    const t = triggerByEvent(triggers, key);
    const d = t && parseTriggerConfig(t);
    if (!d) continue;
    cfg.sender = d.sender;
    cfg.test = d.test;
    if (d.templates) cfg.templates[key] = d.templates;
  }
  return cfg;
}

module.exports = {
  listKwt, triggerByEvent, createAll, updateTriggers, setActive, removeAll, configFromTriggers, WEBHOOK_NAME,
};
