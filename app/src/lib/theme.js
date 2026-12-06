/*
FILE:      app/src/lib/theme.js
CREATED:   2026-12-06 10:06 +03
TASK:      #2225
AUTHOR:    M Alhassoun
WHAT:      Reads the Zendesk colour scheme (light or dark) and keeps data-theme on <html> in step with it.
WHY:       Zendesk agents can switch the workspace to dark mode; the app iframe must follow it (no hard-coded colours).
USAGE:     initialScheme() before first render; watchScheme(client, cb) after ZAF init. Source: developer.zendesk.com/documentation/apps/app-developer-guide/dark-mode/
DEPENDS:   ZAF client (client.get('colorScheme'), event 'colorScheme.changed'); the iframe URL carries ?colorScheme=
*/
function parseScheme(v) {
  if (v && typeof v === 'object') v = v.colorScheme;
  return v === 'dark' ? 'dark' : 'light';
}

function initialScheme(search) {
  try {
    return parseScheme(new URLSearchParams(search !== undefined ? search : window.location.search).get('colorScheme'));
  } catch (e) { return 'light'; }
}

function applyScheme(scheme) {
  const el = document.documentElement;
  el.setAttribute('data-theme', scheme);
  el.style.colorScheme = scheme;
}

// Calls cb(scheme) now (from client.get) and on every 'colorScheme.changed'.
function watchScheme(client, cb) {
  client.get('colorScheme').then((r) => cb(parseScheme(r && (r.colorScheme !== undefined ? r.colorScheme : r)))).catch(() => {});
  client.on('colorScheme.changed', (v) => cb(parseScheme(v)));
}

module.exports = { parseScheme, initialScheme, applyScheme, watchScheme };
