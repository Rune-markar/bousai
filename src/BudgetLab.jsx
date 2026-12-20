import { useMemo, useState } from 'react';
import { LiveResult, Bar, Field, Stepper } from './PlanControls.jsx';
import { monthReport } from './insights.js';
import { formatDays } from './formatStockpile.js';
import { savePlans, replaceBy } from './planState.js';
import {
  yearPlan,
  purchaseEvents,
  offersFor,
  pricePlan,
  propose,
  commitShopping,
} from './purchasePlans.js';
const yen = (n) => n.toLocaleString() + '円';
const metrics = [
  ['waterDays', '水'],
  ['foodDays', '食料'],
  ['toiletDays', 'トイレ'],
];
export default function BudgetLab({ state, summary, today, setPage, setState, setToast }) {
  const offers = useMemo(() => offersFor(state, summary, today), [state, summary, today]);
  const month = monthReport(state, today.slice(0, 7));
  const [draft, edit] = useState(() => ({
    limit: month.budget ? Math.max(0, month.left) : 5000,
    space: 0,
    lines: [],
  }));
  const change = (p) => {
    confirm(false);
    edit({ ...draft, ...p });
  };
  const { limit, space, lines } = draft;
  const lineByKey = new Map(lines.map((l) => [l.key, l]));
  const patch = (r, p) =>
    change({
      lines: replaceBy(lines, 'key', {
        key: r.key,
        count: 0,
        price: r.price,
        ...lineByKey.get(r.key),
        ...p,
      }),
    });
  const { after, total, volume, problems, noSize, stale } = pricePlan(state, offers, draft, today);
  const aim = state.preparedness.targetDays;
  const slots = state.plans.budgets;
  const [slot, select] = useState('A');
  const [confirming, confirm] = useState(false);
  const empty = !lines.some((l) => l.count);
  const valid = !empty && !problems.length;
  const suggest = () => {
    const next = propose(
      offers.map((r) => ({ ...r, price: lineByKey.get(r.key)?.price ?? r.price })),
      limit,
      space,
      summary,
      state.household,
    );
    if (!next.length) {
      setToast('予算・容量に収まる候補がありません');
      return;
    }
    change({
      lines: [
        ...next,
        ...lines.filter((l) => !next.some((n) => n.key === l.key)).map((l) => ({ ...l, count: 0 })),
      ],
    });
  };
  return (
    <>
      <section className="pl-score" aria-live="polite">
        <div className="pl-line">
          <div>
            <small>購入予定 ／ 今回の予算</small>
            <strong>
              {yen(total)} <small>/ {yen(limit)}</small>
            </strong>
          </div>
          <b>残り {yen(limit - total)}</b>
        </div>
        <Bar value={total} max={limit} />
        <div className="pl-metrics">
          {metrics.map(([key, label]) => (
            <div key={key}>
              <small>
                {label}・{aim}日目標
              </small>
              <b>
                {formatDays(summary[key])} → {formatDays(after[key])}日
              </b>
              <Bar base={summary[key]} value={after[key]} max={aim} />
            </div>
          ))}
        </div>
        <small>
          {state.household}人分の現在 → 購入後（食料は重量換算）・推定 {(volume / 1000).toFixed(2)}L
          {noSize ? ' ＋ 容量不明分' : ''}
        </small>
      </section>
      <LiveResult>
        残り {yen(limit - total)} ・ {(volume / 1000).toFixed(1)}L
      </LiveResult>
      <section className="pl-card">
        <div className="pl-fields">
          <Field label="今回の予算（円）" max={1e9} value={limit} onChange={(limit) => change({ limit })} />
          <Field label="収納の空き（L）" value={space} onChange={(space) => change({ space })} />
        </div>
        <small>
          {month.budget ? '今月の残り ' + yen(month.left) : '月予算が未設定のため5,000円で開始'}
          。試算用の予算です。空き0は制限なし。
        </small>
        <div className="pl-actions">
          <button className="pl-primary" onClick={suggest}>
            予算内で選ぶ
          </button>
          <button onClick={() => change({ lines: [] })}>選択をクリア</button>
        </div>
        <h2>不足分から選ぶ</h2>
        <small>仮商品と単価は例です。購入済みの商品は除き、備蓄日数が短い品目から提案します。</small>
        {offers
          .filter((r) => !r.checked)
          .map((r) => {
            const line = lineByKey.get(r.key);
            return (
              <div className="pl-item" key={r.key}>
                <div className="pl-line">
                  <b>{r.name}</b>
                  <small>
                    {r.waiting > 0 && '未入庫 ' + r.waiting + r.unit + ' を除く ・ '}
                    {r.example ? '仮商品 ・ ' : ''}上限 {r.max}
                    {r.unit}
                  </small>
                </div>
                {(!r.lot || r.lot.needsVerification) && (
                  <small>内容量や期限の確認が必要なため、日数には含みません。</small>
                )}
                <div className="pl-line">
                  <Field
                    label="単価（円）"
                    name={r.name + 'の単価（円）'}
                    value={line?.price ?? r.price}
                    max={1e8}
                    onChange={(price) => patch(r, { price })}
                  />
                  <Stepper
                    name={r.name + 'の数量'}
                    value={line?.count || 0}
                    max={r.max}
                    onChange={(count) => patch(r, { count })}
                  />
                </div>
              </div>
            );
          })}
        {!offers.some((r) => !r.checked) && <p>未購入の不足品はありません。</p>}
        {stale && (
          <button
            onClick={() =>
              change({
                lines: offers
                  .filter((r) => !r.checked && lineByKey.has(r.key))
                  .map((r) => ({
                    ...lineByKey.get(r.key),
                    count: Math.min(r.max, lineByKey.get(r.key).count),
                  })),
              })
            }
          >
            現在の候補で再調整
          </button>
        )}
        {problems.map((p) => (
          <p role="alert" key={p}>
            {p}
          </p>
        ))}
        <div className="pl-line">
          <b>合計 {yen(total)}</b>
          <span>残り {yen(limit - total)}</span>
        </div>
        <div className="pl-actions">
          <button className="pl-primary" disabled={!valid} onClick={() => confirm(true)}>
            買い物リストに反映
          </button>
        </div>
        {confirming && (
          <div className="pl-note">
            <p>
              未購入の候補を今回の数量に置き換えます。選ばなかった候補は0、購入済みと実在庫はそのままです。
            </p>
            <div className="pl-actions">
              <button onClick={() => confirm(false)}>戻る</button>
              <button
                disabled={!valid}
                onClick={() => {
                  setState((old) => commitShopping(old, offers, draft, today));
                  setPage('inventory', { target: 'shopping' });
                  setToast('購入予定を更新しました');
                }}
              >
                確定して買い物へ
              </button>
            </div>
          </div>
        )}
      </section>
      {!empty && !stale && !lines.some((l) => l.count && !l.price) && (
        <Year {...{ summary, today, offers, draft, month, state, setState, setToast, setPage }} />
      )}
      <section className="pl-card">
        <h2>購入案を比較</h2>
        <small>保存した案も今の在庫で再計算します。水・食料・トイレの順に表示します。</small>
        {['A', 'B', 'C'].map((id) => {
          const b = slots.find((x) => x.slot === id);
          const result = b && pricePlan(state, offers, b, today);
          return (
            <div className="pl-line pl-item" key={id}>
              <button aria-pressed={slot === id} onClick={() => select(id)}>
                案{id}
              </button>
              {b ? (
                <>
                  <div>
                    {result.stale ? '再調整が必要' : yen(result.total)}
                    <small>
                      {!result.stale &&
                        metrics.map(([k]) => formatDays(result.after[k])).join(' / ') + ' 日'}
                    </small>
                  </div>
                  <button
                    onClick={() => {
                      edit(b);
                      select(id);
                      confirm(false);
                      setToast('案' + id + 'を読み込みました');
                      window.scrollTo(0, 0);
                    }}
                  >
                    読込
                  </button>
                </>
              ) : (
                <small>未保存</small>
              )}
            </div>
          );
        })}
        <button
          disabled={!valid}
          onClick={() => {
            savePlans(setState, (p) => ({
              budgets: replaceBy(p.budgets, 'slot', { ...draft, slot, date: today }),
            }));
            setToast('案' + slot + 'を保存しました');
          }}
        >
          案{slot}に{slots.some((x) => x.slot === slot) ? '上書き' : ''}保存
        </button>
      </section>
    </>
  );
}

function Year({ summary, today, offers, draft, month, state, setState, setToast, setPage }) {
  const [budget, setBudget] = useState(month.budget || draft.limit);
  const { months, remaining } = yearPlan(summary, today, offers, draft, budget);
  const events = purchaseEvents(months, today);
  const conflicts = state.ops.events.filter(
    (e) =>
      !e.done &&
      e.kind === '購入' &&
      e.name.startsWith('購入計画 ') &&
      events.some((x) => e.date === x.date),
  );
  const blocked =
    months.some((m) => m.unknown || m.storageProblem || m.cost > m.available) ||
    remaining.length > 0 ||
    state.ops.events.length + events.length > 200;
  const disabled = blocked || conflicts.length > 0 || !events.length;
  return (
    <details className="pl-card">
      <summary>12か月に分けて購入する</summary>
      <Field label="翌月以降の月予算（円）" value={budget} max={1e9} onChange={setBudget} />
      <small>
        初月は今回の予算を使います。登録品の期限月に同額の更新費を先に確保し、選択した品物を購入可能な月に割り当てます。余りは翌月に繰り越します。購入分の収納量は累積し、消費で空きが増える想定は含めません。
      </small>
      {months.map((m) => (
        <div className="pl-item" key={m.month}>
          <div className="pl-line">
            <b>{m.month}</b>
            <span>
              {yen(m.cost + m.planned)} / {yen(m.available)}
            </span>
          </div>
          <small>
            繰越 {yen(m.carry)} ・ 月末残高 {yen(m.balance)}
          </small>
          {m.storageProblem && (
            <small role="alert">
              {m.excess === null ? '収納量が不明です' : '収納が ' + Number(m.excess.toFixed(3)) + 'L 不足'}
            </small>
          )}
          <Bar value={m.cost + m.planned} base={m.cost} max={m.available} />
          {!!m.names.length && (
            <small>
              更新 {yen(m.cost)} {m.unknown ? '・単価不明 ' + m.unknown + '件' : ''}
              {m.cost > m.available ? ' ・ 予算超過' : ''}
            </small>
          )}
          <small>{m.purchases.map((l) => l.name + ' ×' + l.count + l.unit).join('、')}</small>
        </div>
      ))}
      {!!remaining.length && (
        <p role="alert">未割当　{remaining.map((l) => l.name + ' ×' + l.count + l.unit).join('、')}</p>
      )}
      <small>予定は初月が今日、翌月からは毎月1日です。予算設定と在庫は変わりません。</small>
      {blocked && (
        <small>
          収納不足・予算超過・単価不明・未割当がある場合や予定の上限200件を超える場合は登録できません。
        </small>
      )}
      {conflicts.length > 0 ? (
        <button onClick={() => setPage('calendar')}>登録済みの予定を確認</button>
      ) : (
        <button
          disabled={disabled}
          onClick={() => {
            setState((old) => ({ ...old, ops: { ...old.ops, events: [...old.ops.events, ...events] } }));
            setToast('購入予定を登録しました');
          }}
        >
          {events.length}か月分をカレンダーに登録
        </button>
      )}
    </details>
  );
}
