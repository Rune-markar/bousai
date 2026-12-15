import { ThemeOptions } from './Theme.jsx';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, CalendarDays, Check, Copy, Download, MapPin, Minus, Phone, Plus, QrCode, ShieldCheck, Users, X } from 'lucide-react';
import { MAX_STOCKPILE_TARGET_DAYS, normalizeStockpileTargetDays } from './domain.js';
import { PasskeyActions } from './PasskeyGate.jsx';
import PersonalAccess from './PersonalAccess.jsx';
import { APP_ENVIRONMENT } from './appEnvironment.js';
import { useDialogClose } from './useDialogClose.js';

export function Brand() {
  return <div className="brand"><span className="brand-mark"><ShieldCheck size={22} /></span><span className="brand-copy"><span className="brand-name"><b>そなえメモ</b><em className={`environment-badge environment-${APP_ENVIRONMENT.id}`} title={`${APP_ENVIRONMENT.description}です。ほかの環境の保存データとは分離されています。`}>{APP_ENVIRONMENT.label}</em></span><small>暮らしに、ちいさな安心を。</small></span></div>;
}

export function SetupWizard({ state, setState }) {
  const [step, setStep] = useState(1);
  const [household, setHousehold] = useState(state.household || 1);
  const [targetDays, setTargetDays] = useState(state.preparedness?.targetDays || 7);
  const [contact, setContact] = useState(state.contact);
  const dialogRef = useRef(null);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = () => [...(dialogRef.current?.querySelectorAll(selector) || [])].filter((element) => !element.hidden);
    const handleKey = (event) => {
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const elements = focusable();
      if (!elements.length) return;
      const first = elements[0];
      const last = elements.at(-1);
      const focusOutside = !dialogRef.current.contains(document.activeElement);
      if (elements.length === 1) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (document.activeElement === first || focusOutside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || focusOutside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.body.style.overflow = 'hidden';
    (dialogRef.current?.querySelector('[autofocus]:not([disabled])') || focusable()[0])?.focus();
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
    };
  }, [step]);
  const finish = (saveContact) => setState((old) => ({
    ...old,
    household: Math.min(12, Math.max(1, Number(household) || 1)),
    contact: saveContact ? { ...old.contact, ...contact } : old.contact,
    preparedness: { ...old.preparedness, targetDays: normalizeStockpileTargetDays(targetDays, 7) },
    onboarding: { completed: true, completedAt: new Date().toISOString() },
  }));
  return <div className="setup-backdrop">
    <section ref={dialogRef} className="setup-wizard" role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <Brand />
      {APP_ENVIRONMENT.isDemo && <PersonalAccess />}
      <ol className="setup-progress" aria-label={`初期設定 3ステップ中${step}ステップ目`}>
        {[{ label: '家族人数', icon: Users }, { label: '備蓄目標', icon: CalendarDays }, { label: '連絡先', icon: MapPin }].map(({ label, icon: Icon }, index) => { const number = index + 1; return <li className={number < step ? 'done' : number === step ? 'current' : ''} aria-current={number === step ? 'step' : undefined} key={label}><span>{number < step ? <Check /> : <Icon />}</span><b>{label}</b><small>{number} / 3</small></li>; })}
      </ol>
      <span className="kicker">FIRST SETUP ・ {step} / 3</span>
      {step === 1 && <div className="setup-step">
        <h1 id="setup-title">何人分の備えをしますか？</h1>
        <p>必要な水・食料・携帯トイレの量を、この人数で計算します。</p>
        <div className="setup-stepper" aria-label="家族人数"><button autoFocus type="button" aria-label="家族人数を1人減らす" disabled={household <= 1} onClick={() => setHousehold((value) => Math.max(1, value - 1))}><Minus /></button><b>{household}<small>人</small></b><button type="button" aria-label="家族人数を1人増やす" disabled={household >= 12} onClick={() => setHousehold((value) => Math.min(12, value + 1))}><Plus /></button></div>
        <button className="primary-button setup-next" type="button" onClick={() => setStep(2)}>次へ<ArrowRight /></button>
      </div>}
      {step === 2 && <div className="setup-step">
        <h1 id="setup-title">何日分の備蓄を目指しますか？</h1>
        <p>水・食品などは最低3日、できれば1週間が目安です。地域や家族の事情に合わせ、後から変更できます。</p>
        <div className="setup-day-options">{[3, 7, 14, 30].map((day) => <button autoFocus={day === 3} type="button" className={Number(targetDays) === day ? 'active' : ''} aria-pressed={Number(targetDays) === day} key={day} onClick={() => setTargetDays(day)}><b>{day}</b><small>日分</small>{day === 7 && <em>おすすめ</em>}</button>)}</div>
        <label className="setup-custom-days"><span>その他の日数</span><input type="number" inputMode="numeric" min="1" max={MAX_STOCKPILE_TARGET_DAYS} value={targetDays} onChange={(event) => setTargetDays(event.target.value)} /><small>日分</small></label>
        <p className="setup-day-policy">30日を超えて量を増やす前に、電源・調理手段・個別事情・快適性など備えの種類を広げます。</p>
        <div className="setup-actions"><button className="secondary-button" type="button" onClick={() => setStep(1)}>戻る</button><button className="primary-button" type="button" onClick={() => setStep(3)}>次へ<ArrowRight /></button></div>
      </div>}
      {step === 3 && <div className="setup-step">
        <h1 id="setup-title">集合場所と連絡先</h1>
        <p>{APP_ENVIRONMENT.id === 'personal' ? 'ログイン中に確認できます。未定の場合は後で設定できます。' : '通信が使えないときにも、この端末で確認できます。未定の場合は後で設定できます。'}</p>
        <div className="setup-contact-fields"><label><span><MapPin />家族の集合場所</span><input autoFocus value={contact.meetingPlace} onChange={(event) => setContact((old) => ({ ...old, meetingPlace: event.target.value }))} placeholder="例：〇〇小学校 体育館" /></label><label><span><Phone />緊急連絡先</span><input inputMode="tel" value={contact.phone} onChange={(event) => setContact((old) => ({ ...old, phone: event.target.value }))} placeholder="例：090-0000-0000" /></label></div>
        <div className="setup-actions setup-finish-actions"><button className="secondary-button" type="button" onClick={() => finish(false)}>あとで設定</button><button className="primary-button" type="button" onClick={() => finish(true)}><Check />初期設定を完了</button></div>
        <button className="setup-back-link" type="button" onClick={() => setStep(2)}>目標備蓄日数に戻る</button>
      </div>}
    </section>
  </div>;
}

export function OptionsPanel({ onQr, onData, state, setState, onClose, setToast }) {
  const dialogRef = useRef(null);
  const [household, setHousehold] = useState(state.household);
  useDialogClose(onClose, dialogRef);
  const save = () => {
    setState((old) => ({ ...old, household: Math.min(12, Math.max(1, Number(household) || 1)) }));
    setToast('家族人数を更新しました');
    onClose();
  };
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section ref={dialogRef} className="modal compact-modal options-panel" role="dialog" aria-modal="true" aria-labelledby="options-title"><div className="modal-title"><div><span className="kicker">OPTIONS</span><h2 id="options-title">オプション</h2></div><button type="button" aria-label="オプションを閉じる" onClick={onClose}><X /></button></div>
    <ThemeOptions />
    <PasskeyActions onAction={onClose} /><div className="option-household"><div><Users /><span><b>家族人数</b><small>備蓄日数の計算に使用します</small></span></div><div className="setup-stepper"><button data-dialog-autofocus type="button" aria-label="家族人数を1人減らす" disabled={household <= 1} onClick={() => setHousehold((value) => Math.max(1, value - 1))}><Minus /></button><b>{household}<small>人</small></b><button type="button" aria-label="家族人数を1人増やす" disabled={household >= 12} onClick={() => setHousehold((value) => Math.min(12, value + 1))}><Plus /></button></div></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="button" className="primary-button" onClick={save}><Check />保存する</button></div><p>{APP_ENVIRONMENT.id==='personal'?'保存先：個人アカウント':'保存先：このブラウザ'}</p><button onClick={onQr}>アクセス用QRコードを開く</button><button onClick={onData}>バックアップ・復元</button>{APP_ENVIRONMENT.isDemo && <PersonalAccess />}</section></div>;
}

export function ShareQrPanel({ onClose, setToast }) {
  const dialogRef = useRef(null);
  const [url, setUrl] = useState(() => new URL(import.meta.env.BASE_URL, window.location.origin).href);
  const [suggestions, setSuggestions] = useState([]);
  const [qrImage, setQrImage] = useState('');
  const [error, setError] = useState('');
  useDialogClose(onClose, dialogRef);

  useEffect(() => {
    let active = true;
    if (!APP_ENVIRONMENT.appApiEnabled) return undefined;
    fetch('/api/access-info', { headers: { Accept: 'application/json' } })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((info) => {
        if (!active) return;
        setSuggestions(info.urls || []);
        if (info.primary) setUrl(info.primary);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setQrImage('');
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
      if (APP_ENVIRONMENT.passkeyEnabled && (parsed.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))) {
        setError('スマホでログインするには、個人用のHTTPS公開URLを入力してください。');
        return () => { active = false; };
      }
      setError('');
      import('qrcode').then((module) => (module.default || module).toDataURL(parsed.href, {
        width: 360,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#153e38ff', light: '#fffdf8ff' },
      })).then((image) => active && setQrImage(image)).catch(() => active && setError('QRコードを生成できませんでした。'));
    } catch {
      setError('http:// または https:// で始まるURLを入力してください。');
    }
    return () => { active = false; };
  }, [url]);

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const area = document.createElement('textarea');
      area.value = url;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setToast('アクセスURLをコピーしました');
  };
  const downloadQr = () => {
    if (!qrImage) return;
    const link = document.createElement('a');
    link.href = qrImage;
    link.download = 'sonae-note-access-qr.png';
    link.click();
    setToast('QRコード画像を保存しました');
  };
  const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  const isLoopback = /^(localhost|127\.0\.0\.1|\[?::1\]?)$/i.test(host);

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section ref={dialogRef} className="qr-panel" role="dialog" aria-modal="true" aria-labelledby="qr-panel-title">
    <div className="modal-title"><div><span className="kicker">QUICK ACCESS</span><h2 id="qr-panel-title">アクセス用QRコード</h2></div><button type="button" aria-label="QRコードを閉じる" onClick={onClose}><X /></button></div>
    <div className="qr-layout">
      <div className="qr-preview">{qrImage ? <img src={qrImage} alt={`${url}を開くQRコード`} /> : <div className="qr-loading"><QrCode />{error || '生成しています…'}</div>}</div>
      <div className="qr-settings">
        <p>他の端末から接続できるURLを確認してから、QRコードを共有してください。</p>
        <label><span>QRコードにするURL</span><input aria-label="QRコードにするURL" value={url} onChange={(event) => setUrl(event.target.value.trim())} inputMode="url" /></label>
        {suggestions.length > 1 && <div className="access-suggestions"><span>URL候補（接続未確認）</span>{suggestions.map((candidate) => <button type="button" className={candidate === url ? 'active' : ''} key={candidate} onClick={() => setUrl(candidate)}>{candidate}</button>)}</div>}
        {isLoopback && <div className="qr-warning"><AlertTriangle />localhostは他の端末から開けません。接続先のHTTPS公開URLを入力してください。</div>}
        {!isLoopback && url.startsWith('http:') && <div className="qr-note">このHTTPアドレスでは他端末のパスキーを利用できません。接続可能なHTTPSアドレスを設定してください。</div>}
        <div className="qr-actions"><button type="button" className="secondary-button" onClick={copyUrl}><Copy />URLをコピー</button><button type="button" className="primary-button" onClick={downloadQr} disabled={!qrImage}><Download />QR画像を保存</button></div>
      </div>
    </div>
  </section></div>;
}
