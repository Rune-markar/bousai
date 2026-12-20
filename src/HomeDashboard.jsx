import {availableDays} from './operations.js';
import PreparednessIcon from './PreparednessIcon.jsx';
import { SceneBagGraphic, SceneHouseGraphic, SceneShelterGraphic } from './HomeIllustrations.jsx';
import { placeSummary } from './householdPlan.js';
import { useMemo, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Check, ChevronDown, ChevronRight, ClipboardList, MapPin, Phone, ShieldAlert, X } from 'lucide-react';
import { MAX_STOCKPILE_TARGET_DAYS, normalizeStockpileTargetDays, portableToiletItemKind } from './domain.js';
import { defensePower, essentialPreparednessGates } from './preparedness.js';
import { formatDays } from './formatStockpile.js';
import { StockpileCalculationDialog } from './Inventory.jsx';
import { useDialogClose } from './useDialogClose.js';

const essentialGateTaskTargets = { home: 'furniture', risk: 'hazard-map', medicine: 'medicine', food: 'food-fit', light: 'light-fire' };

export function Dashboard({ state, summary, setState, setPage, onRegister, powerEntryRef, today }) {
  const [targetOpen, setTargetOpen] = useState(false);
  const [shortageOpen, setShortageOpen] = useState(false);
  const [shelterOpen, setShelterOpen] = useState(false);
  const defense = useMemo(() => defensePower(state, summary), [state, summary]);
  const essentialGates = useMemo(() => essentialPreparednessGates(state, summary), [state, summary]);
  const nextEssentialGate = essentialGates.gates.find((gate) => !gate.complete) || essentialGates.gates[0];
  const setTargetDays = (targetDays) => setState((old) => { const { requestedHorizonDays, ...preparedness } = old.preparedness || {}; return { ...old, preparedness: { ...preparedness, targetDays: normalizeStockpileTargetDays(targetDays, 7) } }; });
  const stockpileDays = Number.isFinite(summary.householdStockpileDays) ? summary.householdStockpileDays : summary.survivalDays;
  const targetGap = Math.max(0, defense.targetDays - stockpileDays);
  const targetStatus = targetGap ? `目標まであと${formatDays(targetGap)}日分` : `${defense.targetDays}日目標を達成`;
  const unmeasuredStock = [summary.waterItemsMissingVolume ? '内容量未登録の水' : '', summary.foodItemsMissingWeight ? '重量未登録の食料' : ''].filter(Boolean);
  const foodGate = essentialGates.gates.find((gate) => gate.key === 'food');
  const hasExcludedCoreStock = summary.rows.some((item) => (item.needsVerification || item.isExpired) && (
    item.category === 'food'
    || (item.category === 'water' && item.waterPurpose !== 'utility')
    || Boolean(portableToiletItemKind(item))
  ));
  const calculationCaveats = [
    hasExcludedCoreStock ? '主要備蓄の期限切れ・確認待ちは日数から除外' : '',
    unmeasuredStock.length ? `${unmeasuredStock.join('・')}は日数に含みません` : '',
    foodGate?.statusLabel === '構成を実物確認' ? '食料の構成・家族適合は未確認です' : '',
  ].filter(Boolean);
  const calculationCaveat = calculationCaveats.join('。');
  const stockpileDescription = `生活継続の目安 ${formatDays(stockpileDays)}日分。${targetStatus}。水・食料・携帯トイレのうち最短${calculationCaveat ? `。${calculationCaveat}` : ''}`;
  const shelterName = placeSummary(state.contact).brief;
  const resources = [
    { key: 'water', label: '水', category: 'water', days: summary.waterDays },
    { key: 'food', label: '食料', category: 'food', days: summary.foodDays },
    { key: 'toilet', label: '携帯トイレ', category: 'hygiene', days: summary.toiletDays },
  ];
  const shortestResource = resources.reduce((shortest, resource) => resource.days < shortest.days ? resource : shortest);
  const reviewItem = summary.rows.find((item) => Number(item.quantity) > 0 && (item.needsVerification
    || (item.category === 'water' && item.waterPurpose !== 'utility' && !item.volumeMl)
    || (item.category === 'food' && !item.foodWeightG)));
  const nextAction = !state.inventory.length
    ? { title: '手元の備蓄を登録', detail: '数量と期限を、実物で確認', label: '備蓄を登録', icon: 'register', run: onRegister }
    : reviewItem
      ? { title: '登録内容を確認', detail: `${reviewItem.name}の数量・期限・内容量`, label: '確認する', icon: 'review', run: () => setPage('inventory-category', { target: reviewItem.category }) }
      : targetGap > 0
        ? { title: `${shortestResource.label}を補充`, detail: `目標まであと${formatDays(defense.targetDays - shortestResource.days)}日分`, label: '不足分を見る', icon: shortestResource.key, run: () => setShortageOpen(true) }
        : !essentialGates.complete
          ? { title: nextEssentialGate.label, detail: nextEssentialGate.detail, label: '確認する', icon: nextEssentialGate.key, run: () => setPage(nextEssentialGate.page, { target: nextEssentialGate.page === 'roadmap' ? essentialGateTaskTargets[nextEssentialGate.key] : null }) }
          : { title: '備えを見直す', detail: '季節や家族の変化に合わせて確認', label: '計画を見る', icon: 'roadmap', run: () => setPage('roadmap') };
  const expiredCount = summary.rows.filter((item) => item.isExpired && Number(item.quantity) > 0).length;
  const expiringCount = summary.rows.filter((item) => item.isExpiring && !item.isExpired && Number(item.quantity) > 0).length;
  return <section className="home-dashboard home-overview wrap" aria-label="防災ホーム">
    <header className="home-heading">
      <h1>わが家の備え</h1>
      <div className="home-heading-actions">
        <div className="household-summary" aria-label={`家族${state.household}人`}><PreparednessIcon name="family" /><span>家族 <b>{state.household}</b>人</span></div>
        <button type="button" className="home-target-summary" aria-label={`備蓄日数の目標 ${defense.targetDays}日。変更する`} onClick={() => setTargetOpen(true)}><PreparednessIcon name="target" /><span>目標 <b>{defense.targetDays}</b>日</span></button>
      </div>
    </header>
    {Number(state.preparedness?.requestedHorizonDays) > MAX_STOCKPILE_TARGET_DAYS && <aside className="target-migration-note"><CalendarDays /><span><b>以前の{state.preparedness.requestedHorizonDays}日目標を、量の上限30日へ移行しました</b><small>電源や家族別の必需品は「備蓄スキルツリー」で確認できます。目標を確認するとこの案内は閉じます。</small></span><button type="button" onClick={() => setTargetOpen(true)}>目標を確認</button></aside>}

    <div className="ops quick-emergency"><button onClick={()=>setPage('crisis')}>緊急モード</button><button onClick={()=>setPage('practice')}>停電・断水時の食料　{formatDays(availableDays(summary,state.household,{powerOff:true,waterOff:true,profiles:state.ops?.profiles}))}日分</button></div>
    <section className="home-overview-grid"  aria-label="自宅から避難先までの備え">
      <article className="home-stock-card" aria-labelledby="home-stock-title">
        <h2 id="home-stock-title">自宅の備蓄</h2>
        <span className="visually-hidden" id="home-stockpile-description">{stockpileDescription}</span>
        <button type="button" className="home-stock-open" aria-label="自宅の備蓄情報を開く" aria-describedby="home-stockpile-description" onClick={() => setPage('inventory')}>
          <span className="home-stock-hero"><span><strong>{formatDays(stockpileDays)}<small>日分</small></strong><span>水・食料・携帯トイレのうち最短</span></span><SceneHouseGraphic /></span>
          {targetGap === 0 && <span className="home-stock-achieved">{targetStatus}</span>}
          {calculationCaveat && <span className="home-stock-caveat">{calculationCaveat}</span>}
          <span className="home-stock-link">備蓄を確認 <ArrowRight /></span>
        </button>
        <div className="home-resource-list" aria-label="備蓄日数の内訳">
          {resources.map(({ key, label, category, days }) => {
            const progress = Math.min(100, Math.max(0, days / defense.targetDays * 100));
            return <button type="button" key={key} className={`home-resource-row${days < defense.targetDays && days === shortestResource.days ? ' is-shortest' : ''}`} aria-label={`${label} ${formatDays(days)}日分。${defense.targetDays}日目標。備蓄を見る`} onClick={() => setPage('inventory-category', { target: category })}>
              <PreparednessIcon name={key} /><b>{label}</b><span>{formatDays(days)}<small>日</small></span><span className="home-resource-track" aria-hidden="true"><i style={{ width: `${progress}%` }} /></span><ChevronRight />
            </button>;
          })}
        </div>
        <p className="home-stock-basis">登録済みの有効な備蓄から算出 · 食料は重量換算</p>
      </article>

      <section className="home-next-card" aria-labelledby="home-next-title">
        <h2 id="home-next-title">次にすること</h2>
        <div className="home-next-action"><span className="home-action-icon"><PreparednessIcon name={nextAction.icon} /></span><div><h3>{nextAction.title}</h3><p>{nextAction.detail}</p></div><button type="button" className="home-action-button" onClick={nextAction.run}>{nextAction.label}<ArrowRight /></button></div>
        <button type="button" className="home-expiry-link" onClick={() => setPage('rolling', { target: summary.rotationQueue.find((entry) => !expiredCount || entry.status === 'expired')?.nextLot.id })}>
          <PreparednessIcon name="expiry" /><span><b>{expiredCount ? '期限切れの備蓄' : '期限が近い備蓄'}</b><small>{expiredCount ? '実物と登録内容を確認' : expiringCount ? '使う順番を確認' : '消費計画を見る'}</small></span><em>{expiredCount || expiringCount}品</em><ChevronRight />
        </button>
      </section>

      <section className="home-evacuation-card" aria-labelledby="home-evacuation-title">
        <h2 id="home-evacuation-title">持ち出す・避難する</h2>
        <div className="home-evacuation-links">
          <button type="button" aria-label="避難バッグの中身と持ち出し準備を確認" onClick={() => setPage('bags')}><SceneBagGraphic /><span><b>避難バッグ</b><small>中身と持ち出し準備を確認</small></span><strong>バッグを見る <ArrowRight /></strong></button>
          <button type="button" aria-label={shelterName ? `避難先の情報を開く。登録先 ${shelterName}` : '避難先の情報を開く。未登録'} onClick={() => setShelterOpen(true)}><SceneShelterGraphic /><span><b>避難先</b><small className={shelterName ? '' : 'is-unregistered'}>{shelterName || '未登録'}</small></span><strong>{shelterName ? '登録情報を見る' : '候補を登録'} <ArrowRight /></strong></button>
        </div>
      </section>
    </section>

    <details className={`priority-goals ${essentialGates.complete ? 'complete' : ''}`}>
      <summary><span className="priority-summary-copy"><PreparednessIcon name="planning" /><b id="priority-goals-title">命と衛生の必須確認</b><small>{essentialGates.complete ? '必須条件は確認済み。定期的に見直せます' : `次は「${nextEssentialGate.label}」を確認`}</small></span><span className="priority-goals-count">{essentialGates.completeCount}<small> / {essentialGates.gates.length}</small></span><span className="disclosure-label">すべて見る<ChevronDown /></span></summary>
      <div className="priority-goal-grid" role="region" aria-labelledby="priority-goals-title">{essentialGates.gates.map((gate) =>
        <button type="button" className={gate.complete ? 'complete' : ''} key={gate.key} aria-label={`${gate.label}を確認する`} onClick={() => setPage(gate.page, { target: gate.page === 'roadmap' ? essentialGateTaskTargets[gate.key] : null })}><span className={`priority-goal-icon ${gate.key}`}><PreparednessIcon name={gate.key} /></span><span><small>{gate.label}</small><b>{gate.detail}</b><em>{gate.statusLabel}</em></span><strong>{gate.complete ? <Check /> : <ArrowRight />}{gate.complete ? '確認済み' : '確認する'}</strong></button>
      )}</div>
      <p>{essentialGates.complete ? '必須条件を確認済みです。季節・家族構成・期限の変化に合わせて再点検してください。' : '未確認の項目を選ぶと、確認方法が表示されます。'}</p>
    </details>

    <button className="pl-jump" onClick={() => setPage('missions')}><PreparednessIcon name="planning" />ミッションを選ぶ<ChevronRight/></button>
    <nav className="home-secondary-links" aria-label="ホームのクイック操作">
      <button type="button" ref={powerEntryRef} aria-label="停電時の電力を設計" onClick={() => setPage('power')}><span><PreparednessIcon name="power" /></span><b>電力設計</b><ChevronRight /></button>
      <button type="button" aria-label="防災力ロードマップを見る" onClick={() => setPage('roadmap')}><span><PreparednessIcon name="roadmap" /></span><b>防災力ロードマップ</b><ChevronRight /></button>
    </nav>
    <p className="home-safety-note"><ShieldAlert />危険時は備蓄より身の安全と、自治体などの公的情報を優先してください。</p>
    {shortageOpen && <StockpileCalculationDialog summary={summary} items={state.inventory} household={state.household} targetDays={defense.targetDays} today={today} onClose={() => setShortageOpen(false)} onShop={() => setPage('inventory', { target: 'shopping' })} onAction={() => { setShortageOpen(false); setPage('inventory-category', { target: shortestResource.category }); }} />}
    {targetOpen && <TargetDaysDialog value={defense.targetDays} onClose={() => setTargetOpen(false)} onSave={(value) => { setTargetDays(value); setTargetOpen(false); }} />}
    {shelterOpen && <ShelterInfoDialog contact={state.contact} onClose={() => setShelterOpen(false)} onOpenPlan={() => { setShelterOpen(false); setPage('plan'); }} />}
  </section>;
}

function ShelterInfoDialog({ contact, onClose, onOpenPlan }) {
  const dialogRef = useRef(null);
  const { rows } = placeSummary(contact);
  useDialogClose(onClose, dialogRef);
  return <div className="modal-backdrop shelter-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section ref={dialogRef} className="modal compact-modal shelter-dialog" role="dialog" aria-modal="true" aria-labelledby="shelter-dialog-title">
    <div className="modal-title"><div><h2 id="shelter-dialog-title">避難先候補の情報</h2></div><button type="button" aria-label="避難先情報を閉じる" onClick={onClose}><X /></button></div>
    {rows.length ? rows.map(({label, value}, i) =>
      <div className="shelter-dialog-readout" key={i}><MapPin /><div><small>{label}</small><strong className="place-value">{value}</strong></div></div>
    ) : <div className="shelter-dialog-readout missing">まだ登録されていません</div>}
    <p><ShieldAlert />災害の種類や開設状況によって適切な避難先は変わります。この登録だけで判断せず、自治体などの最新情報を確認してください。</p>
    {contact?.phone && <div className="shelter-contact"><Phone /><span><small>緊急連絡先</small><b>{contact.phone}</b></span></div>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>閉じる</button><button type="button" className="primary-button" onClick={onOpenPlan}><ClipboardList />緊急メモで確認・編集</button></div>
  </section></div>;
}

function TargetDaysDialog({ value, onClose, onSave }) {
  const dialogRef = useRef(null);
  const [days, setDays] = useState(Number(value) || 1);
  const [editing, setEditing] = useState(false);
  useDialogClose(onClose, dialogRef);
  const normalizeDays = (next) => normalizeStockpileTargetDays(next, value || 7);
  const adjust = (delta) => setDays((current) => normalizeDays(Number(current) + delta));
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form ref={dialogRef} className="modal compact-modal" role="dialog" aria-modal="true" aria-labelledby="target-days-title" onSubmit={(event) => { event.preventDefault(); onSave(normalizeDays(days)); }}><div className="modal-title"><div><h2 id="target-days-title">目標備蓄日数を変更</h2></div><button type="button" aria-label="閉じる" onClick={onClose}><X /></button></div><p className="stepper-help">水・食品などは最低3日、できれば1週間が目安です。目標は1〜30日で設定できます。</p><div className="target-day-stepper" aria-label="目標備蓄日数"><button data-dialog-autofocus type="button" aria-label="目標備蓄日数を1日減らす" disabled={Number(days) <= 1} onClick={() => adjust(-1)}><ChevronRight /></button>{editing ? <label className="target-day-input"><input autoFocus type="number" inputMode="numeric" min="1" max={MAX_STOCKPILE_TARGET_DAYS} value={days} onChange={(event) => setDays(event.target.value)} onBlur={() => { setDays(normalizeDays(days)); setEditing(false); }} aria-label="目標備蓄日数を直接入力" /><small>日</small></label> : <button type="button" className="target-day-value" aria-label={`目標備蓄日数 ${days}日。タップして直接入力`} onClick={() => setEditing(true)}><b>{days}</b><small>日</small></button>}<button type="button" aria-label="目標備蓄日数を1日増やす" disabled={Number(days) >= MAX_STOCKPILE_TARGET_DAYS} onClick={() => adjust(1)}><ChevronRight /></button></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="submit" className="primary-button"><Check />設定する</button></div></form></div>;
}
