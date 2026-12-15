import { useMemo, useState } from 'react';
import { householdShopping } from './shopping.js';
import { FamilyShare } from './FamilyShare.jsx';

const gap = ({ key, missing }) =>
  key === 'water' ? missing / 1000 + 'L' : Math.ceil(missing) + (key === 'food' ? 'g相当' : '回分');
const category = { water: 'water', food: 'food', toilet: 'hygiene' };
export function ShoppingList({ state, summary, projection, today, setModal, setState, setToast }) {
  const { rows, unmatched } = useMemo(
    () => householdShopping(state, summary, projection, today),
    [state, summary, projection, today],
  );
  const [counts, change] = useState({});
  const [owners, assign] = useState({});
  const saved = new Map(
    (state.householdTools?.shopping || []).filter((r) => r.date === today).map((r) => [r.key, r]),
  );
  const owner = (r) => owners[r.key] ?? saved.get(r.key)?.owner ?? '';
  const amount = (r) =>
    Math.min(
      Math.ceil(r.quantity),
      Math.max(0, Math.floor(Number(counts[r.key] ?? saved.get(r.key)?.count ?? Math.ceil(r.quantity)) || 0)),
    );
  const lines = rows
    .filter(amount)
    .map((r) => r.name + '　' + amount(r) + r.unit + (owner(r) ? ' ／ 担当 ' + owner(r) : ''));
  function saveAssignments() {
    const shopping = rows.map((r) => ({ key: r.key, owner: owner(r).trim(), count: amount(r), date: today }));
    setState((old) => ({ ...old, householdTools: { ...old.householdTools, shopping } }));
    setToast('今日の購入数と担当を保存しました');
  }
  const total = rows.reduce((sum, r) => sum + (r.lot?.price || 0) * amount(r), 0);
  const missingPrice = rows.some((r) => amount(r) && !r.lot?.price);
  return (
    <div className="shopping-list">
      <h2 tabIndex={-1}>わが家の買い物</h2>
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
              {r.name}　あと{Math.ceil(r.quantity)}
              {r.unit}
            </strong>
            <small>{r.reasons.join('・')}</small>
            <small>{r.lot?.price ? '単価 ' + r.lot.price.toLocaleString() + '円' : '単価未登録'}</small>
          </div>
          <label>
            今回
            <input
              aria-label={r.name + 'の購入数'}
              type="number"
              min="0"
              max={Math.ceil(r.quantity)}
              value={counts[r.key] === '' ? '' : amount(r)}
              onChange={(e) => change({ ...counts, [r.key]: e.target.value })}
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
              onChange={(e) => assign({ ...owners, [r.key]: e.target.value })}
            />
          </label>
          <button
            disabled={!amount(r)}
            onClick={() =>
              setModal({
                newLotFrom: r.lot || {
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
            購入して入庫
          </button>
        </article>
      ))}
      {unmatched.map((r) => (
        <article key={r.key}>
          <div>
            <strong>
              {r.label}　あと{gap(r)}
            </strong>
            <small>商品・内容量を確認して登録してください</small>
          </div>
          <button onClick={() => setModal({ newItemCategory: category[r.key] })}>{r.label}を登録</button>
        </article>
      ))}
      {!rows.length && !unmatched.length && <p>購入候補はありません</p>}
      {!!rows.length && (
        <p>
          <b>今回の概算　{total.toLocaleString()}円</b>
          {missingPrice && '（単価未登録分を除く）'}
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
