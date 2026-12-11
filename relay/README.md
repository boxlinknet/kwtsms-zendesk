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

Answers from the kwtSMS API are returned unchanged (HTTP 200 on OK, 422 on an API error). Every answer has `Cache-Control: no-store`.

## Guards

- Only POST (and `GET /health`); body at most 16 KB; send takes exactly one number.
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
| `API_BASE` | `https://www.kwtsms.com/API` | kwtSMS API base |
| `TRUST_PROXY` | unset | when set, the source IP is the last `X-Forwarded-For` entry (the one your proxy added) |
| `MAX_MESSAGE_CHARS` | 1000 | message length cap |
| `FAIL_PER_USER_MIN`, `FAIL_PER_IP_MIN`, `FAIL_GLOBAL_MIN` | 5, 10, 20 | failed logins per minute |
| `SEND_PER_MIN`, `SEND_PER_DAY` | 30, 2000 | sends per username |
