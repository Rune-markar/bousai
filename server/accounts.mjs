import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createAccountService } from './accountService.mjs';
import { createBoundedExpiringStore } from './passkeyAuth.mjs';

const read = (path, fallback) => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
const write = (path, value) => {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 });
  renameSync(temporary, path);
};

// One Node process owns this directory. Updates read and write synchronously.
export function createAccountHandler({ directory = resolve(process.env.ACCOUNT_DATA_DIR || '.data/accounts'), origin = process.env.PASSKEY_ORIGIN || 'http://localhost:5175' } = {}) {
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
    expiring: (_, limit) => createBoundedExpiringStore(limit),
    load: (id) => read(dataFile(id), { revision: 0, state: null }),
    update(id, revision, state) {
      const prev = store.load(id);
      if (prev.revision !== revision) return null;
      const next = { revision: revision + 1, state, updatedAt: new Date().toISOString() };
      write(dataFile(id), next);
      return next.revision;
    },
  };
  return createAccountService({ origin, store });
}
