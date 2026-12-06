// 2026-12-06 10:06 +03: new, Garden ThemeProvider base and data-theme follow the Zendesk colour scheme (light/dark), #2225
import React, { useEffect, useMemo, useState } from 'react';
import { ThemeProvider, DEFAULT_THEME } from '@zendeskgarden/react-theming';
import { useZafClient } from './hooks/useZafClient';
import { initialScheme, applyScheme, watchScheme } from './lib/theme';

export default function Themed({ children }) {
  const client = useZafClient();
  const [scheme, setScheme] = useState(initialScheme());
  useEffect(() => { applyScheme(scheme); }, [scheme]);
  useEffect(() => { if (client) watchScheme(client, setScheme); }, [client]);
  const theme = useMemo(() => ({ ...DEFAULT_THEME, colors: { ...DEFAULT_THEME.colors, base: scheme } }), [scheme]);
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}
