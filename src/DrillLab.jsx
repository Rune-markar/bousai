import { useState } from 'react';
import { drillSetup, runDrill, scenarios, topUps } from './drill.js';
import { offersFor } from './purchasePlans.js';
import { savePlans } from './planState.js';
import { Stepper, Bar } from './PlanControls.jsx';
import { schedule } from './missions.js';
import { isValidLocalDate } from './domain.js';

function Deficit({ r }) {
  return (
    <div>
      水 {r.water / 1000}L ・ 食料 {r.food}g相当 ・ トイレ {r.toilet}回 ・ 電力 {r.energy}Wh
    </div>
  );
}
function FollowUp({ ctx, run, d }) {
  const { state, setState, today, summary, setToast, setPage } = ctx;
  const [date, change] = useState(today);
  const [owner, assign] = useState('');
  const { totals, settings } = run;
  const [choice, choose] = useState('home');
  const tasks = [
    { id: 'home', title: scenarios[d.index][4] },
    ...(totals.food ? [{ id: 'food', title: '調理できる食品と期限を確認' }] : []),
    ...(totals.energy ? [{ id: 'power', title: '電源と使用時間を再点検' }] : []),
  ];
  const task = {
    id: 'training-' + d.index + '-' + choice,
    title: tasks.find((t) => t.id === choice)?.title,
  };
  const scenario = { days: d.days, powerOff: d.powerOff, waterOff: d.waterOff, gasOff: d.gasOff };
  const offers = offersFor({ ...state, ops: { ...state.ops, scenario } }, summary, today);
  const { result, need } = topUps(offers, state, settings, totals);
  const exists = state.ops.events.some((e) => e.taskId === task.id && e.date === date && !e.done);
  function confirm() {
    setState((old) => {
      const rows = new Map(old.householdTools.shopping.map((s) => [s.key, s]));
      for (const r of result) {
        const entry = rows.get(r.key);
        rows.set(
          r.key,
          entry?.checked
            ? { ...entry, nextCount: r.count, nextPrice: r.price }
            : { ...entry, key: r.key, date: today, count: r.count, price: r.price },
        );
      }
      // Existing unselected products with no explicit quantity must not be added implicitly.
      for (const r of offers)
        if (!r.example && !rows.has(r.key)) rows.set(r.key, { key: r.key, date: today, count: 0 });
      return {
        ...old,
        ops: { ...old.ops, scenario },
        householdTools: { ...old.householdTools, shopping: [...rows.values()] },
      };
    });
    setToast('訓練条件と購入予定を更新しました');
    setPage('inventory', { target: 'shopping' });
  }
  return (
    <>
      <section className="pl-card">
        <h2>不足分を買い物へ</h2>
        <small>
          保存済みの数量・未入庫分を差し引いた追加案です。食料は重量換算です。調理条件と表示を実物で確認してください。
        </small>
        {result.map((r) => (
          <p key={r.key}>
            {r.name}
            {r.example ? '（仮商品）' : ''}　{r.prior} → {r.count}
            {r.unit}
          </p>
        ))}
        {!!(need.food || need.water || need.toilet) && (
          <p>
            候補で補えない分　水 {need.water / 1000}L ・ 食料 {need.food}g ・ トイレ {need.toilet}回
          </p>
        )}
        {!result.length ? (
          <p>追加候補はありません。登録内容や既存の予定を確認できます。</p>
        ) : (
          <>
            <small>確定すると買い物に今回の停止条件を設定します。実在庫は変わりません。</small>
            <button className="pl-primary" onClick={confirm}>
              追加案を確定して買い物へ
            </button>
          </>
        )}
        <button onClick={() => setPage('budget')}>予算を試算する</button>
      </section>
      <section className="pl-card">
        <h2>点検を予定する</h2>
        <label>
          課題
          <select value={choice} onChange={(e) => choose(e.target.value)}>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
        <div className="pl-fields">
          <label>
            予定日
            <input type="date" min={today} value={date} onChange={(e) => change(e.target.value)} />
          </label>
          <label>
            担当
            <input
              placeholder="任意"
              maxLength={40}
              value={owner}
              onChange={(e) => assign(e.target.value)}
            />
          </label>
        </div>
        <button
          disabled={
            exists ||
            !task.title ||
            date < today ||
            !isValidLocalDate(date) ||
            state.ops.events.length >= 200
          }
          onClick={() => setState((s) => schedule(s, task, date, owner))}
        >
          {exists ? '予定に登録済み' : '点検を登録'}
        </button>
        <button onClick={() => setPage('annual')}>年間計画を開く</button>
      </section>
    </>
  );
}
export default function DrillLab(ctx) {
  const { state, setState, summary, today, setToast, setPage } = ctx;
  const { drill: d, attempts } = state.plans;
  const [setup, set] = useState(() => drillSetup(0, 3));
  const save = (drill) => savePlans(setState, () => ({ drill }));
  const restart = (s) => {
    save({ ...s, step: 0 });
    window.scrollTo(0, 0);
  };
  if (!d)
    return (
      <>
        <section className="pl-card">
          <h2>訓練の条件</h2>
          <p>毎日の食事と家電の使い方を決めます。実在庫と達成度は変わりません。</p>
          <label>
            場面
            <select
              value={setup.index}
              onChange={(e) => set(drillSetup(+e.target.value, setup.days, setup.model))}
            >
              {scenarios.map(([title], i) => (
                <option value={i} key={title}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <div className="pl-line">
            <b>訓練日数</b>
            <Stepper
              name="訓練日数"
              min={1}
              max={7}
              value={setup.days}
              onChange={(days) => set({ ...setup, days })}
            />
          </div>
          <div className="pl-actions">
            {[
              ['powerOff', '停電'],
              ['waterOff', '断水'],
              ['gasOff', 'ガス停止'],
            ].map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={setup[key]}
                  onChange={(e) => set({ ...setup, [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>
          <small>各場面の停止条件は練習用の仮定です。{scenarios[setup.index][4]}。</small>
          <div className="pl-actions">
            <button className="pl-primary" onClick={() => restart({ ...setup, model: false })}>
              自宅の在庫で開始
            </button>
            <button onClick={() => restart({ ...setup, model: true })}>サンプルで練習</button>
          </div>
          <small>
            {state.household}
            人分。電源は保存した停電試算または電力設計の初期条件を使用。再開時は最新の在庫と設定で再計算します。
          </small>
        </section>
        {attempts.length > 0 && (
          <section className="pl-card">
            <h2>訓練記録から再挑戦</h2>
            <small>
              直近20回。場面と日ごとの選択を再現し、今の人数・除外食品・電源設定で再計算します。条件が一致した場合に前回との差を表示します。
            </small>
            {attempts.map((a, i) => (
              <div className="pl-item" key={i}>
                <b>
                  {a.date}　{scenarios[a.setup.index][0]} {a.setup.days}日 {a.setup.model ? '練習' : ''}
                </b>
                <Deficit r={a} />
                <button onClick={() => restart(a.setup)}>この条件を再現</button>
              </div>
            ))}
          </section>
        )}
      </>
    );
  const run = runDrill(state, summary, today, d),
    done = d.step === d.days;
  const r = run.days[d.step],
    c = d.choices[d.step];
  const previous = attempts.find((a) => a.key === run.key);
  const adjust = (patch) =>
    save({ ...d, choices: d.choices.map((v, i) => (i === d.step ? { ...v, ...patch } : v)) });
  const go = (step) => {
    save({ ...d, step });
    window.scrollTo(0, 0);
  };
  return (
    <>
      <section className="pl-score">
        <div className="pl-line">
          <strong>
            {scenarios[d.index][0]} {d.model ? '練習' : ''}
          </strong>
          <b>{done ? '結果' : d.step + 1 + ' / ' + d.days + '日目'}</b>
        </div>
        <Bar value={d.step + (done ? 0 : 1)} max={d.days} />
        <small>
          {state.household}人 ・{' '}
          {[d.powerOff && '停電', d.waterOff && '断水', d.gasOff && 'ガス停止']
            .filter(Boolean)
            .join('・') || '停止なし'}
        </small>
        {done ? (
          <>
            <b>期間中の不足</b>
            <Deficit r={run.totals} />
          </>
        ) : (
          <>
            <div>
              水 {Math.abs(r.water) / 1000}L {r.water < 0 ? '不足' : '残り'} ・ トイレ {Math.abs(r.toilet)}
              回 {r.toilet < 0 ? '不足' : '残り'}
            </div>
            <div>今日の食料不足 {r.missing}g相当</div>
            {r.power && (
              <div>
                消費 {Math.ceil(r.power.load)}Wh ・{' '}
                {r.power.gap ? Math.ceil(r.power.gap) + 'Wh不足' : '残り ' + Math.floor(r.power.end) + 'Wh'}
              </div>
            )}
          </>
        )}
        {d.powerOff && (
          <small>
            {run.run.errors.length ? '出力条件を確認。' : ''}
            {run.run.nightPercent === null ? '夜間未判定。' : ''}電力量の概算です。
          </small>
        )}
      </section>
      {!done ? (
        <section className="pl-card">
          <h2>今日の食事</h2>
          <div className="pl-actions">
            <button aria-pressed={!c.small} onClick={() => adjust({ small: false })}>
              期限が近い順
            </button>
            <button aria-pressed={c.small} onClick={() => adjust({ small: true })}>
              小分けを優先
            </button>
          </div>
          {r.meals.map((m) => (
            <p key={m.time}>
              <b>{m.time}　</b>
              {m.parts.join('・') || '候補なし'} {m.missing > 0 && '（不足 ' + m.missing + 'g）'}
            </p>
          ))}
          <small>使える食品を開封単位で割り当てます。飲料・調理用水は人数分の目安です。</small>
          {d.powerOff && (
            <>
              <h2>家電の使用</h2>
              <div className="pl-actions">
                <button aria-pressed={!c.economy} onClick={() => adjust({ economy: false })}>
                  設計どおり
                </button>
                <button aria-pressed={c.economy} onClick={() => adjust({ economy: true })}>
                  節電を試す
                </button>
              </div>
              {c.economy && (
                <p role="status">通常使用より {Math.round(run.run.demand - r.power.load)}Wh 削減</p>
              )}
              <small>節電時は仮にPCとルーターを停止し、照明を設計時間の半分で試算します。</small>
            </>
          )}
          <div className="pl-actions">
            {d.step > 0 && <button onClick={() => go(d.step - 1)}>前日へ</button>}
            <button className="pl-primary" onClick={() => go(d.step + 1)}>
              {d.step === d.days - 1 ? '結果を見る' : '翌日へ進む'}
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="pl-card">
            <h2>結果を振り返る</h2>
            {run.days.map((day, i) => (
              <div key={i} className="pl-item">
                <b>
                  {i + 1}日目　{d.choices[i].small ? '小分け優先' : '期限順'}
                  {day.power && (d.choices[i].economy ? ' ・ 節電' : ' ・ 通常使用')}
                </b>
                <small>
                  食料不足 {day.missing}g ・ 水 {Math.abs(day.water) / 1000}L
                  {day.water < 0 ? '不足' : '残り'} ・ トイレ {Math.abs(day.toilet)}回
                  {day.toilet < 0 ? '不足' : '残り'}
                  {day.power && ' ・ 電力不足 ' + Math.ceil(day.power.gap) + 'Wh'}
                </small>
              </div>
            ))}

            {previous ? (
              <>
                <small>同じ条件の前回との差（マイナスは不足減少）</small>
                <Deficit
                  r={Object.fromEntries(Object.entries(run.totals).map(([k, v]) => [k, v - previous[k]]))}
                />
              </>
            ) : (
              <small>記録すると同じ条件で再挑戦できます。</small>
            )}
            <div className="pl-actions">
              <button onClick={() => go(d.days - 1)}>選び直す</button>
              <button onClick={() => restart(d)}>初日から再挑戦</button>
              <button
                className="pl-primary"
                onClick={() => {
                  savePlans(setState, (p) => ({
                    attempts: [{ date: today, setup: d, key: run.key, ...run.totals }, ...p.attempts],
                    drill: null,
                  }));
                  setToast('訓練結果を記録しました');
                  window.scrollTo(0, 0);
                }}
              >
                記録して終了
              </button>
            </div>
          </section>
          {d.model ? (
            <p>サンプル訓練の結果は買い物や点検に反映されません。</p>
          ) : (
            <FollowUp ctx={ctx} run={run} d={d} />
          )}
        </>
      )}
      <div className="pl-actions">
        <button onClick={() => setPage('planning')}>{done ? '結果を残して計画へ' : '中断して保存'}</button>
        <button
          onClick={() => {
            if (window.confirm('進行中の訓練を破棄しますか？')) save(null);
          }}
        >
          訓練を破棄
        </button>
      </div>
    </>
  );
}
