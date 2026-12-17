// Message cleaning and SMS part counter.
const GSM7 = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM7_EXT = '^{}\\[~]|€\f';

function cleanMessage(text) {
  if (!text) return '';
  let c = String(text);
  c = c.replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
  c = c.replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06F0));
  // Emoji ranges
  c = c.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FAFF}]/gu, '');
  // Zero-width and bidi control characters, BOM
  c = c.replace(/[​-‏‪-‮⁠-⁤﻿]/g, '');
  // Control characters except \n \r \t
  c = c.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return c;
}

// Returns { encoding: 'gsm7'|'unicode', length, parts, perPart }.
function countParts(text) {
  const s = String(text || '');
  let units = 0;
  let gsm = true;
  for (const ch of s) {
    if (GSM7.includes(ch)) units += 1;
    else if (GSM7_EXT.includes(ch)) units += 2;
    else { gsm = false; break; }
  }
  if (gsm) {
    const parts = units === 0 ? 0 : units <= 160 ? 1 : Math.ceil(units / 153);
    return { encoding: 'gsm7', length: units, parts, perPart: parts > 1 ? 153 : 160 };
  }
  const len = s.length; // UTF-16 code units, as the gateway counts
  const parts = len <= 70 ? 1 : Math.ceil(len / 67);
  return { encoding: 'unicode', length: len, parts, perPart: parts > 1 ? 67 : 70 };
}

// Outcome of an accepted send: 'test' (test mode was asked), 'account_test' (a real send that the
// account's own Test mode turned into a test: the answer says "test": true) or 'sent'.
function sendKind(testMode, answer) {
  if (testMode) return 'test';
  const v = answer && answer.test;
  return v === true || v === 1 || v === '1' ? 'account_test' : 'sent';
}

module.exports = { cleanMessage, countParts, sendKind };
