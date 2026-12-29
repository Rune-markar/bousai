import { planPages, PlanLinks, PlanPage } from './PlanHub.jsx';
import { ThemeToggle } from './Theme.jsx';
import PreparednessIcon from './PreparednessIcon.jsx';
import { HouseholdLinks, HouseholdPage, householdPages } from './HouseholdPages.jsx';
import { recordDay } from './householdTools.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Bell, BookOpen, Check, Download, Plus, QrCode, RefreshCw, Settings, WifiOff } from 'lucide-react';
import { CATEGORY_META, inventorySummary, localDateKey, redistributeProductTargets } from './domain.js';
import PowerEcosystem from './PowerEcosystem.jsx';
import { showDeviceNotification } from './notifications.js';
import { DISASTER_PREPAREDNESS } from './disasterPreparedness.js';
import DisasterPreparedness from './DisasterPreparedness.jsx';
import PersonalAccess from './PersonalAccess.jsx';
import { createTransaction, loadState, normalizeInventoryItem, parseStateData, STORAGE_KEY } from './state.js';
import { buildCharacterAdvice, getCharacter } from './characters.js';
import { APP_ENVIRONMENT } from './appEnvironment.js';
import { receiveLot } from './shopping.js';
import { sharedProductFields, resolveInventoryReviewAfterEdit } from './inventoryReview.js';
import { Brand, SetupWizard, OptionsPanel, ShareQrPanel } from './AccessSettings.jsx';
import { Dashboard } from './HomeDashboard.jsx';
import { EvacuationBags, PreparednessRoadmap, StockpileSkillsPage } from './PreparednessRoadmap.jsx';
import { Inventory, RollingStock, ItemModal } from './Inventory.jsx';
import { EmergencyPlan } from './EmergencyPlan.jsx';
import { NotificationPanel } from './NotificationPanel.jsx';
import { Learn } from './Learn.jsx';

const nav = [
  { id: 'home', label: 'ホーム' },
  { id: 'inventory', label: '備蓄' },
  { id: 'planning', label: '備えの計画' },
  { id: 'plan', label: '緊急メモ' },
];

const pageIds = new Set([...Object.keys(planPages), ...Object.keys(householdPages), ...nav.map(({ id }) => id), 'learn', 'disasters', 'bags', 'roadmap', 'power', 'rolling', 'stockpile-skills', 'inventory-category']);

const inventoryCategoryRoute = () => {
  const match = window.location.hash.replace(/^#\/?/, '').match(/^inventory-category\/([^/]+)$/);
  if (!match) return null;
  let category;
  try {
    category = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return Object.hasOwn(CATEGORY_META, category) ? category : null;
};

const pageFromLocation = () => {
  const id = window.location.hash.replace(/^#\/?/, '');
  if (inventoryCategoryRoute()) return 'inventory-category';
  return pageIds.has(id) ? id : 'home';
};

const pageTargetFromLocation = () => inventoryCategoryRoute() || window.history.state?.sonaeTarget || null;

const readStoredStateRaw = () => {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return undefined;
  }
};

function App({ initialState, onStateChange } = {}) {
  const [state, setState] = useState(() => initialState || loadState());
  const [explicitHazard, setExplicitHazard] = useState(null);
  const [emergencyDraft, setEmergencyDraft] = useState(null);
  useEffect(() => setEmergencyDraft(null), [state.contact]);
  const draftDirty = emergencyDraft && JSON.stringify(emergencyDraft) !== JSON.stringify(state.contact);
  useEffect(() => {
    if (!draftDirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draftDirty]);
  const [page, setPageState] = useState(pageFromLocation);
  const [pageTarget, setPageTarget] = useState(pageTargetFromLocation);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [recoveryDownloaded, setRecoveryDownloaded] = useState(false);
  const [storageWriteError, setStorageWriteError] = useState(false);
  const [storageSyncConflict, setStorageSyncConflict] = useState(false);
  const [storageSyncDeleted, setStorageSyncDeleted] = useState(false);
  const [conflictDownloaded, setConflictDownloaded] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [currentDay, setCurrentDay] = useState(() => localDateKey());
  const [activeModalElement, setActiveModalElement] = useState(null);
  const [stateViewRevision, setStateViewRevision] = useState(0);
  const [initialStoredRaw] = useState(readStoredStateRaw);
  const lastPersistedRawRef = useRef(initialStoredRaw);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const summary = useMemo(() => inventorySummary(state.inventory, state.household, currentDay), [state.inventory, state.household, currentDay]);
  useEffect(() => {
    if (!state.onboarding?.completed || state.storageRecovery?.blocked || storageSyncConflict) return;
    setState((old) => {
      if (old.inventory !== state.inventory || old.household !== state.household) return old;
      const tools = old.householdTools;
      const history = recordDay(tools?.history || [], summary, old.household, currentDay);
      return history === tools?.history ? old : { ...old, householdTools: { ...tools, history } };
    });
  }, [summary, currentDay, state.inventory, state.household, state.onboarding?.completed, state.storageRecovery?.blocked, storageSyncConflict]);
  const visitChecked = useRef(false);
  const powerEntryRef = useRef(null);
  const stockpileSkillEntryRef = useRef(null);
  const recoveryAlertRef = useRef(null);
  const mainRef = useRef(null);
  const [inventoryQueries, setInventoryQueries] = useState({});
  const scrollPositions = useRef(new Map());
  const returnPage = useRef(null);
  const viewKey = page === 'inventory-category' ? page + '/' + pageTarget : page;
  const queryProps = {
    query: inventoryQueries[viewKey] || '',
    setQuery: (query) => setInventoryQueries((old) => ({ ...old, [viewKey]: query })),
  };
  const previousPageRef = useRef(page);
  const wasOnboardingActiveRef = useRef(!state.onboarding?.completed);
  const wasRecoveryBlockedRef = useRef(Boolean(state.storageRecovery?.blocked));

  const discardLocalDrafts = useCallback(() => {
    setModal(null);
    setNotificationsOpen(false);
    setShareOpen(false);
    setOptionsOpen(false);
    scrollPositions.current.clear();
    returnPage.current = null;
    setInventoryQueries({});
    setEmergencyDraft(null);
    setExplicitHazard(null);
    setStateViewRevision((revision) => revision + 1);
  }, []);

  const setPage = useCallback((nextPage, { replace = false, target = null } = {}) => {
    if (!pageIds.has(nextPage)) return;
    if (['rolling', 'stockpile-skills'].includes(nextPage) && pageFromLocation() !== nextPage) {
      returnPage.current = { page: pageFromLocation(), target: pageTargetFromLocation() };
    }
    if (nextPage === 'plan' && pageFromLocation() === 'disasters') setExplicitHazard((id) => id || DISASTER_PREPAREDNESS[0].id);
    else if (nextPage !== 'disasters' && nextPage !== 'plan') setExplicitHazard(null);
    const categoryTarget = nextPage === 'inventory-category' && Object.hasOwn(CATEGORY_META, target) ? target : null;
    if (nextPage === 'inventory-category' && !categoryTarget) return;
    const nextHash = categoryTarget ? `#/inventory-category/${encodeURIComponent(categoryTarget)}` : `#/${nextPage}`;
    if (window.location.hash !== nextHash) window.history[replace ? 'replaceState' : 'pushState']({ sonaePage: nextPage, sonaeTarget: target }, '', nextHash);
    else window.history.replaceState({ ...window.history.state, sonaePage: nextPage, sonaeTarget: target }, '', nextHash);
    setPageTarget(target);
    setPageState(nextPage);
  }, []);

  useEffect(() => {
    if (state.storageRecovery?.blocked || storageSyncConflict) return;
    if (onStateChange) { onStateChange(state); return; }
    try {
      const currentRaw = localStorage.getItem(STORAGE_KEY);
      if (currentRaw !== lastPersistedRawRef.current) {
        setConflictDownloaded(false);
        setStorageSyncDeleted(currentRaw === null);
        setStorageSyncConflict(true);
        return;
      }
      const nextRaw = JSON.stringify(state);
      localStorage.setItem(STORAGE_KEY, nextRaw);
      lastPersistedRawRef.current = nextRaw;
      setStorageWriteError(false);
    } catch {
      setStorageWriteError(true);
    }
  }, [state, storageSyncConflict, onStateChange]);
  useEffect(() => {
    if (onStateChange) return undefined;
    const handleStoredStateChange = (event) => {
      // localStorage.clear() emits a storage event with key === null. Treat it
      // as a conflicting deletion so this tab does not silently lose data.
      if ((event.key !== STORAGE_KEY && event.key !== null) || event.newValue === lastPersistedRawRef.current) return;
      setConflictDownloaded(false);
      setStorageSyncDeleted(event.newValue === null);
      setStorageSyncConflict(true);
    };
    window.addEventListener('storage', handleStoredStateChange);
    return () => window.removeEventListener('storage', handleStoredStateChange);
  }, []);
  useEffect(() => {
    if (storageSyncConflict) setConflictDownloaded(false);
  }, [state, storageSyncConflict]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  useEffect(() => {
    let midnightTimer;
    const scheduleMidnightRefresh = () => {
      window.clearTimeout(midnightTimer);
      const now = new Date();
      const next = new Date(now);
      next.setHours(24, 0, 0, 50);
      midnightTimer = window.setTimeout(() => {
        setCurrentDay(localDateKey());
        scheduleMidnightRefresh();
      }, Math.max(1000, next.getTime() - now.getTime()));
    };
    const refreshDay = () => {
      setCurrentDay(localDateKey());
      scheduleMidnightRefresh();
    };
    const refreshVisibleDay = () => { if (document.visibilityState === 'visible') refreshDay(); };
    window.addEventListener('focus', refreshDay);
    document.addEventListener('visibilitychange', refreshVisibleDay);
    scheduleMidnightRefresh();
    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener('focus', refreshDay);
      document.removeEventListener('visibilitychange', refreshVisibleDay);
    };
  }, []);
  useEffect(() => {
    const updateModalLayer = () => setActiveModalElement(document.querySelector('[aria-modal="true"]'));
    const observer = new MutationObserver(updateModalLayer);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-modal'] });
    updateModalLayer();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const ready = () => setToast('オフライン利用の準備ができました');
    window.addEventListener('sonae-offline-ready', ready);
    return () => window.removeEventListener('sonae-offline-ready', ready);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const positions = scrollPositions.current;
    const main = mainRef.current;
    const previous = positions.get(viewKey);
    if (main) main.scrollTop = previous?.main || 0;
    window.scrollTo({ top: previous?.window || 0, left: 0, behavior: 'auto' });
    const remember = () => positions.set(viewKey, { main: main?.scrollTop || 0, window: window.scrollY });
    main?.addEventListener('scroll', remember);
    window.addEventListener('scroll', remember);
    return () => {
      main?.removeEventListener('scroll', remember);
      window.removeEventListener('scroll', remember);
    };
  }, [viewKey]);
  useEffect(() => {
    const locationId = window.location.hash.replace(/^#\/?/, '');
    if (!window.location.hash || (!pageIds.has(locationId) && !inventoryCategoryRoute())) setPage('home', { replace: true });
    const syncPage = () => {
      const nextPage = pageFromLocation();
      if (nextPage !== 'disasters' && nextPage !== 'plan') setExplicitHazard(null);
      setPageState(nextPage);
      setPageTarget(pageTargetFromLocation());
    };
    window.addEventListener('popstate', syncPage);
    window.addEventListener('hashchange', syncPage);
    return () => {
      window.removeEventListener('popstate', syncPage);
      window.removeEventListener('hashchange', syncPage);
    };
  }, [setPage]);
  useEffect(() => {
    const className = 'power-document-active';
    const active = page === 'power';
    document.documentElement.classList.toggle(className, active);
    document.body.classList.toggle(className, active);
    return () => {
      document.documentElement.classList.remove(className);
      document.body.classList.remove(className);
    };
  }, [page]);
  useEffect(() => {
    const previousPage = previousPageRef.current;
    previousPageRef.current = page;
    if (previousPage === page && !pageTarget) return;
    if (page === 'home' && previousPage === 'power') {
      powerEntryRef.current?.focus();
      return;
    }
    if (page === 'inventory' && previousPage === 'stockpile-skills') {
      const frame = window.requestAnimationFrame(() => stockpileSkillEntryRef.current?.focus());
      return () => window.cancelAnimationFrame(frame);
    }
    if (page === 'inventory' && pageTarget === 'data') return;
    if (page === 'rolling' && pageTarget) return;
    if (page === 'power') return;
    if (page === 'stockpile-skills') return;
    if (page === 'roadmap' && pageTarget) return;
    const frame = window.requestAnimationFrame(() => {
      const heading = mainRef.current?.querySelector('h1');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [page, pageTarget]);
  useEffect(() => {
    if (visitChecked.current) return;
    visitChecked.current = true;
    const allowed = 'Notification' in window && Notification.permission === 'granted';
    const now = new Date().toISOString();
    let previous = state.lastVisitAt;
    if (onStateChange) {
      // Opening another tab must not advance the household revision or rotate its backups.
      if (!allowed) return;
      try {
        const key = STORAGE_KEY + '-notification-visit';
        previous = localStorage.getItem(key) || previous;
        localStorage.setItem(key, now);
      } catch {
        // Without a device timestamp we cannot suppress repeat notifications.
        return;
      }
    } else {
      setState((old) => ({ ...old, lastVisitAt: now }));
    }
    const hours = previous ? (Date.now() - Date.parse(previous)) / 3600000 : 0;
    if (allowed && hours >= 12 && summary.notificationCount) {
      const advice = buildCharacterAdvice(state, summary);
      showDeviceNotification(`${getCharacter(state.selectedCharacter).name}からのお知らせ`, { body: advice.text, icon: `${import.meta.env.BASE_URL}favicon.svg` });
    }
  }, []);

  const updateInventory = (inventory, message, transaction = null) => {
    setState((old) => ({ ...old, inventory, transactions: transaction ? [transaction, ...old.transactions].slice(0, 500) : old.transactions }));
    if (message) setToast(message);
  };
  const replenishShortage = (item) => {
    const amount = Math.max(0, Number(item.shortage) || 0);
    if (!amount) return;
    setModal({ newLotFrom: item, suggestedQuantity: amount, purchase: true });
    setNotificationsOpen(false);
  };
  const downloadProtectedState = () => {
    let raw = '';
    try {
      const backupKey = state.storageRecovery?.backupKey;
      raw = (backupKey ? localStorage.getItem(backupKey) : '') || localStorage.getItem(STORAGE_KEY);
    } catch {
      return setToast('保護データを取得できませんでした');
    }
    if (!raw) return setToast('保護データを取得できませんでした');
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${APP_ENVIRONMENT.backupFilenamePrefix}-protected-${localDateKey()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setRecoveryDownloaded(true);
  };
  const downloadUnsavedState = (forConflict = false) => {
    try {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${APP_ENVIRONMENT.backupFilenamePrefix}-unsaved-${localDateKey()}.json`;
      link.click();
      URL.revokeObjectURL(url);
      if (forConflict) setConflictDownloaded(true);
    } catch {
      setToast('現在データをファイル保存できませんでした');
    }
  };
  const retryStateSave = () => {
    try {
      const currentRaw = localStorage.getItem(STORAGE_KEY);
      if (currentRaw !== lastPersistedRawRef.current) {
        setConflictDownloaded(false);
        setStorageSyncDeleted(currentRaw === null);
        setStorageSyncConflict(true);
        return;
      }
      const nextRaw = JSON.stringify(state);
      localStorage.setItem(STORAGE_KEY, nextRaw);
      lastPersistedRawRef.current = nextRaw;
      setStorageWriteError(false);
      setToast('現在のデータを端末へ保存しました');
    } catch {
      setStorageWriteError(true);
    }
  };
  const loadLatestStoredState = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const currentRaw = JSON.stringify(state);
        localStorage.setItem(STORAGE_KEY, currentRaw);
        if (localStorage.getItem(STORAGE_KEY) !== currentRaw) throw new Error('restore-failed');
        lastPersistedRawRef.current = currentRaw;
        setStorageSyncConflict(false);
        setStorageSyncDeleted(false);
        setStorageWriteError(false);
        setConflictDownloaded(false);
        setToast('このタブのデータを端末へ戻しました');
        return;
      }
      const latest = parseStateData(raw);
      lastPersistedRawRef.current = raw;
      setStorageSyncConflict(false);
      setStorageSyncDeleted(false);
      setStorageWriteError(false);
      setConflictDownloaded(false);
      discardLocalDrafts();
      setState(latest);
      setToast('別タブの最新データを読み込みました');
    } catch {
      setToast('別タブのデータを安全に読み込めませんでした');
    }
  };

  const recoveryBlocked = Boolean(state.storageRecovery?.blocked);
  const onboardingActive = !state.onboarding?.completed;
  useEffect(() => {
    const wasBlocked = wasRecoveryBlockedRef.current;
    wasRecoveryBlockedRef.current = recoveryBlocked;
    const frame = window.requestAnimationFrame(() => {
      if (recoveryBlocked) recoveryAlertRef.current?.querySelector('button:not([disabled])')?.focus();
      else if (wasBlocked) {
        const heading = mainRef.current?.querySelector('h1');
        if (heading) {
          heading.setAttribute('tabindex', '-1');
          heading.focus({ preventScroll: true });
        }
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [recoveryBlocked]);
  useEffect(() => {
    const wasActive = wasOnboardingActiveRef.current;
    wasOnboardingActiveRef.current = onboardingActive;
    if (!wasActive || onboardingActive) return;
    const frame = window.requestAnimationFrame(() => {
      const heading = mainRef.current?.querySelector('h1');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [onboardingActive]);
  const backgroundA11y = onboardingActive || recoveryBlocked ? { 'aria-hidden': true, inert: true } : {};
  const chromeA11y = onboardingActive || recoveryBlocked || page === 'stockpile-skills' ? { 'aria-hidden': true, inert: true } : {};
  const navigationPage = ['inventory-category','rolling'].includes(page) ? 'inventory' : [...Object.keys(planPages), ...Object.keys(householdPages),'learn','disasters','bags','roadmap','stockpile-skills','power'].includes(page) ? 'planning' : page;
  const persistenceAlert = !recoveryBlocked && (storageSyncConflict ? <section className="storage-persistence-alert storage-sync-conflict" role="alert">
    <AlertTriangle />
    <span><b>{storageSyncDeleted ? '別のタブで保存データが削除されました' : '別のタブで保存データが変更されました'}</b><small>{storageSyncDeleted ? 'このタブのデータは保持しています。先にファイル保存してから、この内容を端末へ戻してください。' : 'このタブからは上書きしていません。先に現在データをファイル保存してから、別タブの最新データを読み込んでください。'}</small></span>
    <div><button type="button" className="secondary-button" onClick={() => downloadUnsavedState(true)}><Download />このタブを保存</button><button type="button" className="primary-button" disabled={!conflictDownloaded} title={!conflictDownloaded ? '先にこのタブのデータをファイル保存してください' : undefined} onClick={loadLatestStoredState}><RefreshCw />{storageSyncDeleted ? 'このタブを端末へ戻す' : '最新データを読み込む'}</button></div>
  </section> : storageWriteError ? <section className="storage-persistence-alert" role="alert">
    <AlertTriangle />
    <span><b>変更をこの端末へ保存できていません</b><small>このタブを閉じる前にファイルへ保存するか、空き容量・ブラウザの保存設定を確認して再試行してください。</small></span>
    <div><button type="button" className="secondary-button" onClick={() => downloadUnsavedState(false)}><Download />現在データを保存</button><button type="button" className="primary-button" onClick={retryStateSave}><RefreshCw />保存を再試行</button></div>
  </section> : null);

  return (
    <div className={`app-shell environment-${APP_ENVIRONMENT.id}${page === 'home' ? ' home-active' : ''}${page === 'inventory' ? ' inventory-dashboard-active' : ''}${page === 'power' ? ' power-active' : ''}`}>
      {state.storageRecovery?.blocked && <section ref={recoveryAlertRef} className="storage-recovery-alert" role="alert">
        <AlertTriangle />
        <span><b>保存データを安全に読み込めませんでした</b><small>{state.storageRecovery.reason === 'read-error' ? '端末の保存領域を読み取れません。元データへ書き込まず停止しています。再読み込みしても続く場合は、ブラウザの保存設定を確認してください。' : <>{state.storageRecovery.reason === 'future-schema' ? 'このアプリより新しい形式です。' : 'データ形式が壊れている可能性があります。'}元データは上書きしていません。{state.storageRecovery.backupStored ? '別の保存キーにも複製しましたが、この画面を離れる前に保護データをファイル保存してください。' : '別キーへの複製はできなかったため、空の状態で続ける前に保護データをファイル保存してください。'}</>}</small></span>
        <div>{state.storageRecovery.reason === 'read-error' ? <button type="button" className="primary-button" onClick={() => window.location.reload()}><RefreshCw />再読み込み</button> : <><button type="button" className="secondary-button" onClick={downloadProtectedState}><Download />保護データを保存</button><button type="button" className="primary-button" disabled={!recoveryDownloaded} title={!recoveryDownloaded ? '先に保護データをファイル保存してください' : undefined} onClick={() => setState((old) => { const { storageRecovery, ...next } = old; return next; })}>空の状態で続ける</button></>}</div>
      </section>}
      {persistenceAlert && (activeModalElement ? createPortal(persistenceAlert, activeModalElement) : persistenceAlert)}
      <header className="topbar" {...chromeA11y}>
        <Brand />
        <nav className="desktop-nav" aria-label="メインナビゲーション">
          {nav.map(({ id, label }) => <button aria-current={navigationPage === id ? 'page' : undefined} className={navigationPage === id ? 'active' : ''} key={id} onClick={() => setPage(id)}><PreparednessIcon name={id} size={20} />{label}</button>)}
        </nav>
        <div className="header-actions">{!online && <span className="offline-badge"><WifiOff />オフライン</span>}<ThemeToggle /><button className="notification-button" aria-label="オプションを開く" onClick={() => setOptionsOpen(true)}><Settings size={20} /></button><button className="notification-button" aria-label={`通知一覧を開く（${summary.notificationCount}件）`} onClick={() => setNotificationsOpen(true)}><Bell size={20} /><span>{summary.notificationCount}</span></button></div>
      </header>

      <main key={`main-${stateViewRevision}`} ref={mainRef} {...backgroundA11y}>
        {Object.hasOwn(planPages, page) && <PlanPage key={page} {...{ page, state, setState, summary, setPage, setToast }} today={currentDay} />}
        {Object.hasOwn(householdPages, page) && <HouseholdPage {...{ page, pageTarget, state, setState, summary, setPage, setModal }} today={currentDay} />}
        {page === 'planning' && <section className="wrap page-section household-hub"><h1>備えの計画</h1>
          <PlanLinks setPage={setPage} /><h2>日々の管理</h2>
          <HouseholdLinks {...{ state, summary, setPage }} today={currentDay} />
          <h2>対策と学習</h2><nav className="desk-tools" aria-label="計画の種類">{Object.entries({disasters:'災害対策',roadmap:'ロードマップ',bags:'避難バッグ',power:'電力設計',learn:'知る','stockpile-skills':'備蓄スキルツリー'}).map(([id,label])=><button key={id} onClick={()=>setPage(id)}>{label}</button>)}</nav><EmergencyPlan planning state={state} summary={summary} /></section>}
        {page === 'home' && <Dashboard state={state} summary={summary} setState={setState} setPage={setPage} onRegister={() => { setPage('inventory'); setModal('new'); }} powerEntryRef={powerEntryRef} today={currentDay} />}
        {page === 'inventory' && <Inventory openShopping={pageTarget === 'shopping'} openData={pageTarget === 'data'} {...queryProps} state={state} summary={summary} transactions={state.transactions} setModal={setModal} updateInventory={updateInventory} setState={setState} setToast={setToast} setPage={setPage} skillEntryRef={stockpileSkillEntryRef} today={currentDay} onStateReplaced={discardLocalDrafts} latestStateRef={latestStateRef} />}
        {page === 'inventory-category' && <Inventory {...queryProps} categoryKey={pageTarget} state={state} summary={summary} transactions={state.transactions} setModal={setModal} updateInventory={updateInventory} setState={setState} setToast={setToast} setPage={setPage} skillEntryRef={stockpileSkillEntryRef} today={currentDay} onStateReplaced={discardLocalDrafts} latestStateRef={latestStateRef} />}
        {page === 'stockpile-skills' && !onboardingActive && <StockpileSkillsPage state={state} summary={summary} setState={setState} setToast={setToast} onClose={() => setPage(returnPage.current?.page || 'inventory', { replace: true, target: returnPage.current?.target })} today={currentDay} />}
        {page === 'bags' && <EvacuationBags state={state} setState={setState} setToast={setToast} setPage={setPage} today={currentDay} />}
        {page === 'rolling' && <RollingStock state={state} summary={summary} transactions={state.transactions} updateInventory={updateInventory} onBack={() => setPage(returnPage.current?.page || 'inventory', { target: returnPage.current?.target })} returnLabel={returnPage.current?.page === 'home' ? 'ホームへ戻る' : returnPage.current && returnPage.current.page !== 'inventory' ? '元の画面へ戻る' : '備蓄へ戻る'} targetLotId={pageTarget} today={currentDay} />}
        {page === 'roadmap' && <PreparednessRoadmap state={state} summary={summary} setState={setState} setPage={setPage} setToast={setToast} targetTaskId={pageTarget} today={currentDay} />}
        {page === 'disasters' && <DisasterPreparedness onLearn={(hazard) => setPage('learn', { target: hazard })} selectedId={explicitHazard} onSelect={setExplicitHazard} state={state} setState={setState} setToast={setToast} />}
        {page === 'plan' && <EmergencyPlan onHazard={setExplicitHazard} hazard={DISASTER_PREPAREDNESS.find((entry) => entry.id === explicitHazard)} draft={emergencyDraft || state.contact} setDraft={setEmergencyDraft} state={state} summary={summary} setState={setState} setToast={setToast} />}
        {page === 'learn' && <Learn hazard={pageTarget} completed={state.completedTips} setState={setState} />}
        {page === 'power' && <PowerEcosystem onSimulate={() => setPage('outage')} plan={state.powerPlan} onChange={(powerPlan) => setState((old) => ({ ...old, powerPlan }))} onBack={() => setPage('home')} />}
      </main>

      <footer className="app-footer" {...chromeA11y}>
        <small>© {new Date().getFullYear()} そなえメモ · {APP_ENVIRONMENT.label}環境</small>
      </footer>

      <nav className="mobile-nav" aria-label="モバイルナビゲーション" {...chromeA11y}>
        {nav.map(({ id, label }) => <button aria-current={navigationPage === id ? 'page' : undefined} className={navigationPage === id ? 'active' : ''} key={id} onClick={() => setPage(id)}><PreparednessIcon name={id} /><span>{label}</span></button>)}
      </nav>

      {['inventory', 'inventory-category'].includes(page) && !onboardingActive && <button
        type="button"
        className="stockpile-add-fab"
        aria-label={page === 'inventory-category' ? `${CATEGORY_META[pageTarget]?.label || ''}の備蓄品を追加` : '備蓄品を追加'}
        onClick={() => setModal(page === 'inventory-category' ? { newItemCategory: pageTarget } : 'new')}
      ><Plus aria-hidden="true" /><span>備蓄品を追加</span></button>}

      {modal && <ItemModal item={modal === 'new' || modal?.newItemCategory || modal?.newLotFrom ? null : modal} initialItem={modal?.newLotFrom || null} initialCategory={modal?.newItemCategory || ''} suggestedQuantity={modal?.suggestedQuantity} purchase={Boolean(modal?.purchase)} inventory={state.inventory} onClose={() => setModal(null)} onSave={(form) => {
        const { registrationMode, ...values } = form;
        let inventory;
        let transaction;
        const creatingNewLot = modal === 'new' || Boolean(modal?.newItemCategory) || Boolean(modal?.newLotFrom);
        if (creatingNewLot) {
          const sourceLot = modal?.newLotFrom || null;
          const note = sourceLot ? '新しい期限ロットとして補充' : values.barcode ? 'バーコードから登録' : '手入力で登録';
          setState((old) => receiveLot(old, values, {
            sourceLot, today: currentDay, note, purchased: Boolean(modal?.purchase), shoppingKey: modal?.shoppingKey, requests: modal?.requests,
          }));
          setToast('新しい期限ロットを追加しました');
          setModal(null);
          return;
        } else {
          const edited = normalizeInventoryItem(resolveInventoryReviewAfterEdit({ ...modal, ...values }), state.inventory.findIndex((entry) => entry.id === modal.id));
          const canonicalFields = sharedProductFields(edited);
          const updatedLots = state.inventory.map((entry, index) => {
            if (entry.id === modal.id) return edited;
            if (entry.productId !== edited.productId) return entry;
            // Product-defining corrections apply to every expiry lot sharing
            // the same identity. Quantity, expiry, price, and location remain
            // specific to each physical lot.
            return normalizeInventoryItem(resolveInventoryReviewAfterEdit({ ...entry, ...canonicalFields }), index);
          });
          inventory = redistributeProductTargets(
            updatedLots,
            edited.productId,
            edited.target,
            currentDay,
          );
          transaction = createTransaction('edit', { ...modal, ...values }, values.quantity - modal.quantity, '備蓄情報を編集');
        }
        updateInventory(inventory, '変更を保存しました', transaction);
        setModal(null);
      }} />}
      {notificationsOpen && <NotificationPanel state={state} summary={summary} setToast={setToast} onClose={() => setNotificationsOpen(false)} onOpenInventory={(category) => { setNotificationsOpen(false); setPage('inventory-category', { target: category }); }} onOpenItem={(item) => { setNotificationsOpen(false); setModal(item); }} onOpenRolling={(item) => {
        setNotificationsOpen(false);
        if (summary.rotationQueue.some((entry) => entry.nextLot.id === item.id)) setPage('rolling', { target: item.id });
        else setModal(item);
      }} onReplenish={replenishShortage} />}
      {shareOpen && <ShareQrPanel onClose={() => setShareOpen(false)} setToast={setToast} />}
      {optionsOpen && <OptionsPanel onQr={()=>{setOptionsOpen(false);setShareOpen(true);}} onData={()=>{setOptionsOpen(false);setPage('inventory',{target:'data'});}} state={state} setState={setState} onClose={() => setOptionsOpen(false)} setToast={setToast} />}
      {!state.onboarding?.completed && <SetupWizard key={`setup-${stateViewRevision}`} state={state} setState={setState} />}
      {toast && <div className="toast" role="status" aria-live="polite"><Check size={18} />{toast}</div>}
    </div>
  );
}

export default App;
