import { useEffect, useState } from 'react';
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
  if (error?.code === 'setup_secret_required') return '初回設定コードが一致しません。';
  if (error?.code === 'ceremony_expired') return '確認の有効時間が切れました。もう一度お試しください。';
  if (error?.code === 'authentication_required') return '先に登録済みのパスキーで本人確認してください。';
  return 'パスキーを確認できませんでした。安全な接続（HTTPS）と端末設定をご確認ください。';
};

export default function PasskeyGate({ children, enabled }) {
  const [status, setStatus] = useState(enabled ? null : { authenticated: true });
  const [setupSecret, setSetupSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const supported = browserSupportsWebAuthn();

  const refresh = () => fetchJSON('/api/passkey/status').then(setStatus).catch(() => setStatus({ unavailable: true }));
  useEffect(() => { if (enabled) refresh(); }, [enabled]);

  const register = async () => {
    setBusy(true); setError('');
    try {
      const optionsJSON = await fetchJSON('/api/passkey/register/options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ setupSecret }) });
      const response = await startRegistration({ optionsJSON });
      await fetchJSON('/api/passkey/register/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(response) });
      setSetupSecret(''); await refresh();
    } catch (caught) { setError(messageFor(caught)); } finally { setBusy(false); }
  };
  const authenticate = async () => {
    setBusy(true); setError('');
    try {
      const optionsJSON = await fetchJSON('/api/passkey/authenticate/options', { method: 'POST' });
      const response = await startAuthentication({ optionsJSON });
      await fetchJSON('/api/passkey/authenticate/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(response) });
      await refresh();
    } catch (caught) { setError(messageFor(caught)); } finally { setBusy(false); }
  };
  const lock = async () => {
    await fetchJSON('/api/passkey/logout', { method: 'POST' }).catch(() => {});
    setStatus((current) => ({ ...current, authenticated: false }));
  };

  if (!enabled) return children;
  if (!status) return <main className="passkey-screen"><section className="passkey-card"><span className="passkey-mark"><ShieldCheck /></span><h1>個人データを確認しています</h1><p>そなえメモの管理領域を準備しています。</p></section></main>;
  if (status.authenticated) return <><button className="passkey-lock-button" type="button" onClick={lock} aria-label="個人管理をロック"><LockKeyhole /><span>ロック</span></button>{children}</>;

  return <main className="passkey-screen"><section className="passkey-card" aria-labelledby="passkey-title">
    <span className="passkey-mark"><KeyRound /></span>
    <small>PRIVATE MANAGEMENT</small>
    <h1 id="passkey-title">{status.configured ? 'パスキーで本人確認' : '個人管理をはじめる'}</h1>
    <p>{status.configured ? '備蓄・家族・緊急連絡先は、本人確認後に表示します。' : 'この端末の顔・指紋・PINを使うパスキーを登録し、本人だけが管理画面を開けるようにします。'}</p>
    {status.unavailable && <p className="passkey-error" role="alert">認証サーバーへ接続できません。Node のローカル環境で起動してください。</p>}
    {!supported && <p className="passkey-error" role="alert">このブラウザはパスキーに対応していません。最新版のブラウザをお使いください。</p>}
    {!status.configured && status.bootstrapRequiresSecret && <label className="passkey-secret"><span>初回設定コード</span><input type="password" autoComplete="one-time-code" value={setupSecret} onChange={(event) => setSetupSecret(event.target.value)} /></label>}
    {error && <p className="passkey-error" role="alert">{error}</p>}
    <button className="primary-button passkey-action" type="button" disabled={busy || !supported || status.unavailable || (!status.configured && status.bootstrapRequiresSecret && !setupSecret)} onClick={status.configured ? authenticate : register}><KeyRound />{busy ? '端末で確認中…' : status.configured ? 'パスキーで開く' : 'パスキーを登録'}</button>
    <p className="passkey-boundary">データはこのブラウザ内に保存されます。パスキーは管理画面へのアクセスを保護します。機種変更に備え、ログイン後にバックアップも保存してください。</p>
  </section></main>;
}
