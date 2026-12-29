import { useEffect, useRef, useState } from 'react';
import { ReminderSettings } from './Reminders.jsx';
import { download, calendarText } from './calendar.js';
import { localDateKey } from './domain.js';
import { parseStateData, STORAGE_KEY } from './state.js';
const roles = { admin: '管理者', editor: '編集者', viewer: '閲覧者' };
const message = (error) =>
  ({
    revision_conflict: '別の操作が先に反映されました。最新の数量を確認してください。',
    already_shared: '同じ品名と単位は登録済みです。共有在庫で数量を変更してください。',
    invalid_invite: '招待コードが無効か、期限切れです。',
    recovery_invalid: '復旧コードが一致しません。',
    leave_family_first: '先に家族グループから退出または解散してください。',
    last_key: '最後のパスキーは解除できません。',
    missing_backup: 'この保存世代はすでに更新されました。',
  })[error.message] || '処理できませんでした。権限と通信状態を確認してください。';
function Role({ value, change }) {
  return (
    <select aria-label="共有権限" value={value} onChange={(e) => change(e.target.value)}>
      <option value="viewer">閲覧者</option>
      <option value="editor">編集者</option>
    </select>
  );
}
function SharedRow({ r, group, send, edit }) {
  const owner = group.members.find((m) => m.id === r.owner);
  return (
    <article className="ops-row">
      <span>
        <b>{r.name}</b>　在庫 {r.stock}
        {r.unit}・購入予定 {r.buy}
        {r.unit}
        {r.due && (
          <small>
            {r.due}　{owner?.name || '担当未設定'}　{r.done ? '点検済み' : '未点検'}
          </small>
        )}
      </span>
      {edit && (
        <div>
          {!!r.buy && (
            <button
              onClick={() =>
                confirm(r.name + 'を購入済みにして共有在庫に加えますか？') && send('buy', { id: r.id })
              }
            >
              購入して加算
            </button>
          )}
          {r.due && (
            <button onClick={() => send('check', { id: r.id })}>
              {r.done ? '未点検に戻す' : '点検完了'}
            </button>
          )}
          <details>
            <summary>数量を変更</summary>
            <form
              key={r.stock + '-' + r.buy}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.target);
                send('update', { id: r.id, stock: +f.get('stock'), buy: +f.get('buy') });
              }}
            >
              <label>
                在庫
                <input name="stock" required min="0" type="number" step="any" defaultValue={r.stock} />
              </label>
              <label>
                購入予定
                <input name="buy" required min="0" type="number" step="any" defaultValue={r.buy} />
              </label>
              <button>保存</button>
              <button
                type="button"
                onClick={() => confirm('共有一覧から削除しますか？') && send('delete', { id: r.id })}
              >
                削除
              </button>
            </form>
          </details>
        </div>
      )}
    </article>
  );
}
function Board({ user, api, snapshot }) {
  const [group, set] = useState(),
    [code, issue] = useState(''),
    [status, show] = useState(''),
    [role, select] = useState('viewer'),
    [lot, choose] = useState('');
  const pending = useRef(false);
  async function send(action, values = {}) {
    if (pending.current) {
      if (action !== 'read') show('同期中です。更新後にもう一度操作してください');
      return false;
    }
    pending.current = true;
    try {
      const r = await api('family', { action, groupId: group?.id, revision: group?.revision, ...values });
      set(r.group);
      if (r.code) issue(r.code);
      if (!r.group) issue('');
      if (action !== 'read') show('更新しました');
      return true;
    } catch (e) {
      show(message(e));
      if (e.status === 409 || e.status === 403) {
        try {
          set((await api('family', { action: 'read' })).group);
        } catch {
          set(null);
        }
      }
      return false;
    } finally {
      pending.current = false;
    }
  }
  useEffect(() => {
    send('read');
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') send('read');
    }, 15000);
    return () => clearInterval(timer);
  }, []);
  const me = group?.members.find((m) => m.id === user.id);
  const edit = !!me && me.role !== 'viewer',
    admin = me?.role === 'admin';
  const templates = snapshot.current?.state.inventory || [];
  const source = templates.find((r) => r.id === lot);
  const due = group?.items.filter((r) => r.owner === user.id && !r.done && r.due) || [];
  return (
    <section>
      <h2>家族の共有在庫</h2>
      <p>
        参加者には表示名が見えます。選んで登録した品名・数量・担当・点検期限だけを共同管理します。個人の在庫とは別に保存し、開いている間は15秒ごとに同期します。
      </p>
      <button onClick={() => send('read')}>最新に更新</button>
      <p aria-live="polite">{status}</p>
      {group === null && (
        <>
          <button onClick={() => send('create')}>家族グループを作成</button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send('join', { code: new FormData(e.target).get('code') });
            }}
          >
            <label>
              招待コード
              <input name="code" required autoComplete="off" />
            </label>
            <button>参加する</button>
          </form>
        </>
      )}
      {me && (
        <>
          <b>あなたは{roles[me.role]}です</b>
          <details>
            <summary>参加者 {group.members.length}人・招待と権限</summary>
            {group.members.map((m) => (
              <div className="ops-row" key={m.id}>
                <span>
                  {m.name} · {m.id.slice(0, 6)} {roles[m.role]}
                </span>
                {admin && m.role !== 'admin' && (
                  <>
                    <Role value={m.role} change={(role) => send('role', { memberId: m.id, role })} />
                    <button
                      onClick={() => confirm('参加を解除しますか？') && send('remove', { memberId: m.id })}
                    >
                      解除
                    </button>
                  </>
                )}
              </div>
            ))}
            {admin && (
              <>
                <Role value={role} change={select} />
                <button onClick={() => send('invite', { role })}>招待コードを発行</button>
                {code && (
                  <p>
                    15分・1回限り。本人だけに渡してください。
                    <br />
                    <code>{code}</code>
                  </p>
                )}
              </>
            )}
            <button
              onClick={() =>
                confirm(admin ? '家族全員の共有在庫・履歴を削除しますか？' : '共有から退出しますか？') &&
                send(admin ? 'close' : 'leave')
              }
            >
              {admin ? '解散' : '退出'}
            </button>
          </details>
          {!!due.length && (
            <div className="tool-highlight">
              あなたの未点検 {due.length}件
              {due.map((r) => (
                <p key={r.id}>
                  {r.due}　{r.name} {r.due <= localDateKey() ? '期限到来' : ''}
                </p>
              ))}
              <button
                onClick={() =>
                  download(
                    'checks.ics',
                    calendarText(
                      due.map((r) => ({ date: r.due, kind: '点検' })),
                      localDateKey(),
                    ),
                    'text/calendar',
                  )
                }
              >
                担当分の通知をカレンダーに保存
              </button>
              <ReminderSettings
                personal
                today={localDateKey()}
                events={due.map((r) => ({ date: r.due, kind: '点検' }))}
              />
            </div>
          )}
          {group.items.map((r) => (
            <SharedRow key={r.id} {...{ r, send, edit, group }} />
          ))}
          {edit && (
            <details>
              <summary>共有する商品を追加</summary>
              <label>
                元にする個人在庫
                <select value={lot} onChange={(e) => choose(e.target.value)}>
                  <option value="">手入力</option>
                  {templates.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} {r.expiry} {r.location}
                    </option>
                  ))}
                </select>
              </label>
              <form
                className="ops-grid"
                key={lot}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = e.target,
                    v = Object.fromEntries(new FormData(f));
                  if (await send('add', { ...v, stock: +v.stock, buy: +v.buy })) {
                    f.reset();
                    choose('');
                  }
                }}
              >
                <label>
                  品名
                  <input name="name" defaultValue={source?.name} required maxLength={80} />
                </label>
                <label>
                  単位
                  <input name="unit" defaultValue={source?.unit || '個'} required maxLength={12} />
                </label>
                <label>
                  在庫
                  <input
                    name="stock"
                    type="number"
                    required
                    min="0"
                    step="any"
                    defaultValue={source?.quantity || 0}
                  />
                </label>
                <label>
                  購入予定
                  <input
                    name="buy"
                    type="number"
                    required
                    min="0"
                    step="any"
                    defaultValue={Math.max(0, (source?.target || 0) - (source?.quantity || 0))}
                  />
                </label>
                <label>
                  担当
                  <select name="owner">
                    {group.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.id.slice(0, 6)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  点検期限
                  <input name="due" type="date" />
                </label>
                <button>この内容を共有</button>
              </form>
            </details>
          )}
          <details>
            <summary>共有の変更履歴（最新100件）</summary>
            {group.log.map((r, i) => (
              <p key={i}>
                {new Date(r.at).toLocaleString('ja-JP')}　{r.name} ／ {r.message}
              </p>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
function Manage({ api, snapshot, user }) {
  const [info, show] = useState(),
    [status, notice] = useState(''),
    [exported, save] = useState(null);
  const canReplace = !!exported && exported === snapshot.current && !exported.dirty;
  const needsExport = () => {
    if (exported && exported === snapshot.current && !exported.dirty) return false;
    notice('保存完了後に最新の個人データを出力してください。');
    return true;
  };
  async function run(action, values = {}) {
    try {
      if ((action === 'backup' || action === 'delete') && needsExport()) return;
      const data = await api('manage', { action, ...values });
      if (action === 'delete') {
        sessionStorage.removeItem('sonae-account-draft-' + user.id);
        try {
          localStorage.removeItem(STORAGE_KEY + '-notification-visit');
          localStorage.setItem('sonae-account-session-change', String(Date.now()));
        } catch {}
        location.reload();
        return;
      }
      if (action === 'backup') {
        const current = snapshot.current;
        if (needsExport()) return;
        const state = parseStateData(JSON.stringify(data.state));
        if (
          !confirm(
            '保存世代 ' + values.revision + ' の在庫 ' + state.inventory.length + '件と設定に戻しますか？',
          )
        )
          return;
        await api('data', { state, revision: current.revision }, 'PUT');
        if (snapshot.current.dirty) return notice('復元中に変更がありました。未送信分を保存してください。');
        sessionStorage.removeItem('sonae-account-draft-' + user.id);
        location.reload();
        return;
      }
      show(data);
      notice('');
    } catch (e) {
      notice(message(e));
    }
  }
  useEffect(() => {
    run('read');
  }, []);
  return (
    <section>
      <h2>アカウントと復元</h2>
      <button onClick={() => run('read')}>保存世代と端末を更新</button>
      <p aria-live="polite">{status}</p>
      {info && (
        <>
          <h3>登録パスキー</h3>
          {info.keys.map((k) => (
            <div key={k.id} className="ops-row">
              <span>
                {k.id.slice(0, 10)}… {k.created ? new Date(k.created).toLocaleString('ja-JP') : '登録日不明'}
              </span>
              <button
                disabled={info.keys.length <= 1}
                onClick={() =>
                  confirm('残るパスキーでログインできることを確認しましたか？') &&
                  run('remove-key', { id: k.id })
                }
              >
                登録解除
              </button>
            </div>
          ))}
          <h3>ログイン端末</h3>
          {info.devices.map((d) => (
            <div key={d.id} className="ops-row">
              <span>
                {d.label} ／ {new Date(d.expiresAt).toLocaleString('ja-JP')}まで
              </span>
              {d.current ? 'この端末' : <button onClick={() => run('revoke', { id: d.id })}>利用停止</button>}
            </div>
          ))}
          <h3>自動バックアップ</h3>
          <p>サーバーでの保存直前の状態を3世代まで保持します。復元前に現在のデータを出力してください。</p>
          <button
            onClick={() => {
              download('sonae-export.json', JSON.stringify(snapshot.current.state), 'application/json');
              save(snapshot.current);
              notice('');
            }}
          >
            個人データを出力
          </button>
          {exported && !canReplace && <p>保存完了後に最新の個人データを出力してください。</p>}
          {info.backups.map((r) => (
            <div key={r.revision} className="ops-row">
              <span>
                {new Date(r.updatedAt).toLocaleString('ja-JP')}　世代 {r.revision}
              </span>
              <button disabled={!canReplace} onClick={() => run('backup', { revision: r.revision })}>
                復元
              </button>
            </div>
          ))}
          <details>
            <summary>退会・データ削除</summary>
            <p>
              パスキー登録と個人用サーバーのデータ・保存世代を削除します。共有グループから退出または解散し、端末のカードや出力ファイルは別途消去してください。
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (confirm('アカウントを完全に削除します。元に戻せません。'))
                  run('delete', { recoveryCode: new FormData(e.target).get('code').trim() });
              }}
            >
              <label>
                本人の復旧コード
                <input type="password" name="code" required autoComplete="off" />
              </label>
              <button disabled={!canReplace}>退会する</button>
            </form>
          </details>
        </>
      )}
    </section>
  );
}
export function AccountTools({ request, user, snapshot }) {
  const [open, toggle] = useState(false);
  const api = (path, body, method = 'POST') =>
    request(path, { userId: user.id, method, body: JSON.stringify(body) });
  return (
    <details className="ops offline-card" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>家族共有・アカウント管理</summary>
      {open && (
        <>
          <Board {...{ user, api, snapshot }} />
          <Manage {...{ user, api, snapshot }} />
        </>
      )}
    </details>
  );
}
