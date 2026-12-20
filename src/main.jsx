import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import AccountGate from './AccountGate.jsx';
import App from './App.jsx';
import PasskeyGate from './PasskeyGate.jsx';
import './styles.css';
import './footer.css';
import './home.css';
import './household.css';
import './theme.css';
import './operations.css';
import './plans.css';
import {OfflineCard} from './Crisis.jsx';
import { ThemeProvider } from './Theme.jsx';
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
    <ThemeProvider>
      <OfflineCard/>
      {APP_ENVIRONMENT.id === 'personal' ? <AccountGate /> : <PasskeyGate controlsInMenu enabled={APP_ENVIRONMENT.passkeyEnabled} offlineSessionKey={`${APP_ENVIRONMENT.storageKey}-passkey-session`}><App /></PasskeyGate>}
    </ThemeProvider>
  </StrictMode>,
);
