// 2026-11-19 18:34 +03: rewritten for no-server: kwtSMS via ZAF proxy, Zendesk via /api/v2 as the logged-in user, zendesk-go
import { useCallback, useMemo } from 'react';
import { useZafClient } from './useZafClient';
import { API_BASE, HEADER_USERNAME, HEADER_PASSWORD } from '../lib/constants';
import { kwtHeaders, kwtBody } from '../lib/builders';

export function useApi() {
  const client = useZafClient();

  // kwtSMS call. endpoint e.g. 'balance', 'senderid', 'send'. Secure settings fill the placeholders.
  const kwt = useCallback(async (endpoint, fields = {}) => {
    const res = await client.request({
      url: `${API_BASE}/${endpoint}/`,
      type: 'POST',
      contentType: 'application/json',
      secure: true,
      headers: kwtHeaders(),
      data: JSON.stringify(kwtBody(fields)),
    });
    // The gateway answers 200 with result ERROR and a code; surface it as an exception.
    if (res && res.result === 'ERROR') {
      const e = new Error(`${res.code || 'ERR'}: ${res.description || 'kwtSMS error'}`);
      e.code = res.code;
      throw e;
    }
    return res;
  }, [client]);

  // Zendesk API call as the logged-in user (no secure flag, no proxy).
  const zd = useCallback(async (method, path, data) => {
    const opts = { url: path, type: method, contentType: 'application/json' };
    if (data !== undefined) opts.data = JSON.stringify(data);
    return client.request(opts);
  }, [client]);

  return useMemo(() => ({ client, kwt, zd, HEADER_USERNAME, HEADER_PASSWORD }), [client, kwt, zd]);
}

// True when a ZAF request error is an HTTP 403 (not an admin).
export function isForbidden(err) {
  return !!err && (err.status === 403 || err.statusCode === 403);
}
