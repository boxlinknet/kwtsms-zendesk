<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/readme-header-dark.png">
  <img alt="kwtSMS: SMS gateway for Kuwait" src=".github/assets/readme-header-light.png">
</picture>

# kwtSMS for Zendesk

[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Zendesk](https://img.shields.io/badge/Zendesk-Marketplace-03363D?logo=zendesk&logoColor=white)](https://www.zendesk.com/marketplace/)
[![kwtSMS](https://img.shields.io/badge/kwtSMS-SMS%20Gateway-FFA200)](https://www.kwtsms.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Send SMS from Zendesk through [kwtSMS](https://www.kwtsms.com/): automatically on ticket events, or by hand from the ticket sidebar. Your login goes through a small stateless kwtSMS relay that stores nothing.

All kwtSMS integrations: [kwtsms.com/integrations](https://www.kwtsms.com/integrations/)

## How it connects

Zendesk can send a login only in a header, and the kwtSMS API reads it only from the request body. A small stateless kwtSMS relay (`relay/`) sits between them: it takes the Basic login Zendesk sends, passes it to the kwtSMS API in memory, and stores and logs nothing.

## How it works (no server of yours)

- The app runs inside Zendesk (Zendesk App Framework). It talks to kwtSMS through the Zendesk app proxy and the relay, with your kwtSMS API login kept in the app's secure settings.
- For automatic SMS, the Setup screen creates one Zendesk webhook ("kwtSMS: send") and three triggers in your own Zendesk account. Zendesk fires the webhook, and kwtSMS sends the SMS. The webhook password is stored encrypted by Zendesk.
- The app stores nothing itself. Settings (Sender ID, templates, test mode) are kept inside the triggers.

## Setup

1. Install the app and enter your kwtSMS API username and password in its settings (a separate kwtSMS API user for Zendesk is recommended).
2. Open the kwtSMS app in the Zendesk navigation bar. On the Dashboard check the balance and send a test message to your own number.
3. Setup tab (Zendesk administrators only): pick a Sender ID, type the API username and password once, press "Create webhook and triggers". Everything is created inactive.
4. Templates tab: review the English and Arabic text. Arabic is used when the requester's language is Arabic. The live counter shows SMS parts (GSM-7 160/153, Unicode 70/67). Default templates contain only the ticket number and status.
5. Setup tab: tick the events you want and press Activate.

Ticket sidebar: "Send SMS to requester" sends to the requester's phone (normalized to digits only) and writes an internal note with the message ID or error code and the number masked except the last 3 digits.

## What the app creates, and how to remove it

| Object | Name | Default |
|--------|------|---------|
| Webhook | kwtSMS: send | active (nothing calls it until a trigger is active) |
| Trigger | kwtSMS: ticket created | inactive |
| Trigger | kwtSMS: ticket solved | inactive |
| Trigger | kwtSMS: agent public reply | inactive, off by default |

Each trigger skips tickets tagged `no_sms`. Created and solved send once per ticket (tags `kwtsms_sent_created`, `kwtsms_sent_solved`). To remove everything press "Remove everything kwtSMS created" on the Setup tab: it deletes only objects whose name starts with "kwtSMS:". The tags stay on tickets.

## Test mode

Test mode is on by default: every trigger sends `test` = "1", so nothing is delivered. kwtSMS holds the credits until you delete the test messages from the Queue in your kwtSMS account. A banner shows while it is on. Switch it off in Setup, then press "Save settings to triggers". The Dashboard test send is always test mode.

## Known limits

- The Zendesk webhook log keeps 7 days. Trigger sends are not noted on the ticket; the once-only tag is the record.
- A duplicate SMS is possible only if kwtSMS times out and Zendesk retries.
- The reply trigger has no once-per-ticket guard; every public agent reply sends.
- Sidebar sends follow the sidebar's own Test mode box, which is on by default.
- kwtSMS calls go through the kwtSMS relay at zd.kwtsms.com, which accepts calls from Zendesk only.

## Development

```bash
npm install
npm test            # unit tests (node --test), no network
(cd relay && npm install && npm test)   # relay tests
npm run build:app   # production build into app/dist (manifest, translations, assets included)
cd app && npx @zendesk/zcli apps:validate dist   # needs zcli login or ZENDESK_* env vars
```

Constants (relay address, templates) are in `app/src/lib/constants.js`.

## License

MIT
