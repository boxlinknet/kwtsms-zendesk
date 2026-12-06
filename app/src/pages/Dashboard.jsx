// 2026-11-19 18:46 +03: rewritten, balance + sender IDs + test send via ZAF proxy, zendesk-go
// 2026-12-06 10:07 +03: muted text colour via var(--kwt-text-muted), #2225
import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@zendeskgarden/react-buttons';
import { useApi } from '../hooks/useApi';
import { Banner, Card, Field, inputStyle } from '../components/ui';
import { normalize, verify } from '../lib/phone';
import { cleanMessage } from '../lib/message';
import { LOW_CREDIT_THRESHOLD } from '../lib/constants';

export default function Dashboard({ t, kwt: kwtState }) {
  const { kwt } = useApi();
  const [balance, setBalance] = useState(null);
  const [senders, setSenders] = useState([]);
  const [err, setErr] = useState(null);
  const [number, setNumber] = useState('');
  const [msg, setMsg] = useState(t('test_default'));
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const b = await kwt('balance');
      setBalance(Number(b.available));
      const s = await kwt('senderid');
      setSenders(s.senderid || []);
    } catch (e) { setErr(e.message || String(e)); }
  }, [kwt]);
  useEffect(() => { load(); }, [load]);

  const sendTest = async () => {
    setBusy(true); setResult(null);
    try {
      if (!verify(number)) throw new Error('number');
      // test=1 always: the dashboard never sends a real SMS
      const r = await kwt('send', { sender: (kwtState.cfg.sender || senders[0] || ''), mobile: normalize(number), message: cleanMessage(msg), test: '1' });
      setResult({ ok: true, text: t('test_ok', { id: r['msg-id'] || '-' }) });
    } catch (e) { setResult({ ok: false, text: t('error', { e: e.message }) }); }
    setBusy(false);
  };

  return (
    <div>
      {kwtState.cfg.test && <Banner kind="warn">{t('test_mode_banner')}</Banner>}
      {err && <Banner kind="error">{err.includes('{{') || /undefined|Forbidden|401|403/.test(err) ? t('creds_missing') : t('error', { e: err })}</Banner>}
      {balance !== null && balance < LOW_CREDIT_THRESHOLD && <Banner kind="warn">{t('low_credit', { n: balance })}</Banner>}
      <Card title={t('balance')}>
        <div style={{ fontSize: 28, fontWeight: 700 }}>{balance === null ? '-' : balance} <small style={{ fontSize: 12, color: 'var(--kwt-text-muted, #68737d)' }}>{t('balance_unit')}</small></div>
        <Button size="small" onClick={load}>{t('refresh')}</Button>
      </Card>
      <Card title={t('sender_ids')}>
        {senders.length ? senders.join(', ') : t('no_sender_ids')}
      </Card>
      <Card title={t('test_send')}>
        <Field label={t('test_number')}><input style={inputStyle} dir="ltr" placeholder="965XXXXXXXX" value={number} onChange={(e) => setNumber(e.target.value)} /></Field>
        <Field label={t('test_message')}><input style={inputStyle} value={msg} onChange={(e) => setMsg(e.target.value)} /></Field>
        <Button isPrimary disabled={busy || !number} onClick={sendTest}>{busy ? t('sending') : t('send')}</Button>
        {result && <Banner kind={result.ok ? 'ok' : 'error'}>{result.text}</Banner>}
      </Card>
    </div>
  );
}
