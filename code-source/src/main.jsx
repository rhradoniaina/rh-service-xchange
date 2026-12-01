import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { AppProvider } from './store/AppStore.jsx';
import { AuthProvider } from './store/AuthStore.jsx';
import { UIProvider } from './store/UIStore.jsx';
import './styles/app.css';
import { startTranslator } from './i18n/index.js';
import { applyTheme, readTheme } from './services/theme.js';

applyTheme(readTheme()); // thème choisi, appliqué avant le premier affichage

// Version installée (dist/ hébergé) : fonctionne hors ligne grâce au service worker.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppProvider>
      <UIProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </UIProvider>
    </AppProvider>
  </StrictMode>,
);
startTranslator(); // interface FR / MG (choix gardé dans localStorage)
