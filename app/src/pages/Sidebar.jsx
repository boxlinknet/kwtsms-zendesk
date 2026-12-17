// Ticket sidebar: manual "Send SMS to requester" plus an internal note.
import React, { useEffect, useState } from 'react';
import { Button } from '@zendeskgarden/react-buttons';
import { useApi } from '../hooks/useApi';
import { Banner, Field, inputStyle } from '../components/ui';
import PartCounter from '../components/PartCounter';
import { normalize, verify, mask } from '../lib/phone';
import { cleanMessage, sendKind } from '../lib/message';

export default function Sidebar({ t }) {
  const { client, kwt, zd } = useApi();
  const [phone, setPhone] = useState('');
  const [ticketId, setTicketId] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  // Sender ID picked from the account list; a send needs one.
  const [senders, setSenders] = useState([]);
  const [sender, setSender] = useState('');
  // Sidebar test mode: on by default, remembered per browser.
  const [testMode, setTestMode] = useState(() => localStorage.getItem('kwtsms_sb_test') !== '0');
  const toggleTest = (v) => { setTestMode(v); localStorage.setItem('kwtsms_sb_test', v ? '1' : '0'); };

  useEffect(() => {
    (async () => {
      const d = await client.get(['ticket.id', 'ticket.requester.id']);
      setTicketId(d['ticket.id']);
      const u = await zd('GET', `/api/v2/users/${d['ticket.requester.id']}.json`);
      setPhone((u.user && u.user.phone) || '');
    })().catch((e) => setResult({ ok: false, text: t('error', { e: e.message || String(e) }) }));
  }, [client, zd]);

  useEffect(() => { kwt('senderid').then((r) => { setSenders(r.senderid || []); setSender((r.senderid || [])[0] || ''); }).catch(() => {}); }, [kwt]);

  const num = normalize(phone);
  const text = cleanMessage(msg);

  const note = (body) => zd('PUT', `/api/v2/tickets/${ticketId}.json`, { ticket: { comment: { body, public: false } } });

  const send = async () => {
    setBusy(true); setResult(null);
    const to = mask(num);
    try {
      const r = await kwt('send', { sender, mobile: num, message: text, test: testMode ? '1' : '0' });
      const id = r['msg-id'] || '-';
      const kind = sendKind(testMode, r);
      await note(t({ test: 'sb_note_test', account_test: 'sb_note_acct', sent: 'sb_note_ok' }[kind], { num: to, id }));
      setResult({ ok: true, warn: kind === 'account_test', text: t({ test: 'test_ok', account_test: 'sb_sent_acct', sent: 'sb_sent' }[kind], { id }) });
      setMsg('');
    } catch (e) {
      const code = e.code || e.message || String(e);
      await note(t('sb_note_err', { num: to, e: code })).catch(() => {});
      setResult({ ok: false, text: t('error', { e: code }) });
    }
    setBusy(false);
  };

  if (phone === '' && ticketId) return <Banner kind="warn">{t('sb_no_phone')}</Banner>;
  return (
    <div style={{ padding: 8 }}>
      <Field label={t('sb_to')}><input style={inputStyle} dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
      <Field label={t('sender_id')}>
        <select style={inputStyle} value={sender} onChange={(e) => setSender(e.target.value)}>
          {senders.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </Field>
      <Field label={t('sb_message')}>
        <textarea style={inputStyle} rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} />
        <PartCounter text={text} t={t} />
      </Field>
      <label style={{ display: 'block', margin: '6px 0' }}><input type="checkbox" checked={testMode} onChange={(e) => toggleTest(e.target.checked)} /> {t('sb_test')}</label>
      {testMode && <Banner kind="warn">{t('sb_test_banner')}</Banner>}
      <Button isPrimary disabled={busy || !verify(num) || !text || !sender} onClick={send}>{busy ? t('sending') : t('send')}</Button>
      {result && <Banner kind={result.warn ? 'warn' : result.ok ? 'ok' : 'error'}>{result.text}</Banner>}
    </div>
  );
}
