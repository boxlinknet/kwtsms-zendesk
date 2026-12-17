# Changelog

## [0.7.1] - Unreleased

### Changed
- Your kwtSMS login settings can only be used for the login to kwtSMS (Zendesk secure setting scopes).
- Updated libraries.
- Bug fixes.

## [0.7.0] - 2026-12-17

### Changed
- Your kwtSMS API login now reaches kwtSMS through a small kwtSMS relay. Zendesk can only send a login in a header, and the relay turns it into what the kwtSMS API expects. It passes the login on in memory and stores nothing.
- Triggers are created inactive and you turn each one on. Test mode stays on by default.
- If your Sender IDs cannot be loaded, Setup now says so instead of showing an empty list.
- Setup shows where your login goes and where to see failed sends (the Zendesk webhook activity log).
- Light and dark: the app follows the Zendesk agent workspace colour scheme (Garden theme plus our own colours).
- Arabic texts use the kwtSMS portal terms.
- The ticket sidebar says when a send was a test, also when Test mode in your kwtSMS account turned it into one.
- The app is now named kwtSMS.
- Bug fixes.

## [0.6.0] - 2026-11-19

### Changed
- No server needed any more: the app talks to kwtSMS through Zendesk and creates its own webhook and triggers in your account.
- Setup, Dashboard and Templates screens rewritten.

### Added
- Setup screen for administrators: create, activate, deactivate and remove the kwtSMS webhook and triggers.
- Test mode on by default, with a banner.
- Ticket sidebar: send an SMS to the requester, with an internal note on the ticket.
- English and Arabic templates with a live SMS part counter.
- Low balance warning on the Dashboard.

### Removed
- The Node.js backend, its database and the Logs screen.

## [0.5.0] - 2026-03-20

### Added
- Backend with multi-tenant database.
- SMS sending, balance, sender IDs, coverage and number validation.
- Automatic Zendesk triggers and OAuth install.
- Dashboard, settings and logs.
- Customizable templates (English and Arabic).
- Daily sync.
