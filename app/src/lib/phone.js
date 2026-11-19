// 2026-11-19 18:31 +03: ported from server/services/phone.js (server removed), zendesk-go
function normalize(phone) {
  if (!phone) return '';
  let cleaned = String(phone);
  // Arabic-Indic and Extended Arabic-Indic digits to 0-9
  cleaned = cleaned.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  cleaned = cleaned.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06F0));
  cleaned = cleaned.replace(/\D/g, '');
  // Drop leading zeros (covers the 00 prefix)
  cleaned = cleaned.replace(/^0+/, '');
  return cleaned;
}

function verify(phone) {
  const n = normalize(phone);
  return n.length >= 8 && n.length <= 15;
}

function deduplicate(phones) {
  return [...new Set(phones)];
}

// Keep only the last 3 digits visible (for ticket notes).
function mask(phone) {
  const n = normalize(phone);
  if (n.length <= 3) return n;
  return 'X'.repeat(n.length - 3) + n.slice(-3);
}

module.exports = { normalize, verify, deduplicate, mask };
