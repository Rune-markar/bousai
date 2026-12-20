import { useMemo, useState } from 'react';
import { updateOps } from './operations.js';
import { StockActions, Batch } from './StockActions.jsx';
import { ShoppingList } from './ShoppingList.jsx';
import { applyStocktake } from './stocktake.js';
import { findInventoryLots } from './inventorySearch.js';

export function InventoryDesk({
  tab,
  setTab,
  projection,
  state,
  summary,
  setState,
  setModal,
  onConsume,
  setPage,
  today,
  setToast,
  query,
  setQuery,
}) {
  const [selected, select] = useState('');
  const [place, setPlace] = useState('');
  const drafts = state.ops?.drafts || [];
  const counts = Object.fromEntries(drafts.filter((d) => d.location === place).map((d) => [d.id, d]));
  const setCounts = (f) =>
    updateOps(setState, {
      drafts: [
        ...drafts.filter((d) => d.location !== place),
        ...Object.values(typeof f === 'function' ? f(counts) : f).filter((d) => d.value !== ''),
      ],
    });
  const descriptions = useMemo(() => new Map(), [summary.rows]);
  const rows = useMemo(
    () => (tab === '在庫' ? findInventoryLots(summary.rows, { query }, descriptions) : []),
    [tab, summary.rows, query, descriptions],
  );
  const lot = rows.find((r) => r.id === selected) || rows[0];
  function count(row, value) {
    setCounts((old) => ({
      ...old,
      [row.id]: {
        ...(old[row.id] || {
          id: row.id,
          previous: row.quantity,
          productId: row.productId,
          location: row.location,
        }),
        value,
      },
    }));
  }
  return (
    <section className="inventory-desk card">
      <div className="desk-tools">
        {tab === '在庫' && (
          <input
            aria-label="全備蓄を検索"
            placeholder="品名・保管場所・バーコードを検索"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <button onClick={() => setModal('new')}>＋ 新規登録</button>
      </div>
      <div className="desk-tools desk-tabs">
        {['在庫', '期限順', '買い物', '履歴', '棚卸し'].map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => {
              if (name === '期限順') setPage('rolling');
              else if (name === '履歴') {
                const h = document.querySelector('.inventory-history-panel');
                h.open = true;
                h.scrollIntoView?.();
                h.querySelector('summary').focus();
              } else setTab(name);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === '買い物' && <button className="pl-jump" onClick={() => setPage('budget')}>購入シミュレーションを開く</button>}
      {tab === '在庫' && <Batch {...{ state, setState, today, setToast, setModal }} />}
      {tab === '在庫' && (
        <div className="desk-columns">
          <div>
            {rows.map((r) => (
              <button key={r.id} aria-pressed={lot?.id === r.id} onClick={() => select(r.id)}>
                {r.name}　{r.quantity}
                {r.unit}　{r.expiry}
              </button>
            ))}
            {!rows.length && '該当する在庫はありません'}
          </div>
          {lot && (
            <aside>
              <b>
                {lot.name} {lot.opened ? '開封済み' : ''}
              </b>
              <StockActions
                key={lot.id}
                lot={state.inventory.find((r) => r.id === lot.id)}
                {...{ state, setState, today, setToast }}
              />
              <p>
                {lot.location || '場所未登録'} ／ {lot.expiry || '期限未登録'}
              </p>
              <button disabled={lot.needsVerification || lot.quantity <= 0} onClick={() => onConsume(lot)}>
                消費・廃棄を記録
              </button>
              <button onClick={() => setModal(lot)}>ロットを編集</button>
              <button onClick={() => setModal({ newLotFrom: lot, suggestedQuantity: 1 })}>補充する</button>
            </aside>
          )}
        </div>
      )}
      {tab === '買い物' && (
        <ShoppingList
          key={today + (state.transactions[0]?.id || '')}
          {...{ state, summary, projection, today, setModal, setState, setToast }}
        />
      )}
      {tab === '棚卸し' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const next = applyStocktake(
                state,
                Object.values(counts).map(({ value, ...c }) => ({
                  ...c,
                  quantity: Number(value),
                })),
                today,
              );
              setState({
                ...next,
                ops: { ...state.ops, drafts: drafts.filter((d) => d.location !== place) },
              });
              setToast('棚卸しを保存しました');
            } catch (error) {
              setToast(error.message);
            }
          }}
        >
          <label>
            保管場所
            <select
              value={place}
              onChange={(e) => {
                setPlace(e.target.value);
              }}
            >
              {[
                ...new Set(['', ...state.inventory.map((r) => r.location), ...drafts.map((d) => d.location)]),
              ].map((p) => (
                <option key={p} value={p}>
                  {p || '場所未登録'}
                </option>
              ))}
            </select>
          </label>
          <p>場所ごとに自動保存・この場所の確認 {Object.keys(counts).length}件</p>
          <details className="ops">
            <summary>
              差異だけを確認（{Object.values(counts).filter((c) => c.previous !== Number(c.value)).length}件）
            </summary>
            {Object.values(counts)
              .filter((c) => c.previous !== Number(c.value))
              .map((c) => (
                <p key={c.id}>
                  {state.inventory.find((r) => r.id === c.id)?.name || '削除済み'}　{c.previous} → {c.value}
                </p>
              ))}
            <button type="button" onClick={() => setCounts({})}>
              この場所の入力を消去
            </button>
          </details>
          {state.inventory
            .filter((r) => r.location === place)
            .map((r) => (
              <label key={r.id}>
                {r.name}　{r.expiry}（登録 {r.quantity}
                {r.unit}）
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="確認した数量"
                  value={counts[r.id]?.value ?? ''}
                  onChange={(e) => count(r, e.target.value)}
                />
              </label>
            ))}
          <button disabled={!Object.keys(counts).length || Object.values(counts).some((c) => c.value === '')}>
            確認した数量を保存
          </button>
        </form>
      )}
    </section>
  );
}
