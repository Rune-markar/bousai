import { randomBytes } from 'node:crypto';
import { isValidLocalDate } from '../src/domain.js';

const token = () => randomBytes(24).toString('base64url');
const text = (v) => (typeof v === 'string' ? v.trim().slice(0, 80) : '');
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
const roleOK = (r) => ['editor', 'viewer'].includes(r);
const member = (u, role) => ({ id: u.id, name: u.name, role });
const quantity = (n) => {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1e8) fail(400, 'invalid_quantity');
  return n;
};

// Run synchronously in the directory. No personal record is copied into a family.
export function familyService(store) {
  const invites = store.expiring('family-invites', 2048);
  return (user, body) => {
    let group = store.family(user.id);
    const action = body?.action;
    if (action === 'read') return { group: group || null };
    let message = '',
      code;
    if (action === 'create') {
      if (group) fail(409, 'already_member');
      group = { id: token(), revision: 0, members: [member(user, 'admin')], items: [], log: [] };
      message = '家族グループを作成';
    } else if (action === 'join') {
      if (group) fail(409, 'already_member');
      const invite = invites.get(text(body.code));
      if (!invite) fail(403, 'invalid_invite');
      group = store.family(invite.admin);
      if (!group || group.id !== invite.group || group.members.length >= 20) fail(409, 'group_unavailable');
      group.members.push(member(user, invite.role));
      invites.delete(text(body.code));
      message = '家族グループに参加';
    } else {
      const role = group?.members.find((m) => m.id === user.id)?.role;
      if (!role) fail(403, 'not_member');
      if (body.groupId !== group.id || body.revision !== group.revision) fail(409, 'revision_conflict');
      if (action === 'leave' && role !== 'admin') {
        group.members = group.members.filter((m) => m.id !== user.id);
        message = '退出';
      } else if (['invite', 'role', 'remove', 'close'].includes(action)) {
        if (role !== 'admin') fail(403, 'admin_required');
        if (action === 'close') {
          store.saveFamily({ ...group, members: [] });
          return { group: null };
        }
        if (action === 'invite') {
          if (!roleOK(body.role)) fail(400, 'invalid_role');
          code = token();
          invites.set(code, {
            group: group.id,
            admin: user.id,
            role: body.role,
            expiresAt: Date.now() + 900000,
          });
          message = '招待を発行 ' + body.role;
        } else {
          const target = group.members.find((m) => m.id === body.memberId && m.role !== 'admin');
          if (!target) fail(400, 'invalid_member');
          if (action === 'role') {
            if (!roleOK(body.role)) fail(400, 'invalid_role');
            target.role = body.role;
            message = target.name + 'の権限を変更 ' + body.role;
          } else {
            group.members = group.members.filter((m) => m !== target);
            message = target.name + 'を解除';
          }
        }
      } else {
        if (role === 'viewer') fail(403, 'edit_required');
        const item = group.items.find((r) => r.id === body.id);
        if (action === 'add') {
          const name = text(body.name),
            unit = text(body.unit);
          if (!name || !unit || group.items.length >= 200) fail(400, 'invalid_item');
          if (group.items.some((r) => r.name === name && r.unit === unit)) fail(409, 'already_shared');
          const owner = group.members.find((m) => m.id === body.owner);
          group.items.push({
            id: token(),
            name,
            unit,
            stock: quantity(body.stock),
            buy: quantity(body.buy),
            due: isValidLocalDate(body.due) ? text(body.due) : '',
            owner: owner?.id || '',
            done: false,
          });
          message = name + 'を追加';
        } else if (!item) fail(400, 'invalid_item');
        else if (action === 'buy') {
          if (!item.buy) fail(409, 'already_purchased');
          message = item.name + 'を購入 ＋' + item.buy + item.unit;
          item.stock = quantity(item.stock + item.buy);
          item.buy = 0;
        } else if (action === 'update') {
          const stock = quantity(body.stock),
            buy = quantity(body.buy);
          message = item.name + ' 在庫 ' + item.stock + '→' + stock + ' 購入予定 ' + item.buy + '→' + buy;
          Object.assign(item, { stock, buy });
        } else if (action === 'check') {
          item.done = !item.done;
          message = item.name + (item.done ? 'を点検済みに変更' : 'を未点検に変更');
        } else if (action === 'delete') {
          group.items = group.items.filter((r) => r !== item);
          message = item.name + 'を削除';
        } else fail(400, 'unknown_action');
      }
    }
    group.revision++;
    group.log = [{ at: new Date().toISOString(), name: user.name, message }, ...group.log].slice(0, 100);
    store.saveFamily(group);
    return { group: action === 'leave' ? null : group, code };
  };
}
