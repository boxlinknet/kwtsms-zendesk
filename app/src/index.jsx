import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/app.css';

// ThemeProvider lives in App via Themed (needs the ZAF client for the colour scheme).
const root = createRoot(document.getElementById('root'));
root.render(<App />);
