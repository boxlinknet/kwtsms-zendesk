// 2026-11-19 18:45 +03: live SMS part counter, zendesk-go
// 2026-12-06 10:07 +03: muted text colour via var(--kwt-text-muted), #2225
import React from 'react';
import { countParts } from '../lib/message';

export default function PartCounter({ text, t }) {
  const c = countParts(text);
  return (
    <div style={{ fontSize: 12, color: 'var(--kwt-text-muted, #68737d)' }}>
      {t('chars', { n: c.length })} | {t('parts', { p: c.parts })} | {c.encoding === 'gsm7' ? t('enc_gsm7') : t('enc_unicode')}
    </div>
  );
}
