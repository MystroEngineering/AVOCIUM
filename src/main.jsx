import React from 'react';
import { createRoot } from 'react-dom/client';
// Polices arabes auto-hébergées (OFL) : seules les déclarations sont chargées ici,
// le fichier d'une police n'est téléchargé que si elle est choisie dans الإعدادات › المظهر.
import '@fontsource/tajawal/400.css';
import '@fontsource/tajawal/500.css';
import '@fontsource/tajawal/700.css';
import '@fontsource/tajawal/800.css';
import '@fontsource-variable/readex-pro/wght.css';
import '@fontsource-variable/cairo/wght.css';
import '@fontsource/almarai/400.css';
import '@fontsource/almarai/700.css';
import '@fontsource/almarai/800.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource-variable/noto-kufi-arabic/wght.css';
// Police de l'interface (thème CaseDesk) : Public Sans pour le latin et les chiffres, devant la police arabe choisie ;
// JetBrains Mono pour les références et les heures (--font-mono).
import '@fontsource-variable/public-sans/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
// Titres et grands chiffres (--font-display) : Newsreader pour le latin et les chiffres, Noto Naskh pour l'arabe.
import '@fontsource-variable/newsreader/wght.css';
import '@fontsource-variable/noto-naskh-arabic/wght.css';
import App from './App.jsx';
import './styles.css';
import './cabinet.css';
import './theme.css';
import './scroll.css';
import './fiche.css';
import './forms.css';
// Application installable (PWA) ; le service worker ne met aucune donnée du cabinet en cache.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
