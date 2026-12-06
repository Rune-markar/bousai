import { EmergencyFields, EmergencyCard } from './EmergencyFields.jsx';
import { DISASTER_PREPAREDNESS } from './disasterPreparedness.js';
import { emergencyCardRows } from './householdPlan.js';
import { useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronRight, CircleHelp, ClipboardList, Download, MapPin, Pencil, Phone, ShieldCheck, Users, Zap } from 'lucide-react';
import { CATEGORY_META, localDateKey } from './domain.js';
import { DISASTER_SCENARIOS, generateEmergencyPlan, simulateDisaster } from './emergency.js';
import { APP_ENVIRONMENT } from './appEnvironment.js';
import { PreparednessBenchmarkDialog } from './PreparednessBenchmarkDialog.jsx';

export function EmergencyPlan({ planning, onHazard, hazard, state, summary, setState, setToast, draft, setDraft }) {
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.contact);
  const [scenarioId, setScenarioId] = useState('earthquake');
  const [days, setDays] = useState(3);
  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const plan = useMemo(() => generateEmergencyPlan(state, summary), [state, summary]);
  const simulation = useMemo(() => simulateDisaster(state, summary, scenarioId, days), [state, summary, scenarioId, days]);
  const set = (key, value) => setDraft((old) => ({ ...(old || state.contact), [key]: value }));
  const hazardDestinations = hazard ? state.contact.destinations?.[hazard.id] || [] : [];
  const shelterDescription = hazard
    ? hazard.name + 'の登録候補：' + (hazardDestinations.map((place) => place.name).join('、') || '未登録')
    : '避難・集合場所：' + (state.contact.shelter || '未登録');
  const exportNote = () => {
    const content = ['そなえメモ（保存済みの緊急メモ）', `出力日：${localDateKey()}`, `名前：${state.contact.name || '未登録'}`, `避難・集合場所：${state.contact.shelter || '未登録'}`, `緊急連絡先：${state.contact.phone || '未登録'}`, `家族への伝言：${state.contact.note || '未登録'}`, ...emergencyCardRows(state.contact, { include: ['places'] }).map(({ label, value }) => label + '：' + value), ...(state.contact.meetingPlace ? ['家族の集合場所：' + state.contact.meetingPlace] : []), '', '緊急時は身の安全と自治体の指示を優先してください。', ...plan.immediate].join('\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'sonae-emergency-note.txt'; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast('保存済みの緊急メモを出力しました');
  };
  if (planning) return <>    <details className="generated-plan compact-disclosure"><summary><span><span className="kicker">OFFLINE PLAN</span><b>備蓄と連絡の72時間計画</b><small>{plan.gaps.length ? `先に埋めたい弱点 ${plan.gaps.length}件` : '登録上の基礎条件を確認済み'}</small></span><span className="disclosure-label">計画を見る<ChevronDown /></span></summary><div className="generated-plan-content"><div className="section-heading compact"><div><h2>端末に保存された行動計画</h2></div><div className="benchmark-heading-actions"><button type="button" className="benchmark-help-button" aria-label="72時間と家庭備蓄の説明" onClick={() => setBenchmarkOpen(true)}><CircleHelp /></button><ShieldCheck /></div></div><div className="plan-columns"><article><h3>発災直後</h3>{plan.immediate.map((item) => <p key={item}><Check />{item}</p>)}</article><article><h3>最初の72時間</h3>{plan.first72Hours.map((item) => <p key={item}><Check />{item}</p>)}</article></div>{plan.gaps.length ? <div className="plan-gaps"><b>先に埋めたい弱点</b>{plan.gaps.map((gap) => <span key={gap}><AlertTriangle />{gap}</span>)}</div> : <div className="stage-clear-message"><Check /><div><b>登録上の基礎条件を確認済み</b><span>実物と地域の最新情報を定期的に見直してください。</span></div></div>}</div></details>
    <details className="simulator compact-disclosure"><summary><span><span className="kicker">STOCKPILE REFERENCE</span><b>災害別の登録備蓄を確認</b><small>{simulation.scenario.name}・{simulation.days}日間は参考充足度 {simulation.score}%</small></span><span className="disclosure-label">条件を変える<ChevronDown /></span></summary><div className="simulator-content"><p className="simulation-disclaimer">地域リスク・建物安全・警報は評価していません。安全可否ではなく、登録済み備蓄の不足を探す参考表示です。</p><div className="simulator-controls"><label><span>想定</span><select value={scenarioId} onChange={(event) => setScenarioId(event.target.value)}>{DISASTER_SCENARIOS.map((scenario) => <option value={scenario.id} key={scenario.id}>{scenario.name}</option>)}</select></label><label><span>継続日数</span><input type="number" min="1" max="14" value={days} onChange={(event) => setDays(event.target.value)} /></label></div><div className={`simulation-result status-${simulation.statusKey}`}><div><span>登録備蓄の参考充足度</span><b>{simulation.score}<small>%</small></b><em>{simulation.status}</em></div><section><h3>{simulation.scenario.name}・{simulation.days}日間</h3><p>{hazard ? `${hazard.name}：${hazard.immediate[0]}` : plan.immediate[0]}</p><strong>{simulation.advice}</strong><div className="gap-chips">{simulation.criticalGaps.map((gap) => <span key={gap.key}>{CATEGORY_META[gap.key]?.label || gap.key} {gap.reason === 'duration-unmeasured' ? '期間未測定' : `${gap.score}%`}</span>)}</div></section></div></div></details>
    {benchmarkOpen && <PreparednessBenchmarkDialog kind="rescue" onClose={() => setBenchmarkOpen(false)} />}
</>;
  return <section className="wrap page-section narrow-page"><div className="page-title"><div><span className="kicker">EMERGENCY NOTE</span><h1>もしもの時のメモ</h1><p>{APP_ENVIRONMENT.id === 'personal' ? 'ログイン中の画面は認証期限内に確認できます。再読込・再ログインには通信が必要です。' : APP_ENVIRONMENT.passkeyEnabled ? 'オフライン閲覧は認証から12時間以内・未ロック時に限ります。' : '初回表示後は、通信が不安定でもこの端末から確認できます。'}</p></div></div>
    <div className="emergency-banner"><ShieldCheck /><div><b>緊急時は安全確保と公的情報が最優先</b><span>このアプリは警報を配信しません。現在地の状況と自治体の指示を優先してください。</span></div></div>
    <label>災害を選択<select value={hazard?.id||''} onChange={e=>onHazard(e.target.value||null)}><option value="">共通の初動</option>{DISASTER_PREPAREDNESS.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
    <p><a href="https://www.jma.go.jp/bosai/">気象庁 防災情報</a> ／ {shelterDescription}</p>
    <div className="emergency-columns">
    <section className="emergency-readout" aria-label="登録済みの緊急連絡情報">
      <article><MapPin /><span>避難・集合場所</span><b>{state.contact.meetingPlace || state.contact.shelter || '未登録'}</b></article>
      <article><Phone /><span>緊急連絡先</span>{state.contact.phone ? <a href={`tel:${state.contact.phone.replace(/[^\d+]/g, '')}`}>{state.contact.phone}</a> : <b className="missing">未登録</b>}</article>
      <article><ClipboardList /><span>家族への伝言・連絡ルール</span><b>{state.contact.note || '未登録'}</b></article>
    </section>
    <section className="emergency-action-flow" aria-label="緊急時に確認する順序">
      <article><span>1</span><div><small>今いる場所</small><b>身の安全を確保</b><p>{hazard ? `${hazard.name}：${hazard.immediate[0]}` : plan.immediate[0]}</p></div></article>
      <article><span>2</span><div><small>最新情報</small><b>公的情報を確認</b><p><a href="https://www.jma.go.jp/bosai/" target="_blank" rel="noreferrer">気象庁 防災情報</a><a href="https://www.bousai.go.jp/" target="_blank" rel="noreferrer">内閣府 防災情報</a></p></div></article>
      <article><span>3</span><div><small>避難判断</small><b>危険なら安全な場所へ</b><p>自宅・経路の安全を確認できない場合は、荷物を取りに戻りません。{shelterDescription}</p></div></article>
      <article><span>4</span><div><small>安全確保後</small><b>家族へ連絡</b><p>{state.contact.phone || state.contact.note || '連絡先・連絡ルールが未登録です'}</p></div></article>
    </section>

    </div>
    <EmergencyCard contact={state.contact}/>
    <details className="emergency-editor"><summary><span><Pencil /><b>緊急メモを編集する</b>{dirty && <span>未保存・画面移動後も草稿を保持</span>}<small>集合場所・連絡先・家族ルールを変更</small></span><ChevronRight /></summary><form className="card plan-form" onSubmit={(e) => { e.preventDefault(); setState((old) => ({ ...old, contact: draft })); setToast('緊急メモを端末に保存しました'); }}>
      <EmergencyFields draft={draft} set={set}/><label><span><Users />メモの名前</span><input value={draft.name} onChange={(e) => set('name', e.target.value)} /></label>
      <label><span><MapPin />避難・集合場所</span><input value={draft.shelter} onChange={(e) => set('shelter', e.target.value)} placeholder="例：〇〇小学校 体育館" /></label>
      <label><span><Phone />緊急連絡先</span><input value={draft.phone} onChange={(e) => set('phone', e.target.value)} placeholder="例：090-0000-0000" inputMode="tel" /></label>
      <label><span><ClipboardList />家族への伝言・連絡ルール</span><textarea value={draft.note} onChange={(e) => set('note', e.target.value)} rows="5" /></label>
      <button className="primary-button" type="submit"><Check />{APP_ENVIRONMENT.id === 'personal' ? '変更を保存' : 'この端末に保存'}</button>
    </form></details>
    <div className="offline-note"><Zap /><div><b>{APP_ENVIRONMENT.id === 'personal' ? '再読込・ログイン・期限切れ後の再認証には通信が必要です' : APP_ENVIRONMENT.passkeyEnabled ? '期限切れ・ロック後の再認証には通信が必要です' : '初回表示後はオフラインでも確認できます'}</b><span>事前に保存済みの緊急メモを出力し、端末のファイルや紙でも確認できるようにしてください。</span><button type="button" className="secondary-button" onClick={exportNote}><Download />保存済み緊急メモを出力</button></div></div>
  </section>;
}
