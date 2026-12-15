import { useMemo, useState } from 'react';
import { CookingPot, ChartColumn } from 'lucide-react';
import { calculatePowerSystem } from './power.js';
import { formatDays } from './formatStockpile.js';
import { localDateKey } from './domain.js';
import { mealDrill, monthlyPurchases } from './householdTools.js';

export function Practice({ state, summary, today, setPage }) {
  const [days, duration] = useState(3);
  const [powerOff, lights] = useState(true);
  const [waterOff, tap] = useState(true);
  const result = useMemo(
    () => mealDrill(summary, state.household, today, { days, powerOff, waterOff }),
    [summary, state.household, today, days, powerOff, waterOff],
  );
  const power = calculatePowerSystem({ ...state.powerPlan, autonomyDays: days });
  return (
    <>
      <h1>
        <CookingPot />
        防災訓練と献立の試算
      </h1>
      <p>{state.household}人分の練習です。在庫・履歴・電力設定は変わりません。</p>
      <div className="practice-conditions">
        <label>
          訓練期間
          <select value={days} onChange={(e) => duration(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option value={n} key={n}>
                {n}日
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={powerOff} onChange={(e) => lights(e.target.checked)} />
          停電
        </label>
        <label>
          <input type="checkbox" checked={waterOff} onChange={(e) => tap(e.target.checked)} />
          断水
        </label>
      </div>
      <div className="tool-highlight">
        <b>登録した備蓄と{days}日分の差</b>
        <p>
          飲料・調理用水　あと{result.waterGap / 1000}L　／　携帯トイレ　あと{result.toiletGap}回分
        </p>
        {powerOff && <p>電力設計の設定で必要な蓄電池の概算　{power.requiredBatteryWh.toLocaleString()} Wh</p>}
        <button onClick={() => setPage('inventory', { target: 'shopping' })}>買い物を確認</button>
        {powerOff && <button onClick={() => setPage('power')}>電力設計を開く</button>}
      </div>
      <h3>期限の近い食品から割り当て</h3>
      <p>
        そのまま食べられる食品を使い、停電時は加熱、断水時は加水が必要な食品を除外します。調理条件や重量が不明な物、使用予定日に期限を過ぎる物は除外します。
      </p>
      <small>
        1食150gで比較し、開封単位で割り当てます。栄養や安全性の判定はできません。アレルギーや調理条件は実物を確認してください。水・トイレの差は訓練開始時の在庫から計算します。
      </small>
      {result.meals.map((m) => (
        <div className="meal-row" key={m.date + m.time}>
          <b>
            {m.date.slice(5)} {m.time}
          </b>
          <span>{m.parts.join('、') || '候補なし'}</span>
          {m.missing > 0 && <small>不足 {m.missing}g相当</small>}
        </div>
      ))}
    </>
  );
}

export function Trends({ state }) {
  const history = state.householdTools.history;
  const [key, select] = useState('min');
  const value = (r) => (key === 'min' ? Math.min(r.food, r.water, r.toilet) : r[key]);
  const max = Math.max(1, ...history.map(value));
  const waste = new Map();
  for (const tx of state.transactions) {
    if (tx.type !== 'discard') continue;
    const date = localDateKey(tx.at);
    waste.set(date, (waste.get(date) || 0) + 1);
  }
  return (
    <>
      <h1>
        <ChartColumn />
        備蓄日数の推移
      </h1>
      <p>アプリを利用した日の最終値を新しい順に最大90日分表示します。廃棄件数は保存中の取引履歴から集計します。</p>
      <label>
        表示する項目
        <select value={key} onChange={(e) => select(e.target.value)}>
          <option value="min">主要3品目の最短</option>
          <option value="water">水</option>
          <option value="food">食料（重量換算）</option>
          <option value="toilet">携帯トイレ</option>
        </select>
      </label>
      {[...history].reverse().map((r) => (
        <div className="trend-row" key={r.date}>
          <span>
            {r.date}{' '}
            <small>
              {r.people}人・廃棄記録 {waste.get(r.date) || 0}件
            </small>
          </span>
          <meter max={max} value={value(r)} aria-label={r.date + 'の日数'} />
          <b>{formatDays(value(r))}日</b>
        </div>
      ))}
    </>
  );
}

export function MonthlyPlan({ plan, budget, setBudget }) {
  const monthly = Math.floor(budget / 12);
  const months = monthly > 0 ? monthlyPurchases(plan, monthly) : [];
  return (
    <details className="monthly-plan">
      <summary>月ごとの購入計画　月額 {monthly.toLocaleString()}円</summary>
      <label>
        毎月の予算（円）
        <input
          type="number"
          min="0"
          max="833333"
          value={monthly}
          onChange={(e) => setBudget(12 * Math.floor(Math.max(0, Math.min(833333, Number(e.target.value) || 0))))}
        />
      </label>
      <p>
        月額の変更は年額にも反映します。主要3品目の単価登録済みの商品を優先順に割り当て、余りは翌月に繰り越します。年額の12等分で1円未満は切り捨てます。
      </p>
      {months.map((m) => (
        <p key={m.month}>
          <b>
            {m.month}か月目　{m.spent.toLocaleString()}円
          </b>
          　{m.lines.join('、') || '次月に繰り越し'}
        </p>
      ))}
      {!months.length && <small>予算と不足商品の単価を登録すると内訳が表示されます。</small>}
    </details>
  );
}
