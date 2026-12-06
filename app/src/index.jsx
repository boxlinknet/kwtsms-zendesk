import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/app.css';

// 2026-12-06 10:06 +03: ThemeProvider moved into App via Themed (needs the ZAF client for the colour scheme), #2225
const root = createRoot(document.getElementById('root'));
root.render(<App />);
