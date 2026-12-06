# Changelog

## [Unreleased]

### Changed
- Light and dark: the app follows the Zendesk agent workspace colour scheme (Garden theme plus our own colours), 2026-12-06 10:14 +03, #2225.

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
