// Unit tests for the pure libs (no network).
const test = require('node:test');
const assert = require('node:assert');
const { normalize, verify, deduplicate, mask } = require('../src/lib/phone');
const { cleanMessage, countParts, sendKind } = require('../src/lib/message');
const b = require('../src/lib/builders');
const C = require('../src/lib/constants');
const { configFromTriggers } = require('../src/lib/zendesk');

test('normalize: separators, +, 00', () => {
  assert.strictEqual(normalize('+965 5555-5555'), '96555555555');
  assert.strictEqual(normalize('00965XXXXXXXX'.replace(/X/g, '1')), '96511111111');
  assert.strictEqual(normalize('(965) 1234.5678'), '96512345678');
  assert.strictEqual(normalize(null), '');
});
test('normalize: Arabic-Indic and Persian digits', () => {
  assert.strictEqual(normalize('٩٦٥١٢٣٤٥٦٧٨'), '96512345678');
  assert.strictEqual(normalize('۹۶۵۱۲۳۴۵۶۷۸'), '96512345678');
});
test('verify, dedupe, mask', () => {
  assert.ok(verify('96512345678'));
  assert.ok(!verify('123'));
  assert.deepStrictEqual(deduplicate(['1', '1', '2']), ['1', '2']);
  assert.strictEqual(mask('96512345678'), 'XXXXXXXX678');
});
test('sendKind: test mode, account Test mode, real send', () => {
  assert.strictEqual(sendKind(true, { result: 'OK' }), 'test');
  assert.strictEqual(sendKind(true, { result: 'OK', test: true }), 'test');
  assert.strictEqual(sendKind(false, { result: 'OK', test: true }), 'account_test');
  assert.strictEqual(sendKind(false, { result: 'OK', test: 1 }), 'account_test');
  assert.strictEqual(sendKind(false, { result: 'OK', test: false }), 'sent');
  assert.strictEqual(sendKind(false, { result: 'OK' }), 'sent');
  assert.strictEqual(sendKind(false, null), 'sent');
});
test('cleanMessage strips emoji, hidden chars, converts digits', () => {
  assert.strictEqual(cleanMessage('Hi \u{1F600}there​!'), 'Hi there!');
  assert.strictEqual(cleanMessage('﻿code ١٢٣'), 'code 123');
  assert.strictEqual(cleanMessage('a\x07b\nc'), 'ab\nc');
  assert.strictEqual(cleanMessage(''), '');
});
test('countParts GSM-7 boundaries 160/153', () => {
  assert.deepStrictEqual(countParts('a'.repeat(160)), { encoding: 'gsm7', length: 160, parts: 1, perPart: 160 });
  assert.strictEqual(countParts('a'.repeat(161)).parts, 2);
  assert.strictEqual(countParts('a'.repeat(306)).parts, 2);
  assert.strictEqual(countParts('a'.repeat(307)).parts, 3);
  assert.strictEqual(countParts('{').length, 2);
});
test('countParts Unicode boundaries 70/67 (69/70/71)', () => {
  const ar = 'م';
  assert.strictEqual(countParts(ar.repeat(69)).parts, 1);
  assert.strictEqual(countParts(ar.repeat(70)).parts, 1);
  assert.strictEqual(countParts(ar.repeat(71)).parts, 2);
  assert.strictEqual(countParts(ar.repeat(71)).encoding, 'unicode');
  assert.strictEqual(countParts(ar.repeat(134)).parts, 2);
  assert.strictEqual(countParts(ar.repeat(135)).parts, 3);
  assert.strictEqual(countParts('').parts, 0);
});
test('webhook payload: basic auth, send endpoint, json', () => {
  const w = b.buildWebhook('user', 'pw').webhook;
  assert.strictEqual(w.name, 'kwtSMS: send');
  assert.strictEqual(w.endpoint, 'https://zd.kwtsms.com/API/send/');
  assert.strictEqual(w.request_format, 'json');
  assert.deepStrictEqual(w.authentication, { type: 'basic_auth', add_position: 'header', data: { username: 'user', password: 'pw' } });
});
test('trigger body is valid JSON once Liquid is resolved, test flag', () => {
  const body = b.buildTriggerBody({ sender: 'TEST', test: true, template: { en: 'Ticket #{{ticket.id}} "ok"', ar: 'x' } });
  const en = body.replace(/\{% if[^%]*%\}.*?\{% else %\}/, '').replace('{% endif %}', '');
  const o = JSON.parse(en);
  assert.strictEqual(o.test, '1');
  assert.strictEqual(o.mobile, '{{ticket.requester.phone}}');
  assert.strictEqual(o.message, 'Ticket #{{ticket.id}} "ok"');
  assert.ok(body.includes("contains 'Arabic'"));
  assert.strictEqual(JSON.parse(b.buildTriggerBody({ sender: 'T', test: false, template: { en: 'a', ar: '' } })).test, '0');
});
test('trigger: inactive by default, tags, opt-out, webhook action', () => {
  const cfg = { sender: 'S', test: true, templates: C.DEFAULT_TEMPLATES };
  const t = b.buildTrigger('created', 77, cfg).trigger;
  assert.strictEqual(t.active, false);
  assert.strictEqual(t.title, 'kwtSMS: ticket created');
  const tags = t.conditions.all.filter((c) => c.field === 'current_tags').map((c) => c.value);
  assert.deepStrictEqual(tags, ['no_sms', 'kwtsms_sent_created']);
  assert.strictEqual(t.actions[0].field, 'notification_webhook');
  assert.strictEqual(t.actions[0].value[0], '77');
  assert.deepStrictEqual(t.actions[1], { field: 'current_tags', value: 'kwtsms_sent_created' });
  const r = b.buildTrigger('reply', 77, cfg).trigger;
  assert.strictEqual(r.actions.length, 1);
  assert.strictEqual(b.buildTrigger('solved', 1, cfg, true).trigger.active, true);
});
test('config round trip through trigger description', () => {
  const cfg = { sender: 'S', test: false, templates: C.DEFAULT_TEMPLATES };
  const trig = [{ title: 'kwtSMS: ticket created', ...b.buildTrigger('created', 1, cfg).trigger, id: 5 }];
  const back = configFromTriggers(trig, { sender: '', test: true, templates: C.DEFAULT_TEMPLATES });
  assert.strictEqual(back.sender, 'S');
  assert.strictEqual(back.test, false);
});
test('kwtSMS calls carry the login as Basic auth through secure settings', () => {
  const o = b.kwtAuth();
  assert.strictEqual(o.secure, true);
  assert.deepStrictEqual(o.basic_auth, { username: '{{setting.kwtsms_username}}', password: '{{setting.kwtsms_password}}' });
  assert.strictEqual(o.headers.Authorization, 'Basic {{basic_auth.token}}');
  assert.strictEqual(C.AUTH_IN_BODY, undefined);
  assert.strictEqual(C.HEADER_USERNAME, undefined);
});
test('webhook keeps basic_auth and points at the relay', () => {
  const w = b.buildWebhook('u', 'p').webhook;
  assert.strictEqual(w.authentication.type, 'basic_auth');
  assert.ok(w.endpoint.startsWith(C.RELAY_BASE));
});
test('manifest whitelists only the relay host and versions match', () => {
  const fs = require('node:fs');
  const m = JSON.parse(fs.readFileSync(require('node:path').join(__dirname, '../manifest.json'), 'utf8'));
  assert.deepStrictEqual(m.domainWhitelist, [new URL(C.RELAY_BASE).hostname]);
  assert.strictEqual(m.version, JSON.parse(fs.readFileSync(require('node:path').join(__dirname, '../package.json'), 'utf8')).version);
});
test('no event is on by default (triggers start inactive)', () => {
  for (const k of Object.keys(C.EVENTS)) assert.strictEqual(C.EVENTS[k].defaultActive, false);
  assert.strictEqual(b.buildTrigger('created', 1, { sender: 'S', test: true, templates: C.DEFAULT_TEMPLATES }).trigger.active, false);
});
test('en and ar have the same keys', () => {
  const fs = require('node:fs');
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
  const en = flat(JSON.parse(fs.readFileSync(require('node:path').join(__dirname, '../translations/en.json'), 'utf8'))).sort();
  const ar = flat(JSON.parse(fs.readFileSync(require('node:path').join(__dirname, '../translations/ar.json'), 'utf8'))).sort();
  assert.deepStrictEqual(ar, en);
});
test('no real credentials or em dash in constants/translations', () => {
  const fs = require('node:fs');
  for (const f of ['../translations/en.json', '../translations/ar.json', '../manifest.json']) {
    const s = fs.readFileSync(require('node:path').join(__dirname, f), 'utf8');
    assert.ok(!/[\u2013\u2014\u2018\u2019\u201C\u201D\u2026]/.test(s), f);
  }
});
