import { useState } from 'react';
import {
  BedDouble,
  CookingPot,
  Sofa,
  DoorOpen,
  Boxes,
  PlugZap,
  ChevronRight,
  Check,
  Circle,
  CalendarPlus,
} from 'lucide-react';
import { missions, routeFor, schedule, defer } from './missions.js';
import { savePlans } from './planState.js';
import { Bar, Field, Stepper } from './PlanControls.jsx';
import { roomLayout, previewMove } from './roomLayout.js';
import { moveStock } from './stockOperations.js';
import { uid, isValidLocalDate } from './domain.js';
import { getLoadout } from './loadouts.js';
import { togglePreparednessTask } from './preparedness.js';
const roomIcons = {
  kitchen: CookingPot,
  living: Sofa,
  door: DoorOpen,
  storage: Boxes,
  electric: PlugZap,
  bed: BedDouble,
};
const labels = {
  plan: '緊急メモ',
  disasters: '災害対策',
  outage: '電力試算',
  pack: 'バッグの試算',
  bags: '避難バッグ',
  storage: '保管場所',
  practice: '防災訓練',
  power: '電力設計',
  budget: '購入の試算',
  inventory: '在庫',
};
function Task({ task: t, ctx, active = false }) {
  const { state, setState, setPage, setToast, today, summary } = ctx;
  const [date, setDate] = useState(today);
  const [owner, setOwner] = useState(t.owner || '');
  const next = t.page || routeFor[t.id];
  const duplicate = state.ops.events.find((e) => !e.done && e.taskId === t.id);
  const due = state.ops.events
    .filter((e) => e.taskId === t.id && !e.done && e.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const manual = !t.key && !t.auto && !getLoadout(t.id) && t.id !== 'furniture';
  function verify() {
    setState((s) => {
      const nextState = togglePreparednessTask(s, t.id, summary);
      const reviews = nextState.plans.reviews.filter((r) => r.id !== t.id);
      if (!t.done) reviews.push({ id: t.id, date: today });
      return { ...nextState, plans: { ...s.plans, reviews } };
    });
    setToast(t.done ? '確認を取り消しました' : '確認を記録しました　+' + t.xp + ' XP');
  }
  return (
    <details className="pl-task" open={active || undefined}>
      <summary>
        {t.done ? <Check /> : <Circle />}
        <span>
          {t.title}
          <small>
            {t.done ? '確認済み' : t.minutes + '分目安 ・ ' + t.cost}
            {t.xp ? ' ・ ' + t.xp + ' XP' : ''}
          </small>
        </span>
        <ChevronRight />
      </summary>
      <div>
        <p>{t.detail}</p>
        {t.action && <b>{t.action}</b>}
        {t.done && t.last && <small>確認日 {t.last}</small>}
        {t.until && <small>ミッションでは {t.until} まで保留中</small>}
        <div className="pl-actions">
          {t.auto && next === 'budget' && <button onClick={() => setPage('inventory')}>在庫を登録</button>}
          {next && <button onClick={() => setPage(next)}>{labels[next]}を開く</button>}
          {t.key ? (
            <button onClick={() => setPage('review')}>月次点検で記録</button>
          ) : (
            <button onClick={() => setPage('roadmap', { target: t.id })}>達成条件と確認</button>
          )}
          {manual && (
            <button className="pl-primary" onClick={verify}>
              {t.done ? '確認を取り消す' : '実際に確認した'}
            </button>
          )}
        </div>
        {due && t.done && (
          <button
            onClick={() =>
              setState((s) => ({
                ...s,
                ops: { ...s.ops, events: s.ops.events.map((e) => (e === due ? { ...e, done: true } : e)) },
              }))
            }
          >
            {due.date} {due.owner} の予定も完了にする
          </button>
        )}
        {duplicate ? (
          <button onClick={() => setPage('calendar', { target: duplicate.date.slice(0, 7) })}>
            {duplicate.date} の予定を見る
          </button>
        ) : (
          <details>
            <summary>
              <CalendarPlus /> {t.done ? '次の点検を予約' : '予定を決める'}
            </summary>
            <div className="pl-fields">
              <label>
                予定日
                <input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label>
                担当
                <input
                  maxLength={40}
                  value={owner}
                  placeholder="任意"
                  onChange={(e) => setOwner(e.target.value)}
                />
              </label>
            </div>
            <button
              disabled={!isValidLocalDate(date) || date < today || state.ops.events.length >= 200}
              onClick={() => {
                setState((s) => schedule(s, t, date, owner));
                setToast('備蓄カレンダーに登録しました');
              }}
            >
              予定を登録
            </button>
            {state.ops.events.length >= 200 && (
              <p>予定が200件あります。カレンダーの過去の予定を整理してください。</p>
            )}
          </details>
        )}
      </div>
    </details>
  );
}
export function MissionBoard(ctx) {
  const { state, setPage, setState, summary, today } = ctx;
  const { progress, picks, monthly, groups } = missions(state, summary, today);
  const later = [...monthly, ...groups.flatMap((g) => g.tasks)].filter((t) => t.until && !t.done);
  return (
    <>
      <section className="pl-score">
        <div className="pl-line">
          <strong>レベル {progress.level}</strong>
          <b>{progress.xp} XP</b>
        </div>
        <Bar value={progress.totalDone} max={progress.totalTasks} />
        <small>
          ロードマップ {progress.totalDone} / {progress.totalTasks}件 ・ 今月の点検{' '}
          {monthly.filter((t) => t.done).length} / {monthly.length}件
        </small>
      </section>
      <p>着手しやすい項目を選んでください。実際の確認や在庫の登録で進みます。</p>
      {[...monthly, ...groups.flatMap((g) => g.tasks)]
        .filter(
          (t) => t.done && state.ops.events.some((e) => !e.done && e.taskId === t.id && e.date <= today),
        )
        .map((t) => (
          <section className="pl-card" key={t.id}>
            <h2>予定の完了を確認</h2>
            <Task task={t} ctx={ctx} active />
          </section>
        ))}
      {picks.map((t) => (
        <section className="pl-card" key={t.id}>
          <Task task={t} ctx={ctx} active />
          <button
            className="pl-text"
            onClick={() => savePlans(setState, (p) => ({ later: defer(p, t.id, today) }))}
          >
            来週まで保留
          </button>
        </section>
      ))}
      {!picks.length && <p>今取り組める項目は完了しました。</p>}
      {later.length > 0 && (
        <section className="pl-card">
          <h2>保留中</h2>
          {later.map((t) => (
            <div key={t.id} className="pl-line">
              <span>
                {t.title}
                <small>{t.until} に再表示</small>
              </span>
              <button
                onClick={() =>
                  savePlans(setState, (p) => ({ later: p.later.filter((x) => x.id !== t.id) }))
                }
              >
                戻す
              </button>
            </div>
          ))}
        </section>
      )}
      <div className="pl-actions">
        <button onClick={() => setPage('skills')}>優先分野を選ぶ</button>
        <button onClick={() => setPage('calendar')}>予定を確認</button>
      </div>
    </>
  );
}
export function SkillPaths(ctx) {
  const { state, setState, summary, today, setPage } = ctx;
  const { groups, progress } = missions(state, summary, today);
  const [id, select] = useState(state.plans.focus);
  const current = groups.find((g) => g.id === id) || groups[0];
  const priority = state.plans.focus === current.id;
  const next = current.tasks.find((t) => !t.done && !t.until);
  return (
    <>
      <section className="pl-score">
        <div className="pl-line">
          <strong>
            確認済み {progress.totalDone} / {progress.totalTasks}
          </strong>
          <b>{progress.xp} XP</b>
        </div>
        <Bar value={progress.totalDone} max={progress.totalTasks} />
        <small>どの分野からでも始められます。優先した分野からミッションを提案します。</small>
      </section>
      <div className="pl-branches">
        {groups.map((g) => (
          <button key={g.id} aria-pressed={current === g} onClick={() => select(g.id)}>
            <b>{g.name}</b>
            <span>
              {g.tasks.filter((t) => t.done).length}/{g.tasks.length}
            </span>
          </button>
        ))}
      </div>
      <section className="pl-card" key={current.id}>
        <div className="pl-line">
          <h2>{current.name}</h2>
          <button
            aria-pressed={priority}
            onClick={() => savePlans(setState, () => ({ focus: priority ? '' : current.id }))}
          >
            {priority ? '優先を解除' : 'この分野を優先'}
          </button>
        </div>
        {next && <small>次の候補　{next.title}</small>}
        <div className="pl-tree">
          {current.tasks.map((t) => (
            <Task ctx={ctx} key={t.id} task={t} active={next === t} />
          ))}
        </div>
      </section>
      <div className="pl-actions">
        <button onClick={() => setPage('missions')}>ミッションへ</button>
        <button onClick={() => setPage('stockpile-skills')}>品目別の備蓄日数へ</button>
      </div>
    </>
  );
}
const liters = (ml) => +(ml / 1000).toFixed(3) + 'L';
function TryMove({ room, ctx }) {
  const { state, today, setState, setToast } = ctx;
  const [id, select] = useState(''),
    [target, choose] = useState(''),
    [count, change] = useState(1);
  const destination = room.places.includes(target) ? target : room.places[0];
  const lots = state.inventory.filter((r) => r.quantity >= 1 && r.location !== destination);
  const lot = lots.find((l) => l.id === id);
  const plan = lot && previewMove(room, lot, count);
  const commit = () => {
    if (!plan?.allowed || !destination) return;
    setState((s) => moveStock(s, lot, count, destination, today));
    select('');
    change(1);
    setToast('保管場所と移動履歴を更新しました');
  };
  return (
    <div className="pl-item">
      <h3>ここに移せるか試す</h3>
      {!destination ? (
        <p>先に保管場所を設定してください。</p>
      ) : (
        <>
          <label>
            移動先
            <select
              value={destination}
              onChange={(e) => {
                choose(e.target.value);
                select('');
              }}
            >
              {room.places.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          {!lots.length ? (
            <small>ほかの場所に移動できる在庫がありません。</small>
          ) : (
            <label>
              移動する品
              <select
                value={lot?.id || ''}
                onChange={(e) => {
                  select(e.target.value);
                  change(1);
                }}
              >
                <option value="">在庫から選ぶ</option>
                {lots.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}　{r.location || '場所未登録'} ・ {r.quantity}
                    {r.unit} {r.expiry}
                  </option>
                ))}
              </select>
            </label>
          )}
          {plan && (
            <>
              <small>
                {lot.name} ・ {lot.location || '場所未登録'} → {destination}　{lot.expiry}
              </small>
              <div className="pl-line">
                <b>移す数量（{lot.unit}）</b>
                <Stepper
                  name="移す数量"
                  value={count}
                  onChange={change}
                  min={1}
                  max={Math.floor(lot.quantity)}
                />
              </div>
              <p aria-live="polite">
                移動後 {liters(plan.after)} ・{' '}
                {plan.remaining === null
                  ? '容量未設定'
                  : plan.remaining < 0
                    ? liters(-plan.remaining) + '超過'
                    : '空き ' + liters(plan.remaining)}
              </p>
              <small>
                1{lot.unit}あたり {liters(plan.volume.ml)}（{plan.volume.label}
                ）。形や置き方により異なります。
              </small>
              <button disabled={!plan.allowed} className="pl-primary" onClick={commit}>
                実際に移したので記録する
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function Rooms(ctx) {
  const { state, summary, today, setPage, setState } = ctx;
  const { get } = missions(state, summary, today);
  const [active, select] = useState('');
  const [name, rename] = useState(''),
    [floor, level] = useState(''),
    [place, change] = useState('');
  const { layout, locations, used } = roomLayout(state, summary.rows);
  const visible = layout.filter((r) => !r.hidden);
  const room = visible.find((r) => r.id === active) || visible[0] || layout[0];
  const index = visible.indexOf(room);
  const show = (id) => {
    select(id);
    change('');
  };
  const save = (rows) => savePlans(setState, () => ({ rooms: rows }));
  const update = (patch, r = room) => save(layout.map((x) => (x === r ? { ...x, ...patch } : x)));
  function add(title, where) {
    const id = 'custom-' + uid();
    const primary = where + title;
    save([...layout, { id, name: title, floor: where, places: used.has(primary) ? [] : [primary] }]);
    show(id);
    rename('');
    level('');
  }
  function swap(step) {
    const other = visible[index + step];
    save(layout.map((x) => (x === room ? other : x === other ? room : x)));
  }
  return (
    <>
      <div className="pl-house" aria-label="場所を選択">
        {visible.map((r) => {
          const Icon = roomIcons[r.id] || Boxes;
          const done = r.ids.map(get).filter((t) => t.done).length;
          return (
            <button key={r.id} aria-pressed={room === r} onClick={() => show(r.id)}>
              <Icon />
              <b>
                {r.name}
                {r.floor && ' ・ ' + r.floor}
              </b>
              <span>
                確認 {done}/{r.ids.length} ・ 保管 {r.stock.length}件
              </span>
              {r.capacity > 0 ? (
                <>
                  <small>
                    {liters(r.ml)} / {r.capacity}L {r.ml > r.capacity * 1000 && '超過'}
                  </small>
                  <Bar value={r.ml} max={r.capacity * 1000} />
                </>
              ) : (
                <Bar value={done} max={r.ids.length} />
              )}
            </button>
          );
        })}
      </div>
      <details className="pl-card">
        <summary>部屋・車・屋外を追加</summary>
        <div className="pl-fields">
          <label>
            部屋名
            <input value={name} maxLength={30} onChange={(e) => rename(e.target.value)} />
          </label>
          <label>
            階・区画
            <input
              placeholder="2階など"
              value={floor}
              maxLength={20}
              onChange={(e) => level(e.target.value)}
            />
          </label>
        </div>
        <div className="pl-actions">
          <button
            disabled={!name.trim() || layout.length >= 50}
            onClick={() => add(name.trim(), floor.trim())}
          >
            部屋を追加
          </button>
          {['車内', '屋外物置'].map((t) => (
            <button
              key={t}
              disabled={layout.length >= 50 || layout.some((r) => r.name === t)}
              onClick={() => add(t, '')}
            >
              {t}を追加
            </button>
          ))}
        </div>
        {layout
          .filter((r) => r.hidden)
          .map((r) => (
            <button
              key={r.id}
              onClick={() => {
                update({ hidden: false }, r);
                show(r.id);
              }}
            >
              {r.name}を再表示
            </button>
          ))}
      </details>
      <section className="pl-card" key={room.id}>
        <h2>{room.name}の収納</h2>
        <div>
          使用量の目安 {liters(room.ml)}　
          {room.capacity
            ? room.capacity * 1000 >= room.ml
              ? '空き ' + liters(room.capacity * 1000 - room.ml)
              : liters(room.ml - room.capacity * 1000) + '超過'
            : '容量未設定'}
        </div>
        {room.capacity > 0 && <Bar value={room.ml} max={room.capacity * 1000} />}
        <small>容積は登録値または品目からの推定です。部屋の保管場所を合算します。</small>
        <details>
          <summary>部屋名と保管場所を設定</summary>
          <div className="pl-fields">
            <label>
              表示名
              <input
                maxLength={30}
                defaultValue={room.name}
                onBlur={(e) => update({ name: e.target.value.trim() || room.label })}
              />
            </label>
            <label>
              階・区画
              <input
                maxLength={20}
                defaultValue={room.floor}
                onBlur={(e) => update({ floor: e.target.value.trim() })}
              />
            </label>
          </div>
          <Field
            label="収納容量（L・0は未設定）"
            value={room.capacity}
            onChange={(capacity) => update({ capacity })}
            step={0.1}
          />
          <div className="pl-actions">
            <button disabled={index <= 0} onClick={() => swap(-1)}>
              前へ移動
            </button>
            <button disabled={index === visible.length - 1} onClick={() => swap(1)}>
              後ろへ移動
            </button>
            <button
              disabled={visible.length <= 1}
              onClick={() => {
                update({ hidden: true });
                show('');
              }}
            >
              非表示
            </button>
            {room.id.startsWith('custom-') && (
              <button
                disabled={visible.length <= 1}
                onClick={() => {
                  if (window.confirm('部屋を削除しますか？ 在庫と写真は残ります。')) {
                    save(layout.filter((r) => r !== room));
                    show('');
                  }
                }}
              >
                部屋を削除
              </button>
            )}
          </div>
          <small>保管場所は1部屋にだけ割り当てられます。解除しても在庫は移動しません。</small>
          {room.places.map((p) => (
            <div className="pl-line" key={p}>
              <span>{p}</span>
              <button onClick={() => update({ places: room.places.filter((v) => v !== p) })}>解除</button>
            </div>
          ))}
          <label>
            保管場所
            <input
              list="room-places"
              placeholder="棚の名前を入力または選択"
              value={place}
              maxLength={160}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <datalist id="room-places">
            {locations
              .filter((p) => !used.has(p))
              .map((p) => (
                <option key={p}>{p}</option>
              ))}
          </datalist>
          <button
            disabled={!place.trim() || used.has(place.trim()) || room.places.length >= 50}
            onClick={() => {
              update({ places: [...room.places, place.trim()] });
              change('');
            }}
          >
            {used.has(place.trim()) ? '割り当て済み' : '保管場所を追加'}
          </button>
        </details>
        {room.places.map((p) => (
          <div key={p} className="pl-item">
            <b>{p}</b>
            {state.householdTools.photos
              .filter((photo) => photo.place === p)
              .map((photo) => (
                <img key={p} className="pl-photo" alt={p + 'の収納写真'} src={photo.image} />
              ))}
            {room.stock
              .filter((r) => r.location === p)
              .map((r) => (
                <div className="pl-line" key={r.id}>
                  <span>
                    {r.name}
                    <small>{r.isExpired ? '期限切れ' : r.needsVerification ? '要確認' : r.expiry}</small>
                  </span>
                  <b>
                    {r.quantity}
                    {r.unit}
                  </b>
                </div>
              ))}
          </div>
        ))}
        <TryMove room={room} ctx={ctx} />
        <button onClick={() => setPage('storage')}>保管場所マップと写真へ</button>
      </section>
      <section className="pl-card">
        <h2>{room.name}の確認</h2>
        <small>家全体で共有するロードマップの関連項目です。</small>
        {room.ids.map((id) => (
          <Task task={get(id)} ctx={ctx} key={id} />
        ))}
      </section>
    </>
  );
}
