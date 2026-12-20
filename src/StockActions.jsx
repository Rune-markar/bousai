import { useState } from 'react';
import BarcodeScanner from './BarcodeScanner.jsx';
import { compatible, moveStock, mergeStock } from './stockOperations.js';
import { parseExpiry, parseReceipt } from './operations.js';
import { CATEGORY_META, uid } from './domain.js';
import { receiveLot } from './shopping.js';

function ReadImage({ onText, label }) {
  const [status, show] = useState('');
  async function read(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    show('読み取り中…');
    let worker;
    try {
      const { createWorker } = await import('tesseract.js');
      const base = new URL(import.meta.env.BASE_URL + 'ocr/', location.href).href;
      worker = await createWorker('jpn', 1, {
        workerPath: base + 'worker.min.js',
        workerBlobURL: false,
        corePath: base + 'tesseract-core-lstm.wasm.js',
        langPath: base.slice(0, -1),
        errorHandler: () => show('読み取れません。手入力してください。'),
      });
      const { data } = await worker.recognize(file);
      show(onText(data.text) || '候補を実物と照合してください');
    } catch {
      show('読み取れません。手入力してください。');
    } finally {
      await worker?.terminate();
    }
  }
  return (
    <label>
      {label}（端末内で処理）
      <input type="file" accept="image/*" disabled={status === '読み取り中…'} onChange={read} />
      <small aria-live="polite">{status}</small>
    </label>
  );
}
export function LotExtras({ form, setForm }) {
  const [boxes, change] = useState(1);
  const [expiry, suggest] = useState('');
  const set = (patch) => setForm((old) => ({ ...old, ...patch }));
  return (
    <details className="ops">
      <summary>箱数換算・開封状態・期限の撮影・調理資源</summary>
      <div className="ops-grid">
        <label>
          1箱の入数
          <input
            type="number"
            min="1"
            max="100000"
            value={form.caseSize ?? 1}
            onChange={(e) => set({ caseSize: e.target.value })}
          />
        </label>
        <label>
          箱数
          <input type="number" min="1" value={boxes} onChange={(e) => change(e.target.value)} />
        </label>
        <button
          type="button"
          disabled={!(boxes >= 1)}
          onClick={() => set({ quantity: boxes * (form.caseSize || 1) })}
        >
          在庫数を{boxes * (form.caseSize || 1)}
          {form.unit}に換算
        </button>
      </div>
      <label>
        <input type="checkbox" checked={!!form.opened} onChange={(e) => set({ opened: e.target.checked })} />
        開封済み（在庫数に残量を小数で入力）
      </label>
      {form.category === 'food' && (
        <div className="ops-grid">
          {[
            ['cookWater', '水 mL'],
            ['cookFuel', '燃料 g'],
            ['cookWh', '電力 Wh'],
          ].map(([k, label]) => (
            <label key={k}>
              1{form.unit}の調理用{label}
              <input
                type="number"
                min="0"
                max="1000000"
                step="any"
                value={form[k] || ''}
                onChange={(e) => set({ [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
      <ReadImage
        label="期限の写真"
        onText={(s) => {
          const d = parseExpiry(s);
          suggest(d);
          return d ? '' : '年月日を判別できません。手入力してください';
        }}
      />
      {expiry && (
        <button
          type="button"
          onClick={() => {
            set({ expiry, expiryMode: 'dated' });
            suggest('');
          }}
        >
          {expiry} を期限として使う
        </button>
      )}
    </details>
  );
}
export function StockActions({ state, setState, today, lot, setToast }) {
  const [place, to] = useState(''),
    [n, count] = useState(1);
  const matches = state.inventory.filter((b) => compatible(lot, b));
  function apply(f) {
    try {
      setState(f());
      setToast('在庫を更新しました');
    } catch (e) {
      setToast(e.message);
    }
  }
  return (
    <details className="ops">
      <summary>移動・開封{matches.length ? '・統合候補 ' + matches.length + '件' : ''}</summary>
      <label>
        対象数量（残り {lot.quantity}
        {lot.unit}）
        <input
          type="number"
          step="any"
          min="0"
          max={lot.quantity}
          value={n}
          onChange={(e) => count(e.target.value)}
        />
      </label>
      <label>
        移動先
        <input value={place} placeholder="車・避難バッグなど" onChange={(e) => to(e.target.value)} />
      </label>
      <button
        disabled={!place.trim() || place.trim() === lot.location}
        onClick={() => apply(() => moveStock(state, lot, +n, place, today))}
      >
        指定数を移動
      </button>
      <button onClick={() => apply(() => moveStock(state, lot, +n, lot.location, today, !lot.opened))}>
        指定数を{lot.opened ? '未開封' : '開封済み'}にする
      </button>
      {matches.map((b) => (
        <button
          key={b.id}
          onClick={() =>
            confirm('数量と目標数を合算し、同一商品・期限・場所のロットをまとめますか？') &&
            apply(() => mergeStock(state, lot, b, today))
          }
        >
          同条件の{b.quantity}
          {b.unit}と統合
        </button>
      ))}
    </details>
  );
}
export function Batch({ state, setState, today, setToast, setModal }) {
  const [rows, write] = useState([]),
    [raw, enter] = useState(''),
    [store, shop] = useState(''),
    [scanning, toggle] = useState(false);
  const master = [...new Map(state.inventory.map((r) => [r.productId, r])).values()];
  function add(p = {}) {
    const known = master.find((r) => p.barcode && r.barcode === p.barcode);
    const row = {
      ...p,
      ...known,
      quantity: p.quantity || 1,
      expiry: '',
      expiryKind: 'unknown',
      opened: false,
      expiryMode: 'unknown',
      id: uid(),
      name: known?.name || p.name || '',
      total: p.total || known?.price || p.price || 0,
    };
    return row;
  }
  const update = (id, patch) =>
    write((old) => old.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  function register(e) {
    e.preventDefault();
    let next = state;
    for (const row of rows) {
      const sourceLot = next.inventory.find(
        (r) => r.productId === row.productId || (row.barcode && row.barcode === r.barcode),
      );
      const values = {
        ...row,
        ...sourceLot,
        expiry: row.expiry,
        expiryKind: 'unknown',
        opened: false,
        quantity: +row.quantity,
        price: row.total / row.quantity,
        purchaseFrom: store,
        expiryMode: row.expiry ? 'dated' : 'unknown',
        target: 0,
        location: row.location || '',
        note: '',
        lastChecked: today,
        nextCheck: undefined,
        verificationStatus: undefined,
        verificationReason: undefined,
      };
      if (sourceLot && sourceLot.name !== row.name)
        return setToast('同じバーコードの品名と分類を確認してください');
      if (!values.name.trim() || !Number.isFinite(values.price) || values.quantity <= 0)
        return setToast('品名・価格・数量を確認してください');
      next = receiveLot(next, values, {
        today,
        purchased: true,
        sourceLot,
        shoppingKey: sourceLot ? 'stock:' + sourceLot.productId : undefined,
        note: 'まとめて購入',
      });
    }
    setState(next);
    write([]);
    enter('');
    toggle(false);
    setToast('まとめて入庫しました');
  }
  return (
    <details className="ops">
      <summary>
        まとめて登録・レシート・商品マスター{rows.length ? '（候補 ' + rows.length + '件）' : ''}
      </summary>
      <div className="ops-grid">
        <select
          aria-label="商品マスター"
          value=""
          onChange={(e) => {
            const r = master.find((r) => r.id === e.target.value);
            if (r) setModal({ newLotFrom: r, suggestedQuantity: 1 });
          }}
        >
          <option value="">登録済みの商品から補充</option>
          {master.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} {r.packageSize} {r.barcode}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => toggle(!scanning)}>
          {scanning ? '連続読取を終了' : 'バーコード連続読取'}
        </button>
      </div>
      {scanning && (
        <p>
          商品を順にかざしてください。同じ番号が続く場合は候補の数量を変更してください。未登録の番号は商品情報サービスに照会します。
        </p>
      )}
      {scanning && (
        <BarcodeScanner
          continuous
          localProducts={master}
          onDetected={(code) => write((old) => [...old, add({ barcode: code })])}
          onProduct={(p) =>
            write((old) =>
              old.map((r) =>
                r.barcode === p.barcode && !r.name
                  ? {
                      ...r,
                      name: p.name || '',
                      brand: p.brand,
                      category: p.category,
                      foodWeightG: p.foodWeightG,
                      volumeMl: p.volumeMl,
                    }
                  : r,
              ),
            )
          }
        />
      )}
      <ReadImage
        label="レシートの写真"
        onText={(s) => {
          enter(s);
          return '品名・数量・金額を確認して候補に追加してください';
        }}
      />
      <label>
        品名 数量× 行合計（数量省略時は1）
        <textarea value={raw} placeholder="保存食 3個 600" onChange={(e) => enter(e.target.value)} />
      </label>
      <button
        type="button"
        disabled={!parseReceipt(raw).length}
        onClick={() => {
          write([...rows, ...parseReceipt(raw).map(add)]);
          enter('');
        }}
      >
        読取候補を追加（{parseReceipt(raw).length}件）
      </button>
      <button type="button" onClick={() => write([...rows, add()])}>
        手入力で追加
      </button>
      {!!rows.length && (
        <form onSubmit={register}>
          <label>
            購入店
            <input value={store} onChange={(e) => shop(e.target.value)} maxLength={40} />
          </label>
          <p>
            確定まで未登録です。分類・内容量・期限と合計金額を確認してください。不明な項目は入庫後に編集できます。
          </p>
          {rows.map((r) => (
            <fieldset key={r.id} className="ops-grid">
              <legend>{r.barcode || '候補'}</legend>
              <label>
                商品名
                <input
                  required
                  value={r.name}
                  readOnly={!!r.productId}
                  onChange={(e) => update(r.id, { name: e.target.value })}
                />
              </label>
              <label>
                分類
                <select
                  required
                  disabled={!!r.productId}
                  value={r.category || ''}
                  onChange={(e) => update(r.id, { category: e.target.value })}
                >
                  <option value="">選択</option>
                  {Object.entries(CATEGORY_META).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                数量
                <input
                  type="number"
                  required
                  min="1"
                  value={r.quantity}
                  onChange={(e) => update(r.id, { quantity: e.target.value })}
                />
              </label>
              <label>
                行合計（円）
                <input
                  type="number"
                  required
                  min="0"
                  value={r.total}
                  onChange={(e) => update(r.id, { total: e.target.value })}
                />
              </label>
              <label>
                期限
                <input
                  type="date"
                  value={r.expiry}
                  onChange={(e) => update(r.id, { expiry: e.target.value })}
                />
              </label>
              <button type="button" onClick={() => write(rows.filter((x) => x.id !== r.id))}>
                候補から外す
              </button>
            </fieldset>
          ))}
          <button>
            {rows.length}件・{rows.reduce((sum, r) => sum + Number(r.total), 0)}円を確認して一括入庫
          </button>
        </form>
      )}
    </details>
  );
}
