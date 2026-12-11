// kwtSMS calls go through the relay with the login as Basic auth; Zendesk calls use /api/v2 as the logged-in user.
import { useCallback, useMemo } from 'react';
import { useZafClient } from './useZafClient';
import { RELAY_BASE } from '../lib/constants';
import { kwtAuth } from '../lib/builders';

export function useApi() {
  const client = useZafClient();

  // kwtSMS call. endpoint e.g. 'balance', 'senderid', 'send'. Zendesk fills the secure-setting placeholders.
  const kwt = useCallback(async (endpoint, fields = {}) => {
    let res;
    try {
      res = await client.request({
        url: `${RELAY_BASE}/${endpoint}/`,
        type: 'POST',
        contentType: 'application/json',
        data: JSON.stringify(fields),
        ...kwtAuth(),
      });
    } catch (err) {
      // The relay answers an API error with HTTP 422 and the API body; unwrap it.
      res = err && err.responseJSON && err.responseJSON.result ? err.responseJSON : null;
      if (!res) throw err;
    }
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

  return useMemo(() => ({ client, kwt, zd }), [client, kwt, zd]);
}

// True when a ZAF request error is an HTTP 403 (not an admin).
export function isForbidden(err) {
  return !!err && (err.status === 403 || err.statusCode === 403);
}
