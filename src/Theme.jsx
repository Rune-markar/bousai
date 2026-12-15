import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { APP_ENVIRONMENT } from './appEnvironment.js';

// This preference belongs to the browser, even on the account sign-in screen.
export const THEME_KEY = `sonae-${APP_ENVIRONMENT.id}-theme`;
const modes = [
  { id: 'system', label: '端末に合わせる', Icon: Monitor },
  { id: 'light', label: 'ライト', Icon: Sun },
  { id: 'dark', label: 'ダーク', Icon: Moon },
];
const ThemeContext = createContext(null);

function validMode(value) {
  return modes.some(({ id }) => id === value) ? value : 'system';
}

function readMode() {
  try { return validMode(localStorage.getItem(THEME_KEY)); }
  catch { return 'system'; }
}

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState(readMode);
  const [temporary, setTemporary] = useState(false);
  const [media] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)'));
  const [systemDark, setSystemDark] = useState(Boolean(media?.matches));
  const dark = mode === 'system' ? systemDark : mode === 'dark';

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101c20' : '#143b36');
  }, [dark]);

  useEffect(() => {
    const syncSystem = () => setSystemDark(Boolean(media?.matches));
    const syncTabs = (event) => {
      if (event.key !== THEME_KEY && event.key !== null) return;
      setMode(validMode(event.newValue));
      setTemporary(false);
    };
    syncSystem();
    media?.addEventListener('change', syncSystem);
    window.addEventListener('storage', syncTabs);
    return () => {
      media?.removeEventListener('change', syncSystem);
      window.removeEventListener('storage', syncTabs);
    };
  }, [media]);

  function choose(value) {
    setMode(value);
    try {
      localStorage.setItem(THEME_KEY, value);
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }

  return <ThemeContext.Provider value={{ mode, dark, temporary, choose }}>{children}</ThemeContext.Provider>;
}

export function ThemeToggle() {
  const theme = useContext(ThemeContext);
  if (!theme) return null;
  const label = theme.dark ? 'ライトモードに切り替え' : 'ダークモードに切り替え';
  return <button type="button" className="notification-button theme-toggle" aria-label={label} title={label}
    onClick={() => theme.choose(theme.dark ? 'light' : 'dark')}>
    {theme.dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
  </button>;
}

export function ThemeOptions() {
  const theme = useContext(ThemeContext);
  if (!theme) return null;
  return <section className="theme-options" aria-labelledby="theme-title">
    <h3 id="theme-title">表示モード</h3>
    <div role="group" aria-labelledby="theme-title">
      {modes.map(({ id, label, Icon }) =>
        <button type="button" key={id} aria-pressed={theme.mode === id} onClick={() => theme.choose(id)}>
          <Icon size={18} aria-hidden="true" />{label}
        </button>
      )}
    </div>
    <p role="status">{theme.temporary ? '設定を保存できないため、再読み込みまで有効です。' : 'このブラウザーにすぐ反映・保存されます。'}</p>
  </section>;
}
