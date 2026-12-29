import {AccountTools} from './AccountTools.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { configureAccountStorage, createDefaultState, parseStateData } from './state.js';
import App from './App.jsx';

export async function accountRequest(path, { userId, ...options } = {}) {
  const response = await fetch(`/api/account/${path}`, {
    credentials: 'same-origin', ...options,
    headers: { 'Content-Type': 'application/json', ...(userId ? { 'X-Sonae-User': userId } : {}), ...options.headers },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(body?.error || 'request_failed'), { status: response.status });
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('invalid_response');
  if (path === 'data') {
    if (body.userId !== userId || !Number.isSafeInteger(body.revision) || body.revision < 0)
      throw new Error('invalid_response');
    if (options.method === 'PUT') {
      if (body.revision !== JSON.parse(options.body).revision + 1) throw new Error('invalid_response');
    } else if (body.revision === 0 ? body.state !== null : !body.state) {
      throw new Error('invalid_response');
    }
  }
  return body;
}
const messageFor = (error) => error?.name === 'NotAllowedError' ? '端末での確認がキャンセルされました。もう一度お試しください。'
  : error?.message === 'recovery_invalid' ? '復旧コードが一致しません。'
  : error?.status === 429 ? '操作が集中しています。1分ほど待ってお試しください。'
  : '操作を完了できませんでした。通信とパスキーを確認して再試行してください。';
const saveFile = (name, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function AccountGate() {
  const [session, setSession] = useState(null);
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [savedCode, setSavedCode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const supported = browserSupportsWebAuthn() && window.isSecureContext;
  const statusRequest = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++statusRequest.current;
    try {
      const next = await accountRequest('status');
      if (id !== statusRequest.current) return;
      if (next.user !== null && (!next.user?.id || !Number.isFinite(next.expiresAt))) throw new Error('invalid_response');
      setSession(next); setError('');
    } catch {
      if (id !== statusRequest.current) return;
      setSession((current) => current?.user && current.expiresAt > Date.now() ? current : { user: null });
      setError('接続できません。通信を確認して再接続してください。');
    }
  }, []);
  const lost = useCallback(() => { statusRequest.current++; setRecoveryCode(''); setSession({ user: null }); setError('ログインし直してください。未送信の変更はこのタブに残っています。'); }, []);
  useEffect(() => {
    refresh();
    const check = () => { if (!busyRef.current && document.visibilityState === 'visible') refresh(); };
    const changed = (event) => { if (event.key === 'sonae-account-session-change') { setRecoveryCode(''); setSession(null); refresh(); } };
    // Learn about revocations while this tab remains in the foreground.
    const sessionTimer=setInterval(check,60000);
    window.addEventListener('online', check); window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check); window.addEventListener('storage', changed);
    return () => { clearInterval(sessionTimer); window.removeEventListener('online', check); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); window.removeEventListener('storage', changed); };
  }, [refresh]);
  useEffect(() => {
    if (!session?.user) return;
    const timer = setTimeout(lost, Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [session, lost]);
  const announce = () => { try { localStorage.setItem('sonae-account-session-change', `${Date.now()}-${Math.random()}`); } catch { /* Each request also checks the account. */ } };
  const perform = async (action) => {
    if (busyRef.current) return;
    statusRequest.current++;
    busyRef.current = true; setBusy(true); setError('');
    try {
      if (action === 'logout') {
        await accountRequest('logout', { method: 'POST' }); setSession({ user: null }); setRecoveryCode(''); setMode('login'); setName(''); announce(); return;
      }
      if (action === 'login') {
        const optionsJSON = await accountRequest('authenticate/options', { method: 'POST' });
        const response = await startAuthentication({ optionsJSON });
        await accountRequest('authenticate/verify', { method: 'POST', body: JSON.stringify(response) });
      } else {
        const optionsJSON = await accountRequest('register/options', { method: 'POST', body: JSON.stringify({ name, backup: action === 'backup', recoveryCode: action === 'recovery' ? recoveryInput.trim() : undefined }) });
        const response = await startRegistration({ optionsJSON });
        const result = await accountRequest('register/verify', { method: 'POST', body: JSON.stringify(response) });
        if (result.recoveryCode) { setRecoveryCode(result.recoveryCode); setSavedCode(false); }
        setRecoveryInput('');
      }
      await refresh(); announce();
    } catch (caught) { setError(messageFor(caught)); } finally { busyRef.current = false; setBusy(false); }
  };
  if (recoveryCode) return <main className="passkey-screen"><section className="passkey-card">
    <h1>復旧コードを保存</h1><p>パスキーを失ったとき、自分のページを取り戻すためのコードです。再表示はできません。</p>
    <code className="account-recovery-code">{recoveryCode}</code>
    <button className="primary-button passkey-action" onClick={() => { saveFile('sonae-recovery-code.txt', recoveryCode); setSavedCode(true); }}>復旧コードを保存</button>
    <button className="secondary-button passkey-action" disabled={!savedCode} onClick={() => setRecoveryCode('')}>自分のページへ</button>
  </section></main>;
  if (!session) return <main className="passkey-screen"><p role="status">ログイン状態を確認しています…</p></main>;
  if (session.user) return <>
    <header className="account-bar"><span><b>{session.user.name}</b><small>自分のページ · {session.user.id.slice(0, 6)}</small></span><div>
      <button disabled={busy} onClick={() => perform('backup')}>予備パスキー</button>
      <button disabled={busy} onClick={() => perform('logout')}>ログアウト</button>
    </div></header>
    {error && <p className="account-alert" role="alert">{error}</p>}
    <AccountWorkspace key={session.user.id} user={session.user} onAuthLost={lost} />
  </>;
  return <main className="passkey-screen"><section className="passkey-card">
    <small>そなえメモ　個人用</small>
    <h1>{mode === 'signup' ? '自分のページを作る' : mode === 'recovery' ? 'パスキーを再登録' : '自分のページへ'}</h1>
    <p>{mode === 'recovery'
      ? '新しいパスキーを作成すると、以前のパスキーと復旧コードは使えなくなり、他の端末もログアウトします。'
      : mode === 'signup'
        ? '表示名にはニックネームが使えます。別端末で登録済みの方は、ログインすると以前の備蓄を開けます。'
        : '登録したパスキーで、スマホや別の端末からも自分の備蓄を開けます。'}</p>
    {!supported && <p className="passkey-error" role="alert">HTTPSのURLをSafariまたはChromeで開いてください。アプリ内ブラウザでは利用できない場合があります。</p>}
    {error && <p className="passkey-error" role="alert">{error}<button onClick={refresh}>再接続</button></p>}
    <form className="passkey-register-form" onSubmit={(event) => { event.preventDefault(); perform(mode); }}>
      {mode === 'signup' && <label className="passkey-secret"><span>表示名</span><input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" /></label>}
      {mode === 'recovery' && <label className="passkey-secret"><span>自分の復旧コード</span><input required type="password" value={recoveryInput} onChange={(e) => setRecoveryInput(e.target.value)} autoComplete="off" /></label>}
      <button className="primary-button passkey-action" disabled={busy || !supported}>{busy ? '端末で確認中…' : mode === 'signup' ? 'パスキーで新規登録' : mode === 'recovery' ? '新しいパスキーを登録' : 'パスキーでログイン'}</button>
    </form>
    <button className="secondary-button passkey-action" disabled={busy} onClick={() => { setError(''); setMode(mode === 'login' ? 'signup' : 'login'); }}>{mode === 'login' ? 'はじめての方 · 新規登録' : 'ログインに戻る'}</button>
    {mode === 'login' && <button className="account-text-button" onClick={() => setMode('recovery')}>パスキーを失った方</button>}
    <details className="passkey-recovery">
      <summary>保存先・デモからの引き継ぎ</summary>
      <p>連絡先や収納写真を含むデータを、アカウントごとにサーバーに保存します。運用管理者は保存内容を読み取れます。共有端末では「サーバーに保存済み」を確認し、ログアウトしてタブを閉じてください。</p>
      <p>デモやローカル版のデータは自動移行されません。元の画面でJSONを保存し、ログイン後にオプションの「バックアップ・復元」から取り込めます。</p>
    </details>
  </section></main>;
}

export function AccountWorkspace({ user, onAuthLost }) {
  const key = `sonae-account-draft-${user.id}`;
  const [initial, setInitial] = useState(null);
  const [notice, setNotice] = useState('読み込んでいます…');
  const [problem, setProblem] = useState('');
  const [downloaded, setDownloaded] = useState(false);
  const snapshot = useRef(null);
  const stopped = useRef(false);
  const alive = useRef(true);
  const timer = useRef(null);
  const sending = useRef(false);
  const lastRaw = useRef('');
  const loadRequest = useRef(0);
  const load = useCallback(async (useServer = false) => {
    const requestId = ++loadRequest.current;
    stopped.current = false; setProblem(''); setNotice('読み込んでいます…');
    try {
      const remote = await accountRequest('data', { userId: user.id });
      if (!alive.current || requestId !== loadRequest.current) return;
      const raw = sessionStorage.getItem(key);
      const cached = raw && !useServer ? JSON.parse(raw) : null;
      if (cached?.dirty && cached.revision !== remote.revision) {
        snapshot.current = cached; stopped.current = true; setProblem('conflict'); setNotice('別端末に新しい保存があります。未送信の変更を保存してから、サーバーのデータを開いてください。'); return;
      }
      const source = cached?.dirty ? cached : { revision: remote.revision, state: remote.state, dirty: !remote.state };
      const next = { ...source, state: source.state === null && !cached?.dirty
        ? createDefaultState() : parseStateData(source.state) };
      snapshot.current = next;
      sessionStorage.setItem(key, JSON.stringify(next));
      configureAccountStorage(user.id);
      lastRaw.current = next.dirty ? '' : JSON.stringify(next.state);
      setInitial(next.state); setNotice(next.dirty ? '未送信の変更があります' : 'サーバーに保存済み');
    } catch (error) {
      if (!alive.current || requestId !== loadRequest.current) return;
      if (error.status === 401 || error.message === 'account_changed') { onAuthLost(); return; }
      stopped.current = true; setProblem('load'); setNotice(error.message === 'future-schema' ? '新しい形式の保存データです。アプリを更新してから開いてください。' : 'データを読み込めません。通信とブラウザの保存設定を確認してください。');
    }
  }, [key, user.id, onAuthLost]);
  const flush = useCallback(async () => {
    if (!alive.current || stopped.current || sending.current || !snapshot.current?.dirty) return;
    sending.current = true; setNotice('保存しています…');
    const sent = snapshot.current;
    try {
      const result = await accountRequest('data', { userId: user.id, method: 'PUT', body: JSON.stringify({ revision: sent.revision, state: sent.state }) });
      if (!alive.current) return;
      const next = { ...snapshot.current, revision: result.revision, dirty: snapshot.current !== sent };
      snapshot.current = next;
      try { sessionStorage.setItem(key, JSON.stringify(next)); }
      catch {
        if (next.dirty) {
          stopped.current = true; setProblem('save');
          setNotice('このタブにも保存できません。変更をファイルへ保存してください。');
          return;
        }
        try { sessionStorage.removeItem(key); } catch { /* The server has acknowledged this revision. */ }
      }
      if (alive.current) { setProblem(''); setNotice(next.dirty ? '未送信の変更があります' : 'サーバーに保存済み'); }
    } catch (error) {
      if (!alive.current) return;
      if (error.status === 401 || error.message === 'account_changed') { onAuthLost(); return; }
      stopped.current = true;
      if (error.status === 413) {
        setProblem('save');
        setNotice('保存できる容量（2MiB）を超えました。このタブの変更を保存してから写真などを減らし、再試行してください。');
        return;
      }
      const disconnected = !error.status && error instanceof TypeError;
      setProblem(error.status === 409 ? 'conflict' : disconnected ? 'offline' : 'save');
      setNotice(error.status === 409 ? '別端末の変更と競合しました。このタブの変更を保存してからサーバーのデータを読み直してください。' : 'サーバーに未送信です。このタブを閉じず、接続後に再送信してください。');
    } finally {
      sending.current = false;
      if (alive.current && !stopped.current && snapshot.current?.dirty) timer.current = setTimeout(() => flush(), 400);
    }
  }, [key, user.id, onAuthLost]);
  useEffect(() => {
    if (problem !== 'offline') return;
    const reconnect = () => { stopped.current = false; flush(); };
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [problem, flush]);
  useEffect(() => {
    alive.current = true; load();
    const unload = (event) => { if (snapshot.current?.dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', unload);
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      window.removeEventListener('beforeunload', unload);
      // A confirmed server copy is unnecessary after logout. Keep unsent edits for re-login.
      if (snapshot.current?.dirty === false) {
        try { sessionStorage.removeItem(key); } catch { /* Storage may have been disabled. */ }
      }
    };
  }, [key, load]);
  const changed = useCallback((state) => {
    const raw = JSON.stringify(state);
    if (!snapshot.current) return;
    if (raw === lastRaw.current) {
      if (snapshot.current.dirty) { clearTimeout(timer.current); timer.current = setTimeout(flush, 400); }
      return;
    }
    lastRaw.current = raw;
    setDownloaded(false);
    snapshot.current = { ...snapshot.current, state, dirty: true };
    try { sessionStorage.setItem(key, JSON.stringify(snapshot.current)); }
    catch { stopped.current = true; setProblem('save'); setNotice('このタブにも保存できません。変更をファイルへ保存してください。'); return; }
    if (stopped.current) return;
    setNotice('未送信の変更があります');
    clearTimeout(timer.current); timer.current = setTimeout(flush, 400);
  }, [key, flush]);
  return <>
    <section className="account-sync" aria-label="保存状態"><p role="status">{notice}</p>
      {problem && <div>
        {snapshot.current && <button onClick={() => { saveFile('sonae-unsent-backup.json', JSON.stringify(snapshot.current.state, null, 2)); setDownloaded(true); }}>このタブの変更を保存</button>}
        {problem === 'conflict' ? <button disabled={!downloaded} onClick={() => { setInitial(null); setDownloaded(false); load(true); }}>サーバーのデータを開く</button>
          : <button onClick={() => { if (problem === 'load') load(); else { stopped.current = false; flush(); } }}>再試行</button>}
      </div>}
    </section>
    {initial && <AccountTools request={accountRequest} {...{user,snapshot}}/>}
    {initial && <App initialState={initial} onStateChange={changed} />}
  </>;
}
