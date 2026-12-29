import { useState, useEffect } from 'react';
import { APP_ENVIRONMENT } from './appEnvironment.js';
import { placeSummary } from './householdPlan.js';
import { allocateInventoryTargets } from './domain.js';
import { createTransaction } from './state.js';
import { updateOps, availableDays } from './operations.js';
import { formatDays } from './formatStockpile.js';

const key = APP_ENVIRONMENT.storageKey + '-emergency-card';
function saved() {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return typeof v?.text === 'string' ? v.text : '';
  } catch {
    return '';
  }
}
export function OfflineCard() {
  const [card, read] = useState(saved);
  const [msg, show] = useState('');
  useEffect(() => {
    const update = () => read(saved());
    window.addEventListener('storage', update);
    window.addEventListener('sonae-card', update);
    return () => {
      window.removeEventListener('storage', update);
      window.removeEventListener('sonae-card', update);
    };
  }, []);
  return card ? (
    <details className="ops offline-card" onToggle={() => read(saved())}>
      <summary>保存済みの緊急カードを開く</summary>
      <p style={{ whiteSpace: 'pre-wrap' }}>{card}</p>
      <button
        onClick={() => {
          try {
            if (confirm('この端末のカードを消去しますか？')) {
              localStorage.removeItem(key);
              window.dispatchEvent(new Event('sonae-card'));
              read('');
            }
          } catch {
            show('消去できませんでした');
          }
        }}
      >
        端末から消去
      </button>
      {msg}
    </details>
  ) : null;
}
export function Crisis({ state, setState, today, summary, setPage }) {
  const [fields, select] = useState([]),
    [message, notify] = useState('');
  const [usage, reportUsage] = useState('');
  const [lotId, selectLot] = useState('');
  const stocked = summary.rows.filter((r) => r.quantity > 0);
  const selected = stocked.find((r) => r.id === lotId);
  const data = {
    連絡先: [state.contact.name, state.contact.phone].filter(Boolean).join(' '),
    '避難先・集合場所': placeSummary(state.contact).description,
    メモ: state.contact.note,
    備蓄: summary.rows
      .filter((r) => r.quantity)
      .map(
        (r) =>
          r.name +
          ' ' +
          r.quantity +
          r.unit +
          ' ' +
          r.location +
          ' ' +
          (r.expiry || '期限未登録') +
          (r.isExpired || r.needsVerification ? ' 要確認' : ''),
      )
      .join('\n'),
  };
  const text = [today + ' 保存時点', ...fields.map((f) => f + '\n' + (data[f] || '未登録'))].join('\n\n');
  function consume(e) {
    e.preventDefault();
    const n = Number(new FormData(e.target).get('amount'));
    const lot = state.inventory.find((r) => r.id === selected?.id);
    if (!lot || !(n > 0 && n <= lot.quantity)) return reportUsage('残量以内で入力してください');
    const detail = [
      lot.name,
      lot.location,
      lot.expiry,
      (selected.isExpired || selected.needsVerification) && '要確認',
    ]
      .filter(Boolean)
      .join(' ／ ');
    if (!confirm(detail + ' を' + n + lot.unit + '消費した記録を残しますか？')) return;
    const remaining = Number((lot.quantity - n).toPrecision(15));
    const inventory = allocateInventoryTargets(
      state.inventory.map((r) => (r.id === lot.id ? { ...r, quantity: remaining } : r)),
      today,
      new Set([lot.productId]),
    );
    setState({
      ...state,
      inventory,
      transactions: [createTransaction('consume', lot, -n, '発災後の使用'), ...state.transactions].slice(
        0,
        500,
      ),
    });
    selectLot('');
    e.target.reset();
    reportUsage(
      lot.name + 'を' + n + lot.unit + '使用。残り' + remaining + lot.unit + '。備蓄の履歴から取り消せます。',
    );
  }
  return (
    <section className="ops emergency">
      <h1>緊急モード</h1>
      <div className="ops-grid">
        {Object.entries(data).map(([k, v]) => (
          <details key={k}>
            <summary>{k}</summary>
            <p style={{ whiteSpace: 'pre-wrap' }}>{v || '未登録'}</p>
            {k === '連絡先' && state.contact.phone && (
              <a href={'tel:' + state.contact.phone.replace(/[^+0-9]/g, '')}>電話をかける</a>
            )}
          </details>
        ))}
      </div>
      <p>
        水 {formatDays(summary.waterDays)}日・食料（停電・断水）
        {formatDays(
          availableDays(summary, state.household, {
            powerOff: true,
            waterOff: true,
            profiles: state.ops.profiles,
          }),
        )}
        日・トイレ {formatDays(summary.toiletDays)}日
      </p>
      {stocked.length === 0 ? (
        <p>使用を記録できる備蓄がありません。備蓄画面で在庫を確認してください。</p>
      ) : (
        <form onSubmit={consume}>
          <label>
            使用した備蓄
            <select
              name="lot"
              required
              value={selected?.id || ''}
              onChange={(event) => {
                selectLot(event.target.value);
                reportUsage('');
              }}
            >
              <option value="">品名・保管場所・期限を選択</option>
              {stocked.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.name} {r.location} {r.expiry} 残り{r.quantity}
                  {r.unit}
                  {r.isExpired || r.needsVerification ? ' 要確認' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            使用量{selected && '（残り' + selected.quantity + selected.unit + '）'}
            <input required name="amount" type="number" min="0" step="any" defaultValue="1" />
          </label>
          <button disabled={!selected}>使用を記録して再計算</button>
        </form>
      )}
      <p role="status">{usage}</p>
      <button onClick={() => setPage('supplies')}>避難先別の持ち物と家族の条件</button>
      <h2>通信が途切れる前に</h2>
      <p>
        選択した情報をこのブラウザに平文で1枚保存します。ログアウト後もこの端末を使う人が読めます。共有端末では保存しないでください。自動更新はありません。初回はオンラインで開き、機内モードで再表示を確認してください。
      </p>
      {Object.keys(data).map((k) => (
        <label key={k}>
          <input
            type="checkbox"
            checked={fields.includes(k)}
            onChange={(e) => select(e.target.checked ? [...fields, k] : fields.filter((x) => x !== k))}
          />
          {k}
        </label>
      ))}
      {!!fields.length && <p style={{ whiteSpace: 'pre-wrap' }}>{text}</p>}
      <button
        disabled={!fields.length}
        onClick={() => {
          try {
            if (
              saved() &&
              !confirm('このブラウザの緊急カードを上書きしますか？選ばなかった項目はカードから消えます。')
            )
              return;
            localStorage.setItem(key, JSON.stringify({ text }));
            window.dispatchEvent(new Event('sonae-card'));
            notify('この端末に緊急カードを保存しました');
          } catch {
            notify('保存容量と設定を確認してください');
          }
        }}
      >
        選んだ情報で端末のカードを上書き
      </button>
      <p role="status">{message}</p>
    </section>
  );
}
export function Ledger({ title, field, fields, ops, setState, render, check = false, order = false }) {
  const rows = ops[field];
  const save = (list) => updateOps(setState, { [field]: list });
  function submit(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const next = Object.fromEntries(
      fields.map(([k, , type]) => [k, type === 'number' ? Number(form.get(k)) : form.get(k).trim()]),
    );
    if (!next.name) return;
    save([...rows, next]);
    e.target.reset();
  }
  return (
    <section className="ops">
      <h2>{title}</h2>
      <form className="ops-grid" onSubmit={submit}>
        {fields.map(([k, label, type]) => (
          <label key={k}>
            {label}
            {Array.isArray(type) ? (
              <select name={k} required>
                {type.map((v) =>
                  Array.isArray(v) ? (
                    <option key={v[0]} value={v[0]}>
                      {v[1]}
                    </option>
                  ) : (
                    <option key={v}>{v}</option>
                  ),
                )}
              </select>
            ) : (
              <input
                name={k}
                type={type || 'text'}
                required={k !== 'owner'}
                min={type === 'number' ? 0 : undefined}
                step={type === 'number' ? 'any' : undefined}
                maxLength={160}
              />
            )}
          </label>
        ))}
        <button disabled={rows.length >= 200}>追加</button>
      </form>
      {rows.map((r, i) => (
        <div className="ops-row" key={i}>
          {check && (
            <label>
              <input
                type="checkbox"
                checked={!!r.done}
                onChange={() => save(rows.map((x, j) => (i === j ? { ...x, done: !x.done } : x)))}
              />
              済
            </label>
          )}
          <span>{render(r, i)}</span>
          {order && i > 0 && (
            <button
              onClick={() => {
                const a = [...rows];
                [a[i - 1], a[i]] = [r, a[i - 1]];
                save(a);
              }}
            >
              優先度↑
            </button>
          )}
          <button
            aria-label={r.name + 'を削除'}
            onClick={() =>
              confirm(r.name + 'を一覧から削除しますか？') && save(rows.filter((_, j) => i !== j))
            }
          >
            削除
          </button>
        </div>
      ))}
    </section>
  );
}
export function Supplies({ state, setState, setPage }) {
  const ops = state.ops,
    props = { ops, setState };
  const foods = new Map(
    state.inventory.filter((r) => r.category === 'food').map((r) => [r.productId, r.name]),
  );
  return (
    <>
      <h1>避難準備と個別条件</h1>
      <Ledger
        {...props}
        title="避難先別の持ち物"
        field="packs"
        check
        fields={[
          ['place', '行き先', ['在宅避難', '避難所', '車中避難']],
          ['name', '持ち物・数量'],
        ]}
        render={(r) => r.place + ' ／ ' + r.name}
      />
      <Ledger
        {...props}
        title="家族の食事条件"
        field="profiles"
        fields={[
          ['name', '家族'],
          ['condition', '条件・理由'],
          ['productId', '献立から除く商品', [...foods]],
        ]}
        render={(r) =>
          r.name + '・' + r.condition + ' ／ ' + (foods.get(r.productId) || '登録終了商品') + 'を除外'
        }
      />
      <p>
        本人が指定した商品を家族共通の訓練献立から除外します。適合性の自動判定はありません。食品登録後に実物を確認して選んでください。
      </p>
      <button onClick={() => setPage('practice')}>条件を使って訓練する</button>
      <Ledger
        {...props}
        title="ペットの備蓄"
        field="pets"
        fields={[
          ['name', 'ペット名'],
          ['kind', '品目', ['フード', '飲料水', 'トイレ用品']],
          ['unit', '単位'],
          ['stock', '残量', 'number'],
          ['daily', '1日の使用量', 'number'],
        ]}
        render={(r, i) => (
          <>
            {r.name}・{r.kind} {r.stock}
            {r.unit} ／ {r.daily ? formatDays(r.stock / r.daily) + '日分' : '使用量未設定'}{' '}
            <button
              disabled={!r.daily || !r.stock}
              onClick={() =>
                updateOps(setState, {
                  pets: ops.pets.map((x, j) =>
                    i === j ? { ...x, stock: Math.max(0, x.stock - x.daily) } : x,
                  ),
                })
              }
            >
              1日分使用
            </button>
          </>
        )}
      />
      <h2>代替電源の配分</h2>
      <label>
        使用できる電力量（Wh）
        <input
          type="number"
          min="0"
          value={ops.energy || ''}
          onChange={(e) => updateOps(setState, { energy: Math.max(0, +e.target.value) })}
        />
      </label>
      <Ledger
        {...props}
        title="使用機器・優先順"
        field="devices"
        order
        fields={[
          ['name', '機器名'],
          ['watts', '消費電力 W', 'number'],
          ['hours', '希望時間 h', 'number'],
        ]}
        render={(r, i) => {
          const rest = Math.max(
            0,
            ops.energy - ops.devices.slice(0, i).reduce((n, p) => n + p.watts * p.hours, 0),
          );
          return (
            i +
            1 +
            '位 ' +
            r.name +
            ' ' +
            r.watts +
            'W ／ ' +
            (r.watts ? Math.min(rest / r.watts, r.hours).toFixed(2) : '未算出') +
            ' / ' +
            r.hours +
            '時間'
          );
        }}
      />
      <small>上位から希望時間まで割り当てます。変換損失や出力上限は別途確認してください。</small>
    </>
  );
}
