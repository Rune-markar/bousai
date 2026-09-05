import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import PasskeyGate from './PasskeyGate.jsx';
import './styles.css';
import './footer.css';
import './home.css';
import { registerSW } from 'virtual:pwa-register';
import { APP_ENVIRONMENT } from './appEnvironment.js';

document.documentElement.dataset.appEnvironment = APP_ENVIRONMENT.id;
if (APP_ENVIRONMENT.isDemo) document.title = `デモ | ${document.title}`;

registerSW({
  immediate: true,
  onOfflineReady() { window.dispatchEvent(new CustomEvent('sonae-offline-ready')); },
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PasskeyGate controlsInMenu enabled={APP_ENVIRONMENT.passkeyEnabled} offlineSessionKey={`${APP_ENVIRONMENT.storageKey}-passkey-session`}><App /></PasskeyGate>
  </StrictMode>,
);
