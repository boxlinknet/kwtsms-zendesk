# kwtSMS relay for Zendesk

A tiny stateless HTTP relay. Zendesk can send a login only in a header (Basic auth), while the kwtSMS API reads the login only from the JSON body. The relay takes the Basic login, puts it in the body and calls the real kwtSMS API.

## Where the login goes

The login from the `Authorization: Basic` header is forwarded to the kwtSMS API in memory, for the length of one request. It is never stored and never logged. Logs hold only method, path, status and time.

## Endpoints

| Route | Does |
| --- | --- |
| `POST /API/balance/` | balance |
| `POST /API/senderid/` | sender IDs |
| `POST /API/send/` | one SMS to one number (number and message are cleaned with the official `kwtsms` client helpers) |
| `GET /health` | `{"status":"ok"}` |
| `GET /`, `HEAD /` | 301 to https://www.kwtsms.com/integrations/zendesk.html, for people who open the address in a browser |

Answers from the kwtSMS API are returned unchanged (HTTP 200 on OK, 422 on an API error). Every API answer has `Cache-Control: no-store`.

## Guards

- Only POST (and `GET /health`, `GET`/`HEAD /`); body at most 16 KB; send takes exactly one number.
- Failed-login throttle per username, per source IP and globally (429 before the API is called).
- Per-username send caps per minute and per day, in memory.
- A send is deduplicated on the Zendesk `x-zendesk-webhook-invocation-id` header for 10 minutes, so a Zendesk retry never sends twice.
- Upstream timeout 8 s, never retried.

## Run

```
npm install
npm start
npm test
```

Node 18 or newer. Put it behind an HTTPS proxy.

| Env | Default | Meaning |
| --- | --- | --- |
| `PORT` | 8080 | listen port |
| `HOST` | `127.0.0.1` | listen address; keep loopback behind a proxy on the same host (with `TRUST_PROXY` set, a non-loopback `HOST` is refused) |
| `API_BASE` | `https://www.kwtsms.com/API` | kwtSMS API base |
| `TRUST_PROXY` | unset | when set, the source IP is the last `X-Forwarded-For` entry (the one your proxy added) |
| `MAX_MESSAGE_CHARS` | 1000 | message length cap |
| `FAIL_PER_USER_MIN`, `FAIL_PER_USER_DAY`, `FAIL_PER_IP_MIN` | 5, 20, 10 | failed logins before that username or address is refused (a login that worked in the last 24 h is never refused) |
| `FAIL_GLOBAL_MIN` | 60 | failed logins per minute over all users that write an `ALERT` log line (no lockout) |
| `SPRAY_USERS`, `SPRAY_BLOCK_HOURS` | 4, 2 | this many different usernames failing from one address within 120 s refuse new logins from that address for the block time (logins that worked in the last 24 h still pass); writes an `ALERT` line |
| `ALERT_FAIL_HOUR`, `ALERT_USERS_HOUR` | 30, 10 | failed logins per hour, and different failed usernames per hour, above which an `ALERT` line is written (at most one each per hour) |
| `RELAY_LOCAL_ADDRESS` | (default) | source IP address for calls to the kwtSMS API, for a host with several addresses; the relay refuses to start if it is not an IP |
| `ALLOW_ZENDESK_IPS` | on | only Zendesk's published egress ranges may call the relay; set `0` to turn off (tests only) |
| `ZENDESK_IPS_URL` | `https://support.zendesk.com/ips` | where the ranges are read, every 6 hours; the last good list is kept |
| `ALLOW_EXTRA_CIDRS` | unset | extra IPv4 ranges allowed, comma separated (for example a test machine) |
| `SEND_PER_MIN`, `SEND_PER_DAY` | 30, 2000 | accepted sends per login |
