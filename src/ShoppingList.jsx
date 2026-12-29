import { useMemo, useState } from 'react';
import { monthReport, withinBudget, alternatives } from './insights.js';
import { updateOps } from './operations.js';
import { householdShopping, receiptRows, receiveLot } from './shopping.js';
import { FamilyShare } from './FamilyShare.jsx';

const gap = ({ key, missing }) =>
  key === 'water' ? missing / 1000 + 'L' : Math.ceil(missing) + (key === 'food' ? 'g相当' : '回分');
const category = { water: 'water', food: 'food', toilet: 'hygiene' };
export function ShoppingList({ state, summary, projection, today, setModal, setState, setToast }) {
  const { rows: candidates, unmatched: gaps } = useMemo(
    () => householdShopping(state, summary, projection, today),
    [state, summary, projection, today],
  );
  const [blank, change] = useState('');
  const saved = new Map((state.householdTools?.shopping || []).map((r) => [r.key, r]));
  const rows = receiptRows(candidates, summary.rows, saved.values());
  const owner = (r) => saved.get(r.key)?.owner || '';
  const amount = (r) =>
    r.waiting || Math.min(Math.ceil(r.quantity), saved.get(r.key)?.count ?? Math.ceil(r.quantity));
  const unmatched = gaps
    .map((g) => {
      const r = rows.find((row) => row.key === 'plan:' + g.key);
      if (!r) return g;
      const planned = amount(r) + (saved.get(r.key)?.nextCount || 0);
      const units = r.lot.volumeMl || r.lot.foodWeightG || r.lot.toiletUsesPerUnit;
      return { ...g, missing: g.missing - planned * units };
    })
    .filter((g) => g.missing > 0);
  const price = (r) => saved.get(r.key)?.price ?? r.lot?.price ?? 0;
  const month = monthReport(state, today.slice(0, 7));
  function save(patches) {
    setState((old) => {
      const next = new Map(old.householdTools.shopping.map((r) => [r.key, r]));
      for (const [r, patch] of patches)
        next.set(r.key, {
          count: amount(r),
          owner: owner(r),
          ...next.get(r.key),
          key: r.key,
          date: today,
          ...patch,
        });
      return { ...old, householdTools: { ...old.householdTools, shopping: [...next.values()] } };
    });
  }
  const patch = (r, data) => save([[r, data]]);
  const checked = rows.filter((r) => r.waiting);
  const toBuy = rows.filter((r) => !r.waiting);
  function receive() {
    if (!confirm(checked.length + '件を入力した期限・単価で一括入庫しますか？')) return;
    let next = state;
    for (const r of checked) {
      const entry = saved.get(r.key);
      next = receiveLot(
        next,
        {
          ...r.lot,
          expiry: entry.expiry || '',
          expiryMode: entry.expiry ? 'dated' : 'unknown',
          expiryKind: 'unknown',
          opened: false,
          lastChecked: today,
          nextCheck: undefined,
          quantity: amount(r),
          purchaseFrom: entry.store || '',
          price: price(r),
          target: 0,
          rotationReminderDate: '',
          note: '',
        },
        {
          today,
          sourceLot: r.lot,
          purchased: true,
          shoppingKey: r.key,
          requests: r.requests,
          note: '購入チェックから入庫',
        },
      );
    }
    setState(() => next);
    setToast('チェックした商品を入庫しました');
  }
  const lines = toBuy
    .filter(amount)
    .map((r) => r.name + '　' + amount(r) + r.unit + (owner(r) ? ' ／ 担当 ' + owner(r) : ''));
  function saveAssignments() {
    save(rows.map((r) => [r, {}]));
    setToast('今日の購入数と担当を保存しました');
  }
  const total = (items) => items.reduce((sum, r) => sum + price(r) * amount(r), 0).toLocaleString();
  const missingPrice = (items) => items.some((r) => amount(r) && !price(r));
  return (
    <div className="shopping-list">
      <h2 tabIndex={-1}>わが家の買い物</h2>
      <section className="ops">
        <b>
          今月の予算 {month.budget}円 ／ 購入 {month.spent.toLocaleString()}円 ／ 残り{' '}
          {month.left.toLocaleString()}円
        </b>
        <p>数量と担当は自動保存し、未購入分を繰り越します。価格不明分は概算に含みません。</p>
        {state.ops?.scenario && (
          <button onClick={() => updateOps(setState, { scenario: null })}>
            訓練条件（{state.ops.scenario.days}日）を解除
          </button>
        )}
        <button
          disabled={month.left <= 0 || !!checked.length}
          onClick={() => {
            const counts = withinBudget(rows, month.left, price);
            change('');
            save(rows.map((r) => [r, { count: counts.get(r.key) }]));
          }}
        >
          残予算で数量を提案（優先度・単価順）
        </button>
        {!!checked.length && (
          <p>
            未入庫分の金額　{total(checked)}円{missingPrice(checked) && '（単価未登録分を除く）'}。
            入庫後に今月の購入額に加わります。数量を直すには購入済みのチェックを外してください。
          </p>
        )}
        {!!checked.length && (
          <button
            disabled={checked.some(
              (r) =>
                r.lot.needsVerification ||
                (['water', 'food'].includes(r.lot.category) && !saved.get(r.key).expiry),
            )}
            onClick={receive}
          >
            購入済み {checked.length}件を一括入庫
          </button>
        )}
        <small>
          食品・水の一括入庫は新しい期限を入力してください。期限表示のない場合は個別に入庫できます。
        </small>
      </section>
      <details className="ops">
        <summary>月予算の設定・今月の実績</summary>
        <label>
          毎月の予算（円）
          <input
            type="number"
            min="0"
            max="833333"
            value={month.budget || ''}
            onChange={(e) => {
              const annualBudget = Math.max(0, Math.min(833333, Math.floor(+e.target.value))) * 12;
              setState((s) => ({ ...s, preparedness: { ...s.preparedness, annualBudget } }));
            }}
          />
        </label>
        <small>
          入力すると年予算を12か月分に変更します。今月の購入履歴のうち単価未登録分は支出額に含みません。
        </small>
      </details>
      {!!projection.purchasePlan.length && (
        <p>
          {projection.targetDays}日目標まであと　
          {projection.purchasePlan.map((r) => r.label + ' ' + gap(r)).join(' ／ ')}
        </p>
      )}
      <p>
        商品目標と家族の依頼を先に数え、日数目標までの不足分を加えました。今回は買わない物は0にできます。入庫するまで在庫は変わりません。
      </p>
      {rows.map((r) => (
        <article key={r.key}>
          <div>
            <strong>
              {r.name}　{r.waiting ? '購入済み・未入庫 ' + r.waiting : 'あと' + Math.ceil(r.quantity)}
              {r.unit}
            </strong>
            {r.waiting && r.lot.needsVerification && <small>実物を確認し、個別に入庫してください。</small>}
            {!!saved.get(r.key)?.nextCount && (
              <small>
                入庫後の購入予定　{saved.get(r.key).nextCount}
                {r.unit}
              </small>
            )}
            <small>{r.reasons.join('・')}</small>
            <small>{price(r) ? '単価 ' + price(r).toLocaleString() + '円' : '単価未登録'}</small>
            {r.lot && !r.example && (
              <div className="ops">
                <label>
                  <input
                    type="checkbox"
                    disabled={!r.waiting && (!amount(r) || r.lot.needsVerification)}
                    checked={!!r.waiting}
                    onChange={(e) =>
                      patch(r, {
                        checked: e.target.checked,
                        ...(e.target.checked
                          ? { count: amount(r), price: price(r) }
                          : {
                              count: Math.min(
                                Math.ceil(r.quantity),
                                amount(r) + (saved.get(r.key)?.nextCount || 0),
                              ),
                              price: saved.get(r.key)?.nextPrice ?? price(r),
                              nextCount: undefined,
                              nextPrice: undefined,
                            }),
                      })
                    }
                  />
                  購入済み
                </label>
                {!!r.waiting && (
                  <>
                    <label>
                      新しい期限
                      <input
                        type="date"
                        value={saved.get(r.key).expiry || ''}
                        onChange={(e) => patch(r, { expiry: e.target.value })}
                      />
                    </label>
                    <label>
                      購入店
                      <input
                        maxLength={40}
                        value={saved.get(r.key).store || ''}
                        onChange={(e) => patch(r, { store: e.target.value })}
                      />
                    </label>
                    <label>
                      購入単価
                      <input
                        type="number"
                        min="0"
                        value={price(r)}
                        onChange={(e) => patch(r, { price: Math.max(0, +e.target.value) })}
                      />
                    </label>
                  </>
                )}
                {alternatives(r, summary.rows)
                  .slice(0, 3)
                  .map((a) => (
                    <small key={a.id}>
                      同容量候補　{a.name} {a.price || '単価不明'}
                      {a.price ? '円' : ''}（表示・用途を確認）
                    </small>
                  ))}
              </div>
            )}
          </div>
          <label>
            今回
            <input
              aria-label={r.name + 'の購入数'}
              type="number"
              min="0"
              disabled={!!r.waiting}
              max={r.waiting || Math.ceil(r.quantity)}
              value={!r.waiting && blank === r.key ? '' : amount(r)}
              onChange={(e) => {
                change(e.target.value === '' ? r.key : '');
                patch(r, {
                  count: Math.max(0, Math.min(Math.ceil(r.quantity), Math.floor(+e.target.value))),
                });
              }}
            />
            {r.unit}
          </label>
          <label>
            担当
            <input
              type="text"
              aria-label={r.name + 'の担当'}
              maxLength={40}
              value={owner(r)}
              placeholder="共用"
              onChange={(e) => patch(r, { owner: e.target.value })}
            />
          </label>
          <button
            disabled={!amount(r)}
            onClick={() =>
              setModal({
                newLotFrom: r.lot
                  ? {
                      ...r.lot,
                      price: price(r),
                      purchaseFrom: saved.get(r.key)?.store ?? r.lot.purchaseFrom,
                      receiptExpiry: r.waiting ? saved.get(r.key)?.expiry : undefined,
                    }
                  : {
                      name: r.name,
                      category: '',
                      unit: r.unit,
                      target: 0,
                      quantity: 1,
                      tier: 1,
                      price: 0,
                    },
                suggestedQuantity: amount(r),
                purchase: true,
                shoppingKey: r.key,
                requests: r.requests,
              })
            }
          >
            {r.waiting ? '個別に入庫' : '購入して入庫'}
          </button>
        </article>
      ))}
      {unmatched.map((r) => (
        <article key={r.key}>
          <div>
            <strong>
              {r.label}　あと{gap(r)}
            </strong>
            <small>未割り当て分です。商品・内容量を確認して登録してください</small>
          </div>
          <button onClick={() => setModal({ newItemCategory: category[r.key], purchase: true })}>
            {r.label}を登録
          </button>
        </article>
      ))}
      {!rows.length && !unmatched.length && <p>購入候補はありません</p>}
      {!!toBuy.length && (
        <p>
          <b>未購入分の概算　{total(toBuy)}円</b>
          {missingPrice(toBuy) && '（単価未登録分を除く）'}
        </p>
      )}
      {!!rows.length && <button onClick={saveAssignments}>今日の購入数と担当を保存</button>}
      <FamilyShare
        title={'買い物メモ ' + today}
        lines={[...lines, ...unmatched.map((r) => '商品未定・' + r.label + ' ' + gap(r))]}
      />
    </div>
  );
}
