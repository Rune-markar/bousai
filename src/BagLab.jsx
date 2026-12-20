import { useState } from 'react';
import { LiveResult, Stepper, Field } from './PlanControls.jsx';
import { newBag, bagStock, practiceGear, bagResult, suggestBag, pendingEssentials } from './bagPlans.js';
import { savePlans, replaceBy } from './planState.js';
import { packingVolumeForItem } from './packing.js';

const color = (i) => ['#287567', '#a85521', '#486eab', '#824f81', '#726628'][i % 5];
const liters = (v) => Math.round(v / 10) / 100 + 'L';
export default function BagLab(props) {
  const { state, summary } = props;
  const [who, select] = useState(() =>
    state.plans.bags.length || bagStock(state, summary, 1).length ? 1 : 0,
  );
  const [drafts, change] = useState({});
  const remember = (member, draft) => change((prev) => ({ ...prev, [member]: draft }));
  return (
    <>
      <div className="pl-actions">
        {[...Array(Math.min(12, Math.max(1, Math.round(state.household))) + 1).keys()].map((n) => (
          <button key={n} aria-pressed={n === who} onClick={() => select(n)}>
            {n ? state.plans.bags.find((b) => b.member === n)?.name || '家族' + n : '練習用'}
          </button>
        ))}
      </div>
      <Pack key={who} member={who} savedDraft={drafts[who]} updateDraft={remember} {...props} />
    </>
  );
}
function Pack({ state, summary, setState, setPage, setToast, today, member, savedDraft, updateDraft }) {
  const practice = !member;
  const stock = practice ? practiceGear : bagStock(state, summary, member);
  const bag = practice ? null : state.plans.bags.find((b) => b.member === member);
  const draft = savedDraft ||
    bag || { ...newBag(state, member), ...(practice ? { capacity: 5, maxKg: 3, empty: 350 } : {}) };
  const edit = (patch) => updateDraft(member, { ...draft, ...patch });
  const { items, used, capacity, weight, missingWeight, canSave } = bagResult(draft, stock);
  const { chosen: suggested, skipped } = suggestBag(stock, draft, today);
  const compared = bagResult({ ...draft, items: suggested }, stock);
  const required = pendingEssentials(state);
  const overWeight = draft.maxKg > 0 && weight > draft.maxKg * 1000;
  const remove = (id) => edit({ items: draft.items.filter((i) => i.id !== id) });
  const record = () => {
    updateDraft(member, null);
    savePlans(setState, (p) => ({
      bags: items.length
        ? replaceBy(p.bags, 'member', { ...draft, items })
        : p.bags.filter((b) => b.member !== member),
    }));
    setToast(items.length ? 'バッグ案を保存しました' : 'バッグ案を解除しました');
  };
  return (
    <>
      {practice && (
        <p className="pl-note">
          練習用の品物です。＋で詰め、色の付いた品物を押すと外せます。家族の欄では実在庫を使えます。
        </p>
      )}
      <section className="pl-score">
        <div className="pl-line" aria-live="polite">
          <div>
            <small>使用量 ／ 有効容量</small>
            <strong>
              {liters(used)} / {liters(capacity)}
            </strong>
          </div>
          <div>
            <small>{missingWeight ? '入力済みの重量' : '総重量'}</small>
            <b>
              {weight}g{draft.maxKg > 0 ? ' / ' + draft.maxKg + 'kg' : ''}
            </b>
          </div>
        </div>
        {!!overWeight && (
          <b role="alert">目標重量を {Math.round(weight - draft.maxKg * 1000)}g 超えています</b>
        )}
        <div className="pl-blocks" aria-label="容量の内訳">
          {items.map((item, i) => (
            <span
              key={item.id}
              style={{
                background: color(i),
                flexBasis: (100 * item.ml) / Math.max(1, capacity, used) + '%',
              }}
            />
          ))}{' '}
        </div>
        <div className="pl-pack" aria-label="バッグの中身">
          {items.map((item, i) => (
            <button
              key={item.id}
              style={{ background: color(i) }}
              onClick={() => remove(item.id)}
              aria-label={item.name + 'を外す'}
            >
              {item.name} ×{item.count}（{liters(item.ml)}） ×
            </button>
          ))}
          {!items.length && <span>品物を選んでください</span>}
        </div>
        <small>
          詰めやすさを考慮し容量の85%で試算。
          {used > capacity ? liters(used - capacity) + ' 超過' : '空き ' + liters(capacity)}
        </small>
        {missingWeight && <small>本体または品物の重さが未入力です。総重量は未確定です。</small>}
      </section>
      <LiveResult>
        {liters(used)} / {liters(capacity)} ・ {weight}g{overWeight ? ' 超過' : ''}
        {missingWeight ? '+未入力' : ''}
      </LiveResult>
      <section className="pl-card">
        <div className="pl-fields" key={member}>
          {!practice && (
            <label>
              持つ人
              <input value={draft.name} maxLength={30} onChange={(e) => edit({ name: e.target.value })} />
            </label>
          )}
          <Field
            label="容量（L）"
            value={draft.capacity}
            min={1}
            max={100}
            onChange={(capacity) => edit({ capacity })}
          />
          <Field
            label="本体重量（g）"
            value={draft.empty}
            max={20000}
            onChange={(empty) => edit({ empty })}
          />
          <Field
            label="目標重量（kg）"
            value={draft.maxKg}
            step={0.1}
            max={100}
            onChange={(maxKg) => edit({ maxKg })}
          />
        </div>
        <small>重さ0は未設定。容量は推定値を含みます。実際に詰めて背負えるか確認してください。</small>
        <div className="pl-actions">
          <button
            disabled={!suggested.length}
            onClick={() =>
              edit({
                items: [
                  ...suggested,
                  ...draft.items
                    .filter((i) => i.grams && !suggested.some((r) => r.id === i.id))
                    .map((i) => ({ ...i, count: 0 })),
                ],
              })
            }
          >
            自動案を試す（{liters(compared.used)}）
          </button>
          <button disabled={!draft.items.length} onClick={() => edit({ items: [] })}>
            空にする
          </button>
        </div>
        {!!skipped.length && <small>自動案で見送り　{skipped.join('、')}</small>}
        {items
          .filter((i) => i.conflict)
          .map((i) => (
            <p role="alert" key={i.id}>
              {i.name} の在庫・期限を再確認してください。
              <button onClick={() => remove(i.id)}>案から外す</button>
            </p>
          ))}
        {stock.map((r) => {
          const item = draft.items.find((i) => i.id === r.id) || {
            id: r.id,
            count: 0,
            name: r.name,
            grams: r.grams || 0,
          };
          const update = (p) =>
            edit({
              items: [...draft.items.filter((i) => i.id !== item.id), { ...item, ...p }].sort((a, b) =>
                a.id.localeCompare(b.id),
              ),
            });
          return (
            <div key={r.id} className="pl-item">
              <div className="pl-line">
                <b>{r.name}</b>
                <Stepper
                  name={r.name}
                  value={item.count}
                  max={Math.min(r.quantity, 1000)}
                  onChange={(count) => update({ count })}
                />
              </div>
              <small>
                残り {r.quantity - item.count}
                {r.unit}　1{r.unit} 約{liters(packingVolumeForItem(r).ml)}
                {r.reserved ? ' ・ 他の人に' + r.reserved + r.unit : ''} {r.expiry || ''}
              </small>
              {(!!item.count || draft.maxKg > 0) && (
                <Field
                  label={r.name + ' 1' + r.unit + 'の重さ（g）'}
                  value={item.grams}
                  onChange={(grams) => update({ grams })}
                />
              )}
            </div>
          );
        })}
        {!stock.length && <button onClick={() => setPage('inventory')}>備蓄品を登録する</button>}
        {!practice && (
          <>
            <small>
              使用可能な在庫から家族の除外食品と他の人の割当分を除いています。保存すると他の人の在庫から割当分を差し引きます。
            </small>
            {!canSave && <p role="alert">容量・重量・在庫の範囲で数量を調整してください。</p>}
            <button className="pl-primary" disabled={!canSave || (!bag && !items.length)} onClick={record}>
              {items.length ? 'この人のバッグ案を保存' : '保存した割当を解除'}
            </button>
          </>
        )}
      </section>
      <section className="pl-card">
        <h2>実物の確認</h2>
        <p>一次バッグの未確認品　{required.map((r) => r.name).join('・') || 'なし'}</p>
        <button onClick={() => setPage('bags')}>避難バッグで確認する</button>
      </section>
    </>
  );
}
