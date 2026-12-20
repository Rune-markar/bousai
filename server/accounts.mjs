import { rmSync, existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createAccountService } from './accountService.mjs';
import { createBoundedExpiringStore } from './passkeyAuth.mjs';

const read = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);
const write = (path, value) => {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 });
  renameSync(temporary, path);
};

// One Node process owns this directory. Updates read and write synchronously.
export function createAccountHandler({
  directory = resolve(process.env.ACCOUNT_DATA_DIR || '.data/accounts'),
  origin = process.env.PASSKEY_ORIGIN || 'http://localhost:5175',
} = {}) {
  const authFile = join(directory, 'accounts.json');
  const dataFile = (id) => join(directory, id + '.json');
  const db = () => read(authFile, { version: 1, users: [] });
  const store = {
    byId: (id) => db().users.find((user) => user.id === id),
    byCredential: (id) => db().users.find((user) => user.credentials.some((c) => c.id === id)),
    count: () => db().users.length,
    put(user) {
      const data = db();
      const index = data.users.findIndex((u) => u.id === user.id);
      if (index < 0) data.users.push(user);
      else data.users[index] = user;
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      write(authFile, data);
    },
    family(id) {
      return db().groups?.find((g) => g.members.some((m) => m.id === id));
    },
    saveFamily(group) {
      const data = db();
      data.groups = (data.groups || []).filter((g) => g.id !== group.id);
      if (group.members.length) data.groups.push(group);
      write(authFile, data);
    },
    erase(id) {
      const data = db();
      rmSync(dataFile(id), { force: true });
      data.users = data.users.filter((u) => u.id !== id);
      write(authFile, data);
    },
    backups(id, revision) {
      const records = read(dataFile(id), {}).backups || [];
      return revision === undefined
        ? records.map(({ revision, updatedAt }) => ({ revision, updatedAt }))
        : records.find((r) => r.revision === revision)?.state;
    },
    expiring: (_, limit) => createBoundedExpiringStore(limit),
    load(id) {
      const { backups, ...current } = read(dataFile(id), { revision: 0, state: null });
      return current;
    },
    update(id, revision, state) {
      const prev = store.load(id);
      if (prev.revision !== revision) return null;
      const next = { revision: revision + 1, state, updatedAt: new Date().toISOString() };
      if (prev.state) next.backups = [prev, ...(read(dataFile(id), {}).backups || [])].slice(0, 3);
      write(dataFile(id), next);
      return next.revision;
    },
  };
  return createAccountService({ origin, store });
}
