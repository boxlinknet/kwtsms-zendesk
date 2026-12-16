'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { createRelay } = require('../server');

// Fake kwtSMS API: password "good" works, anything else is ERR003. "slow" never answers, "redirect" answers 302, "huge" sends over 1 MB.
function startFake() {
  const calls = [];
  const server = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      const body = JSON.parse(b || '{}');
      calls.push({ url: req.url, body, ua: req.headers['user-agent'], from: req.socket.remoteAddress });
      if (body.password === 'slow') return; // hang
      if (body.password === 'redirect') { res.writeHead(302, { Location: 'https://example.invalid/' }); res.end(); return; }
      if (body.password === 'huge') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('"' + 'x'.repeat(1100 * 1024) + '"'); return; }
      const send = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (body.password !== 'good') return send({ result: 'ERROR', code: 'ERR003', description: 'Authentication error' });
      if (req.url === '/API/balance/') return send({ result: 'OK', available: 12.5, purchased: 100 });
      if (req.url === '/API/senderid/') return send({ result: 'OK', senderid: ['KWT-SMS'] });
      return send({ result: 'OK', 'msg-id': 'm' + calls.length, numbers: 1, 'points-charged': 1, 'balance-after': 11.5 });
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, calls, base: `http://127.0.0.1:${server.address().port}/API` })));
}

async function setup(over = {}) {
  const fake = await startFake();
  const logs = [];
  const relay = createRelay({ apiBase: fake.base, log: (l) => logs.push(l), allowlist: false, ...over });
  await new Promise((r) => relay.server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${relay.server.address().port}`;
  const close = () => { relay.server.close(); relay.server.closeAllConnections(); fake.server.close(); fake.server.closeAllConnections(); };
  return { url, fake, logs, close };
}

const basic = (u, p) => 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64');
async function post(s, ep, { user = 'alice', pass = 'good', body = {}, headers = {}, raw } = {}) {
  const r = await fetch(`${s.url}/API/${ep}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(user === null ? {} : { Authorization: basic(user, pass) }), ...headers },
    body: raw !== undefined ? raw : JSON.stringify(body),
  });
  return { status: r.status, headers: r.headers, json: await r.json() };
}
const sendBody = (o = {}) => ({ sender: 'KWT-SMS', mobile: '965XXXXXXXX'.replace(/X/g, '5'), message: 'hello', test: '1', ...o });

test('Basic login goes into the body, result fields unchanged, no-store', async () => {
  const s = await setup();
  const r = await post(s, 'balance');
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.json, { result: 'OK', available: 12.5, purchased: 100 });
  assert.strictEqual(r.headers.get('cache-control'), 'no-store');
  assert.deepStrictEqual(s.fake.calls[0].body, { username: 'alice', password: 'good' });
  assert.match(s.fake.calls[0].ua, /kwtsms-zendesk-relay/);
  const r2 = await post(s, 'senderid');
  assert.deepStrictEqual(r2.json.senderid, ['KWT-SMS']);
  s.close();
});

test('password with a colon survives Basic parsing', async () => {
  const s = await setup();
  await post(s, 'balance', { pass: 'a:b' });
  assert.strictEqual(s.fake.calls[0].body.password, 'a:b');
  s.close();
});

test('missing or malformed Basic is 401 and never reaches the API; body login is ignored', async () => {
  const s = await setup();
  assert.strictEqual((await post(s, 'balance', { user: null })).status, 401);
  assert.strictEqual((await post(s, 'balance', { headers: { Authorization: 'Bearer x' }, user: null })).status, 401);
  assert.strictEqual((await post(s, 'balance', { user: null, body: { username: 'alice', password: 'good' } })).status, 401);
  assert.strictEqual(s.fake.calls.length, 0);
  s.close();
});

test('only POST on API paths; GET /health works; unknown paths 404', async () => {
  const s = await setup();
  for (const m of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    const r = await fetch(`${s.url}/API/balance/`, { method: m, headers: { Authorization: basic('alice', 'good') } });
    assert.strictEqual(r.status, 405, m);
  }
  const h = await fetch(`${s.url}/health`);
  assert.strictEqual(h.status, 200);
  assert.strictEqual((await fetch(`${s.url}/API/other/`, { method: 'POST' })).status, 404);
  assert.strictEqual(s.fake.calls.length, 0);
  s.close();
});

test('front page: GET and HEAD / redirect anyone to the kwtSMS Zendesk page; other methods on / unchanged', async () => {
  const s = await setup({ allowlist: true, loadZendeskCidrs: async () => ['216.198.0.0/18'], extraCidrs: [] });
  for (const method of ['GET', 'HEAD']) {
    const r = await fetch(`${s.url}/`, { method, redirect: 'manual' });
    assert.strictEqual(r.status, 301, method);
    assert.strictEqual(r.headers.get('location'), 'https://www.kwtsms.com/integrations/zendesk.html', method);
    assert.strictEqual(r.headers.get('content-length'), '0', method);
    assert.strictEqual((await r.arrayBuffer()).byteLength, 0, method);
  }
  assert.strictEqual((await fetch(`${s.url}/?x=1`, { redirect: 'manual' })).status, 301, 'query string ignored');
  assert.strictEqual((await fetch(`${s.url}/`, { method: 'POST' })).status, 404);
  assert.strictEqual((await fetch(`${s.url}/`, { method: 'PUT' })).status, 405);
  assert.strictEqual((await fetch(`${s.url}/index.html`)).status, 405);
  assert.strictEqual((await post(s, 'balance')).json.code, 'RELAY_FORBIDDEN', 'the allowlist still guards the API');
  assert.ok(s.logs.includes(s.logs.find((l) => /^GET \/ 301 /.test(l))));
  assert.strictEqual(s.fake.calls.length, 0);
  s.close();
});

test('body over 16 KB is refused and not forwarded', async () => {
  const s = await setup();
  const r = await post(s, 'send', { raw: JSON.stringify(sendBody({ message: 'a'.repeat(17000) })) });
  assert.strictEqual(r.status, 413);
  assert.strictEqual(s.fake.calls.length, 0);
  s.close();
});

test('send takes exactly one number and cleans input', async () => {
  const s = await setup();
  for (const mobile of ['96555555555,96566666666', ['96555555555'], '96555555555;96566666666']) {
    const r = await post(s, 'send', { body: sendBody({ mobile }) });
    assert.strictEqual(r.status, 400);
  }
  assert.strictEqual(s.fake.calls.length, 0);
  const ok = await post(s, 'send', { body: sendBody({ mobile: '+965 5555 5555', message: 'Code ١٢٣ 😀' }) });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(s.fake.calls[0].body.mobile, '96555555555');
  assert.strictEqual(s.fake.calls[0].body.message.trim(), 'Code 123');
  assert.strictEqual(s.fake.calls[0].body.test, '1');
  // message cap and empty message
  assert.strictEqual((await post(s, 'send', { body: sendBody({ message: 'a'.repeat(1001) }) })).status, 400);
  assert.strictEqual((await post(s, 'send', { body: sendBody({ message: '😀' }) })).status, 400);
  s.close();
});

test('API error keeps its body, answered 422', async () => {
  const s = await setup();
  const r = await post(s, 'balance', { pass: 'bad' });
  assert.strictEqual(r.status, 422);
  assert.strictEqual(r.json.code, 'ERR003');
  s.close();
});

test('failed-login throttle per user answers 429 before the API', async () => {
  const s = await setup({ failPerUser: 3, failPerIp: 100, failGlobal: 100 });
  for (let i = 0; i < 3; i++) await post(s, 'balance', { pass: 'bad' });
  const n = s.fake.calls.length;
  const r = await post(s, 'balance', { pass: 'good' });
  assert.strictEqual(r.status, 429);
  assert.strictEqual(s.fake.calls.length, n);
  assert.strictEqual((await post(s, 'balance', { user: 'bob' })).status, 200);
  s.close();
});

test('failed-login throttle per source IP', async () => {
  const s = await setup({ failPerUser: 100, failPerIp: 3, failGlobal: 100 });
  for (let i = 0; i < 3; i++) await post(s, 'balance', { user: 'u' + i, pass: 'bad' });
  const n = s.fake.calls.length;
  assert.strictEqual((await post(s, 'balance', { user: 'fresh' })).status, 429);
  assert.strictEqual(s.fake.calls.length, n);
  s.close();
});

test('global failed-login rate logs an alert and locks nobody out', async () => {
  const s = await setup({ failPerUser: 100, failPerIp: 100, failGlobal: 4, trustProxy: true });
  for (let i = 0; i < 4; i++) await post(s, 'balance', { user: 'u' + i, pass: 'bad', headers: { 'X-Forwarded-For': '10.0.0.' + i } });
  assert.ok(s.logs.some((l) => /^ALERT failed logins/.test(l)));
  const r = await post(s, 'balance', { user: 'other', headers: { 'X-Forwarded-For': '10.9.9.9' } });
  assert.strictEqual(r.status, 200);
  s.close();
});

test('failed logins per user per day', async () => {
  const s = await setup({ failPerUser: 100, failPerUserDay: 3, failPerIp: 100 });
  for (let i = 0; i < 3; i++) await post(s, 'balance', { user: 'carol', pass: 'bad' + i });
  assert.strictEqual((await post(s, 'balance', { user: 'carol' })).status, 429);
  s.close();
});

test('password spraying from one address refuses new logins from it, not working ones, not other addresses', async () => {
  const s = await setup({ failPerUser: 100, failPerIp: 100, failGlobal: 100, sprayUsers: 3, trustProxy: true });
  const from = (ip) => ({ 'X-Forwarded-For': ip });
  assert.strictEqual((await post(s, 'balance', { user: 'dana', headers: from('10.1.1.1') })).status, 200);
  for (let i = 0; i < 3; i++) await post(s, 'balance', { user: 's' + i, pass: 'bad', headers: from('10.1.1.1') });
  assert.ok(s.logs.some((l) => /^ALERT 3 usernames failed from 10\.1\.1\.1/.test(l)));
  const n = s.fake.calls.length;
  assert.strictEqual((await post(s, 'balance', { user: 'erin', headers: from('10.1.1.1') })).status, 429);
  assert.strictEqual(s.fake.calls.length, n);
  assert.strictEqual((await post(s, 'balance', { user: 'dana', headers: from('10.1.1.1') })).status, 200);
  assert.strictEqual((await post(s, 'balance', { user: 'erin', headers: from('10.2.2.2') })).status, 200);
  s.close();
});

test('the same username failing again is not spraying', async () => {
  const s = await setup({ failPerUser: 100, failPerUserDay: 100, failPerIp: 100, failGlobal: 100, sprayUsers: 3 });
  for (let i = 0; i < 5; i++) await post(s, 'balance', { user: 'frank', pass: 'bad' + i });
  assert.strictEqual((await post(s, 'balance', { user: 'gina' })).status, 200);
  assert.ok(!s.logs.some((l) => /usernames failed from/.test(l)));
  s.close();
});

test('hourly alert lines for failed logins and different failed usernames', async () => {
  const s = await setup({ failPerUser: 100, failPerIp: 100, failGlobal: 100, sprayUsers: 100, alertFailHour: 3, alertUsersHour: 2 });
  for (let i = 0; i < 4; i++) await post(s, 'balance', { user: 'h' + i, pass: 'bad' });
  assert.ok(s.logs.some((l) => /^ALERT failed logins over 3 in one hour/.test(l)));
  assert.ok(s.logs.some((l) => /^ALERT over 2 different usernames failed in one hour/.test(l)));
  assert.strictEqual(s.logs.filter((l) => /in one hour/.test(l)).length, 2);
  s.close();
});

test('only allowed addresses may call the relay', async () => {
  const s = await setup({ allowlist: true, loadZendeskCidrs: async () => ['216.198.0.0/18'], extraCidrs: [] });
  await new Promise((r) => setTimeout(r, 20));
  const r = await post(s, 'balance');
  assert.strictEqual(r.status, 403);
  assert.strictEqual(r.json.code, 'RELAY_FORBIDDEN');
  assert.strictEqual(s.fake.calls.length, 0);
  s.close();
  const t = await setup({ allowlist: true, loadZendeskCidrs: async () => ['216.198.0.0/18'], extraCidrs: ['127.0.0.1/32'] });
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual((await post(t, 'balance')).status, 200);
  t.close();
  const u = await setup({ allowlist: true, loadZendeskCidrs: async () => { throw new Error('down'); }, extraCidrs: [] });
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual((await post(u, 'balance')).status, 403); // no list yet = closed
  u.close();
});

test('ipAllowed matches IPv4 CIDRs and mapped IPv6', () => {
  const { ipAllowed } = require('../server');
  assert.ok(ipAllowed('216.198.10.5', ['216.198.0.0/18']));
  assert.ok(!ipAllowed('216.198.64.1', ['216.198.0.0/18']));
  assert.ok(ipAllowed('::ffff:216.198.1.1', ['216.198.0.0/18']));
  assert.ok(!ipAllowed('2001:db8::1', ['216.198.0.0/18']));
  assert.ok(!ipAllowed('999.1.1.1', ['0.0.0.0/0']));
});

test('a wrong password never uses up the send cap of that username', async () => {
  const s = await setup({ sendPerMin: 2, failPerUser: 100, failPerUserDay: 100 });
  for (let i = 0; i < 5; i++) assert.strictEqual((await post(s, 'send', { pass: 'bad', body: sendBody() })).status, 422);
  assert.strictEqual((await post(s, 'send', { body: sendBody() })).status, 200);
  s.close();
});

test('a login that worked before passes while others flood bad logins', async () => {
  const s = await setup({ failPerUser: 2, failPerIp: 2, failGlobal: 2 });
  assert.strictEqual((await post(s, 'balance')).status, 200); // alice/good is now known
  for (let i = 0; i < 3; i++) await post(s, 'balance', { user: 'alice', pass: 'bad' + i });
  assert.strictEqual((await post(s, 'balance', { user: 'other' })).status, 429);
  assert.strictEqual((await post(s, 'balance')).status, 200);
  s.close();
});

test('X-Forwarded-For is ignored unless TRUST_PROXY is on', async () => {
  const s = await setup({ failPerUser: 100, failPerIp: 2, failGlobal: 100 });
  for (let i = 0; i < 2; i++) await post(s, 'balance', { user: 'u' + i, pass: 'bad', headers: { 'X-Forwarded-For': '10.0.0.' + i } });
  assert.strictEqual((await post(s, 'balance', { headers: { 'X-Forwarded-For': '10.1.1.1' } })).status, 429);
  s.close();
});

test('per-user send caps per minute and per day', async () => {
  const s = await setup({ sendPerMin: 2 });
  assert.strictEqual((await post(s, 'send', { body: sendBody() })).status, 200);
  assert.strictEqual((await post(s, 'send', { body: sendBody() })).status, 200);
  const r = await post(s, 'send', { body: sendBody() });
  assert.strictEqual(r.status, 429);
  assert.strictEqual(r.json.code, 'RELAY_SEND_LIMIT');
  assert.strictEqual((await post(s, 'send', { user: 'bob', body: sendBody() })).status, 200);
  s.close();
  const d = await setup({ sendPerDay: 1 });
  assert.strictEqual((await post(d, 'send', { body: sendBody() })).status, 200);
  assert.strictEqual((await post(d, 'send', { body: sendBody() })).status, 429);
  d.close();
});

test('send is deduplicated on the Zendesk invocation id', async () => {
  const s = await setup({ sendPerMin: 1 });
  const h = { 'x-zendesk-webhook-invocation-id': '8350205582' };
  const a = await post(s, 'send', { body: sendBody(), headers: h });
  const b = await post(s, 'send', { body: sendBody(), headers: h });
  assert.strictEqual(s.fake.calls.length, 1);
  assert.deepStrictEqual(b.json, a.json);
  assert.strictEqual(b.status, 200);
  // a different invocation is a new send (and hits the cap here)
  assert.strictEqual((await post(s, 'send', { body: sendBody(), headers: { 'x-zendesk-webhook-invocation-id': '2' } })).status, 429);
  s.close();
});

test('concurrent duplicates make one API call', async () => {
  const s = await setup();
  const h = { 'x-zendesk-webhook-invocation-id': '77' };
  await Promise.all([post(s, 'send', { body: sendBody(), headers: h }), post(s, 'send', { body: sendBody(), headers: h })]);
  assert.strictEqual(s.fake.calls.length, 1);
  s.close();
});

test('upstream timeout answers 504 and is not retried', async () => {
  const s = await setup({ upstreamTimeoutMs: 200 });
  const r = await post(s, 'send', { pass: 'slow', body: sendBody(), headers: { 'x-zendesk-webhook-invocation-id': '5' } });
  assert.strictEqual(r.status, 504);
  assert.strictEqual(s.fake.calls.length, 1);
  const again = await post(s, 'send', { pass: 'slow', body: sendBody(), headers: { 'x-zendesk-webhook-invocation-id': '5' } });
  assert.strictEqual(again.status, 504);
  assert.strictEqual(s.fake.calls.length, 1);
  s.close();
});

test('logs hold only method, path, status and ms', async () => {
  const s = await setup();
  await post(s, 'send', { user: 'carol', pass: 'good', body: sendBody() });
  assert.strictEqual(s.logs.length, 1);
  assert.match(s.logs[0], /^POST \/API\/send\/ 200 \d+ms$/);
  s.close();
});

test('canary password never reaches stdout or stderr', async () => {
  const fake = await startFake();
  const canary = 'CANARY-pw-9f3a7c';
  const port = 20000 + Math.floor(Math.random() * 20000);
  const c2 = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), API_BASE: fake.base } });
  let out2 = '';
  c2.stdout.on('data', (d) => { out2 += d; });
  c2.stderr.on('data', (d) => { out2 += d; });
  for (let i = 0; i < 50 && !out2.includes('listening'); i++) await new Promise((r) => setTimeout(r, 100));
  const s = { url: `http://127.0.0.1:${port}` };
  await post(s, 'balance', { user: 'canaryuser', pass: canary });
  await post(s, 'send', { user: 'canaryuser', pass: canary, body: sendBody({ message: 'canary-msg' }) });
  await post(s, 'send', { user: 'canaryuser', pass: canary, raw: '{bad json' });
  await post(s, 'send', { user: 'canaryuser', pass: canary, raw: 'x'.repeat(20000) });
  c2.kill();
  fake.server.close(); fake.server.closeAllConnections();
  assert.ok(out2.includes('POST /API/balance/'));
  for (const needle of [canary, 'canaryuser', 'canary-msg', '96555555555']) assert.ok(!out2.includes(needle), needle);
});

test('API calls leave from RELAY_LOCAL_ADDRESS when set', async () => {
  const s = await setup({ localAddress: '127.0.0.2' });
  assert.strictEqual((await post(s, 'balance')).status, 200);
  assert.strictEqual(s.fake.calls[0].from, '127.0.0.2');
  s.close();
});

test('an API redirect or an oversized answer is an upstream error, never followed or kept', async () => {
  const s = await setup({ failPerUser: 100, failPerIp: 100 });
  const r1 = await post(s, 'balance', { pass: 'redirect' });
  assert.strictEqual(r1.status, 502);
  const r2 = await post(s, 'balance', { pass: 'huge' });
  assert.strictEqual(r2.status, 502);
  s.close();
});
