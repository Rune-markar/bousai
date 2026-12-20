import { useState } from 'react';
import { normalizeRun, savePlans, skies } from './planState.js';
import { simulateRun, yieldFactors } from './powerRun.js';
import { LiveResult, Field, Stepper, Bar } from './PlanControls.jsx';
export default function PowerLab({ state, setState, setPage, setToast }) {
  const fromPlan = () => normalizeRun({ plan: state.powerPlan });
  const [run, set] = useState(() => state.plans.run || fromPlan());
  const edit = (patch) => set({ ...run, ...patch });
  const plan = (p) => edit({ plan: { ...run.plan, ...p } });
  const device = (r, p) =>
    plan({ devices: { ...run.plan.devices, [r.id]: { ...run.plan.devices[r.id], ...p } } });
  const { system, days, ceiling, reserve, demand, errors } = simulateRun(run);
  const first = days.find((d) => d.gap > 0.001);
  return (
    <>
      <section className="pl-score" aria-live="polite">
        <small>変換損失を含む消費 ／ 日</small>
        <div className="pl-line">
          <strong>{Math.ceil(demand)} Wh</strong>
          <b>
            {!system.selected.length
              ? '使用機器なし'
              : first
                ? first.index + 1 + '日目に不足'
                : '期間中の電力量は充足'}
          </b>
        </div>
        <div className="pl-days">
          {days.map((d) => (
            <div key={d.index}>
              <span>{d.index + 1}日目</span>
              <Bar value={d.end} max={ceiling} />
              <b>{d.gap > 0.001 ? Math.ceil(d.gap) + 'Wh 不足' : '残り ' + Math.floor(d.end) + 'Wh'}</b>
            </div>
          ))}
        </div>
        {errors.length > 0 && <small>機器設定に確認事項があります。下の出力欄を確認してください。</small>}
        <small>
          使用可能量 {Math.floor(ceiling)}Wh ／ うち予備 {Math.round(reserve)}Wh
        </small>
      </section>
      <LiveResult>
        {Math.ceil(demand)}Wh/日 ・ {first ? first.index + 1 + '日目に不足' : '不足なし（電力量）'}
      </LiveResult>
      <section className="pl-card">
        <h2>電源の条件</h2>
        <small>開始値は試算用です。実機の値に合わせてください。</small>
        <div className="pl-fields">
          {[
            ['capacity', '容量（Wh）'],
            ['charge', '開始時（%）'],
            ['solar', '太陽光（W）'],
            ['output', '定格出力（W）'],
            ['surge', '瞬間最大（W）'],
          ].map(([k, label]) => (
            <Field
              key={k}
              label={label}
              max={k === 'charge' ? 100 : k === 'capacity' ? 1e6 : 1e5}
              value={run[k]}
              onChange={(v) => edit({ [k]: v })}
            />
          ))}
          <Field
            label="日射時間（h）"
            min={1}
            max={6}
            step={0.5}
            value={run.plan.sunHours}
            onChange={(sunHours) => plan({ sunHours })}
          />
        </div>
        <div className="pl-line">
          <b>停電日数</b>
          <Stepper
            name="停電日数"
            min={1}
            max={7}
            value={run.plan.autonomyDays}
            onChange={(autonomyDays) => plan({ autonomyDays })}
          />
        </div>
        {run.solar > 0 &&
          days.map((d) => (
            <div className="pl-line" key={d.index}>
              <label>
                {d.index + 1}日目
                <select
                  value={d.sky}
                  onChange={(e) =>
                    edit({ weather: run.weather.map((v, i) => (i === d.index ? e.target.value : v)) })
                  }
                >
                  {Object.entries(skies).map(([id, name]) => (
                    <option key={id} value={id}>
                      {name} {yieldFactors[id] * 100}%
                    </option>
                  ))}
                </select>
              </label>
              <b>+{Math.floor(d.supply)}Wh</b>
            </div>
          ))}
        <small>
          使用可能率90%・予備20%・変換効率88%・太陽光効率75%。天候の係数は仮定です。日内の発電と消費の時間差は含みません。
        </small>
      </section>
      <section className="pl-card">
        <h2>毎日使う機器</h2>
        {system.rows.map((r) => (
          <div className="pl-item" key={r.id}>
            <div className="pl-line">
              <label>
                <input
                  type="checkbox"
                  checked={r.quantity > 0}
                  onChange={() => device(r, { quantity: r.quantity ? 0 : 1 })}
                />
                {r.name}
              </label>
              <b>{Math.round(r.dailyWh)}Wh</b>
            </div>
            {!!r.quantity && (
              <>
                <small>
                  {r.runningWatts}W × {r.quantity}台 × {r.hours}時間
                </small>
                <div className="pl-fields">
                  <Field
                    label={r.name + 'の台数'}
                    value={r.quantity}
                    min={1}
                    max={20}
                    onChange={(quantity) => device(r, { quantity })}
                  />
                  <Field
                    label="使用時間（h）"
                    name={r.name + 'の使用時間（h）'}
                    min={0.1}
                    max={24}
                    step={0.1}
                    value={r.hours}
                    onChange={(hours) => device(r, { hours })}
                  />
                </div>
              </>
            )}
          </div>
        ))}
        <p>
          同時使用 {system.runningLoadW}W ／ 起動時{' '}
          {system.surgeLoadW === null ? '未確定' : system.surgeLoadW + 'W'}
        </p>
        {errors.map((e) => (
          <p className="pl-note" key={e}>
            {e}
          </p>
        ))}
        <small>
          出力や医療機器の使用可否は判定できません。機器仕様と必要な電源を個別に確認してください。
        </small>
        <p>
          発電なしで{run.plan.autonomyDays}日分の設計目安　{system.requiredBatteryWh}Wh
        </p>
        <div className="pl-actions">
          <button
            className="pl-primary"
            onClick={() => {
              savePlans(setState, () => ({ run }));
              setToast('停電時の試算を保存しました');
            }}
          >
            試算を保存
          </button>
          <button onClick={() => set({ ...run, plan: fromPlan().plan })}>電力設計から再読込</button>
        </div>
        <small>
          試算は電力設計と別に保存します。設計への反映対象は機器の使用条件・日数・日射時間です。
        </small>
        <button
          onClick={() => {
            if (window.confirm('既存の電力設計をこの使用条件に更新しますか？')) {
              setState((s) => ({ ...s, powerPlan: run.plan, plans: { ...s.plans, run } }));
              setPage('power');
            }
          }}
        >
          電力設計に反映
        </button>
      </section>
    </>
  );
}
