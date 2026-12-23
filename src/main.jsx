import React from 'react';
import { createRoot } from 'react-dom/client';
import Root from './Root.jsx';
import { dir, lang } from './i18n.js';
import './styles.css';
import './cabinet.css';

document.documentElement.lang = lang;
try { document.documentElement.dataset.theme = localStorage.getItem('avocium-theme') || 'light'; } catch { /* thème clair par défaut */ }
document.documentElement.dir = dir;
if (lang === 'fr') document.title = 'AVOCIUM — Gestion du cabinet';
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
createRoot(document.getElementById('root')).render(<React.StrictMode><Root/></React.StrictMode>);
