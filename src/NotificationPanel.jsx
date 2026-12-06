import { useRef } from 'react';
import { Bell, Check, ChevronRight, Plus, X } from 'lucide-react';
import { FIRST_GOAL_CATEGORY_PRIORITY, portableToiletItemKind } from './domain.js';
import { showDeviceNotification } from './notifications.js';
import { buildCharacterAdvice, getCharacter } from './characters.js';
import { inventoryReviewMessage } from './inventoryReview.js';
import { useDialogClose } from './useDialogClose.js';

export function NotificationPanel({ state, summary, setToast, onClose, onOpenInventory, onOpenItem, onOpenRolling, onReplenish }) {
  const dialogRef = useRef(null);
  useDialogClose(onClose, dialogRef);
  const expiry = summary.rows.filter((item) => item.isExpiring || item.isRotationReminderDue).sort((a, b) => (a.daysToExpiry ?? 9999) - (b.daysToExpiry ?? 9999));
  const reviews = summary.rows.filter((item) => item.needsVerification).sort((a, b) => (FIRST_GOAL_CATEGORY_PRIORITY[a.category] ?? 3) - (FIRST_GOAL_CATEGORY_PRIORITY[b.category] ?? 3) || a.tier - b.tier);
  const shortages = summary.rows.filter((item) => item.shortage > 0 && !item.needsVerification).sort((a, b) => (FIRST_GOAL_CATEGORY_PRIORITY[a.category] ?? 3) - (FIRST_GOAL_CATEGORY_PRIORITY[b.category] ?? 3) || a.tier - b.tier || a.ratio - b.ratio);
  const criticalShortages = shortages.filter((item) => ['water', 'food', 'hygiene'].includes(item.category));
  const otherShortages = shortages.filter((item) => !criticalShortages.includes(item));
  const checks = summary.rows.filter((item) => item.isCheckDue).sort((a, b) => a.daysToCheck - b.daysToCheck);
  const essentialGaps = summary.essentialNotificationGaps || [];
  const reviewBlockedGapKeys = new Set(essentialGaps.filter((gap) => gap.blockedByReview).map((gap) => gap.key));
  const reviewMatchesGap = (item, key) => key === 'water'
    ? item.category === 'water' && item.waterPurpose !== 'utility'
    : key === 'food'
      ? item.category === 'food'
      : key === 'toilet' && Boolean(portableToiletItemKind(item));
  const criticalReviews = reviews.filter((item) => [...reviewBlockedGapKeys].some((key) => reviewMatchesGap(item, key)));
  const otherReviews = reviews.filter((item) => !criticalReviews.includes(item));
  const actionableEssentialGaps = essentialGaps.filter((gap) => !gap.blockedByReview);
  const notifications = new Set([...reviews, ...expiry, ...shortages, ...checks].map((item) => `item:${item.id}`));
  actionableEssentialGaps.forEach((gap) => notifications.add(`essential:${gap.key}`));
  const enableNotifications = async () => {
    if (!('Notification' in window)) return setToast('この端末はシステム通知に対応していません');
    let permission;
    try { permission = await Notification.requestPermission(); }
    catch { setToast('通知の許可を確認できませんでした。端末設定を確認してください'); return; }
    if (permission === 'granted') {
      const advice = buildCharacterAdvice(state, summary);
      const sent = await showDeviceNotification(`${getCharacter(state.selectedCharacter).name}からのお知らせ`, { body: advice.text, icon: `${import.meta.env.BASE_URL}favicon.svg` });
      setToast(sent ? '通知を表示しました。次回のアプリ起動時にも確認します' : '通知を表示できませんでした。アプリの通知一覧で確認できます');
    } else setToast('通知は許可されませんでした');
  };
  const essentialGroup = actionableEssentialGaps.length ? <section className="notification-group essential-notification-group"><header><div><h3>主要備蓄の補充</h3><small>まず水・食料・携帯トイレを3日分まで</small></div><span>{actionableEssentialGaps.length}</span></header>{actionableEssentialGaps.map((gap) => <div className="notification-row" key={`essential-${gap.key}`}><span className="status-dot red" /><button type="button" className="notification-detail" onClick={() => onOpenInventory(gap.category)}><span><b>{gap.label}</b><small>3日分まであと{gap.shortage}{gap.unit}（{gap.reference}換算）</small></span><ChevronRight /></button></div>)}</section> : null;
  const group = (title, description, rows, kind) => rows.length ? <section className="notification-group"><header><div><h3>{title}</h3><small>{description}</small></div><span>{rows.length}</span></header>{rows.map((item) => <div className="notification-row" key={`${kind}-${item.id}`}><span className={`status-dot ${kind === 'shortage' ? 'red' : 'amber'}`} /><button type="button" className="notification-detail" onClick={() => kind === 'expiry' ? (item.rotationEnabled === false && !item.isExpired ? onOpenItem(item) : onOpenRolling(item)) : onOpenItem(item)}><span><b>{item.name}</b><small>{kind === 'review' ? inventoryReviewMessage(item)[0] : kind === 'expiry' ? item.isExpired ? '期限切れです' : item.isRotationReminderDue ? `設定した再通知日です・期限まで${item.daysToExpiry}日` : `期限まで${item.daysToExpiry}日` : kind === 'shortage' ? `${item.shortage}${item.unit}不足しています` : `確認日を${Math.abs(item.daysToCheck)}日超過しています`}</small></span><ChevronRight /></button>{kind === 'shortage' && <button type="button" className="notification-refill" onClick={() => onReplenish(item)}><Plus />{item.shortage}{item.unit}補充</button>}</div>)}</section> : null;
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section ref={dialogRef} className="notification-panel" role="dialog" aria-modal="true" aria-labelledby="notification-title"><div className="modal-title"><div><span className="kicker">NOTIFICATIONS</span><h2 id="notification-title">今、対応すること</h2><small className="notification-count">対応 {notifications.size}件</small></div><button type="button" aria-label="通知一覧を閉じる" onClick={onClose}><X /></button></div><div className="notification-overview"><span>命をつなぐ備蓄<b>{essentialGaps.length}</b></span><span>期限対応<b>{expiry.length + reviews.filter((item) => item.verificationReason === 'missing-expiry').length}</b></span><span>登録確認・目標・点検<b>{reviews.length + shortages.length + checks.length}</b></span></div><button type="button" className="notification-enable" onClick={enableNotifications}><Bell />端末の通知を有効にする</button>{notifications.size ? <>{group('主要備蓄を先に確認', '確認後に不足量を再計算します', criticalReviews, 'review')}{essentialGroup}{group('登録内容の確認', '期限・分類・用途を実物と照合', otherReviews, 'review')}{group('期限対応', '1か月以内の期限と再通知日', expiry, 'expiry')}{group('登録目標の補充', '品目ごとに設定した目標との差', [...criticalShortages, ...otherShortages], 'shortage')}{group('点検', '保管場所で状態を確認', checks, 'check')}</> : <div className="empty-small"><Check />今すぐ対応するお知らせはありません</div>}</section></div>;
}
