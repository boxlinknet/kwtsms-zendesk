// 2026-11-19 19:02 +03: rewritten, nav_bar tabs (Dashboard, Setup, Templates) or ticket sidebar by location, zendesk-go
import React, { useEffect, useMemo, useState } from 'react';
import { Tabs, TabList, Tab, TabPanel } from '@zendeskgarden/react-tabs';
import Dashboard from './pages/Dashboard';
import Setup from './pages/Setup';
import Templates from './pages/Templates';
import Sidebar from './pages/Sidebar';
import Themed from './Themed';
import { ZafProvider, useZafClient } from './hooks/useZafClient';
import { useKwtState } from './hooks/useKwtState';
import { makeT, isRtl } from './lib/i18n';

function NavBar({ t }) {
  const [tab, setTab] = useState('dashboard');
  const ks = useKwtState();
  return (
    <div style={{ padding: 16 }}>
      <Tabs selectedItem={tab} onChange={setTab}>
        <TabList>
          <Tab item="dashboard">{t('dashboard_title')}</Tab>
          <Tab item="setup">{t('setup_title')}</Tab>
          <Tab item="templates">{t('templates_title')}</Tab>
        </TabList>
        <TabPanel item="dashboard"><Dashboard t={t} kwt={ks} /></TabPanel>
        <TabPanel item="setup"><Setup t={t} ks={ks} /></TabPanel>
        <TabPanel item="templates"><Templates t={t} ks={ks} /></TabPanel>
      </Tabs>
    </div>
  );
}

function Shell() {
  const client = useZafClient();
  const [ctx, setCtx] = useState(null);
  useEffect(() => {
    if (!client) return;
    (async () => {
      const [c, u] = await Promise.all([client.context(), client.get('currentUser.locale')]);
      setCtx({ location: c.location, locale: u['currentUser.locale'] });
    })().catch(() => setCtx({ location: 'nav_bar', locale: 'en' }));
  }, [client]);

  const t = useMemo(() => makeT(ctx && ctx.locale), [ctx]);
  if (!ctx) return <p style={{ padding: 16 }}>...</p>;
  return (
    <div dir={isRtl(ctx.locale) ? 'rtl' : 'ltr'}>
      {ctx.location === 'ticket_sidebar' ? <Sidebar t={t} /> : <NavBar t={t} />}
    </div>
  );
}

export default function App() {
  // 2026-12-06 10:06 +03: Themed wraps Shell (Garden theme + data-theme follow Zendesk dark mode), #2225
  return <ZafProvider><Themed><Shell /></Themed></ZafProvider>;
}
