import { useMemo, useState } from 'react';
import { CookingPot, ChartColumn } from 'lucide-react';
import { calculatePowerSystem } from './power.js';
import { formatDays } from './formatStockpile.js';
import { localDateKey } from './domain.js';
import { mealDrill, monthlyPurchases } from './householdTools.js';

import { drillKey, availableDays, updateOps } from './operations.js';
export function Practice({ state, summary, today, setPage, setState }) {
  const [gasOff, gas] = useState(state.ops?.scenario?.gasOff ?? false);
  const [issue, edit] = useState('');
  const drills = state.ops?.drills || [];
  const [days, duration] = useState(state.ops?.scenario?.days ?? 3);
  const [powerOff, lights] = useState(state.ops?.scenario?.powerOff ?? true);
  const [waterOff, tap] = useState(state.ops?.scenario?.waterOff ?? true);
  const result = useMemo(
    () =>
      mealDrill(summary, state.household, today, {
        days,
        powerOff,
        waterOff,
        gasOff,
        profiles: state.ops?.profiles,
      }),
    [summary, state.household, today, days, powerOff, waterOff, gasOff, state.ops?.profiles],
  );
  const scenario = { days, powerOff, waterOff, gasOff };
  const comparison = drillKey(scenario, state.household, state.ops?.profiles);
  const previous = drills.find((d) => d.comparison === comparison);
  const gap = result.meals.reduce((sum, m) => sum + m.missing, 0);
  const power = calculatePowerSystem({ ...state.powerPlan, autonomyDays: days });
  return (
    <>
      <h1>
        <CookingPot />
        防災訓練と献立の試算
      </h1>
      <p>{state.household}人分の練習です。在庫・履歴・電力設定は変わりません。</p>
      <button onClick={() => setPage('simulation')}>1日ずつ災害訓練を試す</button>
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
        <label>
          <input type="checkbox" checked={gasOff} onChange={(e) => gas(e.target.checked)} />
          ガス停止
        </label>
      </div>
      <div className="tool-highlight">
        <p>
          食料　通常 {formatDays(summary.foodDays)}日 → 条件適用{' '}
          {formatDays(
            availableDays(summary, state.household, { ...scenario, profiles: state.ops?.profiles }),
          )}
          日（重量換算）
        </p>
        <p>
          献立の不足 {gap}g相当 ／ 調理分 {result.cookWater}mL・燃料 {result.cookFuel}g・電力{' '}
          {result.cookWh}
          Wh
        </p>
        <small>
          調理資源は登録分の合計です。飲料・調理用水の目安と別に表示します。加熱品は停電またはガス停止時に、家族が除外した食品は常に候補から外します。
        </small>
        <b>登録した備蓄と{days}日分の差</b>
        <p>
          飲料・調理用水　あと{result.waterGap / 1000}L　／　携帯トイレ　あと{result.toiletGap}回分
        </p>
        {powerOff && (
          <p>電力設計の設定で必要な蓄電池の概算　{power.requiredBatteryWh.toLocaleString()} Wh</p>
        )}
        <button
          onClick={() => {
            updateOps(setState, { scenario });
            setPage('inventory', { target: 'shopping' });
          }}
        >
          買い物を確認
        </button>
        {powerOff && <button onClick={() => setPage('power')}>電力設計を開く</button>}
      </div>
      <section className="ops">
        {!!drills.length && !previous && (
          <p>同じ人数・日数・停止条件・除外食品の記録がないため、前回との比較は行いません。</p>
        )}
        {previous && (
          <p>
            同じ条件の前回（{previous.date}）との差　食料 {gap - previous.gap}g・水{' '}
            {(result.waterGap - previous.water) / 1000}L・トイレ {result.toiletGap - previous.toilet}
            回（不足量の増減）
          </p>
        )}
        <label>
          未解決の課題
          <input value={issue} maxLength={160} onChange={(e) => edit(e.target.value)} />
        </label>
        <button
          onClick={() => {
            updateOps(setState, {
              drills: [
                {
                  ...scenario,
                  comparison,
                  date: today,
                  issue,
                  gap,
                  water: result.waterGap,
                  toilet: result.toiletGap,
                },
                ...drills,
              ].slice(0, 50),
            });
            edit('');
          }}
        >
          訓練結果を保存
        </button>
        <details>
          <summary>訓練記録 {drills.length}件</summary>
          {drills.map((d, i) => (
            <p key={i}>
              {d.date}・{d.days}日 {d.powerOff && '停電'} {d.waterOff && '断水'} {d.gasOff && 'ガス停止'}{' '}
              不足 {d.gap}g {d.water / 1000}L {d.toilet}回{' '}
              <button
                onClick={() => {
                  duration(d.days);
                  lights(d.powerOff);
                  tap(d.waterOff);
                  gas(d.gasOff);
                }}
              >
                期間と停止条件を再現
              </button>
              {d.issue && (
                <label>
                  <input
                    type="checkbox"
                    checked={!!d.resolved}
                    onChange={() =>
                      updateOps(setState, {
                        drills: drills.map((x, k) => (i === k ? { ...x, resolved: !x.resolved } : x)),
                      })
                    }
                  />
                  解決済み　{d.issue}
                </label>
              )}
            </p>
          ))}
        </details>
      </section>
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
    if (tx.voided || tx.type !== 'discard') continue;
    const date = localDateKey(tx.at);
    waste.set(date, (waste.get(date) || 0) + 1);
  }
  return (
    <>
      <h1>
        <ChartColumn />
        備蓄日数の推移
      </h1>
      <p>
        アプリを利用した日の最終値を新しい順に最大90日分表示します。廃棄件数は保存中の取引履歴から集計します。
      </p>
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
          onChange={(e) =>
            setBudget(12 * Math.floor(Math.max(0, Math.min(833333, Number(e.target.value) || 0))))
          }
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
