// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import PasskeyGate from './PasskeyGate.jsx';

vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: () => true,
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('PasskeyGate', () => {
  it('does not gate the public demo environment', () => {
    render(<PasskeyGate enabled={false}><div>デモ本体</div></PasskeyGate>);
    expect(screen.getByText('デモ本体')).toBeInTheDocument();
  });

  it('keeps personal data unmounted until a passkey is configured and verified', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ enabled: true, configured: false, authenticated: false, bootstrapRequiresSecret: false }),
    }));
    render(<PasskeyGate enabled><div>個人データ</div></PasskeyGate>);

    await waitFor(() => expect(screen.getByRole('heading', { name: '個人管理をはじめる' })).toBeInTheDocument());
    expect(screen.queryByText('個人データ')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'パスキーを登録' })).toBeEnabled();
  });

  it('shows the setup secret field whenever the server requires it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ enabled: true, configured: false, authenticated: false, authenticatedUntil: 0, bootstrapRequiresSecret: true, bootstrapAllowed: true }),
    }));
    render(<PasskeyGate enabled><div>個人データ</div></PasskeyGate>);

    expect(await screen.findByLabelText('初回設定コード')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'パスキーを登録' })).toBeDisabled();
  });

  it('submits the initial setup form with the Enter-key form path', async () => {
    const response = (body) => ({ ok: true, json: async () => body });
    const authenticatedUntil = Date.now() + 60_000;
    vi.mocked(startRegistration).mockResolvedValue({ id: 'credential' });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ enabled: true, configured: false, authenticated: false, authenticatedUntil: 0, bootstrapRequiresSecret: true, bootstrapAllowed: true, recoveryAllowed: false }))
      .mockResolvedValueOnce(response({ challenge: 'challenge' }))
      .mockResolvedValueOnce(response({ verified: true }))
      .mockResolvedValueOnce(response({ enabled: true, configured: true, authenticated: true, authenticatedUntil, recoveryAllowed: true }));
    vi.stubGlobal('fetch', fetchMock);
    render(<PasskeyGate enabled><div>個人データ</div></PasskeyGate>);

    const input = await screen.findByLabelText('初回設定コード');
    fireEvent.change(input, { target: { value: 'setup-secret' } });
    fireEvent.submit(input.closest('form'));

    expect(await screen.findByText('個人データ')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('パスキーを登録しました');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ setupSecret: 'setup-secret', recovery: false });
  });

  it('keeps authentication available after bootstrap is complete', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ enabled: true, configured: true, authenticated: false, authenticatedUntil: 0, bootstrapRequiresSecret: false, bootstrapAllowed: false }),
    }));
    render(<PasskeyGate enabled><div>個人データ</div></PasskeyGate>);

    expect(await screen.findByRole('button', { name: 'パスキーで開く' })).toBeEnabled();
  });

  it('reopens during a still-valid online-authenticated period when offline', async () => {
    const offlineSessionKey = 'test-passkey-offline-session';
    localStorage.setItem(offlineSessionKey, JSON.stringify({ authenticatedUntil: Date.now() + 60_000 }));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    render(<PasskeyGate enabled offlineSessionKey={offlineSessionKey}><div>個人データ</div></PasskeyGate>);

    expect(await screen.findByText('個人データ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '個人管理をロック' })).toBeInTheDocument();
  });

  it('does not reopen offline after the authenticated period expires', async () => {
    const offlineSessionKey = 'test-passkey-expired-session';
    localStorage.setItem(offlineSessionKey, JSON.stringify({ authenticatedUntil: Date.now() - 1 }));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    render(<PasskeyGate enabled offlineSessionKey={offlineSessionKey}><div>個人データ</div></PasskeyGate>);

    expect(await screen.findByRole('alert')).toHaveTextContent('認証サーバーへ接続できません');
    expect(screen.queryByText('個人データ')).not.toBeInTheDocument();
    expect(localStorage.getItem(offlineSessionKey)).toBeNull();
  });

  it('refreshes the gate automatically when the browser comes back online', async () => {
    const response = (body) => ({ ok: true, json: async () => body });
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(response({ enabled: true, configured: true, authenticated: false, authenticatedUntil: 0, recoveryAllowed: true })));
    render(<PasskeyGate enabled><div>個人データ</div></PasskeyGate>);
    expect(await screen.findByRole('button', { name: '接続を再確認' })).toBeEnabled();

    window.dispatchEvent(new Event('online'));

    expect(await screen.findByRole('button', { name: 'パスキーで開く' })).toBeEnabled();
  });

  it('registers a replacement passkey with the recovery code', async () => {
    const response = (body) => ({ ok: true, json: async () => body });
    const authenticatedUntil = Date.now() + 60_000;
    const offlineSessionKey = 'test-passkey-recovery-session';
    localStorage.setItem(offlineSessionKey, JSON.stringify({ locked: true }));
    vi.mocked(startRegistration).mockResolvedValue({ id: 'replacement' });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ enabled: true, configured: true, authenticated: false, authenticatedUntil: 0, recoveryAllowed: true }))
      .mockResolvedValueOnce(response({ challenge: 'challenge' }))
      .mockResolvedValueOnce(response({ verified: true }))
      .mockResolvedValueOnce(response({ enabled: true, configured: true, authenticated: true, authenticatedUntil, recoveryAllowed: true }));
    vi.stubGlobal('fetch', fetchMock);
    render(<PasskeyGate enabled offlineSessionKey={offlineSessionKey}><div>個人データ</div></PasskeyGate>);

    fireEvent.click(await screen.findByText('パスキーを使えない場合'));
    const recoveryInput = await screen.findByLabelText('復旧用設定コード');
    fireEvent.change(recoveryInput, { target: { value: 'recovery-secret' } });
    fireEvent.submit(recoveryInput.closest('form'));

    expect(await screen.findByText('個人データ')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('復旧しました');
    expect(JSON.parse(localStorage.getItem(offlineSessionKey))).toEqual({ authenticatedUntil });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ setupSecret: 'recovery-secret', recovery: true });
  });

  it('lets an authenticated user add a backup passkey', async () => {
    const response = (body) => ({ ok: true, json: async () => body });
    const authenticatedUntil = Date.now() + 60_000;
    vi.mocked(startRegistration).mockResolvedValue({ id: 'backup' });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ enabled: true, configured: true, authenticated: true, authenticatedUntil, recoveryAllowed: true }))
      .mockResolvedValueOnce(response({ challenge: 'challenge' }))
      .mockResolvedValueOnce(response({ verified: true }))
      .mockResolvedValueOnce(response({ enabled: true, configured: true, authenticated: true, authenticatedUntil, recoveryAllowed: true })));
    render(<PasskeyGate enabled><div>個人データ</div></PasskeyGate>);
    await screen.findByText('個人データ');

    fireEvent.click(screen.getByRole('button', { name: 'パスキー管理を開く' }));
    expect(screen.getByText('個人データ').closest('.passkey-protected-content')).toHaveAttribute('inert');
    fireEvent.click(screen.getByRole('button', { name: '予備のパスキーを追加' }));

    expect(await screen.findByRole('status')).toHaveTextContent('予備のパスキーを追加しました');
    expect(startRegistration).toHaveBeenCalledOnce();
  });

  it('locks immediately and records the lock even when logout cannot reach the server', async () => {
    const offlineSessionKey = 'test-passkey-lock-session';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ enabled: true, configured: true, authenticated: true, authenticatedUntil: Date.now() + 60_000 }) })
      .mockImplementationOnce(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    render(<PasskeyGate enabled offlineSessionKey={offlineSessionKey}><div>個人データ</div></PasskeyGate>);
    await screen.findByText('個人データ');

    fireEvent.click(screen.getByRole('button', { name: '個人管理をロック' }));

    expect(screen.queryByText('個人データ')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(offlineSessionKey))).toEqual({ locked: true });
  });

  it('allows an explicit passkey authentication after a manual lock', async () => {
    const offlineSessionKey = 'test-passkey-reauth-session';
    const authenticatedUntil = Date.now() + 60_000;
    const response = (body) => ({ ok: true, json: async () => body });
    vi.mocked(startAuthentication).mockResolvedValue({ id: 'credential' });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ enabled: true, configured: true, authenticated: true, authenticatedUntil }))
      .mockResolvedValueOnce(response({ locked: true }))
      .mockResolvedValueOnce(response({ challenge: 'challenge' }))
      .mockResolvedValueOnce(response({ verified: true }))
      .mockResolvedValueOnce(response({ enabled: true, configured: true, authenticated: true, authenticatedUntil })));
    render(<PasskeyGate enabled offlineSessionKey={offlineSessionKey}><div>個人データ</div></PasskeyGate>);
    await screen.findByText('個人データ');
    fireEvent.click(screen.getByRole('button', { name: '個人管理をロック' }));

    fireEvent.click(await screen.findByRole('button', { name: 'パスキーで開く' }));

    expect(await screen.findByText('個人データ')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(offlineSessionKey))).toEqual({ authenticatedUntil });
  });
});


describe('session lifetime and cross-tab locking', () => {
  const response = (body) => ({ ok: true, json: async () => body });
  const key = 'audit-session';
  it('unmounts private content at the deadline without a network request being required', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ configured: true, authenticated: true, authenticatedUntil: Date.now() + 1000 })));
    await act(async () => { render(<PasskeyGate enabled offlineSessionKey={key}><div>Private</div></PasskeyGate>); });
    expect(screen.getByText('Private')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1001); });
    expect(screen.queryByText('Private')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(key))).toEqual({ locked: true });
  });
  it.each(['focus', 'visibilitychange'])('closes after sleeping past expiry on %s', async (eventName) => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ configured: true, authenticated: true, authenticatedUntil: Date.now() + 1000 })));
    await act(async () => { render(<PasskeyGate enabled offlineSessionKey={key}><div>Private</div></PasskeyGate>); });
    vi.setSystemTime(Date.now() + 2000);
    await act(async () => { (eventName === 'focus' ? window : document).dispatchEvent(new Event(eventName)); });
    expect(screen.queryByText('Private')).not.toBeInTheDocument();
  });
  it('a delayed status response cannot reopen a tab locked by another tab', async () => {
    let resolveStatus;
    const good = { configured: true, authenticated: true, authenticatedUntil: Date.now() + 60000 };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(good)).mockImplementationOnce(() => new Promise((resolve) => { resolveStatus = resolve; })));
    render(<PasskeyGate enabled offlineSessionKey={key}><div>Private</div></PasskeyGate>);
    expect(await screen.findByText('Private')).toBeInTheDocument();
    fireEvent(window, new Event('online'));
    localStorage.setItem(key, JSON.stringify({ locked: true }));
    fireEvent(window, new StorageEvent('storage', { key, newValue: JSON.stringify({ locked: true }) }));
    expect(screen.queryByText('Private')).not.toBeInTheDocument();
    await act(async () => resolveStatus(response(good)));
    expect(screen.queryByText('Private')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(key))).toEqual({ locked: true });
  });
  it('retains the lock marker when server logout fails and retry returns an old cookie', async () => {
    localStorage.setItem(key, JSON.stringify({ locked: true }));
    vi.stubGlobal('fetch', vi.fn((url) => url.endsWith('/logout') ? Promise.reject(new Error('offline')) : Promise.resolve(response({ configured: true, authenticated: true, authenticatedUntil: Date.now() + 60000 }))));
    render(<PasskeyGate enabled offlineSessionKey={key}><div>Private</div></PasskeyGate>);
    expect(await screen.findByRole('button', { name: 'パスキーで開く' })).toBeInTheDocument();
    fireEvent(window, new Event('online'));
    await act(async () => {});
    expect(screen.queryByText('Private')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(key))).toEqual({ locked: true });
  });
});
