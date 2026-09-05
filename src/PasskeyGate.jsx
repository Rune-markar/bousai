import { createContext, useContext, useCallback, useEffect, useRef, useState } from 'react';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react';

const fetchJSON = async (url, options) => {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'request_failed'), { code: body.error, status: response.status });
  return body;
};

const messageFor = (error) => {
  if (error?.name === 'NotAllowedError') return '端末での確認がキャンセルされたか、時間切れになりました。';
  if (error?.code === 'setup_secret_required') return '設定コードが一致しません。';
  if (error?.code === 'ceremony_expired') return '確認の有効時間が切れました。もう一度お試しください。';
  if (error?.code === 'authentication_required') return '先に登録済みのパスキーで本人確認してください。';
  if (error?.code === 'registration_state_changed') return '別の登録が完了しました。画面を更新して本人確認してください。';
  return 'パスキーを確認できませんでした。安全な接続（HTTPS）と端末設定をご確認ください。';
};

const readOfflineSession = (key) => {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch { return null; }
};
const writeOfflineSession = (key, value) => {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch { /* The online session remains authoritative when storage is unavailable. */ }
};

const PasskeyActionsContext = createContext(null);
export function PasskeyActions({ onAction = () => {} }) {
  const actions = useContext(PasskeyActionsContext);
  if (!actions) return null;
  return <div className="passkey-controls">
    <button type="button" className="passkey-manage-button" aria-label="パスキー管理を開く" onClick={() => { onAction(); requestAnimationFrame(actions.manage); }}><KeyRound /><span>パスキー管理</span></button>
    <button type="button" className="passkey-lock-button" aria-label="個人管理をロック" onClick={() => { onAction(); actions.lock(); }}><LockKeyhole /><span>ロック</span></button>
  </div>;
}

export default function PasskeyGate({ children, enabled, controlsInMenu = false, offlineSessionKey = 'sonae-passkey-offline-session-v1' }) {
  const [status, setStatus] = useState(enabled ? null : { authenticated: true });
  const [setupSecret, setSetupSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [managementOpen, setManagementOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const manageButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const generation = useRef(0);
  const ceremonyBusy = useRef(false);
  const supported = browserSupportsWebAuthn();

  const refresh = useCallback(async () => {
    const requestGeneration = generation.current;
    const storedSession = readOfflineSession(offlineSessionKey);
    try {
      const nextStatus = await fetchJSON('/api/passkey/status');
      if (typeof nextStatus?.configured !== 'boolean' || typeof nextStatus?.authenticated !== 'boolean') throw new Error('invalid_status');
      if (requestGeneration !== generation.current) return;
      if (readOfflineSession(offlineSessionKey)?.locked) {
        if (nextStatus.authenticated) fetchJSON('/api/passkey/logout', { method: 'POST' }).catch(() => {});
        setStatus({ ...nextStatus, authenticated: false, authenticatedUntil: 0 });
        return;
      }
      const authenticatedUntil = Number(nextStatus.authenticatedUntil) || 0;
      if (nextStatus.authenticated && authenticatedUntil > Date.now()) {
        writeOfflineSession(offlineSessionKey, { authenticatedUntil });
      } else {
        writeOfflineSession(offlineSessionKey, null);
      }
      setStatus({ ...nextStatus, authenticated: nextStatus.authenticated && authenticatedUntil > Date.now() });
    } catch {
      if (requestGeneration !== generation.current) return;
      const authenticatedUntil = Number(storedSession?.authenticatedUntil) || 0;
      if (!storedSession?.locked && authenticatedUntil > Date.now()) {
        setStatus({ configured: true, authenticated: true, authenticatedUntil, offline: true });
      } else {
        writeOfflineSession(offlineSessionKey, storedSession?.locked ? { locked: true } : null);
        setStatus({ configured: Boolean(storedSession), authenticated: false, unavailable: true });
      }
    }
  }, [offlineSessionKey]);
  useEffect(() => {
    if (!enabled) return undefined;
    refresh();
    const reconnect = () => { refresh(); };
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [enabled, refresh]);
  useEffect(() => {
    if (!enabled) return undefined;
    const close = () => {
      generation.current += 1;
      setManagementOpen(false);
      setStatus((current) => ({ ...current, authenticated: false, authenticatedUntil: 0, offline: false }));
    };
    const changed = (event) => {
      if (event.key !== null && event.key !== offlineSessionKey) return;
      const session = readOfflineSession(offlineSessionKey);
      if (!session || session.locked || Number(session.authenticatedUntil) <= Date.now()) close();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [enabled, offlineSessionKey]);
  useEffect(() => {
    if (!enabled || !status?.authenticated) return undefined;
    const checkExpiry = () => {
      if (Number(status.authenticatedUntil) > Date.now()) return;
      generation.current += 1;
      writeOfflineSession(offlineSessionKey, { locked: true });
      setManagementOpen(false);
      setStatus((current) => ({ ...current, authenticated: false, authenticatedUntil: 0, offline: false }));
      fetchJSON('/api/passkey/logout', { method: 'POST' }).catch(() => {});
    };
    const timer = window.setTimeout(checkExpiry, Math.max(0, Number(status.authenticatedUntil) - Date.now()));
    window.addEventListener('focus', checkExpiry);
    document.addEventListener('visibilitychange', checkExpiry);
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', checkExpiry); document.removeEventListener('visibilitychange', checkExpiry); };
  }, [enabled, offlineSessionKey, status?.authenticated, status?.authenticatedUntil]);
  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(''), 5000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    if (!managementOpen) return undefined;
    closeButtonRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === 'Tab') {
        const nodes = [...closeButtonRef.current.closest('[role=dialog]').querySelectorAll('button:not(:disabled), input:not(:disabled), [href]')];
        const first = nodes[0]; const last = nodes.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
      if (event.key === 'Escape') {
        setManagementOpen(false);
        window.requestAnimationFrame(() => (manageButtonRef.current || document.querySelector('[aria-label="オプションを開く"]'))?.focus());
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [managementOpen]);

  const register = async ({ recovery = false, backup = false } = {}) => {
    if (ceremonyBusy.current) return;
    ceremonyBusy.current = true;
    const ceremonyGeneration = ++generation.current;
    setBusy(true); setError('');
    try {
      const wasConfigured = Boolean(status?.configured);
      const optionsJSON = await fetchJSON('/api/passkey/register/options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ setupSecret, recovery }) });
      if (ceremonyGeneration !== generation.current) return;
      const response = await startRegistration({ optionsJSON });
      if (ceremonyGeneration !== generation.current) return;
      await fetchJSON('/api/passkey/register/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(response) });
      if (ceremonyGeneration !== generation.current) { fetchJSON('/api/passkey/logout', { method: 'POST' }).catch(() => {}); return; }
      setSetupSecret('');
      setNotice(recovery ? '新しいパスキーを登録して復旧しました。' : (backup || wasConfigured) ? '予備のパスキーを追加しました。' : 'パスキーを登録しました。続けて初期設定を完了してください。');
      writeOfflineSession(offlineSessionKey, { authenticatedUntil: 0 });
      await refresh();
    } catch (caught) {
      setError(messageFor(caught));
      if (caught?.code === 'registration_state_changed' || caught?.code === 'authentication_required') await refresh();
    } finally { ceremonyBusy.current = false; setBusy(false); }
  };
  const authenticate = async () => {
    if (ceremonyBusy.current) return;
    ceremonyBusy.current = true;
    const ceremonyGeneration = ++generation.current;
    setBusy(true); setError('');
    try {
      const optionsJSON = await fetchJSON('/api/passkey/authenticate/options', { method: 'POST' });
      if (ceremonyGeneration !== generation.current) return;
      const response = await startAuthentication({ optionsJSON });
      if (ceremonyGeneration !== generation.current) return;
      await fetchJSON('/api/passkey/authenticate/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(response) });
      if (ceremonyGeneration !== generation.current) { fetchJSON('/api/passkey/logout', { method: 'POST' }).catch(() => {}); return; }
      writeOfflineSession(offlineSessionKey, { authenticatedUntil: 0 });
      await refresh();
    } catch (caught) { setError(messageFor(caught)); } finally { ceremonyBusy.current = false; setBusy(false); }
  };
  const retry = async () => {
    setBusy(true); setError('');
    try { await refresh(); } finally { ceremonyBusy.current = false; setBusy(false); }
  };
  const closeManagement = () => {
    setManagementOpen(false); setError('');
    window.requestAnimationFrame(() => (manageButtonRef.current || document.querySelector('[aria-label="オプションを開く"]'))?.focus());
  };
  const lock = () => {
    generation.current += 1;
    setManagementOpen(false); setNotice(''); setError('');
    writeOfflineSession(offlineSessionKey, { locked: true });
    setStatus((current) => ({ ...current, authenticated: false, authenticatedUntil: 0, offline: false }));
    fetchJSON('/api/passkey/logout', { method: 'POST' }).catch(() => {});
  };

  if (!enabled) return children;
  if (!status) return <main className="passkey-screen"><section className="passkey-card"><span className="passkey-mark"><ShieldCheck /></span><h1>個人データを確認しています</h1><p>そなえメモの管理領域を準備しています。</p></section></main>;
  if (status.authenticated) return <PasskeyActionsContext.Provider value={{ manage: () => { setError(''); setManagementOpen(true); }, lock }}>
    {!controlsInMenu && <div className="passkey-controls" inert={managementOpen} aria-hidden={managementOpen ? 'true' : undefined}>
      <button ref={manageButtonRef} className="passkey-manage-button" type="button" onClick={() => { setError(''); setManagementOpen(true); }} aria-label="パスキー管理を開く"><KeyRound /><span>パスキー</span></button>
      <button className="passkey-lock-button" type="button" onClick={lock} aria-label="個人管理をロック"><LockKeyhole /><span>ロック</span></button>
    </div>}
    {notice && <p className="passkey-notice" role="status">{notice}</p>}
    {managementOpen && <div className="passkey-management-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeManagement(); }}>
      <section className="passkey-management-dialog" role="dialog" aria-modal="true" aria-labelledby="passkey-management-title">
        <button ref={closeButtonRef} className="passkey-management-close" type="button" onClick={closeManagement} aria-label="パスキー管理を閉じる">×</button>
        <span className="passkey-mark"><KeyRound /></span>
        <h2 id="passkey-management-title">パスキー管理</h2>
        <p>紛失や機種変更に備えて、別の端末やセキュリティキーを予備として登録できます。</p>
        {status.offline && <p className="passkey-error" role="alert">予備のパスキーを追加するには、認証サーバーへの接続が必要です。</p>}
        {error && <p className="passkey-error" role="alert">{error}</p>}
        <button className="primary-button passkey-action" type="button" disabled={busy || status.offline} onClick={() => register({ backup: true })}><KeyRound />{busy ? '端末で確認中…' : '予備のパスキーを追加'}</button>
        <p className="passkey-boundary">JSONバックアップにはパスキーが含まれません。データの保存と、予備パスキーの登録を両方行ってください。</p>
      </section>
    </div>}
    <div className="passkey-protected-content" inert={managementOpen} aria-hidden={managementOpen ? 'true' : undefined}>{children}</div>
  </PasskeyActionsContext.Provider>;

  return <main className="passkey-screen"><section className="passkey-card" aria-labelledby="passkey-title">
    <span className="passkey-mark"><KeyRound /></span>
    <small>PRIVATE MANAGEMENT</small>
    <h1 id="passkey-title">{status.configured ? 'パスキーで本人確認' : '個人管理をはじめる'}</h1>
    <p>{status.configured ? '備蓄・家族・緊急連絡先は、本人確認後に表示します。' : 'この端末の顔・指紋・PINを使うパスキーを登録し、本人だけが管理画面を開けるようにします。'}</p>
    {status.unavailable && <p className="passkey-error" role="alert">認証サーバーへ接続できません。通信またはサーバーを確認し、再接続をお試しください。</p>}
    {!status.configured && status.bootstrapAllowed === false && <p className="passkey-error" role="alert">この接続では初回登録できません。サーバーに初回設定コードを設定してください。</p>}
    {!supported && <p className="passkey-error" role="alert">このブラウザはパスキーに対応していません。最新版のブラウザをお使いください。</p>}
    {error && <p className="passkey-error" role="alert">{error}</p>}
    {status.unavailable ? <button className="primary-button passkey-action" type="button" disabled={busy} onClick={retry}><KeyRound />{busy ? '接続を確認中…' : '接続を再確認'}</button> : status.configured ? <>
      <button className="primary-button passkey-action" type="button" disabled={busy || !supported} onClick={authenticate}><KeyRound />{busy ? '端末で確認中…' : 'パスキーで開く'}</button>
      <details className="passkey-recovery">
        <summary>パスキーを使えない場合</summary>
        {status.recoveryAllowed ? <form onSubmit={(event) => { event.preventDefault(); if (!busy && setupSecret) register({ recovery: true }); }}>
          <p>サーバーに設定したコードを使って、新しいパスキーを登録できます。</p>
          <label className="passkey-secret"><span>復旧用設定コード</span><input type="password" autoComplete="one-time-code" value={setupSecret} onChange={(event) => { setSetupSecret(event.target.value); setError(''); }} /></label>
          <button className="secondary-button passkey-recovery-action" type="submit" disabled={busy || !supported || !setupSecret}>{busy ? '端末で確認中…' : '新しいパスキーで復旧'}</button>
        </form> : <p>復旧用設定コードが未設定です。サーバー管理者が <code>PASSKEY_SETUP_SECRET</code> を設定して再起動すると、この画面から復旧できます。</p>}
      </details>
    </> : <form className="passkey-register-form" onSubmit={(event) => { event.preventDefault(); if (!busy && supported && status.bootstrapAllowed !== false && (!status.bootstrapRequiresSecret || setupSecret)) register(); }}>
      {status.bootstrapRequiresSecret && <label className="passkey-secret"><span>初回設定コード</span><input type="password" autoComplete="one-time-code" value={setupSecret} onChange={(event) => { setSetupSecret(event.target.value); setError(''); }} /></label>}
      <button className="primary-button passkey-action" type="submit" disabled={busy || !supported || status.bootstrapAllowed === false || (status.bootstrapRequiresSecret && !setupSecret)}><KeyRound />{busy ? '端末で確認中…' : 'パスキーを登録'}</button>
    </form>}
    <p className="passkey-boundary">データはこのブラウザ内に保存されます。JSONバックアップにパスキーは含まれないため、ログイン後に予備のパスキーも登録してください。</p>
  </section></main>;
}
