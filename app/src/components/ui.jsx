// 2026-11-19 18:44 +03: small shared UI pieces, zendesk-go
import React from 'react';

const COLORS = { info: '#e9f1f9', warn: '#fff4e0', error: '#fbe9ea', ok: '#e6f5ea' };

export function Banner({ kind = 'info', children }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} style={{ background: COLORS[kind], border: '1px solid #d8dcde', borderRadius: 6, padding: '10px 12px', margin: '0 0 12px' }}>
      {children}
    </div>
  );
}

export function Card({ title, children }) {
  return (
    <div style={{ background: 'white', border: '1px solid #d8dcde', borderRadius: 8, padding: 16, marginBottom: 16 }}>
      {title && <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>{title}</h3>}
      {children}
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <label style={{ display: 'block', margin: '0 0 10px' }}>
      <span style={{ display: 'block', fontSize: 12, color: '#68737d', marginBottom: 2 }}>{label}</span>
      {children}
    </label>
  );
}

export const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '6px 8px', border: '1px solid #c2c8cc', borderRadius: 4, font: 'inherit' };
