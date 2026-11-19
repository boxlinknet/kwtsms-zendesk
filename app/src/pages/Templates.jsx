// 2026-11-19 18:54 +03: rewritten, EN + AR template per event with part counter, zendesk-go
import React, { useState } from 'react';
import { Button } from '@zendeskgarden/react-buttons';
import { useApi } from '../hooks/useApi';
import { Banner, Card, Field, inputStyle } from '../components/ui';
import PartCounter from '../components/PartCounter';
import { updateTriggers } from '../lib/zendesk';
import { EVENTS } from '../lib/constants';

export default function Templates({ t, ks }) {
  const { zd } = useApi();
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  if (ks.isAdmin === false) return <Banner kind="warn">{t('admin_only')}</Banner>;

  const cfg = ks.cfg;
  const edit = (key, lang, value) => ks.setCfg({ ...cfg, templates: { ...cfg.templates, [key]: { ...cfg.templates[key], [lang]: value } } });

  const save = async () => {
    setBusy(true); setNote(null);
    try {
      await updateTriggers(zd, { webhookId: ks.webhook.id, triggers: ks.triggers, cfg });
      await ks.refresh();
      setNote({ kind: 'ok', text: t('applied') });
    } catch (e) { setNote({ kind: 'error', text: t('error', { e: e.message || String(e) }) }); }
    setBusy(false);
  };

  return (
    <div>
      <p>{t('tpl_note')}</p>
      {note && <Banner kind={note.kind}>{note.text}</Banner>}
      {Object.keys(EVENTS).map((k) => (
        <Card key={k} title={t(`trigger_${k}`)}>
          <Field label={t('tpl_en')}>
            <textarea style={inputStyle} dir="ltr" rows={2} value={cfg.templates[k].en} onChange={(e) => edit(k, 'en', e.target.value)} />
            <PartCounter text={cfg.templates[k].en} t={t} />
          </Field>
          <Field label={t('tpl_ar')}>
            <textarea style={inputStyle} dir="rtl" rows={2} value={cfg.templates[k].ar} onChange={(e) => edit(k, 'ar', e.target.value)} />
            <PartCounter text={cfg.templates[k].ar} t={t} />
          </Field>
        </Card>
      ))}
      <Button isPrimary disabled={busy || !ks.webhook} onClick={save}>{t('apply')}</Button>
    </div>
  );
}
