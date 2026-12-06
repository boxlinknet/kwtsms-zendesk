// 2026-11-19 18:44 +03: small shared UI pieces, zendesk-go
// 2026-12-06 10:06 +03: colours are CSS variables from styles/app.css (light fallback = old literal; dark follows Zendesk colorScheme), #2225
import React from 'react';

const COLORS = { info: 'var(--kwt-info-bg, #e9f1f9)', warn: 'var(--kwt-warn-bg, #fff4e0)', error: 'var(--kwt-error-bg, #fbe9ea)', ok: 'var(--kwt-ok-bg, #e6f5ea)' };

export function Banner({ kind = 'info', children }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} style={{ background: COLORS[kind], border: '1px solid var(--kwt-border, #d8dcde)', borderRadius: 6, padding: '10px 12px', margin: '0 0 12px' }}>
      {children}
    </div>
  );
}

export function Card({ title, children }) {
  return (
    <div style={{ background: 'var(--kwt-surface, #fff)', border: '1px solid var(--kwt-border, #d8dcde)', borderRadius: 8, padding: 16, marginBottom: 16 }}>
      {title && <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>{title}</h3>}
      {children}
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <label style={{ display: 'block', margin: '0 0 10px' }}>
      <span style={{ display: 'block', fontSize: 12, color: 'var(--kwt-text-muted, #68737d)', marginBottom: 2 }}>{label}</span>
      {children}
    </label>
  );
}

export const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: '1px solid var(--kwt-border-strong, #c2c8cc)', background: 'var(--kwt-surface, #fff)', color: 'var(--kwt-text, #2f3941)', borderRadius: 4, font: 'inherit' };
