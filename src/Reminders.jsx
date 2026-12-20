import { useState } from 'react';
import { shift } from './operations.js';

export function ReminderSettings({ events, today, personal = false }) {
  const [status, show] = useState('');
  async function change(enable) {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (!reg?.periodicSync) throw Error();
      if (enable && (await Notification.requestPermission()) !== 'granted') throw Error();
      const name = 'sonae-review-' + reg.scope;
      if (!enable) {
        await reg.periodicSync.unregister('sonae-review');
        await caches.delete(name);
        show('この端末の定期通知と通知用の日付を削除しました');
        return;
      }
      const dates = new Set();
      for (const e of events) {
        if (e.done || e.date < today) continue;
        for (let i = 0; i <= (e.kind === '期限' ? 7 : 0); i++) dates.add(shift(e.date, -i));
      }
      if (!dates.size) {
        show('これからの予定がありません');
        return;
      }
      const cache = await caches.open(name),
        key = reg.scope + (personal ? 'family-dates' : 'check-dates');
      await reg.periodicSync.register('sonae-review', { minInterval: 86400000 });
      await cache.put(key, new Response(JSON.stringify({ dates: [...dates] })));
      show('定期通知を登録しました。予定を変更したら再登録してください。');
    } catch {
      show('定期通知を登録できません。カレンダーの通知を利用してください。');
    }
  }
  return (
    <details>
      <summary>バックグラウンド通知の設定</summary>
      <p>
        対応端末で1日ごとを目安に確認します。実行時刻は端末が決めます。この端末には通知用の日付だけを保存し、ログアウト後も通知します。予定変更時は再登録してください。
      </p>
      <button onClick={() => change(true)}>表示対象の予定を定期通知に登録</button>
      <button onClick={() => change(false)}>端末の定期通知を停止</button>
      <small aria-live="polite">{status}</small>
    </details>
  );
}
