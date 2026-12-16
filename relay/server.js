'use strict';
// kwtSMS relay for the Zendesk app: turns HTTP Basic auth into the login the kwtSMS API
// wants in its JSON body. Stateless: nothing is written to disk, the login lives in memory
// for the length of one request, and it is never logged.
//
// Zendesk can send a login only in a header (app secure settings and trigger webhooks both
// support Basic auth), and the kwtSMS API reads the login only from the JSON body.
//
// Zendesk webhook facts used below (developer.zendesk.com, webhooks section):
//  - every webhook request carries x-zendesk-webhook-invocation-id
//    https://developer.zendesk.com/documentation/event-connectors/webhooks/anatomy-of-a-webhook-request/
//  - request timeout is 12 s; timeouts are retried up to 5 times; 409 up to 3 times; 429 and 503
//    only when they carry a retry-after header; a webhook can also be invoked twice for one event
//    https://developer.zendesk.com/documentation/event-connectors/webhooks/creating-and-monitoring-webhooks/
// So the upstream timeout stays under 12 s, the relay never retries, and a send is deduplicated on
// the invocation id so a Zendesk retry never sends (or charges) twice.

const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const crypto = require('node:crypto');
const { validatePhoneInput, cleanMessage, buildUserAgent } = require('kwtsms');

// People who open the relay address in a browser go to the kwtSMS page about the Zendesk app.
const HOME_URL = 'https://www.kwtsms.com/integrations/zendesk.html';
const HOME_HEADERS = {
  Location: HOME_URL,
  'Content-Length': 0,
  'Cache-Control': 'public, max-age=3600',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const ENDPOINTS = new Set(['balance', 'senderid', 'send']);
const INVOCATION_HEADER = 'x-zendesk-webhook-invocation-id';
const AUTH_FAILED_CODE = 'ERR003';

function envInt(name, dflt) {
  const n = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(n) && n > 0 ? n : dflt;
}

function defaultConfig() {
  return {
    port: envInt('PORT', 8080),
    // Loopback by default: the reverse proxy runs on the same host. TRUST_PROXY needs a loopback HOST.
    host: process.env.HOST || '127.0.0.1',
    apiBase: (process.env.API_BASE || 'https://www.kwtsms.com/API').replace(/\/+$/, ''),
    trustProxy: !!process.env.TRUST_PROXY,
    maxBody: 16 * 1024,
    maxMessage: envInt('MAX_MESSAGE_CHARS', 1000),
    upstreamTimeoutMs: 8000,
    // Source address for calls to the API (a host with several addresses can give the relay its own); empty = default.
    localAddress: process.env.RELAY_LOCAL_ADDRESS || '',
    failPerUser: envInt('FAIL_PER_USER_MIN', 5),
    failPerUserDay: envInt('FAIL_PER_USER_DAY', 20),
    failPerIp: envInt('FAIL_PER_IP_MIN', 10),
    // Above this many failed logins per minute (all users) the relay logs an alert line; it does not lock anyone out.
    failGlobal: envInt('FAIL_GLOBAL_MIN', 60),
    // Password spraying: this many different usernames failing from one source address within the window
    // refuses new (not recently working) logins from that address for the block time.
    sprayUsers: envInt('SPRAY_USERS', 4),
    sprayWindowMs: 120 * 1000,
    // Short by default: Zendesk addresses are shared and the working-logins list is lost on a restart.
    sprayBlockMs: envInt('SPRAY_BLOCK_HOURS', 2) * 3600 * 1000,
    // Alert lines only (for the host's monitoring): failed logins per hour, different failed usernames per hour.
    alertFailHour: envInt('ALERT_FAIL_HOUR', 30),
    alertUsersHour: envInt('ALERT_USERS_HOUR', 10),
    // Only Zendesk may call the relay: its published egress ranges, refreshed every 6 h, plus ALLOW_EXTRA_CIDRS.
    allowlist: process.env.ALLOW_ZENDESK_IPS !== '0',
    zendeskIpsUrl: process.env.ZENDESK_IPS_URL || 'https://support.zendesk.com/ips',
    extraCidrs: String(process.env.ALLOW_EXTRA_CIDRS || '').split(',').map((s) => s.trim()).filter(Boolean),
    loadZendeskCidrs: null,
    sendPerMin: envInt('SEND_PER_MIN', 30),
    sendPerDay: envInt('SEND_PER_DAY', 2000),
    dedupeTtlMs: 10 * 60 * 1000,
    dedupeMax: 10000,
    log: (line) => console.log(line),
  };
}

const sha = (...parts) => crypto.createHash('sha256').update(parts.join('\0')).digest('hex');

// IPv4 CIDR match ("a.b.c.d/n"); an IPv4-mapped IPv6 address (::ffff:a.b.c.d) is read as IPv4.
// Any other IPv6 address matches only an identical entry.
function ipv4ToInt(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}
function ipAllowed(ip, cidrs) {
  const addr = String(ip || '').replace(/^::ffff:/i, '');
  const n = ipv4ToInt(addr);
  for (const c of cidrs) {
    const [base, bitsRaw] = String(c).split('/');
    if (n === null) { if (base.toLowerCase() === addr.toLowerCase()) return true; continue; }
    const b = ipv4ToInt(base);
    const bits = bitsRaw === undefined ? 32 : Number(bitsRaw);
    if (b === null || !(bits >= 0 && bits <= 32)) continue;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    if (((n & mask) >>> 0) === ((b & mask) >>> 0)) return true;
  }
  return false;
}

// Zendesk publishes its address ranges as JSON: { ips: { egress: { all: [...] } } }.
async function fetchZendeskCidrs(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
  const j = await r.json();
  const all = j && j.ips && j.ips.egress && Array.isArray(j.ips.egress.all) ? j.ips.egress.all : [];
  const ok = all.filter((c) => typeof c === 'string' && /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(c));
  if (!ok.length) throw new Error('no egress ranges');
  return ok;
}

// Fixed-window counters, in memory, swept so the maps cannot grow without bound.
class Counters {
  constructor(windowMs) { this.windowMs = windowMs; this.map = new Map(); }
  get(key, now = Date.now()) {
    const e = this.map.get(key);
    return e && now - e.start < this.windowMs ? e.n : 0;
  }
  add(key, now = Date.now()) {
    const e = this.map.get(key);
    if (e && now - e.start < this.windowMs) e.n += 1;
    else this.map.set(key, { start: now, n: 1 });
  }
  sweep(now = Date.now()) {
    for (const [k, e] of this.map) if (now - e.start >= this.windowMs) this.map.delete(k);
  }
}

// POST to the API. No redirects, a total time limit, at most 1 MB read, optional source address.
function postJson(urlStr, body, headers, timeoutMs, localAddress) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    let done = false;
    const finish = (err, text) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (err) reject(err); else resolve(text);
    };
    const opts = { method: 'POST', headers: { ...headers, 'Content-Length': Buffer.byteLength(body) } };
    if (localAddress) opts.localAddress = localAddress;
    const req = mod.request(u, opts, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400) { res.resume(); finish(new Error('redirect')); req.destroy(); return; }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > 1024 * 1024) { finish(new Error('too large')); req.destroy(); return; }
        chunks.push(c);
      });
      res.on('end', () => finish(null, Buffer.concat(chunks).toString('utf8')));
      res.on('error', (e) => finish(e));
      res.on('aborted', () => finish(new Error('aborted')));
    });
    const timer = setTimeout(() => {
      const e = new Error('timeout');
      e.name = 'TimeoutError';
      finish(e);
      req.destroy();
    }, timeoutMs);
    req.on('error', (e) => finish(e));
    req.end(body);
  });
}

function parseBasic(header) {
  const m = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(header || '');
  if (!m) return null;
  const raw = Buffer.from(m[1], 'base64').toString('utf8');
  const i = raw.indexOf(':');
  if (i < 1 || i === raw.length - 1) return null;
  const username = raw.slice(0, i);
  const password = raw.slice(i + 1);
  if (username.length > 128 || password.length > 256) return null;
  return { username, password };
}

const ERRORS = {
  method: [405, 'RELAY_METHOD', 'Method not allowed.'],
  notfound: [404, 'RELAY_NOT_FOUND', 'Not found.'],
  auth: [401, 'RELAY_AUTH', 'Basic authentication is required.'],
  toolarge: [413, 'RELAY_TOO_LARGE', 'Request is too large.'],
  badjson: [400, 'RELAY_BAD_REQUEST', 'Request body must be a JSON object.'],
  onenumber: [400, 'RELAY_ONE_NUMBER', 'Send to exactly one number per request.'],
  badmessage: [400, 'RELAY_BAD_MESSAGE', 'Message is missing or too long.'],
  throttled: [429, 'RELAY_THROTTLED', 'Too many failed logins. Try again later.'],
  forbidden: [403, 'RELAY_FORBIDDEN', 'Not allowed from this address.'],
  capped: [429, 'RELAY_SEND_LIMIT', 'Send limit reached. Try again later.'],
  timeout: [504, 'RELAY_TIMEOUT', 'The kwtSMS API did not answer in time.'],
  upstream: [502, 'RELAY_UPSTREAM', 'The kwtSMS API could not be reached.'],
};

function createRelay(overrides = {}) {
  const cfg = { ...defaultConfig(), ...overrides };
  const failUser = new Counters(60000);
  const failIp = new Counters(60000);
  const failUserDay = new Counters(24 * 3600 * 1000);
  const failGlobal = new Counters(60000);
  const sendMin = new Counters(60000);
  const sendDay = new Counters(24 * 3600 * 1000);
  const failHour = new Counters(3600 * 1000);
  const sprayRecent = new Map(); // source address -> Map(hashed username -> time of last failure)
  const sprayBlocked = new Map(); // source address -> time the spray rule fired
  const failedUsersHour = new Map(); // hashed username -> time of last failure
  let zendeskCidrs = [];
  let lastAlert = 0;
  let lastHourAlert = 0;
  let lastUsersAlert = 0;
  const loadCidrs = cfg.loadZendeskCidrs || (() => fetchZendeskCidrs(cfg.zendeskIpsUrl));
  async function refreshCidrs() {
    try { zendeskCidrs = await loadCidrs(); } catch (e) { cfg.log('allowlist refresh failed, keeping the last list'); }
  }
  let cidrTimer = null;
  if (cfg.allowlist) {
    refreshCidrs();
    cidrTimer = setInterval(refreshCidrs, 6 * 3600 * 1000);
    cidrTimer.unref();
  }
  const dedupe = new Map(); // key -> { at, promise }
  // Logins (hashed) the API accepted in the last 24 h. They skip the failed-login guards, so a flood of bad
  // logins from others never locks out a customer whose login works.
  const good = new Map(); // sha(username, password) -> time of last success
  const GOOD_TTL_MS = 24 * 3600 * 1000;
  const userAgent = buildUserAgent('kwtsms-zendesk-relay/0.1.0');

  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const c of [failUser, failUserDay, failIp, failGlobal, failHour, sendMin, sendDay]) c.sweep(now);
    for (const [k, v] of dedupe) if (now - v.at >= cfg.dedupeTtlMs) dedupe.delete(k);
    for (const [k, t] of good) if (now - t >= GOOD_TTL_MS) good.delete(k);
    for (const [ip, m] of sprayRecent) {
      for (const [u, t] of m) if (now - t >= cfg.sprayWindowMs) m.delete(u);
      if (!m.size) sprayRecent.delete(ip);
    }
    for (const [ip, t] of sprayBlocked) if (now - t >= cfg.sprayBlockMs) sprayBlocked.delete(ip);
    for (const [u, t] of failedUsersHour) if (now - t >= 3600 * 1000) failedUsersHour.delete(u);
  }, 15000);
  sweeper.unref();

  function sourceIp(req) {
    if (cfg.trustProxy) {
      // The proxy appends the address it saw; the last entry is the one we can trust.
      const parts = String(req.headers['x-forwarded-for'] || '').split(',');
      const last = parts[parts.length - 1].trim();
      if (last) return last;
    }
    return req.socket.remoteAddress || '-';
  }

  function reply(res, status, obj, extra = {}) {
    const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    });
    res.end(body);
  }
  const fail = (res, key, extra) => {
    const [status, code, description] = ERRORS[key];
    reply(res, status, { result: 'ERROR', code, description }, extra);
  };
  const failBody = (key) => {
    const [status, code, description] = ERRORS[key];
    return { status, body: JSON.stringify({ result: 'ERROR', code, description }) };
  };

  // Read at most maxBody bytes. Resolves null when the limit is passed (nothing more is read).
  function readBody(req) {
    return new Promise((resolve) => {
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > cfg.maxBody) { resolve(null); return; }
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > cfg.maxBody) { chunks.length = 0; resolve(null); req.pause(); return; }
        chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', () => resolve(null));
    });
  }

  // One call to the real API. Never retried. Returns { status, body } (body is a JSON string).
  async function callApi(endpoint, payload) {
    let text;
    try {
      text = await postJson(`${cfg.apiBase}/${endpoint}/`, JSON.stringify(payload),
        { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': userAgent },
        cfg.upstreamTimeoutMs, cfg.localAddress);
    } catch (e) {
      return failBody(e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout' : 'upstream');
    }
    let data;
    try { data = JSON.parse(text); } catch (e) { return failBody('upstream'); }
    if (!data || typeof data !== 'object') return failBody('upstream');
    // The API answers errors with a JSON body; 422 keeps Zendesk's webhook log honest. Body is unchanged.
    return { status: data.result === 'OK' ? 200 : 422, body: JSON.stringify(data), code: data.code };
  }

  async function handle(req, res, ctx) {
    const url = (req.url || '').split('?')[0];
    if (req.method === 'GET' && url === '/health') {
      ctx.path = '/health';
      reply(res, 200, { status: 'ok' });
      return;
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && url === '/') {
      ctx.path = '/';
      res.writeHead(301, HOME_HEADERS);
      res.end();
      return;
    }
    const m = /^\/API\/(balance|senderid|send)\/$/.exec(url);
    if (!m) {
      ctx.path = '-';
      if (/^\/API\//.test(url)) { fail(res, 'notfound'); return; }
      fail(res, req.method === 'POST' ? 'notfound' : 'method', req.method === 'POST' ? {} : { Allow: 'POST' });
      return;
    }
    const endpoint = m[1];
    ctx.path = `/API/${endpoint}/`;
    if (req.method !== 'POST') { fail(res, 'method', { Allow: 'POST' }); return; }

    // Only Zendesk (and the extra ranges the host adds) may use the relay.
    const ip = sourceIp(req);
    if (cfg.allowlist && !ipAllowed(ip, zendeskCidrs.concat(cfg.extraCidrs))) { fail(res, 'forbidden'); return; }

    const login = parseBasic(req.headers.authorization);
    if (!login) { fail(res, 'auth', { 'WWW-Authenticate': 'Basic realm="kwtSMS"' }); return; }

    // Failed-login guards run before the API is called, so the relay address is never banned for everyone.
    // A login that worked in the last 24 h skips them: guessing at someone's username never locks that customer out.
    const uKey = sha('u', login.username);
    const gKey = sha('g', login.username, login.password);
    const known = good.has(gKey) && Date.now() - good.get(gKey) < GOOD_TTL_MS;
    const sprayed = sprayBlocked.has(ip) && Date.now() - sprayBlocked.get(ip) < cfg.sprayBlockMs;
    if (!known && (sprayed || failUser.get(uKey) >= cfg.failPerUser || failUserDay.get(uKey) >= cfg.failPerUserDay || failIp.get(ip) >= cfg.failPerIp)) {
      fail(res, 'throttled');
      return;
    }

    const raw = await readBody(req);
    if (raw === null) { res.shouldKeepAlive = false; fail(res, 'toolarge', { Connection: 'close' }); return; }

    let payload = { username: login.username, password: login.password };
    let dedupeKey = null;
    if (endpoint === 'send') {
      let input;
      try { input = JSON.parse(raw); } catch (e) { input = null; }
      if (!input || typeof input !== 'object' || Array.isArray(input)) { fail(res, 'badjson'); return; }

      const mobile = input.mobile;
      if (typeof mobile !== 'string' || /[,;\n]/.test(mobile)) { fail(res, 'onenumber'); return; }
      const [ok, err, norm] = validatePhoneInput(mobile);
      if (!ok) { reply(res, 400, { result: 'ERROR', code: 'ERR025', description: String(err).replace(mobile, 'the number') }); return; }
      if (typeof input.message !== 'string' || input.message.length > cfg.maxMessage * 2) { fail(res, 'badmessage'); return; }
      const message = cleanMessage(input.message);
      if (!message || message.length > cfg.maxMessage) { fail(res, 'badmessage'); return; }

      const test = input.test === '1' || input.test === 1 || input.test === true ? '1' : '0';
      payload = { ...payload, sender: typeof input.sender === 'string' ? input.sender.slice(0, 32) : '', mobile: norm, message, test };

      const inv = req.headers[INVOCATION_HEADER];
      if (typeof inv === 'string' && inv && inv.length <= 128) {
        dedupeKey = sha('d', login.username, login.password, inv);
        const seen = dedupe.get(dedupeKey);
        if (seen && Date.now() - seen.at < cfg.dedupeTtlMs) {
          const first = await seen.promise;
          reply(res, first.status, first.body, { 'X-Relay-Replay': '1' });
          return;
        }
      }

      // Send caps belong to the verified login (username + password) and count only sends the API accepted,
      // so a wrong password can never use up a customer's cap.
      if (sendMin.get(gKey) >= cfg.sendPerMin || sendDay.get(gKey) >= cfg.sendPerDay) { fail(res, 'capped'); return; }
    }

    const work = callApi(endpoint, payload);
    if (dedupeKey) {
      if (dedupe.size >= cfg.dedupeMax) dedupe.delete(dedupe.keys().next().value);
      dedupe.set(dedupeKey, { at: Date.now(), promise: work });
    }
    const out = await work;
    if (out.code === AUTH_FAILED_CODE) {
      failUser.add(uKey); failUserDay.add(uKey); failIp.add(ip); failGlobal.add('g'); good.delete(gKey);
      const now = Date.now();
      if (failGlobal.get('g') >= cfg.failGlobal && now - lastAlert > 60000) {
        lastAlert = now;
        cfg.log(`ALERT failed logins over ${cfg.failGlobal} in one minute`);
      }
      let m = sprayRecent.get(ip);
      if (!m) {
        if (sprayRecent.size >= cfg.dedupeMax) sprayRecent.delete(sprayRecent.keys().next().value);
        m = new Map();
        sprayRecent.set(ip, m);
      }
      m.set(uKey, now);
      for (const [u, t] of m) if (now - t >= cfg.sprayWindowMs) m.delete(u);
      if (m.size >= cfg.sprayUsers && !(sprayBlocked.has(ip) && now - sprayBlocked.get(ip) < cfg.sprayBlockMs)) {
        sprayBlocked.set(ip, now);
        cfg.log(`ALERT ${m.size} usernames failed from ${ip} within ${cfg.sprayWindowMs / 1000} s: new logins from it refused for ${cfg.sprayBlockMs / 3600000} h`);
      }
      failHour.add('g');
      if (!failedUsersHour.has(uKey) && failedUsersHour.size >= cfg.dedupeMax) failedUsersHour.delete(failedUsersHour.keys().next().value);
      failedUsersHour.set(uKey, now);
      if (failHour.get('g') > cfg.alertFailHour && now - lastHourAlert > 3600 * 1000) {
        lastHourAlert = now;
        cfg.log(`ALERT failed logins over ${cfg.alertFailHour} in one hour`);
      }
      let users = 0;
      for (const t of failedUsersHour.values()) if (now - t < 3600 * 1000) users += 1;
      if (users > cfg.alertUsersHour && now - lastUsersAlert > 3600 * 1000) {
        lastUsersAlert = now;
        cfg.log(`ALERT over ${cfg.alertUsersHour} different usernames failed in one hour`);
      }
    } else if (out.status === 200) {
      if (!good.has(gKey) && good.size >= cfg.dedupeMax) good.delete(good.keys().next().value);
      good.set(gKey, Date.now());
      if (endpoint === 'send') { sendMin.add(gKey); sendDay.add(gKey); }
    }
    reply(res, out.status, out.body);
  }

  const server = http.createServer((req, res) => {
    const start = Date.now();
    const ctx = { path: '-' };
    // One line per request: method, path, status, ms. Nothing else is ever logged.
    res.on('finish', () => cfg.log(`${String(req.method).slice(0, 8)} ${ctx.path} ${res.statusCode} ${Date.now() - start}ms`));
    handle(req, res, ctx).catch(() => {
      if (!res.headersSent) fail(res, 'upstream'); else res.end();
    });
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  server.on('close', () => { clearInterval(sweeper); if (cidrTimer) clearInterval(cidrTimer); });
  server.on('clientError', (e, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); });
  return { server, cfg };
}

// Never print an error object: it can hold a request, headers or a login.
function installProcessHandlers() {
  process.on('uncaughtException', (e) => { console.error(`fatal ${e && e.name ? e.name : 'Error'}`); process.exit(1); });
  process.on('unhandledRejection', (e) => { console.error(`unhandled ${e && e.name ? e.name : 'rejection'}`); });
}

if (require.main === module) {
  installProcessHandlers();
  const { server, cfg } = createRelay();
  if (cfg.trustProxy && !/^(127\.\d+\.\d+\.\d+|::1|localhost)$/.test(cfg.host)) {
    console.error('refused: TRUST_PROXY needs HOST on loopback (anyone reaching the port could fake X-Forwarded-For)');
    process.exit(1);
  }
  if (cfg.localAddress && !net.isIP(cfg.localAddress)) {
    console.error('refused: RELAY_LOCAL_ADDRESS is not an IP address');
    process.exit(1);
  }
  server.listen(cfg.port, cfg.host, () => console.log(`kwtsms relay listening on ${cfg.host}:${cfg.port}`));
}

module.exports = { createRelay, parseBasic, ipAllowed };
