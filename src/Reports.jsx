import { useState } from 'react';
import { inventorySummary, stockpileBudgetProjection } from './domain.js';
import { householdShopping } from './shopping.js';
import { monthReport, withinBudget, forecast, replacement, seasonTasks } from './insights.js';
import { agenda, calendarText, download } from './calendar.js';
import { ReminderSettings } from './Reminders.jsx';
import { Ledger } from './Crisis.jsx';
import { formatDays } from './formatStockpile.js';

export function Calendar({ state, summary, today, setState, pageTarget }) {
  const events = agenda(state, summary, today);
  const [month, select] = useState(/^\d{4}-\d{2}$/.test(pageTarget) ? pageTarget : today.slice(0, 7)),
    [owner, filter] = useState('');
  const matching = events.filter((r) => !owner || r.owner === owner);
  const visible = matching.filter((r) => r.date.startsWith(month));
  return (
    <section className="ops">
      <h1>備蓄カレンダー</h1>
      <p>購入・期限・点検・訓練を日付順に表示します。未完了の月次点検は月末に表示します。</p>
      <label>
        担当
        <select value={owner} onChange={(e) => filter(e.target.value)}>
          <option value="">全員</option>
          {[...new Set(events.map((r) => r.owner).filter(Boolean))].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <button
        onClick={() => download('sonae.ics', calendarText(matching, today), 'text/calendar;charset=utf-8')}
      >
        端末カレンダー用の通知を保存
      </button>
      <p>
        保存したファイルをカレンダーに取り込み、通知設定を確認してください。毎週の点検と今後の予定、期限の7日前（7日前を過ぎた場合は今日）を午前9時に設定します。氏名と商品名は含みません。変更時は古い予定を削除し再取込してください。
      </p>
      <ReminderSettings events={matching} today={today} />
      <label>
        表示月
        <input type="month" value={month} onChange={(e) => select(e.target.value)} />
      </label>
      {visible.map((r, i) => (
        <div key={i} className="ops-row">
          <b>
            {r.date.slice(5)} {r.kind}
          </b>
          <span>
            {r.name} {r.owner} {r.done ? '済' : r.date < today ? '日付経過' : ''}
            {r.purchase && (
              <details>
                <summary>購入時の内訳</summary>
                {r.purchase.lines.map((l, j) => (
                  <p key={j}>
                    {l.name} ×{l.count}
                    {l.unit} ・ 単価 {l.price}円
                  </p>
                ))}
                {!!r.purchase.renewals.length && (
                  <p>
                    更新 {r.purchase.cost}円 ・ {r.purchase.renewals.join('、')}
                  </p>
                )}
              </details>
            )}
          </span>
        </div>
      ))}
      {!visible.length && <p>予定はありません</p>}
      <Ledger
        field="events"
        title="予定を登録・完了"
        check
        ops={state.ops}
        setState={setState}
        fields={[
          ['kind', '種類', ['購入', '点検', '訓練', '見直し']],
          ['date', '予定日', 'date'],
          ['name', '内容'],
          ['owner', '担当'],
        ]}
        render={(r) => r.date + ' ' + r.kind + ' ' + r.name + ' ' + (r.owner || '')}
      />
    </section>
  );
}
const days = (r) =>
  [r.waterDays ?? r.water, r.foodDays ?? r.food, r.toiletDays ?? r.toilet]
    .map((n) => formatDays(n) + '日')
    .join(' ／ ');
const fmt = (n) => Math.round(n).toLocaleString() + '円';
export function Reports({ state, summary, today, setPage }) {
  const [month, select] = useState(today.slice(0, 7)),
    [extra, change] = useState(0);
  const report = monthReport(state, month),
    left = monthReport(state, today.slice(0, 7)).left;
  const { outs, future } = forecast(state, today);
  const months = replacement(summary.rows, today);
  const foods = summary.rows.filter((r) => r.category === 'food' && r.usableQuantity > 0);
  const grouped = new Map();
  for (const r of foods) {
    const k = { heat: '加熱', water: '加水', ready: 'そのまま' }[r.foodPreparation] || '条件不明';
    grouped.set(k, (grouped.get(k) || 0) + r.foodWeightG * r.usableQuantity);
  }
  const weights = new Map();
  for (const r of foods) weights.set(r.name, (weights.get(r.name) || 0) + r.foodWeightG * r.usableQuantity);
  const dominant = [...weights].sort((a, b) => b[1] - a[1])[0];
  const total = [...grouped.values()].reduce((sum, n) => sum + n, 0);
  const target = state.preparedness.targetDays;
  const projection = stockpileBudgetProjection(state.inventory, state.household, target, 0, today);
  const { rows } = householdShopping(state, summary, projection, today);
  function simulate(limit) {
    const counts = withinBudget(rows, limit);
    const extraLots = rows
      .filter((r) => counts.get(r.key) && !r.lot.needsVerification)
      .map((r) => ({ ...r.lot, quantity: counts.get(r.key), expiry: today }));
    return days(inventorySummary([...state.inventory, ...extraLots], state.household, today));
  }
  return (
    <section className="ops">
      <h1>月次防災レポート</h1>
      <label>
        集計月
        <input type="month" value={month} onChange={(e) => select(e.target.value || today.slice(0, 7))} />
      </label>
      <div className="tool-highlight">
        <b>
          購入 {fmt(report.spent)} ／ 廃棄損失 {fmt(report.loss)}
        </b>
        <p>
          月予算 {fmt(report.budget)}・残り {fmt(report.left)}
        </p>
        <small>
          現在の年額の12分の1と保存中の履歴500件以内で集計。金額未登録 {report.unknown}件を金額から除外。
        </small>
        {report.first && (
          <p>
            水・食料・トイレ
            <br />
            {report.first.date}　{days(report.first)}
            {report.first.date !== report.last.date ? (
              <>
                <br />
                {report.last.date}　{days(report.last)}
              </>
            ) : (
              <small>今月の記録は1日分です。</small>
            )}
          </p>
        )}
      </div>
      {[
        [report.used, '消費'],
        [report.waste, '廃棄と理由'],
        [report.stores, '店舗別の購入単価'],
      ].map(([map, title]) => (
        <details key={title}>
          <summary>
            {title}　{map.size}項目
          </summary>
          {[...map].map(([k, v]) => (
            <p key={k}>
              {k}　{Array.isArray(v) ? v.map((x) => x.day.slice(5) + ' ' + fmt(x.price)).join('、') : v}
            </p>
          ))}
        </details>
      ))}
      <h2>期限と消費による推移</h2>
      <p>
        直近30日の消費数を30で割り、補充なし・期限順に使用する前提です。水・食料・トイレの順で表示します。
      </p>
      {future.map(({ days: n, summary: s }) => (
        <p key={n}>
          {n}日後　{days(s)} ／ 最短で目標まであと
          {formatDays(Math.max(0, target - Math.min(s.foodDays, s.waterDays, s.toiletDays)))}日
        </p>
      ))}
      <details>
        <summary>消費ペースだけで見た在庫切れ予想 {outs.length}商品</summary>
        {outs.map((r, i) => (
          <p key={i}>
            {r.date} {r.name}
          </p>
        ))}
      </details>
      <h2>追加予算の効果</h2>
      <label>
        今月の追加予算（円）
        <input type="number" min="0" value={extra} onChange={(e) => change(Math.max(0, +e.target.value))} />
      </label>
      <p>
        残予算で購入　{simulate(left)}
        <br />
        追加後　{simulate(left + extra)}
      </p>
      <small>単価登録済みの候補を優先度・単価順に購入した当日の概算です。</small>
      <button onClick={() => setPage('inventory', { target: 'shopping' })}>買い物へ</button>
      <h2>食品の偏りと季節の点検</h2>
      <p>
        {[...grouped].map(([k, n]) => k + ' ' + n + 'g').join(' ／ ') || '食品の登録を確認してください'}
      </p>
      {total > 0 && (
        <p>
          最多は{dominant[0]}（重量の{Math.round((dominant[1] * 100) / total)}%）
          {dominant[1] * 2 >= total && '。次の補充は別の種類も検討してください。'}
        </p>
      )}
      <p>{seasonTasks(summary.rows, today)}</p>
      <button onClick={() => setPage('review')}>点検とアドバイザー</button>
      <h2>今後12か月の買い替え概算</h2>
      <p>全量を登録単価で更新する場合。期限未登録分を除きます。</p>
      {months.map((m) => (
        <div className="ops-row" key={m.month}>
          <b>{m.month}</b>
          <span>
            {fmt(m.cost)} {m.unknown ? '単価不明 ' + m.unknown + '件' : ''} {m.names.join('、')}
            {m.names.length >= 2 && ' ／ 次回は購入を分け、期限が別の月の商品を選びましょう'}
          </span>
        </div>
      ))}
    </section>
  );
}
