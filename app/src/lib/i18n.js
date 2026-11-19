// 2026-11-19 18:40 +03: tiny translator over translations/*.json (single source), zendesk-go
const en = require('../../translations/en.json');
const ar = require('../../translations/ar.json');

function makeT(locale) {
  const dict = String(locale || 'en').toLowerCase().startsWith('ar') ? ar : en;
  return (key, vars) => {
    const s = (dict.ui && dict.ui[key]) || (en.ui && en.ui[key]) || key;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));
  };
}
const isRtl = (locale) => String(locale || '').toLowerCase().startsWith('ar');

module.exports = { makeT, isRtl };
