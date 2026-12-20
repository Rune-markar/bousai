import { FamilyItems } from './FamilyItems.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Award, Backpack, Box, CalendarDays, Check, ChevronDown, ChevronRight, Lightbulb, RefreshCw, Route, ShieldCheck, Sparkles, Sun, Trophy, Users } from 'lucide-react';
import PracticalLoadout from './PracticalLoadout.jsx';
import BagInventoryGrid from './BagInventoryGrid.jsx';
import StockpileSkillTree from './StockpileSkillTree.jsx';
import { preparednessProgress, relatedDisasterChecks, togglePreparednessTask } from './preparedness.js';
import { addBagPurchaseItem, completeLoadout, getLoadout, loadoutStatus, updateMedicineApplicability, updateLoadout } from './loadouts.js';
import { autoPackInventory, bagSettings, updateBagSettings } from './packing.js';
import { STOCKPILE_GUIDELINE_SOURCES } from './stockpileGuideline.js';
import { buildStockpileSkillTree, claimStockpileSkill } from './stockpileSkills.js';

const evacuationBagStages = [
  { id: 'bag-primary', step: '01', label: '一時避難', title: 'まず持ち出すバッグ', timing: '危険が迫ったら、すぐに持つ', description: '自宅から最寄りの安全な避難場所まで、即座に逃げるためのバッグです。命・移動・服薬を優先し、すぐ背負える軽さに絞ります。' },
  { id: 'bag-secondary', step: '02', label: '二次避難', title: '避難生活を続けるバッグ', timing: '危険が落ち着き、安全を確認できた後', description: '安全を確認して自宅へ戻れる場合に追加で持ち出し、避難所などで数日過ごすためのバッグです。衛生・情報・生活用品を補います。' },
];

export function EvacuationBags({ state, setState, setToast, setPage, today }) {
  const [activeLoadout, setActiveLoadout] = useState(null);
  const [bagPanel, setBagPanel] = useState('suggestion');
  const primarySettings = bagSettings(state, 'bag-primary');
  const secondarySettings = bagSettings(state, 'bag-secondary');
  const primaryPacking = useMemo(() => primarySettings.autoMode
    ? autoPackInventory(state.inventory, 'bag-primary', primarySettings.capacityL, state.household, { today })
    : null, [state.inventory, state.household, primarySettings, today]);
  const secondaryPacking = useMemo(() => secondarySettings.autoMode
    ? autoPackInventory(state.inventory, 'bag-secondary', secondarySettings.capacityL, state.household, {
      reservedItems: primarySettings.autoMode === 'inventory' ? primaryPacking?.items || [] : [],
      today,
    })
    : null, [state.inventory, state.household, secondarySettings, primarySettings.autoMode, primaryPacking, today]);
  const packingById = { 'bag-primary': primaryPacking, 'bag-secondary': secondaryPacking };

  const finishLoadout = () => {
    const nextState = completeLoadout(state, activeLoadout);
    if (nextState === state) return;
    setState(nextState);
    setActiveLoadout(null);
    setToast('バッグの実物確認を完了しました');
  };

  return <section className="wrap page-section evacuation-bags-page">
    <div className="page-title bag-page-title"><div><h1>避難バッグを自動で準備</h1><p>登録済みの備蓄・家族人数・バッグ容量から、持出品の参考案を作ります。</p></div><button type="button" className="secondary-button" onClick={() => setPage('inventory')}><Box />備蓄を確認・追加</button></div>

    <button className="pl-jump" onClick={() => setPage('pack')}><Backpack/>家族別のバッグを試す<ChevronRight/></button>
    <FamilyItems state={state} setState={setState} /><p className="bag-return-warning"><AlertTriangle /><span><b>荷物を取りに危険な場所へ戻らない</b>自宅や経路の安全を確認できない場合は帰宅せず、一時避難バッグで避難を続けてください。</span></p>
    <details className="bag-purpose-guide">
      <summary><span><b id="bag-purpose-title">2つのバッグの使い分け</b><small>一時避難用は移動に必要な物、二次避難用は避難先での生活用品</small></span><span className="disclosure-label">詳しく見る<ChevronDown /></span></summary>
      <div className="bag-purpose-content" role="region" aria-labelledby="bag-purpose-title"><div className="bag-purpose-steps">
        <article className="primary-purpose"><span>01</span><div><small>一時避難（一次持ち出し）</small><h3>危険から即座に逃げる</h3><p>災害が発生した、または危険が迫ったとき、自宅から最寄りの安全な避難場所まで移動するために持ちます。</p><b>目安：自分で背負って移動できる量</b></div></article>
        <article className="secondary-purpose"><span>02</span><div><small>二次避難（二次持ち出し）</small><h3>避難先で数日を過ごす</h3><p>緊急性が落ち着き、自宅と移動経路の安全を確認できた場合に追加で持ち出し、避難所などで生活するために使います。</p><b>目安：水・食料・衛生品など数日分の生活用品</b></div></article>
      </div>
      </div>
    </details>

    <aside className="bag-auto-note" aria-label="自動選定の仕組み"><Sparkles /><div><b>バッグごとに選定方法を設定</b><span>「備蓄から自動選定」「理想構成」「自分で選ぶ」の3方式があります。方式を選ぶと持出品の候補を表示します。</span></div></aside>

    <div className="evacuation-stage-flow" aria-label="避難段階を選択">
      {evacuationBagStages.map((stage, index) => {
        const packing = packingById[stage.id];
        const settings = stage.id === 'bag-primary' ? primarySettings : secondarySettings;
        const loadout = getLoadout(stage.id);
        const plannedItems = settings.autoMode === 'inventory'
          ? packing?.items || []
          : settings.autoMode === 'ideal'
            ? loadout.items
            : settings.autoMode === 'custom'
              ? loadout.items.filter((item) => settings.customIdealIds.includes(item.id))
              : [];
        const totalUnits = settings.autoMode === 'inventory'
          ? plannedItems.reduce((sum, item) => sum + item.quantity, 0)
          : plannedItems.length;
        const modeLabel = settings.autoMode === 'inventory' ? '備蓄から選定' : settings.autoMode === 'ideal' ? '理想構成' : settings.autoMode === 'custom' ? '自分で選択' : '未設定';
        return <article className={`evacuation-stage-card ${stage.id === 'bag-primary' ? 'primary-stage' : 'secondary-stage'}`} key={stage.id}>
          <header><span className="bag-stage-number">{stage.step}</span><div><small>{stage.label}</small><h2>{stage.title}</h2><p>{stage.timing}</p></div><Backpack /></header>
          <p className="bag-stage-description">{stage.description}</p>
          {settings.autoMode ? <><div className="bag-plan-summary"><span><small>バッグ容量</small><b>{settings.capacityL}L</b></span><span><small>自動モード</small><b className="bag-mode-summary">{modeLabel}</b></span><span><small>構成品</small><b>{plannedItems.length}<em>品目</em></b></span><span><small>{settings.autoMode === 'inventory' ? '収納単位' : '選択数'}</small><b>{totalUnits}<em>点</em></b></span></div>
          {settings.autoMode === 'inventory' && packing?.items.length ? <div className="bag-preview-grid"><BagInventoryGrid compact items={packing.items} usableCapacityMl={packing.usableCapacityMl} label={`${stage.title}の容量配置プレビュー`} /><small>面積は収納容量の比較目安</small></div> : <div className="bag-preview-list">{plannedItems.length ? plannedItems.slice(0, 4).map((item) => <span key={item.id}><b>{item.name}</b><small>{settings.autoMode === 'inventory' ? `${item.quantity}${item.unit}` : '構成に含む'}</small></span>) : <p><AlertTriangle />構成に含める物がありません</p>}{plannedItems.length > 4 && <em>ほか {plannedItems.length - 4}品目</em>}</div>}</> : <div className="bag-mode-unset"><Sparkles /><span><b>自動モードは未設定です</b><small>持出品の選定方法を選んでください</small></span></div>}
          {stage.id === 'bag-secondary' && settings.autoMode === 'inventory' && primarySettings.autoMode === 'inventory' && <p className="bag-reserved-summary">一時避難バッグの {(primaryPacking?.items || []).reduce((sum, item) => sum + item.quantity, 0)}点は重複させず確保済み</p>}
          <button type="button" className="bag-open-planner" onClick={() => { setBagPanel('suggestion'); setActiveLoadout(stage.id); }}><Sparkles /><span><b>{settings.autoMode ? '自動モードを確認・変更' : '自動モードを設定'}</b><small>提案を見る・不足品を確認</small></span><ChevronRight /></button>
          <button className="secondary-button" onClick={() => { setBagPanel('checklist'); setActiveLoadout(stage.id); }}>実際に入れた物を確認</button>
        </article>;
      })}
    </div>

    <p className="bag-safety-note"><ShieldCheck />自動選定は収納計画です。実際にバッグへ入れた後、画面内の「現物確認」で一つずつ確認してください。</p>
    {activeLoadout && <PracticalLoadout initialPanel={bagPanel} onMedicineApplicability={(notNeeded) => setState((old) => updateMedicineApplicability(old, notNeeded))} taskId={activeLoadout} state={state} onChange={(packed) => setState((old) => updateLoadout(old, activeLoadout, packed))} onBagSettings={(settings) => setState((old) => updateBagSettings(old, activeLoadout, settings))} onAddPurchase={(itemId) => { setState((old) => addBagPurchaseItem(old, activeLoadout, itemId)); setToast('不足品を防災予算計画へ追加しました'); }} onComplete={finishLoadout} onClose={() => setActiveLoadout(null)} today={today} />}
  </section>;
}

const pillarLabels = {
  risk: '危険把握', home: '住環境', information: '情報', health: '健康', water: '水', food: '食料',
  sanitation: '衛生', power: '電力', evacuation: '避難', family: '家族', recovery: '復旧', skills: '訓練', community: '共助',
};

function StageIcon({ name }) {
  return name === 'backpack' ? <Backpack /> : name === 'route' ? <Route /> : name === 'calendar' ? <CalendarDays /> : name === 'solar' ? <Sun /> : name === 'community' ? <Users /> : <ShieldCheck />;
}

export function PreparednessRoadmap({ state, summary, setState, setPage, setToast, targetTaskId, today }) {
  const progress = useMemo(() => preparednessProgress(state, summary), [state, summary]);
  const [selectedStageId, setSelectedStageId] = useState(() => progress.currentStage.id);
  const [activeLoadout, setActiveLoadout] = useState(null);
  const nextMissionHeadingRef = useRef(null);
  const targetMissionRef = useRef(null);
  const previousFocusedTaskRef = useRef(progress.nextTask?.id);
  const selectedStage = progress.stages.find((stage) => stage.id === selectedStageId) || progress.currentStage;
  const targetedStage = progress.stages.find((stage) => stage.tasks.some((task) => task.id === targetTaskId));
  const targetedTask = targetedStage?.tasks.find((task) => task.id === targetTaskId);
  const focusedTask = targetedTask || progress.nextTask;
  const focusedStage = targetedStage || progress.currentStage;
  const weakestLabel = progress.weakest ? pillarLabels[progress.weakest.pillar] : '総合';
  const completedStages = progress.stages.filter((stage) => stage.gateClear).length;
  useEffect(() => {
    const previousTask = previousFocusedTaskRef.current;
    previousFocusedTaskRef.current = progress.nextTask?.id;
    if (previousTask && previousTask !== progress.nextTask?.id) nextMissionHeadingRef.current?.focus();
  }, [progress.nextTask?.id]);
  useEffect(() => {
    if (!targetedTask) return undefined;
    const frame = window.requestAnimationFrame(() => targetMissionRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [targetedTask?.id]);

  const toggle = (task) => {
    if (getLoadout(task.id)) {
      const taskStage = progress.stages.find((stage) => stage.tasks.some((entry) => entry.id === task.id));
      setActiveLoadout(task.id);
      return;
    }
    if (task.auto) {
      setPage(task.id === 'family-route' ? 'plan' : 'inventory');
      setToast(task.id === 'family-route' ? '緊急メモを整えると自動達成します' : '備蓄を目標まで登録すると自動達成します');
      return;
    }
    const taskStage = progress.stages.find((stage) => stage.tasks.some((entry) => entry.id === task.id));
    const wasDone = progress.completed.has(task.id);
    const beforeGate = taskStage.gateClear;
    const nextState = togglePreparednessTask(state, task.id, summary);
    const after = preparednessProgress(nextState, summary);
    const afterStage = after.stages.find((stage) => stage.id === taskStage.id);
    setState(nextState);
    if (!beforeGate && afterStage?.gateClear) {
      setToast(`${taskStage.title} クリア！`);
    } else {
      setToast(wasDone ? '達成を取り消しました' : `+${task.xp} XP　備えが一つ増えました`);
    }
  };

  const finishLoadout = () => {
    const task = progress.stages.flatMap((stage) => stage.tasks).find((entry) => entry.id === activeLoadout);
    const taskStage = progress.stages.find((stage) => stage.tasks.some((entry) => entry.id === activeLoadout));
    if (!task || !taskStage) return;
    const beforeGate = taskStage.gateClear;
    const nextState = completeLoadout(state, activeLoadout);
    const afterStage = preparednessProgress(nextState, summary).stages.find((stage) => stage.id === taskStage.id);
    if (nextState === state) return;
    setState(nextState);
    setActiveLoadout(null);
    setToast(!beforeGate && afterStage?.gateClear ? `${taskStage.title} クリア！` : `装備確認完了　+${task.xp} XP`);
  };

  const missionCard = (task, compact = false, targeted = false) => {
    const done = progress.completed.has(task.id);
    const automatic = progress.automatic.has(task.id);
    const evidence = relatedDisasterChecks(state, task.id);
    const loadout = getLoadout(task.id);
    const kitStatus = loadoutStatus(state, task.id);
    return <article className={`mission ${compact ? 'mission-focus' : ''} ${done ? 'done' : ''}`} key={task.id}>
      <button className="mission-check" type="button" aria-label={loadout ? `${task.title}の装備ケースを開く` : task.auto ? `${task.title}の連動データを確認` : `${task.title}を${done ? '未達成に戻す' : '達成にする'}`} onClick={() => toggle(task)}>{done ? <Check /> : task.auto ? <RefreshCw /> : loadout ? <Backpack /> : null}</button>
      <div className="mission-copy"><div><span className="mission-pillar">{pillarLabels[task.pillar]}</span>{task.gate && <span className="mission-gate">段階達成の条件</span>}{automatic && <span className="mission-auto">自動達成</span>}{loadout && <span className="mission-loadout-tag">装備ケース</span>}</div><h3 ref={targeted ? targetMissionRef : undefined} tabIndex={targeted ? -1 : undefined}>{task.title}</h3><p>{task.detail}{evidence.done > 0 && `（関連する災害別点検 ${evidence.done}/${evidence.total}件確認済み）`}</p><small><Lightbulb /> 次の行動：{task.action}</small>{task.id === 'hazard-map' && !done && <a className="mission-action-link" href="https://disaportal.gsi.go.jp/" target="_blank" rel="noreferrer">国のハザードマップを開く<ArrowRight /></a>}{loadout && <button className="mission-loadout" type="button" onClick={() => toggle(task)}><span className="mission-loadout-items">{loadout.items.slice(0, 5).map((item) => <i key={item.id} className={kitStatus.packed.has(item.id) ? 'packed' : ''}>{item.symbol}</i>)}</span><b>{loadout.label}</b><em>{kitStatus.done} / {kitStatus.total} 必須品</em><ChevronRight /></button>}</div>
      <span className="mission-xp">+{task.xp} XP</span>
    </article>;
  };

  return <section className="wrap page-section roadmap-page">
    <div className="page-title roadmap-title"><div><h1>防災力ロードマップ</h1></div><span className="roadmap-level"><Award />レベル {progress.level}</span></div>

    <button className="pl-jump" onClick={() => setPage('skills')}><Route/>分野別の防災スキルツリー<ChevronRight/></button>
    <section className="roadmap-command" aria-label="現在の防災力">
      <div className="xp-orbit"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="51" /><circle className="xp-progress" cx="60" cy="60" r="51" style={{ strokeDasharray: 320.44, strokeDashoffset: 320.44 * (1 - progress.xp / progress.maxXp) }} /></svg><div><b>{progress.xp}</b><small>/ {progress.maxXp} XP</small></div></div>
      <div className="command-copy"><h2>第{focusedStage.number}段階　{focusedStage.title}</h2><p>{focusedStage.subtitle}</p></div>
      <div className="command-stats"><div><span>総合達成</span><b>{progress.totalDone}<small> / {progress.totalTasks}</small></b></div><div><span>クリア段階</span><b>{completedStages}<small> / 6</small></b></div><div><span>要補強領域</span><b>{weakestLabel}</b></div></div>
    </section>

    <section className="next-mission" aria-labelledby="next-mission-title">
      <div className="next-mission-heading"><div><h2 id="next-mission-title" ref={nextMissionHeadingRef} tabIndex="-1">次に確認する項目</h2></div><span>{focusedStage.done} / {focusedStage.total}</span></div>
      {focusedTask ? missionCard(focusedTask, true, Boolean(targetedTask)) : <div className="journey-complete"><Trophy /><div><b>全項目を確認しました</b><span>季節ごとに備蓄を点検し、訓練を行ってください。</span></div></div>}
      {focusedStage.tasks.filter((task) => task.id !== focusedTask?.id).length > 0 && <details className="stage-more"><summary>この段階の全項目を見る <span>{focusedStage.total}項目</span></summary><div className="mission-list">{focusedStage.tasks.filter((task) => task.id !== focusedTask?.id).map((task) => missionCard(task))}</div></details>}
    </section>

    <details className="roadmap-overview">
      <summary className="roadmap-overview-head"><span><Route /><b id="roadmap-overview-title">6段階の防災マップ</b><small>段階ごとの未確認項目を表示</small></span><em>{completedStages} / 6 段階達成</em><span className="disclosure-label">全体を見る<ChevronDown /></span></summary>
      <div className="roadmap-overview-body">
        <div className="stage-flow" role="list" aria-label="防災力の段階">
          {progress.stages.map((stage, index) => <div className="stage-flow-unit" role="listitem" key={stage.id}>
            <button type="button" className={`stage-node ${selectedStage.id === stage.id ? 'selected' : ''} ${stage.gateClear ? 'cleared' : ''}`} onClick={() => setSelectedStageId(stage.id)} aria-pressed={selectedStage.id === stage.id} aria-current={selectedStage.id === stage.id ? 'step' : undefined}>
              <span className="stage-number">{stage.gateClear ? <Check /> : stage.number}</span>
              <span className="stage-node-icon"><StageIcon name={stage.icon} /></span>
              <span className="stage-node-copy"><small>第{stage.number}段階</small><b>{stage.title}</b><span>{stage.subtitle}</span></span>
              <span className="stage-node-score">{stage.done}/{stage.total}</span>
            </button>
            {index < progress.stages.length - 1 && <span className={`flow-connector ${stage.gateClear ? 'active' : ''}`} aria-hidden="true"><ChevronRight /></span>}
          </div>)}
        </div>
        <section className="stage-detail">
          <div className="stage-detail-head"><div><span className="stage-detail-number">第{selectedStage.number}段階</span><h2>{selectedStage.title}</h2><p>{selectedStage.subtitle}</p></div><div className="stage-percent"><b>{selectedStage.percent}%</b><span>{selectedStage.gateClear ? '段階達成' : 'いつでも実行可能'}</span></div></div>
          <div className="mission-list">{selectedStage.tasks.map((task) => missionCard(task))}</div>
        </section>
        <section className="achievement-section"><div className="section-heading compact"><div><h2>獲得した防災章</h2></div><Trophy /></div><div className="achievement-row">{progress.stages.map((stage) => <div className={`achievement ${stage.gateClear ? 'earned' : ''}`} key={stage.id}><span><StageIcon name={stage.icon} /></span><b>{stage.title}</b><small>{stage.gateClear ? '獲得済み' : '未獲得'}</small></div>)}</div></section>
      </div>
    </details>
    {activeLoadout && <PracticalLoadout onMedicineApplicability={(notNeeded) => setState((old) => updateMedicineApplicability(old, notNeeded))} taskId={activeLoadout} state={state} onChange={(packed) => setState((old) => updateLoadout(old, activeLoadout, packed))} onBagSettings={(settings) => setState((old) => updateBagSettings(old, activeLoadout, settings))} onComplete={finishLoadout} onClose={() => setActiveLoadout(null)} today={today} />}
  </section>;
}

const stockpileSkillDetails = {
  'safety-foundation': '備蓄日数とは別に、住まい・避難先・連絡・常用薬を確認します。未確認項目はホームの必須確認に残り、スキルの開放を待つ必要はありません。',
  'diversity-power': '医療機器など止められない用途を最優先にし、必要な家庭だけ蓄電池・太陽光・発電機などを組み合わせます。登録だけで容量や安全運用は保証されません。燃料式発電機は屋内・車内・テント内では絶対に使わず、屋外でも出入口や窓から離れた風通しのよい場所で、排気方向と取扱説明書を確認します。',
  'diversity-food': '菓子や調味料など、普段食べている物の期限を確認して登録します。',
  'diversity-calm': '本やトランプなど、電気を使わない娯楽用品を登録できます。',
  'diversity-personal': '常用薬、乳幼児用品、アレルギー対応品、ペット用品など、代替しにくい物は備蓄日数より先に確認します。登録後も必要量・期限・使い方を別に点検します。',
};

const stockpileSkillSource = (node) => {
  if (node.id === 'home-3' || node.id === 'home-7') return STOCKPILE_GUIDELINE_SOURCES.cabinet;
  if (node.id === 'diversity-power') return STOCKPILE_GUIDELINE_SOURCES.generator;
  if (node.id === 'diversity-food' || node.category === 'food') return STOCKPILE_GUIDELINE_SOURCES.food;
  return null;
};

const formatSkillProgress = (node, model) => {
  const currentValue = Number(node.progress?.current) || 0;
  const current = Number.isInteger(currentValue) ? currentValue : Math.round(currentValue * 10) / 10;
  const target = Number(node.progress?.target) || 0;
  if (node.kind === 'safety') {
    const missing = model.safety.gates.filter((gate) => !gate.complete).map((gate) => gate.label);
    return missing.length
      ? `ホームの必須確認で ${current} / ${target}項目を確認。未確認：${missing.join('、')}`
      : `ホームの必須確認で ${target}項目を確認済み。実物と最新情報を定期的に見直す`;
  }
  if (node.kind === 'diversity') {
    const stage = node.id === 'diversity-personal'
      ? '備蓄日数に関係なく'
      : node.id === 'diversity-food'
        ? '食料が重量換算で3日分以上ある場合'
        : node.id === 'diversity-power'
          ? '水・食料・携帯トイレが各3日分以上ある場合'
          : '水・食料・携帯トイレが各7日分以上ある場合';
    return `${stage}、期限切れ・登録内容の確認待ちを除いた対象品を登録する（現在 ${current} / ${target}登録）`;
  }
  const basis = target === 1
    ? '1日分はこのアプリの初期目標'
    : target === 3
      ? '3日は公的な最低目安'
      : target === 7
        ? '7日は公的な推奨目安'
        : target === 30
          ? '30日はこのアプリの設定上限で、国の一律基準ではありません'
          : '';
  const foodCaveat = node.category === 'food' || node.kind === 'milestone'
    ? '。食料は登録重量による参考換算で、栄養・アレルギー・調理可否は別に確認'
    : '';
  return `期限切れ・登録内容の確認待ちを除いたデータで ${current}日分 / 条件 ${target}日分${basis ? `。${basis}` : ''}${foodCaveat}`;
};

export function StockpileSkillsPage({ state, summary, setState, setToast, onClose, today }) {
  const model = useMemo(() => buildStockpileSkillTree(state, { today, summary }), [state, today, summary]);
  const nodes = useMemo(() => model.nodes.map((node) => ({
    ...node,
    parents: node.parentIds,
    detail: stockpileSkillDetails[node.id] || node.description,
    condition: formatSkillProgress(node, model),
    source: stockpileSkillSource(node),
  })), [model]);

  const handleClaim = (nodeId) => {
    const next = claimStockpileSkill(state, nodeId, { today });
    if (next === state) {
      setToast('条件が変わったため、現在の備蓄をもう一度確認してください');
      return;
    }
    setState(next);
    setToast('登録データ上の達成を確認しました');
  };

  return <StockpileSkillTree
    nodes={nodes}
    household={state.household}
    onClaim={handleClaim}
    onClose={onClose}
    description="水・食料・携帯トイレの備蓄日数と、家族別の必需品を確認します。"
  />;
}
