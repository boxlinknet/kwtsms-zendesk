// Admin-only setup: create, activate and remove the kwtSMS webhook and triggers.
import React, { useEffect, useState } from 'react';
import { Button } from '@zendeskgarden/react-buttons';
import { useApi, isForbidden } from '../hooks/useApi';
import { Banner, Card, Field, inputStyle } from '../components/ui';
import { createAll, updateTriggers, setActive, removeAll, triggerByEvent } from '../lib/zendesk';
import { buildWebhook } from '../lib/builders';
import { EVENTS, RELAY_SOURCE_IP } from '../lib/constants';

export default function Setup({ t, ks }) {
  const { zd, kwt } = useApi();
  const [senders, setSenders] = useState([]);
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [wanted, setWanted] = useState(() => Object.keys(EVENTS).filter((k) => EVENTS[k].defaultActive));

  const [senderErr, setSenderErr] = useState('');

  useEffect(() => {
    kwt('senderid').then((r) => setSenders(r.senderid || [])).catch(() => setSenderErr(t('sender_load_error')));
  }, [kwt, t]);

  if (ks.loading) return <p>{t('loading')}</p>;
  if (ks.isAdmin === false) return <Banner kind="warn">{t('admin_only')}</Banner>;
  if (ks.forbidden) return <Banner kind="error">{t('forbidden')}</Banner>;

  const run = async (fn, okText) => {
    setBusy(true); setNote(null);
    try {
      const r = await fn();
      await ks.refresh();
      setNote({ kind: 'ok', text: typeof okText === 'function' ? okText(r) : okText });
    } catch (e) {
      setNote({ kind: 'error', text: isForbidden(e) ? t('forbidden') : t('error', { e: (e.responseJSON && JSON.stringify(e.responseJSON.errors || e.responseJSON.error)) || e.message || String(e) }) });
    }
    setBusy(false);
  };

  const cfg = ks.cfg;
  const setCfg = (patch) => ks.setCfg({ ...cfg, ...patch });
  const exists = !!ks.webhook;

  const create = () => run(async () => {
    await createAll(zd, { username: user, password: pass, cfg });
    setPass('');
  }, t('created'));

  const apply = () => run(async () => {
    if (pass) {
      await zd('PUT', `/api/v2/webhooks/${ks.webhook.id}`, buildWebhook(user || '', pass));
      setPass('');
    }
    await updateTriggers(zd, { webhookId: ks.webhook.id, triggers: ks.triggers, cfg });
  }, t('applied'));

  const activate = () => run(() => setActive(zd, ks.triggers, wanted), t('activated'));
  const deactivate = () => run(() => setActive(zd, ks.triggers, []), t('deactivated'));
  const remove = () => {
    if (!window.confirm(t('remove_confirm'))) return;
    run(() => removeAll(zd), (r) => t('removed', { t: r.triggers, w: r.webhooks }));
  };

  const senderField = senders.length ? (
    <select style={inputStyle} value={cfg.sender} onChange={(e) => setCfg({ sender: e.target.value })}>
      <option value="">-</option>
      {senders.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  ) : <input style={inputStyle} dir="ltr" value={cfg.sender} onChange={(e) => setCfg({ sender: e.target.value })} />;

  return (
    <div>
      {cfg.test && <Banner kind="warn">{t('test_mode_banner')}</Banner>}
      {note && <Banner kind={note.kind}>{note.text}</Banner>}
      {ks.error && <Banner kind="error">{t('error', { e: ks.error })}</Banner>}
      {senderErr && <Banner kind="error">{senderErr}</Banner>}
      <Card title={t('will_create')}>
        <p style={{ margin: 0 }}>{t('create_list')}</p>
        <p style={{ margin: '0 0 6px' }}>{t('password_note')}</p>
        <p style={{ margin: '0 0 6px' }}>{t('login_note')}</p>
        <p style={{ margin: '0 0 6px' }}>{t('ip_lock_note', { ip: RELAY_SOURCE_IP })}</p>
        <p style={{ marginBottom: 0 }}>{t('webhook_log_note')}</p>
      </Card>
      <Card title={t('settings_title')}>
        {!exists && (
          <>
            <Field label={t('api_username')}><input style={inputStyle} dir="ltr" autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} /></Field>
            <Field label={t('api_password')}><input style={inputStyle} dir="ltr" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
          </>
        )}
        <Field label={t('sender_id')}>{senderField}</Field>
        <label style={{ display: 'block', margin: '0 0 12px' }}>
          <input type="checkbox" checked={cfg.test} onChange={(e) => setCfg({ test: e.target.checked })} /> {t('test_mode')}
        </label>
        {!exists && <Button isPrimary disabled={busy || !user || !pass || !cfg.sender} onClick={create}>{busy ? t('creating') : t('create')}</Button>}
        {exists && (
          <>
            <Banner>{t('exists')}</Banner>
            <Field label={t('new_password')}><input style={inputStyle} dir="ltr" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
            {pass && <Field label={t('api_username')}><input style={inputStyle} dir="ltr" autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} /></Field>}
            <Button disabled={busy || (pass && !user)} onClick={apply}>{t('apply')}</Button>
          </>
        )}
      </Card>
      {exists && (
        <Card title={t('activate')}>
          {Object.keys(EVENTS).map((k) => {
            const tr = triggerByEvent(ks.triggers, k);
            return (
              <label key={k} style={{ display: 'block', margin: '0 0 6px' }}>
                <input type="checkbox" checked={wanted.includes(k)} onChange={(e) => setWanted(e.target.checked ? [...wanted, k] : wanted.filter((x) => x !== k))} />
                {' '}{t(`trigger_${k}`)} ({tr ? (tr.active ? t('state_active') : t('state_inactive')) : '-'})
              </label>
            );
          })}
          <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
            <Button isPrimary disabled={busy} onClick={activate}>{t('activate')}</Button>
            <Button disabled={busy} onClick={deactivate}>{t('deactivate')}</Button>
          </div>
        </Card>
      )}
      {exists && <Button isDanger disabled={busy} onClick={remove}>{t('remove')}</Button>}
    </div>
  );
}
