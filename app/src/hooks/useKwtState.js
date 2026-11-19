// 2026-11-19 18:42 +03: shared state: admin check, existing webhook/triggers, config, zendesk-go
import { useCallback, useEffect, useState } from 'react';
import { useApi, isForbidden } from './useApi';
import { listKwt, configFromTriggers } from '../lib/zendesk';
import { DEFAULT_TEMPLATES } from '../lib/constants';

export const DEFAULT_CFG = { sender: '', test: true, templates: DEFAULT_TEMPLATES };

export function useKwtState() {
  const { zd } = useApi();
  const [state, setState] = useState({ loading: true, isAdmin: null, forbidden: false, webhook: null, triggers: [], cfg: DEFAULT_CFG, error: null });

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const me = await zd('GET', '/api/v2/users/me.json');
      const isAdmin = me.user && me.user.role === 'admin';
      if (!isAdmin) { setState((s) => ({ ...s, loading: false, isAdmin: false })); return; }
      const { webhook, triggers } = await listKwt(zd);
      setState({ loading: false, isAdmin: true, forbidden: false, webhook, triggers, cfg: configFromTriggers(triggers, DEFAULT_CFG), error: null });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, forbidden: isForbidden(err), error: isForbidden(err) ? null : (err.message || String(err)) }));
    }
  }, [zd]);

  useEffect(() => { refresh(); }, [refresh]);
  return { ...state, refresh, setCfg: (cfg) => setState((s) => ({ ...s, cfg })) };
}
