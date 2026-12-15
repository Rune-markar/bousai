// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_KEY, ThemeOptions, ThemeProvider, ThemeToggle } from './Theme.jsx';
import { APP_ENVIRONMENT } from './appEnvironment.js';

function mount() {
  return render(<ThemeProvider><ThemeToggle /><ThemeOptions /></ThemeProvider>);
}

const button = (name) => screen.getByRole('button', { name });
const current = () => document.documentElement.dataset.theme;

describe('表示モード', () => {
  let media;
  const changeSystem = (matches) => act(() => {
    media.matches = matches;
    media.dispatchEvent(new Event('change'));
  });

  beforeEach(() => {
    media = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal('matchMedia', () => media);
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    delete document.documentElement.dataset.theme;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('未設定または不明な設定では端末に追従し、明示的な設定を優先できる', () => {
    localStorage.setItem(THEME_KEY, 'unknown');
    mount();
    expect(button('端末に合わせる')).toHaveAttribute('aria-pressed', 'true');
    expect(current()).toBe('dark');
    changeSystem(false);
    expect(current()).toBe('light');
    fireEvent.click(button('ダークモードに切り替え'));
    expect(button('ダーク')).toHaveAttribute('aria-pressed', 'true');
    changeSystem(true);
    changeSystem(false);
    expect(current()).toBe('dark');
    fireEvent.click(button('端末に合わせる'));
    expect(current()).toBe('light');
    changeSystem(true);
    expect(current()).toBe('dark');
  });

  it('選択を復元し、備蓄データには書き込まない', () => {
    localStorage.setItem(APP_ENVIRONMENT.storageKey, 'unchanged');
    const first = mount();
    fireEvent.click(button('ライト'));
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
    first.unmount();
    mount();
    expect(current()).toBe('light');
    fireEvent.click(button('ダークモードに切り替え'));
    fireEvent.click(button('ライトモードに切り替え'));
    expect(localStorage.getItem(APP_ENVIRONMENT.storageKey)).toBe('unchanged');
  });

  it('別タブでの設定変更と設定削除を反映する', () => {
    mount();
    const notify = (key, newValue) => act(() => window.dispatchEvent(new StorageEvent('storage', { key, newValue })));
    notify(THEME_KEY, 'light');
    expect(current()).toBe('light');
    notify(APP_ENVIRONMENT.storageKey, null);
    expect(current()).toBe('light');
    notify(THEME_KEY, null);
    expect(current()).toBe('dark');
    expect(button('端末に合わせる')).toHaveAttribute('aria-pressed', 'true');
  });

  it('ブラウザー保存が無効でも表示を切り替え、保存失敗を案内する', () => {
    const deny = () => { throw new Error('storage denied'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(deny);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(deny);
    mount();
    fireEvent.click(button('ライト'));
    expect(current()).toBe('light');
    expect(screen.getByRole('status')).toHaveTextContent('再読み込みまで有効');
  });
});
