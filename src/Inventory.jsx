import { MonthlyPlan } from './Practice.jsx';
import {cancelUse} from './stockOperations.js';
import {LotExtras} from './StockActions.jsx';
import { InventoryDesk } from './InventoryDesk.jsx';
import { findInventoryLots } from './inventorySearch.js';
import { expiryLabels, normalizeExpiryKind } from './householdPlan.js';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Bell, CalendarDays, Check, ChevronRight, CircleHelp, ClipboardList, Droplets, Flame, Heart, Download, History, Minus, PackagePlus, Pencil, Plus, QrCode, RefreshCw, Route, Search, ShoppingBasket, Sparkles, Trash2, Upload, Users, X, Zap } from 'lucide-react';
import { applyAnnualBudget, CATEGORY_META, consumeByRotation, FOOD_GRAMS_PER_PERSON_DAY, localDateKey, redistributeProductTargets, stockpileBudgetProjection, stockpileUnitNeeds, transactionInsights, WATER_ML_PER_PERSON_DAY } from './domain.js';
import BarcodeScanner from './BarcodeScanner.jsx';
import { createTransaction, parseStateData, storeRecoveryBackup } from './state.js';
import { defensePower } from './preparedness.js';
import { getLoadout, updateBagPurchaseItem } from './loadouts.js';
import { buildStockpileSkillTree } from './stockpileSkills.js';
import { APP_ENVIRONMENT } from './appEnvironment.js';
import { lotLabel, inventoryReviewMessage, canResolveInventoryReview } from './inventoryReview.js';
import { formatDays, formatFoodWeight, formatWaterVolume } from './formatStockpile.js';
import { PreparednessBenchmarkDialog } from './PreparednessBenchmarkDialog.jsx';
import { useDialogClose } from './useDialogClose.js';

const emptyForm = { name: '', category: 'food', waterPurpose: '', tier: 1, unit: '個', quantity: 1, target: 3, price: 0, expiry: '', expiryKind: 'unknown', expiryMode: 'unknown', note: '', barcode: '', brand: '', packageSize: '', volumeMl: 0, foodWeightG: 0, foodPreparation: 'unknown', toiletUsesPerUnit: 1, packingVolumeMl: 0, imageUrl: '', source: '', sourceUrl: '', rotationEnabled: true, rotationLeadDays: 30, replenishmentPriority: 'high', replenishBy: '', purchaseFrom: '' };

const stockpileEvidence = {
  water: { label: '政府広報（飲料1L・調理2L）', url: 'https://www.gov-online.go.jp/video/cao/dl/public_html/gov/pdf/katsuji/tenjidaikatsuji202103.pdf' },
  food: { label: '政府広報（1日3食）', url: 'https://www.gov-online.go.jp/tokusyu/bousai/preparation.html' },
  hygiene: { label: '経済産業省（35回分／週）', url: 'https://www.meti.go.jp/policy/mono_info_service/mono/jyutaku/toirebichiku.html' },
  heat: { label: '政府広報（約6本／週）', url: 'https://www.gov-online.go.jp/article/202103/entry-10236.html' },
  light: { label: '内閣府掲載資料（1人1個）', url: 'https://www.bousai.go.jp/kyoiku/chikubousai/chikubo/chikubo/pdf/11_002.pdf' },
};

const itemCategoryGuidance = {
  water: { title: '水の備蓄基準', primary: '1人1日 合計3L（飲料1L＋調理2L）', detail: '湯せん、食品・食器の洗浄、トイレなどの生活用水は3Lに含まれないため、別に確保します。', evidence: stockpileEvidence.water },
  food: { title: '食料の備蓄基準', primary: '1人1日 3食', detail: '最低3日分、できれば1週間分を目標にします。重量は食品で異なるため、450gは公的必要量ではなくアプリの日数比較用換算です。', evidence: stockpileEvidence.food },
  hygiene: { title: '衛生用品の備蓄基準', primary: '携帯トイレ：1人1週間 35回分', detail: '1日5回として計算します。密閉袋、トイレットペーパー、ウェットティッシュも一緒に備えます。', evidence: stockpileEvidence.hygiene },
  heat: { title: '熱源の備蓄基準', primary: 'カセットボンベ：1人1週間 約6本', detail: '政府広報の家庭備蓄例です。実際の燃焼時間は火力、気温、器具、調理内容で変わるため、調理回数へは換算しません。', evidence: stockpileEvidence.heat },
  light: { title: '灯り・電源の確認基準', primary: '懐中電灯：できれば1人1個', detail: '使用機器に合う予備電池と、情報収集用のラジオ・モバイルバッテリーも確認します。', evidence: stockpileEvidence.light },
  comfort: { title: '快適用品の考え方', primary: '普段使う量＋家族分', detail: '乳幼児、高齢者、女性、持病、季節など、家族固有の必要量を優先して入力します。' },
};

function StockpileDaysPanel({ summary, items = [], household, targetDays = 3, onAction, actionLabel, today }) {
  const missingCount = summary.foodItemsMissingWeight + summary.waterItemsMissingVolume;
  const unitNeeds = useMemo(() => stockpileUnitNeeds(items, household, targetDays, today), [items, household, targetDays, today]);
  const needByKey = Object.fromEntries(unitNeeds.map((item) => [item.key, item]));
  const foodTargetGrams = household * FOOD_GRAMS_PER_PERSON_DAY * targetDays;
  const waterTargetMl = household * WATER_ML_PER_PERSON_DAY * targetDays;
  const foodPercent = Math.min(100, summary.foodGrams / foodTargetGrams * 100) || 0;
  const waterPercent = Math.min(100, summary.waterMl / waterTargetMl * 100) || 0;
  const coreDays = summary.householdStockpileDays ?? summary.survivalDays;
  const milestones = [...new Set([Math.ceil(targetDays / 3), Math.ceil(targetDays * 2 / 3), targetDays])];
  return <article className="card stockpile-runway">
    <header><div><span className="kicker">STOCKPILE REFERENCE</span><h2>主要備蓄は何日分ある？</h2><p>水は公的目安の1人1日3L。食料は重量による参考換算で、栄養・個別必要量を保証しません。</p></div><span className="runway-household"><Users />{household}人分</span></header>
    <div className="runway-layout">
      <div className="runway-answer"><small>水・食料・携帯トイレのうち最短</small><strong>{formatDays(coreDays)}<em>日</em></strong><span>{targetDays}日目標まで あと{formatDays(Math.max(0, targetDays - coreDays))}日分</span></div>
      <div className="runway-days" aria-label={`${targetDays}日目標のうち${formatDays(coreDays)}日分`}>
        {milestones.map((day) => <div className="runway-day" style={{ '--fill': `${Math.min(100, coreDays / day * 100)}%` }} key={day}><b>{day}日</b><span>{coreDays >= day ? '確保' : coreDays > 0 ? '一部' : '未確保'}</span></div>)}
      </div>
      <div className="runway-resources">
        <section><div><span className="resource-icon food"><ShoppingBasket /></span><p><small>食料 合計 {formatFoodWeight(summary.foodGrams)}</small><b>{formatDays(summary.foodDays)}日分</b></p><em className={needByKey.food.shortage ? 'resource-shortage' : 'resource-ready'}>{needByKey.food.shortage ? `あと${needByKey.food.shortage}食` : '目標量を確保'}</em></div><div className="resource-meter"><i style={{ width: `${foodPercent}%` }} /></div><small>目標 {formatFoodWeight(foodTargetGrams)}・1食150gの簡易換算</small></section>
        <section><div><span className="resource-icon water"><Droplets /></span><p><small>飲料・調理用 {formatWaterVolume(summary.waterMl)}</small><b>{formatDays(summary.waterDays)}日分</b></p><em className={needByKey.water.shortage ? 'resource-shortage' : 'resource-ready'}>{needByKey.water.shortage ? `2Lボトル あと${needByKey.water.shortage}本` : '目標量を確保'}</em></div><div className="resource-meter water"><i style={{ width: `${waterPercent}%` }} /></div><small>目標 {formatWaterVolume(waterTargetMl)}・{household}人 × 1日3L{summary.utilityWaterMl > 0 ? `・生活用水 ${formatWaterVolume(summary.utilityWaterMl)}は別枠` : '・生活用水は別枠'}</small></section>
      </div>
    </div>
    <div className="runway-supporting-needs" aria-label="生活を支える備蓄">
      {unitNeeds.filter((item) => ['toilet', 'gas', 'stove'].includes(item.key)).map((item) => <div key={item.key}><span className={`resource-icon ${item.key}`}><CategoryIcon category={item.key === 'toilet' ? 'hygiene' : 'heat'} /></span><p><small>{item.label}</small><b>{item.current}</b></p><em className={item.shortage ? 'resource-shortage' : 'resource-ready'}>{item.shortage ? `あと${item.shortage}${item.unit}` : '目標量を確保'}</em></div>)}
    </div>
    {missingCount > 0 && <button type="button" className="amount-warning" onClick={onAction}><AlertTriangle /><span><b>内容量が未登録の備蓄が{missingCount}件あります</b><small>未登録分は日数に加算していません。</small></span><span>{actionLabel}<ChevronRight /></span></button>}
  </article>;
}

export function Inventory({ openShopping, openData = false, query, setQuery, categoryKey = null, state, summary, transactions, setModal, updateInventory, setState, setToast, setPage, skillEntryRef, today, onStateReplaced, latestStateRef }) {
  const [consumeItem, setConsumeItem] = useState(null);
  const [calculationOpen, setCalculationOpen] = useState(false);
  const [deskTab, selectTab] = useState(openShopping ? '買い物' : '在庫');
  useEffect(() => {
    if (openShopping) selectTab('買い物');
  }, [openShopping]);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const [meaningCategory, setMeaningCategory] = useState(null);
  const [importArmed, setImportArmed] = useState(false);
  const importSnapshotRef = useRef('');
  const importRef = useRef(null);
  useEffect(() => {if(openData) {const panel=importRef.current?.closest('details');if(panel){panel.open=true;panel.querySelector('summary')?.focus();}}}, [openData]);
  const isCategoryPage = Object.hasOwn(CATEGORY_META, categoryKey);
  const targetDays = state.preparedness?.targetDays || 7;
  const annualBudget = state.preparedness?.annualBudget || 0;
  const budgetProjection = useMemo(() => {
    if (isCategoryPage) return null;
    return stockpileBudgetProjection(state.inventory, state.household, targetDays, annualBudget, today);
  }, [isCategoryPage, state.inventory, state.household, targetDays, annualBudget, today]);
  const budgetDuration = !budgetProjection?.costComplete
    ? '単価の確認待ち'
    : budgetProjection.months === null
      ? '予算を設定して算出'
      : budgetProjection.months === 0
        ? '目標日数を達成済み'
        : budgetProjection.months < 12
          ? `約${budgetProjection.months}か月で到達`
          : `約${(budgetProjection.months / 12).toFixed(1)}年で到達`;
  const bagPurchaseCount = state.preparedness?.bagPurchasePlan?.length || 0;
  const nextRotation = summary.rotationQueue[0];
  const stockpileSkills = useMemo(() => isCategoryPage ? null : buildStockpileSkillTree(state, { today, summary }), [isCategoryPage, state, today, summary]);
  useEffect(() => {
    if (importArmed && importSnapshotRef.current !== JSON.stringify(state)) {
      importSnapshotRef.current = '';
      setImportArmed(false);
    }
  }, [state, importArmed]);
  const countVisibleSkillCards = (status) => new Set((stockpileSkills?.nodes || [])
    .filter((node) => node.status === status && node.tier !== '1-day')
    .map((node) => node.kind === 'resource' ? `resource-${node.category}` : node.id)).size;
  const skillClaimableCount = countVisibleSkillCards('claimable');
  const skillReviewCount = countVisibleSkillCards('review');
  const currentConsumeItem = consumeItem ? summary.rows.find((entry) => entry.id === consumeItem.id) || null : null;
  const skillLauncherLabel = skillClaimableCount || skillReviewCount
    ? `備蓄スキルツリーを開く。${[
      skillClaimableCount ? `達成確認可能 ${skillClaimableCount}件` : '',
      skillReviewCount ? `再確認が必要 ${skillReviewCount}件` : '',
    ].filter(Boolean).join('、')}`
    : '備蓄スキルツリーを開く。新しい達成確認はありません';
  const inventoryDefense = useMemo(() => defensePower(state, summary), [state, summary]);
  const categories = useMemo(() => {
    const dayGoalCoverage = {
      water: inventoryDefense.waterCoverage,
      food: inventoryDefense.foodCoverage,
      hygiene: inventoryDefense.toiletCoverage,
    };
    const keys = isCategoryPage ? [categoryKey] : Object.keys(CATEGORY_META);
    return keys.map((key) => {
      const meta = CATEGORY_META[key];
      const categoryRows = summary.rows.filter((item) => item.category === key);
      if (Object.hasOwn(dayGoalCoverage, key)) {
        const score = dayGoalCoverage[key] >= 1 ? 100 : Math.min(99, Math.round(dayGoalCoverage[key] * 100));
        const progressBasis = key === 'hygiene' ? `${inventoryDefense.targetDays}日目標（携帯トイレ）` : `${inventoryDefense.targetDays}日目標`;
        return { key, ...meta, itemCount: categoryRows.length, targetConfigured: true, score, progressBasis };
      }
      const targetRows = categoryRows.filter((item) => Number(item.target) > 0);
      const tierWeight = (tier) => ({ 1: 3, 2: 2, 3: 1 }[tier] || 1);
      const totalWeight = targetRows.reduce((sum, item) => sum + tierWeight(item.tier), 0);
      const scoreRatio = totalWeight ? targetRows.reduce((sum, item) => {
        const coverage = Math.min(1, Math.max(0, Number(item.usableQuantity) || 0) / Number(item.target));
        return sum + coverage * tierWeight(item.tier);
      }, 0) / totalWeight : 0;
      const score = scoreRatio >= 1 ? 100 : Math.min(99, Math.round(scoreRatio * 100));
      return { key, ...meta, itemCount: categoryRows.length, targetConfigured: targetRows.length > 0, score, progressBasis: '登録目標' };
    });
  }, [isCategoryPage, categoryKey, summary.rows, inventoryDefense]);
  const selectedCategory = categories.find((category) => category.key === categoryKey) || null;
  const categoryRows = useMemo(() => isCategoryPage ? summary.rows
    .filter((item) => item.category === categoryKey)
    .sort((a, b) => a.tier - b.tier || a.ratio - b.ratio) : [], [isCategoryPage, categoryKey, summary.rows]);
  const descriptions = useMemo(() => new Map(), [categoryRows]);
  const rows = useMemo(() => findInventoryLots(categoryRows, { query }, descriptions), [categoryRows, query, descriptions]);
  const productTargets = useMemo(() => {
    const totals = new Map();
    if (isCategoryPage) {
      for (const item of summary.rows) {
        totals.set(item.productId, (totals.get(item.productId) ?? 0) + Number(item.target || 0));
      }
    }
    return totals;
  }, [isCategoryPage, summary.rows]);
  const rawRows = () => summary.rows.map(({ usableQuantity, needsVerification, shortage, ratio, replenishmentCost, daysToExpiry, isExpiring, isExpired, daysToCheck, isCheckDue, daysToRotationReminder, isRotationReminderDue, priority, ...item }) => item);
  const consume = ({ amount, reason, note }) => {
    const item = summary.rows.find((entry) => entry.id === consumeItem.id);
    const used = Math.min(Number(amount) || 1, Number(item.quantity) || 0);
    if (!used) return setConsumeItem(null);
    const productTarget = summary.rows.filter((entry) => entry.productId === item.productId).reduce((sum, entry) => sum + Math.max(0, Number(entry.target) || 0), 0);
    const reduced = rawRows().map((entry) => entry.id === item.id ? { ...entry, quantity: Number(entry.quantity) - used, lastChecked: today } : entry);
    const inventory = item.productId ? redistributeProductTargets(reduced, item.productId, productTarget, today) : reduced;
    const type = reason === '期限切れ・廃棄' ? 'discard' : 'consume';
    updateInventory(inventory, `${used}${item.unit}を記録しました`, createTransaction(type, item, -used, note, { reason }));
    setConsumeItem(null);
  };
  const remove = (id) => {
    const item = summary.rows.find((entry) => entry.id === id);
    if (!window.confirm(`${lotLabel(item)}を削除しますか？履歴には削除記録が残ります。`)) return;
    const productTarget = summary.rows.filter((entry) => entry.productId === item.productId).reduce((sum, entry) => sum + Math.max(0, Number(entry.target) || 0), 0);
    const remaining = rawRows().filter((entry) => entry.id !== id);
    const inventory = remaining.some((entry) => entry.productId === item.productId)
      ? redistributeProductTargets(remaining, item.productId, productTarget, today)
      : remaining;
    updateInventory(inventory, '備蓄品を削除しました', createTransaction('delete', item, -item.quantity, '期限ロットを削除'));
  };
  const confirmInventoryReview = (item) => {
    const inventory = rawRows().map((entry) => {
      if (entry.id !== item.id) return entry;
      const { verificationStatus, verificationReason, ...verified } = entry;
      return { ...verified, lastChecked: today };
    });
    updateInventory(inventory, `${item.name}を実物確認済みにしました`, createTransaction('verify', item, 0, '登録内容を実物と照合'));
  };
  const exportData = () => {
    try {
      const currentSnapshot = JSON.stringify(state);
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${APP_ENVIRONMENT.backupFilenamePrefix}-backup-${localDateKey()}.json`;
      link.click();
      URL.revokeObjectURL(url);
      importSnapshotRef.current = currentSnapshot;
      setImportArmed(true);
      setToast('現在データを保存しました。復元を選べます');
    } catch {
      importSnapshotRef.current = '';
      setImportArmed(false);
      setToast('現在データをファイル保存できませんでした');
    }
  };
  const importData = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!importArmed || importSnapshotRef.current !== JSON.stringify(state)) {
      importSnapshotRef.current = '';
      setImportArmed(false);
      setToast('現在データが変わったため、もう一度ファイル保存してから復元してください');
      return;
    }
    try {
      const imported = parseStateData(await file.text());
      const liveSnapshot = JSON.stringify(latestStateRef.current);
      if (!importSnapshotRef.current || importSnapshotRef.current !== liveSnapshot) {
        importSnapshotRef.current = '';
        setImportArmed(false);
        setToast('現在データが変わったため、もう一度ファイル保存してから復元してください');
        return;
      }
      if (!window.confirm(`${imported.inventory.length}件の備蓄を読み込み、現在のデータを置き換えますか？`)) return;
      const confirmedSnapshot = JSON.stringify(latestStateRef.current);
      if (!importSnapshotRef.current || importSnapshotRef.current !== confirmedSnapshot) {
        importSnapshotRef.current = '';
        setImportArmed(false);
        setToast('現在データが変わったため、もう一度ファイル保存してから復元してください');
        return;
      }
      try {
        // The visible in-memory state may be newer than localStorage after a
        // quota or permission failure. Back up exactly what will be replaced.
        const currentRaw = confirmedSnapshot;
        storeRecoveryBackup(APP_ENVIRONMENT.id === 'personal' ? sessionStorage : localStorage, currentRaw, 'before-import');
      } catch {
        setToast('現在のデータを保護できなかったため、復元を中止しました');
        return;
      }
      setState(imported);
      onStateReplaced?.();
      importSnapshotRef.current = '';
      setImportArmed(false);
      setToast('バックアップを復元しました');
    } catch (error) {
      setToast(error?.message === 'future-schema' ? 'このアプリより新しい形式のため復元できません' : 'バックアップファイルを読み込めませんでした');
    }
  };
  const rotationPreview = summary.rotationQueue.slice(0, 3);
  const upcomingRotationCount = useMemo(() => isCategoryPage ? 0
    : summary.rotationQueue.filter((entry) => entry.status === 'upcoming').length, [isCategoryPage, summary.rotationQueue]);
  const rotationStatus = (entry) => entry.status === 'expired'
    ? '期限切れ・廃棄を確認'
    : entry.status === 'due'
      ? '消費時期です'
      : entry.status === 'upcoming'
        ? `${entry.daysToRotate}日後に消費開始`
        : `${entry.daysToRotate}日後に消費開始`;

  if (!selectedCategory) return <section className="wrap page-section inventory-page inventory-dashboard-page">
    <div className="page-title"><div><span className="kicker">STOCKPILE DASHBOARD</span><h1>わが家の備蓄</h1><p>備蓄全体の状態と、次に対応する品目をここで確認します。</p></div><div className="page-actions"><details className="data-management"><summary><Download />データ管理</summary><div><button className="secondary-button" onClick={exportData}><Download />現在データを保存</button><button className="secondary-button" disabled={!importArmed} title={!importArmed ? '誤復元に備え、先に現在データをファイル保存してください' : undefined} onClick={() => importRef.current?.click()}><Upload />復元</button></div><input ref={importRef} hidden type="file" accept="application/json" onChange={importData} /></details></div></div>
    <InventoryDesk projection={budgetProjection} tab={deskTab} setTab={selectTab} onConsume={setConsumeItem} {...{state,summary,setState,setModal,setPage,today,setToast,query,setQuery}} /><div className="summary-strip inventory-summary-strip"><div><span>主要備蓄の参考日数</span><b>{formatDays(summary.householdStockpileDays ?? summary.survivalDays)}日</b></div><div><span>{state.preparedness?.targetDays || 7}日目標まで</span><b>{budgetProjection.costComplete ? `約¥${budgetProjection.totalCost.toLocaleString()}` : '単価確認中'}</b></div><div><span>年間予算</span><b>{budgetProjection.annualBudget ? `¥${budgetProjection.annualBudget.toLocaleString()}` : '未設定'}</b></div><div className="inventory-summary-actions"><button type="button" aria-label="主要備蓄の参考日数と実物不足を開く" onClick={() => setCalculationOpen(true)}><CircleHelp />日数と不足</button></div></div>
    <div className="inventory-dashboard-workspace">
      <div className="inventory-dashboard-planning">
        <section className="card stockpile-next-actions" aria-labelledby="stockpile-next-actions-title">
          <header><div><span className="stockpile-next-actions-icon"><RefreshCw /></span><div><span className="kicker">NEXT ROTATION</span><h2 id="stockpile-next-actions-title">次に使う・確認する備蓄</h2><p>期限と消費開始日が近い順です。品目名を確認してから計画ページへ進めます。</p></div></div><span className={summary.rotationDueCount ? 'stockpile-action-count urgent' : 'stockpile-action-count'}>{summary.rotationDueCount ? `今すぐ ${summary.rotationDueCount}品` : upcomingRotationCount ? `30日以内 ${upcomingRotationCount}品` : '今すぐの対応なし'}</span></header>
          {rotationPreview.length ? <div className="stockpile-next-list">{rotationPreview.map((entry) => <button type="button" key={entry.key} className={entry.status} aria-label={`${entry.nextLot.name}。${rotationStatus(entry)}。ローリングストック計画を開く`} onClick={() => setPage('rolling', { target: entry.nextLot.id })}><span className="stockpile-next-status">{rotationStatus(entry)}</span><span><b>{entry.nextLot.name}</b><small>期限 {entry.nextLot.expiry}・在庫 {entry.totalQuantity}{entry.nextLot.unit}</small></span><ChevronRight /></button>)}</div> : <div className="stockpile-next-empty"><Check /><span><b>期限付きの消費予定はありません</b><small>備蓄品に期限を登録すると、次の対応がここに表示されます。</small></span></div>}
        </section>
        <section className="stockpile-plan-hub" aria-labelledby="stockpile-plan-title">
          <header><div><span className="kicker">STOCKPILE PLANS</span><h2 id="stockpile-plan-title">使う計画と、買う計画</h2></div><p>在庫を循環させながら、必要な備蓄を予算内で揃えます。</p></header>
          <div className="stockpile-plan-grid">
            <button type="button" className="stockpile-plan-card rotation-plan-card" aria-label="ローリングストック計画を開く" onClick={() => setPage('rolling')}>
              <span className="stockpile-plan-icon"><RefreshCw /></span>
              <span><small>使う計画</small><b>ローリングストック</b><em>{summary.rotationDueCount ? `いま消費時期の備蓄 ${summary.rotationDueCount}品` : nextRotation ? `次は ${nextRotation.nextLot.name}` : '期限を登録すると消費順を提案'}</em></span>
              <strong>{summary.rotationQueue.length}<small>品を計画中</small></strong><ChevronRight />
            </button>
            <button type="button" className="stockpile-plan-card budget-plan-card" aria-label="防災予算計画を開く" onClick={() => setBudgetOpen(true)}>
              <span className="stockpile-plan-icon"><CalendarDays /></span>
              <span><small>買う計画</small><b>防災予算計画</b><em>{bagPurchaseCount ? `${budgetDuration}・バッグ候補 ${bagPurchaseCount}点` : budgetDuration}</em></span>
              <strong>{budgetProjection.annualBudget ? `¥${budgetProjection.annualBudget.toLocaleString()}` : '未設定'}<small>年間予算</small></strong><ChevronRight />
            </button>
          </div>
        </section>
      </div>
      <section className="inventory-category-picker" aria-labelledby="inventory-category-title">
        <header><div><span className="kicker">STOCKPILE CATEGORIES</span><h2 id="inventory-category-title">分類から備蓄を選ぶ</h2><p>各分類を開くと、その分類の品目一覧・数量変更・編集を行えます。</p></div></header>
        <div className="inventory-category-grid" role="group" aria-label="備蓄カテゴリ">
          <span className="visually-hidden" id="category-long-press-instruction">選ぶと分類別の詳細ページへ移動します。長押しすると分類の意味と備蓄目安を表示します。キーボードではIキーでも開けます。</span>
          {categories.map((category) => <InventoryCategoryButton
            category={category}
            key={category.key}
            progressLabel={category.targetConfigured ? `${category.score}%` : '目標未設定'}
            onExplain={() => setMeaningCategory(category)}
            onSelect={() => setPage('inventory-category', { target: category.key })}
          />)}
        </div>
      </section>
    </div>
    <button
      ref={skillEntryRef}
      type="button"
      className={`stockpile-skill-launcher ${skillClaimableCount ? 'has-claimable' : ''} ${skillReviewCount ? 'has-review' : ''}`.trim()}
      aria-label={skillLauncherLabel}
      onClick={() => setPage('stockpile-skills')}
    >
      <Route aria-hidden="true" /> 備蓄スキルツリー
      {(skillClaimableCount > 0 || skillReviewCount > 0) && <span className="stockpile-skill-launcher-alert" aria-hidden="true">!</span>}
    </button>
    <nav className="desk-tools" aria-label="備蓄の記録"><button onClick={() => setPage('storage')}>保管場所マップ</button><button onClick={() => setPage('trends')}>備蓄日数の推移</button></nav>
    <InventoryHistory {...{state,setState,setToast,today,transactions}} />
    {currentConsumeItem && <ConsumptionModal item={currentConsumeItem} onClose={() => setConsumeItem(null)} onSave={consume} />}
    {calculationOpen && <StockpileCalculationDialog summary={summary} items={state.inventory} household={state.household} targetDays={state.preparedness?.targetDays || 7} onClose={() => setCalculationOpen(false)} onShop={() => {
      setCalculationOpen(false);
      selectTab('買い物');
      requestAnimationFrame(() => {
        const heading = document.querySelector('.shopping-list h2');
        const main = heading?.closest('main');
        if (!main) return;
        main.scrollTop += heading.getBoundingClientRect().top - main.getBoundingClientRect().top - 16;
        heading.focus({ preventScroll: true });
      });
    }} onAction={() => { setPage('inventory-category', { target: summary.foodItemsMissingWeight ? 'food' : 'water' }); setCalculationOpen(false); }} today={today} />}
    {budgetOpen && <BudgetPlannerDialog state={state} plan={budgetProjection} setState={setState} onClose={() => setBudgetOpen(false)} />}
    {meaningCategory && <StockpileMeaningDialog category={meaningCategory} onClose={() => setMeaningCategory(null)} />}
  </section>;

  return <section className="wrap page-section inventory-page inventory-category-page">
    <div className="page-title inventory-category-title"><div><span className="kicker">CATEGORY DETAIL</span><h1>{selectedCategory.label}の備蓄</h1><p>{selectedCategory.itemCount}品目を登録中。数量・期限・内容量を品目ごとに管理します。</p></div><div className="page-actions"><button type="button" className="secondary-button" onClick={() => setPage('inventory')}><ArrowLeft />備蓄ダッシュボードへ</button></div></div>
    <aside className="inventory-category-guidance"><span className="guidance-category-icon" style={{ '--category': selectedCategory.color }}><CategoryIcon category={selectedCategory.key} /></span><div><small>{selectedCategory.progressBasis}の達成度 {selectedCategory.targetConfigured ? `${selectedCategory.score}%` : '目標未設定'}</small><b>{itemCategoryGuidance[selectedCategory.key].title}</b><p>{itemCategoryGuidance[selectedCategory.key].primary}</p></div>{selectedCategory.key === 'hygiene' && <button type="button" aria-label="携帯トイレ7日分の目安" onClick={() => setBenchmarkOpen(true)}><CircleHelp />目安を確認</button>}</aside>
    <div className="inventory-tools"><label className="search"><Search /><input aria-label="備蓄品を検索" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`${selectedCategory.label}から検索`} /></label></div>
    <div className="inventory-list" aria-label={`${selectedCategory.label}の備蓄品目`}>
      {rows.map((item) => <article className={`inventory-item ${item.needsVerification ? 'needs-verification' : ''}`.trim()} key={item.id}>
        {item.imageUrl ? <div className="product-thumb"><img src={item.imageUrl} alt="" /></div> : <div className="category-badge" style={{ '--category': CATEGORY_META[item.category]?.color }}><CategoryIcon category={item.category} /></div>}
        <div className="item-main">
          <div className="item-title"><span className={`tier tier-${item.tier}`}>TIER {item.tier}</span><h3>{item.name}</h3>{item.brand && <span className="brand-tag">{item.brand}</span>}{item.needsVerification && <span className="verification-tag">実物確認待ち</span>}{item.isExpiring && <span className="expiry-tag">{item.isExpired ? '期限切れ' : `あと${item.daysToExpiry}日`}</span>}{item.category === 'food' && !item.foodWeightG && <span className="amount-missing-tag">重量未登録</span>}{item.category === 'water' && !item.volumeMl && <span className="amount-missing-tag">水量未登録</span>}{item.category === 'water' && item.waterPurpose === 'utility' && <span className="utility-water-tag">生活用水・3L換算外</span>}</div>
          <p className="lot-identity">{item.expiryKind && item.expiryKind !== 'unknown' ? expiryLabels[normalizeExpiryKind(item.expiryKind)] : '期限'}：{item.expiry || (item.expiryMode === 'no-date-confirmed' ? '表示なし確認済み' : '未登録')} ・保管場所：{item.location || '未登録'}{item.category === 'food' && <> ・調理条件：{{ ready: 'そのまま可', heat: '要加熱', water: '要加水' }[item.foodPreparation] || '未確認'}</>}</p>
          <div className="stock-progress"><span style={{ width: `${Math.min(item.ratio * 100, 100)}%` }} /><i style={{ left: `${Math.min(item.ratio * 100, 100)}%` }} /></div>
          <div className="item-meta"><span>在庫 <b>{item.quantity}{item.unit}</b> / ロット配分 {item.target}{item.unit}（商品目標 {productTargets.get(item.productId) ?? 0}{item.unit}）{item.needsVerification && <small>・実物確認まで達成度に含めません</small>}{item.isExpired && <small>・期限切れ分は達成度に含めません</small>}{item.category === 'food' && item.foodWeightG > 0 && <small>・1{item.unit} {formatFoodWeight(item.foodWeightG)}</small>}{item.category === 'water' && item.volumeMl > 0 && <small>・1{item.unit} {formatWaterVolume(item.volumeMl)}</small>}{item.barcode && <small>・JAN {item.barcode}</small>}</span>{Number(item.target) <= 0 ? <span className="shortage">目標未設定</span> : item.shortage > 0 ? <span className="shortage">このロットはあと {item.shortage}{item.unit}</span> : <span className="enough"><Check /> 配分達成</span>}</div>
          {item.needsVerification && <aside className="legacy-verification-note"><AlertTriangle /><span><b>{inventoryReviewMessage(item)[0]}</b><small>{inventoryReviewMessage(item)[1]}</small></span>{canResolveInventoryReview(item) && <button type="button" onClick={() => confirmInventoryReview(item)} aria-label={`${lotLabel(item)}の登録内容を実物と確認して在庫に反映`}><Check />登録内容を実物確認</button>}</aside>}
        </div>
        <div className="quick-actions"><button disabled={item.needsVerification} title={item.needsVerification ? '実物確認後に記録できます' : undefined} aria-label={`${lotLabel(item)}を消費・廃棄`} onClick={() => setConsumeItem(item)}><Minus /></button><button aria-label={`${lotLabel(item)}を新しい期限ロットとして補充`} onClick={() => setModal({ newLotFrom: item, suggestedQuantity: 1 })}><Plus /></button><button aria-label={`${lotLabel(item)}を編集`} onClick={() => setModal(item)}><Pencil /></button><button aria-label={`${lotLabel(item)}を削除`} className="danger" onClick={() => remove(item.id)}><Trash2 /></button></div>
      </article>)}
      {!rows.length && <div className="empty-state">{state.inventory.length ? <Search /> : <PackagePlus />}<h3>{state.inventory.length ? '該当する備蓄品がありません' : '実物を確認して備蓄を登録'}</h3><p>{state.inventory.length ? '検索条件を変えてみてください。' : 'このアプリは未確認のサンプル在庫を加算しません。右下の追加ボタンから、手元にある品を登録してください。'}</p></div>}
    </div>
    <InventoryHistory {...{state,setState,setToast,today,transactions}} />
    {currentConsumeItem && <ConsumptionModal item={currentConsumeItem} onClose={() => setConsumeItem(null)} onSave={consume} />}
    {benchmarkOpen && <PreparednessBenchmarkDialog kind="hygiene" onClose={() => setBenchmarkOpen(false)} />}
  </section>;
}

const InventoryHistory = memo(function InventoryHistory({ transactions,state,setState,setToast,today }) {
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [limit, setLimit] = useState(10);
  const insights = useMemo(() => transactionInsights(transactions), [transactions]);
  const rows = useMemo(() => {
    const searchText = query.trim().toLocaleLowerCase();
    if (!searchText && !from && !until) return transactions;
    return transactions.filter((entry) => {
      if (searchText && !entry.name.toLocaleLowerCase().includes(searchText)) return false;
      if (!from && !until) return true;
      const day = localDateKey(new Date(entry.at));
      return (!from || day >= from) && (!until || day <= until);
    });
  }, [transactions, query, from, until]);
  const change = (setter) => (event) => { setter(event.target.value); setLimit(10); };
  return <details className="card inventory-history-panel">
    <summary><span><History /><b>消費履歴と傾向</b><small>保存中 {transactions.length}件・最大500件</small></span><ChevronRight /></summary>
    <div className="operation-panel">
      <div className="insight-strip"><span>30日消費・廃棄<b>{insights.entries30Days}件</b></span><span>うち廃棄<b>{insights.discarded30Days}件</b></span><span>記録回数が最多<b>{insights.topConsumed?.name || '—'}</b></span></div>
      <div className="form-grid"><label><span>履歴の品名</span><input value={query} onChange={change(setQuery)} /></label><label><span>履歴の開始日</span><input type="date" value={from} onChange={change(setFrom)} /></label><label><span>履歴の終了日</span><input type="date" value={until} onChange={change(setUntil)} /></label></div>
      {rows.slice(0, limit).map((entry) => <div className="history-row" key={entry.id}><span className={`history-type ${entry.type}`}>{{ rotate: '期限順消費', consume: '消費', discard: '廃棄', delete: '削除', edit: '編集', verify: entry.source === 'stocktake' ? '棚卸し' : '実物確認' }[entry.type] || '入庫'}</span><span><b>{entry.name}</b><small>{entry.quantityDelta > 0 ? '+' : ''}{entry.quantityDelta}{entry.unit}・{entry.reason || entry.note || ''}・{new Date(entry.at).toLocaleString('ja-JP')}</small>{entry.voided?'取消済み':['consume','rotate','discard'].includes(entry.type)&&<button onClick={()=>{if(!confirm(entry.name+' '+(-entry.quantityDelta)+entry.unit+'を在庫に戻しますか？'))return;try{setState(cancelUse(state,entry,today));setToast('取り消しました。正しい数量は在庫から記録できます。')}catch(e){setToast(e.message)}}}>記録を取り消す</button>}</span></div>)}
      {!rows.length && <p>該当する履歴はありません</p>}
      <p>{Math.min(limit, rows.length)} / {rows.length}件を表示</p>
      {rows.length > limit && <button className="secondary-button" type="button" onClick={() => setLimit((value) => value + 10)}>さらに10件表示</button>}
    </div>
  </details>;
});

const CATEGORY_LONG_PRESS_MS = 600;

function InventoryCategoryButton({ category, progressLabel, onExplain, onSelect }) {
  const timerRef = useRef(null);
  const longPressedRef = useRef(false);
  const pointerStartRef = useRef(null);
  const isPriority = ['water', 'food', 'hygiene'].includes(category.key);
  const clearLongPress = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    pointerStartRef.current = null;
  };
  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);
  const startLongPress = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.focus({ preventScroll: true });
    clearLongPress();
    longPressedRef.current = false;
    pointerStartRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    timerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      onExplain();
    }, CATEGORY_LONG_PRESS_MS);
  };
  const trackPointer = (event) => {
    const start = pointerStartRef.current;
    if (!start || start.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) clearLongPress();
  };
  const select = (event) => {
    if (longPressedRef.current) {
      event.preventDefault();
      longPressedRef.current = false;
      return;
    }
    onSelect();
  };
  const openFromKeyboard = (event) => {
    if (event.key.toLowerCase() !== 'i' && event.key !== 'F1') return;
    event.preventDefault();
    clearLongPress();
    onExplain();
  };
  const label = category.targetConfigured ? `${category.label}の備蓄を表示。${category.progressBasis}の達成度 ${category.score}%` : `${category.label}の備蓄を表示。目標未設定`;
  return <button
    type="button"
    className={isPriority ? `priority-category priority-${category.key}` : ''}
    data-category={category.key}
    data-priority={isPriority ? 'true' : undefined}
    aria-label={label}
    aria-describedby="category-long-press-instruction"
    aria-keyshortcuts="I F1"
    onClick={select}
    onContextMenu={(event) => { event.preventDefault(); clearLongPress(); onExplain(); }}
    onKeyDown={openFromKeyboard}
    onPointerDown={startLongPress}
    onPointerMove={trackPointer}
    onPointerUp={clearLongPress}
    onPointerCancel={clearLongPress}
    onPointerLeave={clearLongPress}
  >
    {isPriority && <em className="priority-category-mark">重点</em>}
    <LiquidCategoryIcon category={category.key} score={category.score} configured={category.targetConfigured} />
    <span><b>{category.label}</b><small>{category.itemCount}品目</small></span>
    <strong>{progressLabel}</strong>
    <em className="category-meaning-hint"><CircleHelp />長押しで意味</em>
  </button>;
}

function StockpileMeaningDialog({ category, onClose }) {
  const dialogRef = useRef(null);
  const guidance = itemCategoryGuidance[category.key];
  useDialogClose(onClose, dialogRef);
  return <div className="modal-backdrop category-meaning-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className={`modal compact-modal category-meaning-dialog meaning-${category.key}`} role="dialog" aria-modal="true" aria-labelledby="category-meaning-title">
      <div className="modal-title"><div><span className="kicker">WHY THIS MATTERS</span><h2 id="category-meaning-title">{category.label}の意味</h2></div><button type="button" aria-label="備蓄の意味を閉じる" onClick={onClose}><X /></button></div>
      <div className="category-meaning-hero" style={{ '--category': category.color }}><span><CategoryIcon category={category.key} /></span><div><small>{guidance.title}</small><strong>{guidance.primary}</strong></div></div>
      {category.key === 'water' && <div className="water-meaning-split" aria-label="1人1日3リットルと生活用水の区別">
        <div><span>3L / 人・日</span><b>飲料＋調理用</b><small>命と食事に使う備蓄水</small></div>
        <i aria-hidden="true">＋</i>
        <div><span>別枠</span><b>生活用水</b><small>トイレ・洗濯・食品や食器の洗浄など</small></div>
      </div>}
      <p>{guidance.detail}</p>
      {guidance.evidence && <a className="category-meaning-source" href={guidance.evidence.url} target="_blank" rel="noreferrer">根拠を確認：{guidance.evidence.label}<ArrowRight /></a>}
      <small className="category-meaning-note">通常のタップではこの分類の詳細ページへ移動します。登録した内容量・数量・期限を基に達成度を計算します。</small>
      <div className="modal-actions"><button type="button" className="primary-button" onClick={onClose}><Check />確認しました</button></div>
    </section>
  </div>;
}

export function RollingStock({ state, summary, transactions, updateInventory, onBack, returnLabel, targetLotId, today }) {
  const targetRef = useRef(null);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (targetRef.current) {
        targetRef.current.focus();
        targetRef.current.scrollIntoView?.({ block: 'center' });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [targetLotId]);
  const rawRows = () => state.inventory;
  const rotateOne = (entry) => {
    const expired = entry.status === 'expired';
    const result = expired
      ? {
          inventory: rawRows().map((item) => item.id === entry.nextLot.id ? { ...item, quantity: Math.max(0, Number(item.quantity) - 1), lastChecked: localDateKey() } : item),
          consumed: [{ item: entry.nextLot, quantity: 1 }],
        }
      : consumeByRotation(rawRows(), entry.key, 1, today);
    const consumed = result.consumed[0];
    if (!consumed) return;
    const productId = consumed.item.productId;
    const productTarget = expired && productId ? rawRows().filter((item) => item.productId === productId).reduce((sum, item) => sum + Math.max(0, Number(item.target) || 0), 0) : 0;
    const inventory = expired && productId ? redistributeProductTargets(result.inventory, productId, productTarget, today) : result.inventory;
    updateInventory(
      inventory,
      expired ? `${consumed.item.name}を期限切れ・廃棄として記録しました` : `${consumed.item.name}を消費として記録しました`,
      createTransaction(
        expired ? 'discard' : 'rotate',
        consumed.item,
        -1,
        expired ? `${consumed.item.expiry}の期限切れロットを廃棄` : `${consumed.item.expiry}の期限が近いロットから消費`,
        { source: 'rolling-stock', reason: expired ? '期限切れ・廃棄' : 'ローリングストック' },
      ),
    );
  };
  const setReminder = (entry, value) => {
    const inventory = rawRows().map((row) => row.id === entry.nextLot.id ? { ...row, rotationReminderDate: value } : row);
    updateInventory(inventory, value ? `再通知日を${value}に設定しました` : '再通知日を解除しました');
  };
  const limit = new Date(`${today}T12:00:00`); limit.setDate(limit.getDate() + 30);
  const maxReminder = localDateKey(limit);
  const rollingHistory = transactions.filter((entry) => entry.type === 'rotate' || (entry.type === 'discard' && entry.source === 'rolling-stock')).slice(0, 8);
  const upcomingCount = summary.rotationQueue.filter((entry) => entry.status === 'upcoming').length;
  return <section className="wrap page-section rolling-page"><div className="page-title"><div><span className="kicker">CONSUMPTION PLAN</span><h1>ローリングストック消費計画</h1><p>期限が近い物を、期限が来る前に使う順番として整理します。</p></div><button className="secondary-button" onClick={onBack}><ArrowRight className="back-arrow" />{returnLabel}</button></div><aside className="rolling-guide"><b>この画面で行うこと</b><span><CalendarDays />期限順に消費予定を確認する</span><span><Bell />必要な日に再通知を設定する</span><span><RefreshCw />実際に使った時だけ消費として記録する</span></aside><div className="rolling-summary"><span><small>消費時期が到来</small><b>{summary.rotationDueCount}品</b></span><span><small>30日以内に予定</small><b>{upcomingCount}品</b></span><span><small>計画中</small><b>{summary.rotationQueue.length}品</b></span></div>{summary.rotationQueue.length ? <div className="rolling-list card">{summary.rotationQueue.map((entry) => { const reminderMax = entry.nextLot.expiry >= today && entry.nextLot.expiry < maxReminder ? entry.nextLot.expiry : maxReminder; const expired = entry.status === 'expired'; return <article className={`rolling-row rolling-row-full ${entry.status}`} key={entry.key} ref={entry.nextLot.id === targetLotId ? targetRef : null} tabIndex={-1}><span className="rolling-order">{expired ? '期限切れ' : entry.daysToRotate <= 0 ? '消費時期です' : `${entry.daysToRotate}日後に消費`}</span><span><b>{entry.nextLot.name}</b><small>{expiryLabels[normalizeExpiryKind(entry.nextLot.expiryKind)]} {entry.nextLot.expiry}（期限日は変更できません）</small><label className="rolling-reminder"><span>{expired ? '廃棄記録前の確認日' : '消費予定の再通知日'}</span><input type="date" min={today} max={reminderMax} value={entry.nextLot.rotationReminderDate || ''} onChange={(event) => setReminder(entry, event.target.value)} /></label></span><div className="rolling-actions"><button type="button" onClick={() => rotateOne(entry)}>{expired ? <Trash2 /> : <RefreshCw />}1{entry.nextLot.unit}を{expired ? '廃棄' : '消費'}として記録</button></div></article>; })}</div> : <div className="empty-state"><Check /><h3>期限付きの備蓄はありません</h3><p>備蓄品に期限を登録すると、ここへ期限順に表示します。</p></div>}<article className="card operation-panel rolling-history"><div className="section-heading compact"><div><span className="kicker">HISTORY</span><h2>消費履歴</h2></div><History /></div>{rollingHistory.length ? rollingHistory.map((entry) => <div className="history-row" key={entry.id}><span className={`history-type ${entry.type}`}>{entry.type === 'discard' ? '期限切れ・廃棄' : '期限順消費'}</span><span><b>{entry.name}</b><small>{entry.quantityDelta}{entry.unit}・{entry.reason || ''}・{new Date(entry.at).toLocaleString('ja-JP')}</small></span></div>) : <div className="empty-small">消費を記録すると履歴が残ります</div>}</article></section>;
}

export function StockpileCalculationDialog({ summary, items, household, targetDays, onClose, onAction, onShop, today }) {
  const dialogRef = useRef(null);
  useDialogClose(onClose, dialogRef);
  return <div className="modal-backdrop calculation-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section ref={dialogRef} className="modal calculation-dialog" role="dialog" aria-modal="true" aria-labelledby="calculation-title"><div className="modal-title"><div><span className="kicker">STOCKPILE REFERENCE</span><h2 id="calculation-title">主要備蓄の参考日数と不足</h2></div><button type="button" aria-label="閉じる" onClick={onClose}><X /></button></div><StockpileDaysPanel summary={summary} items={items} household={household} targetDays={targetDays} onAction={onAction} actionLabel="対象を絞り込む" today={today} />
    {onShop && <button className="primary-button shop-cta" type="button" onClick={onShop}><ShoppingBasket />買い物リストを開く</button>}</section></div>;
}

function BudgetForecastChart({ projection, budget, duration }) {
  const chart = { width: 480, height: 205, left: 58, right: 20, top: 30, bottom: 38 };
  const plotWidth = chart.width - chart.left - chart.right;
  const plotHeight = chart.height - chart.top - chart.bottom;
  const completionMonths = projection.months || 0;
  const horizonMonths = Math.max(12, completionMonths ? Math.ceil(completionMonths / 12) * 12 : 12);
  const totalCost = Math.max(0, projection.totalCost);
  const fundedAt = (month) => totalCost === 0 ? 0 : Math.min(totalCost, budget / 12 * month);
  const pointAt = (month) => ({
    x: chart.left + month / horizonMonths * plotWidth,
    y: chart.top + plotHeight - (totalCost ? fundedAt(month) / totalCost * plotHeight : plotHeight),
  });
  const samples = Array.from({ length: 25 }, (_, index) => horizonMonths * index / 24).map(pointAt);
  const linePath = samples.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${chart.left + plotWidth} ${chart.top + plotHeight} L${chart.left} ${chart.top + plotHeight} Z`;
  const ticks = [0, horizonMonths / 2, horizonMonths];
  const timeLabel = (months) => months === 0 ? '現在' : months < 12 ? `${Math.round(months)}か月` : Number.isInteger(months / 12) ? `${months / 12}年` : `${(months / 12).toFixed(1)}年`;
  const yearFunding = Math.min(totalCost, budget);
  const ariaLabel = !projection.costComplete
    ? '備蓄予算の見通し。単価未登録の商品があるため、必要額と到達時期は未確定です。'
    : totalCost === 0
      ? `備蓄予算の見通し。${projection.targetDays}日分の目標を達成済みです。`
      : `備蓄予算の見通し。必要額${totalCost.toLocaleString()}円、年間予算${budget.toLocaleString()}円、1年後の予算投入${Math.round(yearFunding).toLocaleString()}円、到達目安${duration}。`;
  return <section className="budget-forecast" aria-labelledby="budget-forecast-title">
    <header><div><span className="kicker">LIVE BUDGET FORECAST</span><h3 id="budget-forecast-title">予算を変えると、到達時期がすぐ変わります</h3></div><strong>{duration}</strong></header>
    <div className="budget-chart-wrap">
      <svg className="budget-chart" viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" aria-label={ariaLabel}>
        <defs><linearGradient id="budget-area-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e4b84f" stopOpacity=".55" /><stop offset="1" stopColor="#e4b84f" stopOpacity=".08" /></linearGradient></defs>
        <line className="budget-grid-line goal" x1={chart.left} x2={chart.left + plotWidth} y1={chart.top} y2={chart.top} />
        <line className="budget-grid-line" x1={chart.left} x2={chart.left + plotWidth} y1={chart.top + plotHeight / 2} y2={chart.top + plotHeight / 2} />
        <line className="budget-grid-line axis" x1={chart.left} x2={chart.left + plotWidth} y1={chart.top + plotHeight} y2={chart.top + plotHeight} />
        {ticks.map((month) => { const x = chart.left + month / horizonMonths * plotWidth; return <g className="budget-axis-tick" key={month}><line x1={x} x2={x} y1={chart.top + plotHeight} y2={chart.top + plotHeight + 5} /><text x={x} y={chart.height - 9}>{timeLabel(month)}</text></g>; })}
        <text className="budget-y-label goal" x={chart.left - 8} y={chart.top + 4}>{projection.costComplete ? `¥${totalCost.toLocaleString()}` : '未確定'}</text>
        <text className="budget-y-label" x={chart.left - 8} y={chart.top + plotHeight + 4}>¥0</text>
        {projection.costComplete && totalCost > 0 && <><path className="budget-area" d={areaPath} /><path className="budget-line" d={linePath} />{completionMonths > 0 && <g className="budget-completion-point"><circle cx={pointAt(completionMonths).x} cy={pointAt(completionMonths).y} r="6" /><text x={Math.min(pointAt(completionMonths).x, chart.left + plotWidth - 4)} y={pointAt(completionMonths).y - 11}>目標到達</text></g>}</>}
      </svg>
      {!projection.costComplete && <p className="budget-chart-empty"><AlertTriangle />不足商品の内容量・単価を登録するとグラフを表示できます</p>}
      {projection.costComplete && totalCost === 0 && <p className="budget-chart-empty complete"><Check />設定した備蓄日数を達成済みです</p>}
      {projection.costComplete && totalCost > 0 && budget === 0 && <p className="budget-chart-empty"><CalendarDays />年間予算を入力すると到達時期を描画します</p>}
    </div>
    <div className="budget-year-outcomes" aria-label="1年後の主要備蓄見込み">
      {projection.resources.map((resource) => {
        const plan = projection.annualPlan.find((item) => item.key === resource.key);
        const quantityRatio = plan?.recommendation?.quantity ? plan.plannedQuantity / plan.recommendation.quantity : 0;
        const projectedDays = Math.min(projection.targetDays, resource.currentDays + Math.max(0, projection.targetDays - resource.currentDays) * quantityRatio);
        const status = resource.currentDays >= projection.targetDays ? '目標達成済み' : !resource.hasPrice ? '単価登録待ち' : budget === 0 ? '予算入力待ち' : `${formatDays(projectedDays)}日分へ`;
        return <span key={resource.key}><small>1年後・{resource.label}</small><b>{formatDays(resource.currentDays)}日分 <ArrowRight /> {status}</b></span>;
      })}
    </div>
  </section>;
}

function BudgetPlannerDialog({ state, plan, setState, onClose }) {
  const dialogRef = useRef(null);
  useDialogClose(onClose, dialogRef);
  const [budget, setBudget] = useState(state.preparedness?.annualBudget || 0);
  const projection = useMemo(() => applyAnnualBudget(plan, budget), [plan, budget]);
  const bagPurchaseItems = useMemo(() => (state.preparedness?.bagPurchasePlan || []).map((entry) => {
    const loadout = getLoadout(entry.taskId);
    const item = loadout?.items.find((candidate) => candidate.id === entry.itemId);
    return item ? { ...entry, item, loadout } : null;
  }).filter(Boolean), [state.preparedness?.bagPurchasePlan]);
  const bagPurchaseKnownCost = bagPurchaseItems.reduce((sum, entry) => sum + Math.max(0, Number(entry.price) || 0), 0);
  const duration = !projection.costComplete ? '不足商品の単価登録後に表示します' : projection.months === null ? '年間予算を入力すると表示します' : projection.months === 0 ? '目標日数を達成済み' : projection.months < 12 ? `約${projection.months}か月` : `約${(projection.months / 12).toFixed(1)}年`;
  const save = () => {
    setState((old) => ({ ...old, preparedness: { ...old.preparedness, annualBudget: budget } }));
    onClose();
  };
  const formatComponents = (components = []) => components.map((component) => `${component.name} ${component.quantity}${component.unit}`).join('＋');
  return <div className="modal-backdrop budget-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section ref={dialogRef} className="modal budget-dialog" role="dialog" aria-modal="true" aria-labelledby="budget-title">
    <div className="modal-title"><div><span className="kicker">ANNUAL PURCHASE PLAN</span><h2 id="budget-title">予算で、いつ何を揃えるか</h2></div><button type="button" aria-label="閉じる" onClick={onClose}><X /></button></div>
    <div className="budget-planner-top"><label className="annual-budget-input"><span>毎年の備蓄予算（円）<small>入力と同時に、グラフと1年後の見込みを更新します。</small></span><input data-dialog-autofocus type="number" min="0" max="10000000" step="1000" value={budget} onChange={(event) => setBudget(Math.min(10000000, Math.max(0, Number(event.target.value) || 0)))} /></label><BudgetForecastChart projection={projection} budget={budget} duration={duration} /></div>
    <MonthlyPlan {...{plan, budget, setBudget}} />
    <div className="budget-result"><span>備蓄目標<strong>{projection.targetDays}日分</strong></span><span>目標までの概算<strong>{projection.costComplete ? `¥${projection.totalCost.toLocaleString()}` : '単価登録が必要'}</strong></span><span>今年の購入予定<strong>¥{projection.plannedThisYear.toLocaleString()}</strong></span><span>到達目安<strong>{duration}</strong></span></div>
    <section className="annual-purchase-plan" aria-labelledby="purchase-order-title"><header><div><span className="kicker">WHAT TO BUY FIRST</span><h3 id="purchase-order-title">今年、何から買うか</h3></div>{budget > 0 && <span>残り予算 ¥{projection.remainingAnnualBudget.toLocaleString()}</span>}</header>{projection.annualPlan.length ? <ol>{projection.annualPlan.map((item) => {
      const recommendation = item.recommendation;
      const requiredText = recommendation?.components?.length
        ? `目標まで ${formatComponents(recommendation.components)}・概算 ¥${recommendation.estimatedCost.toLocaleString()}`
        : recommendation ? `目標まで ${recommendation.quantity}${recommendation.unit}・単価 ¥${recommendation.unitPrice.toLocaleString()}` : '商品に内容量と単価を登録してください';
      const plannedText = item.plannedComponents?.length ? formatComponents(item.plannedComponents) : `${item.plannedQuantity}${recommendation?.unit || ''}`;
      return <li className={!item.hasPrice ? 'needs-price' : item.plannedQuantity === 0 ? 'deferred' : ''} key={item.key}><span className="purchase-order">{item.order}</span><span><small>{item.label}・現在 {formatDays(item.currentDays)}日分</small><b>{recommendation?.name || `${item.label}の商品`}</b><em>{requiredText}</em></span><strong>{budget === 0 ? '予算入力後に割当' : item.plannedQuantity > 0 ? <><small>今年買う</small><span>{plannedText}</span><em>¥{item.plannedCost.toLocaleString()}</em></> : item.hasPrice ? '翌年以降' : '単価未登録'}</strong></li>;
    })}</ol> : <div className="empty-small"><Check />目標日数分を確保済みです</div>}</section>
    <section className="bag-purchase-plan" aria-labelledby="bag-purchase-plan-title"><header><div><span className="kicker">EVACUATION BAG CANDIDATES</span><h3 id="bag-purchase-plan-title">避難バッグから追加した購入候補</h3></div><strong>{bagPurchaseItems.length}点{bagPurchaseKnownCost > 0 ? `・¥${bagPurchaseKnownCost.toLocaleString()}` : ''}</strong></header>{bagPurchaseItems.length ? <ul>{bagPurchaseItems.map((entry) => <li key={`${entry.taskId}:${entry.itemId}`}><span aria-hidden="true">{entry.item.symbol}</span><span><small>{entry.loadout.title}</small><b>{entry.item.name}</b></span><label><span>想定単価</span><input aria-label={`${entry.item.name}の想定単価`} type="number" min="0" max="1000000" step="100" value={entry.price || 0} onChange={(event) => setState((old) => updateBagPurchaseItem(old, entry.taskId, entry.itemId, { price: event.target.value }))} /><i>円</i></label><button type="button" aria-label={`${entry.item.name}を購入候補から外す`} onClick={() => setState((old) => updateBagPurchaseItem(old, entry.taskId, entry.itemId, { remove: true }))}><X /></button></li>)}</ul> : <div className="empty-small"><ShoppingBasket />理想構成の不足品をタップすると、ここへ追加されます</div>}</section>
    <p className="dialog-note">主要備蓄の参考日数が短い分野を先にし、同じ場合は水・食料・携帯トイレの順で提案します。避難バッグの購入候補は主要備蓄とは分けて表示し、想定単価を入力できます。グラフは主要備蓄の登録済み内容量・単価による概算です。</p><div className="modal-actions"><button type="button" className="primary-button" onClick={save}><Check />この年間予算で保存</button></div>
  </section></div>;
}

function CategoryIcon({ category }) {
  return category === 'water' ? <Droplets /> : category === 'heat' ? <Flame /> : category === 'light' ? <Zap /> : category === 'comfort' ? <Heart /> : category === 'hygiene' ? <Sparkles /> : <ShoppingBasket />;
}

// The silhouette spans y=5…58, the same range as the stock level.
const LIQUID_CATEGORY_GLYPHS = {
  water: {
    shape: 'M32 5C26 16 12 29 12 38a20 20 0 0 0 40 0C52 29 38 16 32 5Z',
    details: 'M21 36q-1 8 6 12',
    shine: 'm24 30 3-4',
  },
  food: {
    shape: 'M5 28h2q-1-9 7-12 1-8 10-7 8-8 16 0 9-1 10 7 8 3 7 12h2q-1 18-16 24v6H21v-6Q6 46 5 28Z',
    details: 'M7 28h50M21 52h22M18 20l2-2m8-1 2 2m8-4 2 1m5 5 2-1',
    shine: 'M15 35q2 5 6 7',
  },
  heat: {
    shape: 'M30 5Q44 13 42 28q6-3 7-10c16 21 4 40-17 40S3 37 16 23q0 6 5 9C17 20 32 16 30 5Z',
    details: 'M32 52c-9-3-11-9-5-17 0 3 2 5 4 6 4-4 4-8 3-12 11 11 9 20-2 23Z',
    shine: 'M16 37q0 4 3 7',
  },
  hygiene: {
    shape: 'M26 5h12v12h4a10 10 0 0 1 10 10v25a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6V27a10 10 0 0 1 10-10h4Z',
    details: 'M16 9l5-4h21M23 17h18M32 27c-3 5-8 9-8 13a8 8 0 0 0 16 0c0-4-5-8-8-13Z',
    shine: 'M18 30v8',
  },
  light: {
    shape: 'M32 5a21 21 0 0 0-13 37q4 3 4 8a9 8 0 0 0 18 0q0-5 4-8A21 21 0 0 0 32 5Z',
    details: 'M23 46h18m-17 6h16M32 39l-8-14h16l-8 14v7',
    shine: 'M18 23q1-6 7-9',
  },
  comfort: {
    shape: 'M32 58 10 36C-6 19 14-7 32 12 50-7 70 19 54 36Z',
    details: 'M15 29h10l5-8 5 16 4-8h10',
    shine: 'M12 21q1-6 6-7',
  },
};

function LiquidCategoryIcon({ category, score, configured }) {
  const fillLevel = configured ? Math.min(100, Math.max(0, Number(score) || 0)) : 0;
  const glyph = LIQUID_CATEGORY_GLYPHS[category] || LIQUID_CATEGORY_GLYPHS.food;
  const fillHeight = Number((fillLevel * 0.53).toFixed(1));
  const fillY = Number((58 - fillHeight).toFixed(1));
  const clipId = `liquid-category-${category}`;
  return <span className={`liquid-category-icon${fillLevel === 0 ? ' empty' : ''}`} data-liquid-fill style={{ '--fill-level': `${fillLevel}%`, '--category': CATEGORY_META[category]?.color }} aria-hidden="true">
    <svg viewBox="0 0 64 64" focusable="false">
      <defs><clipPath id={clipId}><path d={glyph.shape} /></clipPath></defs>
      <path className="liquid-glyph-base" d={glyph.shape} />
      <g clipPath={`url(#${clipId})`}>
        <rect className="liquid-glyph-fill" x="4" y={fillY} width="56" height={fillHeight} />
        {fillLevel > 0 && <ellipse className="liquid-glyph-wave" cx="32" cy={fillY} rx="29" ry="2.5" />}
        <path d="M52 4Q56 46 11 52v9h50V4Z" fill="#254436" opacity=".10" />
        <path className="liquid-glyph-shine" d={glyph.shine} />
      </g>
      <path className="liquid-glyph-outline" d={glyph.shape} />
      <path className="liquid-glyph-detail" d={glyph.details} />
    </svg>
  </span>;
}

function ConsumptionModal({ item, onClose, onSave }) {
  const dialogRef = useRef(null);
  useDialogClose(onClose, dialogRef);
  const [amount, setAmount] = useState(Math.min(1,item.quantity));
  const expired = Boolean(item.isExpired);
  const [reason, setReason] = useState(expired ? '期限切れ・廃棄' : '日常消費');
  const [note, setNote] = useState('');
  useEffect(() => { if (expired) setReason('期限切れ・廃棄'); }, [expired]);
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form ref={dialogRef} className="modal compact-modal" role="dialog" aria-modal="true" aria-labelledby="consumption-title" onSubmit={(event) => { event.preventDefault(); onSave({ amount, reason, note }); }}>
    <div className="modal-title"><div><span className="kicker">CONSUMPTION LOG</span><h2 id="consumption-title">{item.name}を記録</h2></div><button type="button" aria-label="閉じる" onClick={onClose}><X /></button></div>
    {expired && <p className="expired-consumption-note"><AlertTriangle />期限超過分は備蓄日数の対象外です。実物を処理した結果を記録してください。</p>}
    <div className="form-grid"><label><span>数量（最大 {item.quantity}{item.unit}）</span><input data-dialog-autofocus required type="number" min="0.000001" step="any" max={item.quantity} value={amount} onChange={(event) => setAmount(event.target.value)} /></label><label><span>理由</span><select value={reason} onChange={(event) => setReason(event.target.value)}>{expired && <option>既に使用・事後記録</option>}{!expired && <><option>日常消費</option><option>ローリングストック</option><option>非常時使用</option><option>その他</option></>}<option>期限切れ・廃棄</option></select></label></div>
    <label className="full"><span>備考</span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="例：朝食で使用、袋が破損" /></label>
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="submit" className="primary-button"><Check />{reason === '期限切れ・廃棄' ? '廃棄として記録する' : '記録して在庫を減らす'}</button></div>
  </form></div>;
}

function inventoryItemForm(source = null, { newLot = false, suggestedQuantity, productTarget, initialCategory = '' } = {}) {
  const checkedToday = localDateKey();
  const nextCheck = localDateKey(new Date(Date.now() + 30 * 86400000));
  if (!source) return { ...emptyForm, category: Object.hasOwn(CATEGORY_META, initialCategory) ? initialCategory : emptyForm.category, lastChecked: checkedToday, nextCheck, registrationMode: 'new-lot' };
  const proposedQuantity = Number(suggestedQuantity);
  return {
    ...emptyForm,
    caseSize:source.caseSize,opened:!newLot&&source.opened,cookWater:source.cookWater,cookWh:source.cookWh,cookFuel:source.cookFuel,
    name: source.name,
    category: source.category === 'unclassified' ? '' : source.category,
    tier: source.tier,
    unit: source.unit,
    quantity: newLot && Number.isFinite(proposedQuantity) ? Math.max(0, proposedQuantity) : source.quantity,
    target: Number.isFinite(Number(productTarget)) ? Math.max(0, Number(productTarget)) : source.target,
    price: source.price,
    expiry: newLot ? '' : source.expiry,
    expiryKind: newLot ? 'unknown' : normalizeExpiryKind(source.expiryKind),
    expiryMode: newLot ? 'unknown' : source.expiry ? 'dated' : source.expiryMode === 'no-date-confirmed' ? 'no-date-confirmed' : 'unknown',
    note: source.note || '',
    barcode: source.barcode || '',
    brand: source.brand || '',
    packageSize: source.packageSize || '',
    volumeMl: source.volumeMl || 0,
    waterPurpose: ['utility', 'drinking-cooking'].includes(source.waterPurpose) ? source.waterPurpose : '',
    foodWeightG: source.foodWeightG || 0,
    foodPreparation: source.foodPreparation || 'unknown',
    toiletUsesPerUnit: source.toiletUsesPerUnit || 1,
    packingVolumeMl: source.packingVolumeMl || 0,
    imageUrl: source.imageUrl || '',
    source: source.source || '',
    sourceUrl: source.sourceUrl || '',
    location: source.location || '',
    lastChecked: newLot ? checkedToday : source.lastChecked || '',
    nextCheck: newLot ? nextCheck : source.nextCheck || '',
    rotationEnabled: source.rotationEnabled !== false,
    rotationLeadDays: source.rotationLeadDays ?? 30,
    replenishmentPriority: source.replenishmentPriority || 'medium',
    replenishBy: source.replenishBy || '',
    purchaseFrom: source.purchaseFrom || '',
    registrationMode: 'new-lot',
  };
}

export function ItemModal({ item, initialItem, initialCategory, suggestedQuantity, purchase = false, inventory, onClose, onSave }) {
  const dialogRef = useRef(null);
  useDialogClose(onClose, dialogRef);
  const sourceProduct = item || initialItem;
  const initialProductTarget = sourceProduct
    ? inventory.filter((entry) => entry.productId === sourceProduct.productId).reduce((sum, entry) => sum + Math.max(0, Number(entry.target) || 0), 0)
    : undefined;
  const [form, setForm] = useState(() => inventoryItemForm(item || initialItem, { newLot: Boolean(initialItem), suggestedQuantity, productTarget: initialProductTarget, initialCategory }));
  const [scannerOpen, setScannerOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(Boolean(item || initialItem));
  const set = (key, value) => setForm((old) => ({ ...old, [key]: value }));
  const categoryGuidance = itemCategoryGuidance[form.category] || { title: '分類の確認が必要', primary: '正しい分類を選んでください', detail: '分類が確定するまで、防災日数・達成度・購入計画には加算しません。' };
  const safeNumber = (value) => { const parsed = Number(value); return Number.isFinite(parsed) ? Math.max(0, parsed) : 0; };
  const rotationLeadDays = Number(form.rotationLeadDays);
  const targetForScannedProduct = (scannedProductId) => {
    const matchingLots = scannedProductId ? inventory.filter((entry) => entry.productId === scannedProductId) : [];
    return matchingLots.length
      ? matchingLots.reduce((sum, entry) => sum + Math.max(0, Number(entry.target) || 0), 0)
      : initialItem?.productId === scannedProductId ? initialProductTarget : emptyForm.target;
  };
  const identityResetValues = (barcode, target) => ({
    name: '', category: '', waterPurpose: '', unit: emptyForm.unit, tier: emptyForm.tier,
    quantity: emptyForm.quantity, target, price: emptyForm.price, expiry: '', expiryKind: 'unknown', expiryMode: 'unknown', note: '', barcode,
    brand: '', packageSize: '', volumeMl: 0, foodWeightG: 0, foodPreparation: 'unknown', toiletUsesPerUnit: 1, packingVolumeMl: 0,
    imageUrl: '', source: '', sourceUrl: '', location: '', lastChecked: localDateKey(),
    nextCheck: localDateKey(new Date(Date.now() + 30 * 86400000)),
    rotationEnabled: emptyForm.rotationEnabled, rotationLeadDays: emptyForm.rotationLeadDays,
    rotationReminderDate: '', replenishmentPriority: emptyForm.replenishmentPriority, replenishBy: '', purchaseFrom: '',
    registrationMode: 'new-lot',
  });
  const applyScannedBarcode = (barcode) => {
    const cleaned = String(barcode || '').replace(/\D/g, '');
    const scannedProductId = cleaned ? `gtin:${cleaned}` : '';
    setForm((old) => {
      const identityChanged = Boolean(cleaned && cleaned !== String(old.barcode || ''));
      return {
        ...old,
        ...(identityChanged ? identityResetValues(cleaned, targetForScannedProduct(scannedProductId)) : {}),
        barcode: cleaned,
        ...(cleaned ? { target: targetForScannedProduct(scannedProductId) } : {}),
      };
    });
  };
  const applyScannedProduct = (product) => {
    const cleaned = String(product.barcode || '').replace(/\D/g, '');
    const scannedProductId = cleaned ? `gtin:${cleaned}` : '';
    const productValues = Object.fromEntries([
      'name', 'category', 'unit', 'tier', 'price', 'brand', 'packageSize', 'volumeMl',
      'foodWeightG', 'foodPreparation', 'toiletUsesPerUnit', 'packingVolumeMl', 'imageUrl', 'source', 'sourceUrl', 'location',
      'rotationEnabled', 'rotationLeadDays', 'replenishmentPriority', 'replenishBy', 'purchaseFrom',
    ].filter((key) => product[key] !== undefined).map((key) => [key, product[key]]));
    setForm((old) => {
      const identityChanged = Boolean(cleaned && cleaned !== String(old.barcode || ''));
      const target = targetForScannedProduct(scannedProductId);
      const base = identityChanged ? { ...old, ...identityResetValues(cleaned, target) } : old;
      return {
        ...base,
        ...productValues,
        barcode: cleaned,
        target,
        waterPurpose: product.category === 'water' && ['drinking-cooking', 'utility'].includes(product.waterPurpose) ? product.waterPurpose : '',
        registrationMode: 'new-lot',
        note: base.note || [product.brand, product.packageSize].filter(Boolean).join(' / '),
      };
    });
  };
  const needsExpiryConfirmation = form.category === 'food'
    || (form.category === 'water' && form.waterPurpose === 'drinking-cooking');
  const foodWithoutPrintedDate = form.category === 'food' && form.expiryMode === 'no-date-confirmed';
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><form ref={dialogRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="item-modal-title" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, tier: Math.min(3, Math.max(1, Math.round(safeNumber(form.tier)) || 1)), quantity: safeNumber(form.quantity), target: safeNumber(form.target), price: safeNumber(form.price), volumeMl: safeNumber(form.volumeMl), foodWeightG: safeNumber(form.foodWeightG), packingVolumeMl: safeNumber(form.packingVolumeMl), rotationLeadDays: Number.isFinite(rotationLeadDays) ? Math.min(365, Math.max(0, rotationLeadDays)) : 30 }); }}>
    <div className="modal-title"><div><span className="kicker">STOCK ITEM</span><h2 id="item-modal-title">{item ? '備蓄品を編集' : initialItem ? '新しい期限ロットを追加' : '備蓄品を追加'}</h2></div><button type="button" aria-label="閉じる" onClick={onClose}><X /></button></div>
    {initialItem && <p className="item-lot-note"><AlertTriangle />期限切れ日や購入時期が異なる品を混ぜず、新しく入手した分として登録します。期限を確認してください。</p>}
    {!item && !initialItem && !form.barcode && <div className="quick-templates" role="group" aria-label="入力ひな型">
      {[
        { name: '飲料水 2L', category: 'water', volumeMl: 2000, unit: '本', waterPurpose: 'drinking-cooking' },
        { name: '保存食', category: 'food', unit: '袋' },
        { name: '携帯トイレ', category: 'hygiene', unit: '箱' },
      ].map((t) => <button type="button" key={t.category} onClick={() => setForm((old) => ({
        ...old, volumeMl: 0, foodWeightG: 0, foodPreparation: 'unknown', waterPurpose: '', toiletUsesPerUnit: 1,
        expiry: '', expiryKind: 'unknown', expiryMode: 'unknown', ...t,
      }))}>{t.name}</button>)}
      <small>ひな型を選び、実物の内容量・回数・期限を確認してください。</small>
    </div>}
    {!item && <button className="optional-section-toggle" type="button" aria-expanded={scannerOpen} onClick={() => setScannerOpen((open) => !open)}><QrCode />バーコードから入力<span>{scannerOpen ? '閉じる' : 'カメラ・画像・番号'}</span><ChevronRight /></button>}
    {scannerOpen && <div className="optional-section"><BarcodeScanner initialProduct={form.barcode && form.name ? form : null} localProducts={inventory} onBarcode={applyScannedBarcode} onProduct={applyScannedProduct} />
    </div>}
    <label className="full"><span>品目名</span><input required data-dialog-autofocus value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="例：飲料水 500ml" /></label>
    <div className="form-grid basic-category-grid"><label><span>カテゴリ</span><select required value={form.category} onChange={(e) => setForm((old) => { const category = e.target.value; return { ...old, category, waterPurpose: category === 'water' && old.category !== 'water' ? '' : old.waterPurpose, expiryMode: old.expiry ? 'dated' : category === 'food' && old.expiryMode === 'no-date-confirmed' ? 'no-date-confirmed' : 'unknown' }; })}><option value="" disabled>分類を選んでください</option>{Object.entries(CATEGORY_META).map(([key, value]) => <option value={key} key={key}>{value.label}</option>)}</select></label><label><span>重要度</span><select value={form.tier} onChange={(e) => set('tier', e.target.value)}><option value="1">Tier 1・生存必須</option><option value="2">Tier 2・継続生活</option><option value="3">Tier 3・快適性</option></select></label></div>
    <aside className={`item-benchmark item-benchmark-${form.category}`} aria-live="polite"><CategoryIcon category={form.category} /><div><small>{categoryGuidance.title}</small><b>{categoryGuidance.primary}</b><p>{categoryGuidance.detail}</p>{categoryGuidance.evidence && <a href={categoryGuidance.evidence.url} target="_blank" rel="noreferrer">根拠：{categoryGuidance.evidence.label}</a>}</div></aside>
    <LotExtras {...{form,setForm}}/><div className="form-grid three quick-stock-grid"><label><span>在庫数</span><input required min={purchase ? 1 : 0} step="any" type="number" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} /></label><label><span>目標数</span><input required min="0" type="number" value={form.target} onChange={(e) => set('target', e.target.value)} /></label><label><span>単位</span><input required value={form.unit} onChange={(e) => set('unit', e.target.value)} /></label></div>
    {form.category === 'food' && <label className="full"><span>食品の調理条件</span><select aria-label="食品の調理条件" value={form.foodPreparation} onChange={(e) => set('foodPreparation', e.target.value)}><option value="unknown">未確認</option><option value="ready">開封してそのまま食べられる（実物確認済み）</option><option value="heat">加熱が必要</option><option value="water">加水が必要</option></select><small>一次バッグの自動選定には、そのまま食べられると確認した食品だけを使います。</small></label>}
    {form.category === 'hygiene' && <label className="full"><span>携帯トイレ用品の1単位あたり回数</span><input type="number" min="1" max="10000" step="1" aria-label="携帯トイレ用品の1単位あたり回数" value={form.toiletUsesPerUnit} onChange={(e) => set('toiletUsesPerUnit', e.target.value)} /><small>1箱50回分なら「50」。在庫の単位が「回分」なら1回として数えます。便袋・凝固剤も包装内の対応回数を入力します。</small></label>}
    {form.category === 'food' && <label className="full amount-input"><span>1単位あたりの食料重量（g）</span><input min="0" type="number" value={form.foodWeightG} onChange={(e) => set('foodWeightG', e.target.value)} placeholder="例：アルファ米1食なら100" /><small>在庫数と掛け、1食150g×1日3食で日数を簡易比較します。450gは公的な必要重量ではありません。</small></label>}
    {form.category === 'water' && <div className="form-grid water-purpose-fields"><label><span>水の用途</span><select required value={form.waterPurpose} onChange={(e) => setForm((old) => ({ ...old, waterPurpose: e.target.value, expiryMode: old.expiry ? 'dated' : 'unknown' }))}><option value="" disabled>用途を選んでください</option><option value="drinking-cooking">飲料・調理用（3L換算）</option><option value="utility">生活用水（別枠）</option></select></label><label className="amount-input"><span>1単位あたりの水量（ml）</span><input min="0" type="number" value={form.volumeMl} onChange={(e) => set('volumeMl', e.target.value)} placeholder="例：500mlボトルなら500" /><small>{form.waterPurpose === 'utility' ? 'トイレ・洗濯などの生活用水として別枠表示し、飲料・調理用3Lの日数には加算しません。' : form.waterPurpose === 'drinking-cooking' ? '在庫数と掛け合わせ、飲料・調理用として1人1日3Lの日数を計算します。' : '用途を確認するまで3Lの日数計算には加算しません。'}</small></label></div>}
    <label>期限の種類<select value={form.expiryKind} onChange={e=>set('expiryKind',e.target.value)}>{Object.entries(expiryLabels).map(([key,label])=><option key={key} value={key}>{key==='unknown'?'種類不明':label}</option>)}</select></label>{needsExpiryConfirmation && <fieldset className="essential-expiry-confirmation"><legend>{form.category === 'food' ? '食品の期限確認' : '飲料・調理用水の期限確認'}</legend><label><span>{form.category === 'food' ? '期限日' : '期限または交換日'}</span><input required={!foodWithoutPrintedDate} disabled={foodWithoutPrintedDate} type="date" value={foodWithoutPrintedDate ? '' : form.expiry} onChange={(e) => setForm((old) => ({ ...old, expiry: e.target.value, expiryMode: e.target.value ? 'dated' : 'unknown' }))} /></label>{form.category === 'food' && <label className="expiry-no-date-confirmation"><input type="checkbox" checked={foodWithoutPrintedDate} onChange={(e) => setForm((old) => ({ ...old, expiry: e.target.checked ? '' : old.expiry, expiryMode: e.target.checked ? 'no-date-confirmed' : old.expiry ? 'dated' : 'unknown' }))} /><span>実物に期限表示がない食品であることを確認</span></label>}<small>{form.category === 'food' ? '期限表示がある食品は日付を入力します。表示がない食品だけ、実物確認を選択してください。' : '賞味期限、使用期限、または自分で決めた交換日を入力するまで備蓄日数に加算しません。'}</small></fieldset>}
    <button className="optional-section-toggle details-toggle" type="button" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((open) => !open)}><ClipboardList />詳細設定<span>期限・価格・保管場所など</span><ChevronRight /></button>
    {detailsOpen && <div className="optional-section details-section"><div className="form-grid">{!needsExpiryConfirmation && <label><span>期限{initialItem?.isExpired ? '（確認必須）' : '（任意）'}</span><input required={Boolean(initialItem?.isExpired)} type="date" value={form.expiry} onChange={(e) => setForm((old) => ({ ...old, expiry: e.target.value, expiryMode: e.target.value ? 'dated' : 'unknown' }))} /></label>}<label><span>単価（円）</span><input min="0" type="number" value={form.price} onChange={(e) => set('price', e.target.value)} /></label></div>
      <label className="full"><span>1単位あたりの収納容量（ml・任意）</span><input min="0" type="number" value={form.packingVolumeMl} onChange={(e) => set('packingVolumeMl', e.target.value)} placeholder="未入力ならアプリの内部推定値を使用" /><small>外箱を含む実際の大きさを入力すると、バッグへの自動選定が正確になります。</small></label>
      <div className="form-grid"><label><span>保管場所</span><input value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="例：玄関収納" /></label><label><span>次回確認日</span><input type="date" value={form.nextCheck} onChange={(e) => set('nextCheck', e.target.value)} /></label></div>
      <fieldset className="replenishment-settings"><legend>補充計画</legend><div className="form-grid three"><label><span>優先度</span><select value={form.replenishmentPriority} onChange={(e) => set('replenishmentPriority', e.target.value)}><option value="high">高</option><option value="medium">中</option><option value="low">低</option></select></label><label><span>補充期限</span><input type="date" value={form.replenishBy} onChange={(e) => set('replenishBy', e.target.value)} /></label><label><span>購入先候補</span><input value={form.purchaseFrom} onChange={(e) => set('purchaseFrom', e.target.value)} placeholder="例：近所のスーパー" /></label></div></fieldset>
      <fieldset className="rotation-settings"><legend>ローリングストック設定</legend><label className="rotation-toggle"><input type="checkbox" checked={form.rotationEnabled} onChange={(e) => set('rotationEnabled', e.target.checked)} />期限順の消費候補に含める</label><label><span>期限の何日前から消費候補にするか</span><input type="number" min="0" max="365" value={form.rotationLeadDays} onChange={(e) => set('rotationLeadDays', e.target.value)} /></label></fieldset>
      <label className="full"><span>メモ</span><input value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="保管場所や使い方など" /></label>
    </div>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button className="primary-button" type="submit"><Check />保存する</button></div>
  </form></div>;
}
