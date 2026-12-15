import { createHash } from 'node:crypto';

// The directory owns the unique credential index. Each account's actual state
// lives in its own object. A passkey or recovery update replaces the index atomically.
export function directoryStore(storage, households) {
  const sql = storage.sql;
  sql.exec(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS credentials (id TEXT PRIMARY KEY, owner TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS owner_idx ON credentials(owner);
    CREATE TABLE IF NOT EXISTS leases (kind TEXT, key TEXT, value TEXT, expires INTEGER, PRIMARY KEY(kind, key));
    CREATE INDEX IF NOT EXISTS lease_expiry ON leases(kind, expires);`);
  const lookup = (query, key) => {
    if (typeof key !== 'string' || !key) return;
    const row = sql.exec(query, key).toArray()[0];
    if (row) return JSON.parse(row.value);
  };
  return {
    byId: id => lookup('SELECT value FROM users WHERE id=?', id),
    byCredential: id => lookup('SELECT value FROM users WHERE id=(SELECT owner FROM credentials WHERE id=?)', id),
    count: () => sql.exec('SELECT count(*) AS n FROM users').one().n,
    put(user) {
      storage.transactionSync(() => {
        sql.exec('INSERT OR REPLACE INTO users VALUES (?,?)', user.id, JSON.stringify(user));
        sql.exec('DELETE FROM credentials WHERE owner=?', user.id);
        for (const entry of user.credentials) sql.exec('INSERT INTO credentials VALUES (?,?)', entry.id, user.id);
      });
    },
    expiring(kind, limit) {
      const hash = key => createHash('sha256').update(key).digest('hex');
      return {
        get(key) {
          if (!key) return;
          const row = sql.exec('SELECT value FROM leases WHERE kind=? AND key=? AND expires>?', kind, hash(key), Date.now()).toArray()[0];
          if (row) return JSON.parse(row.value);
        },
        set(key, value) {
          storage.transactionSync(() => {
            sql.exec('DELETE FROM leases WHERE kind=? AND expires<=?', kind, Date.now());
            sql.exec('INSERT OR REPLACE INTO leases VALUES (?,?,?,?)', kind, hash(key), JSON.stringify(value), value.expiresAt);
            sql.exec('DELETE FROM leases WHERE rowid IN (SELECT rowid FROM leases WHERE kind=? ORDER BY expires DESC, rowid DESC LIMIT -1 OFFSET ?)', kind, limit);
          });
        },
        delete(key) {
          if (key) sql.exec('DELETE FROM leases WHERE kind=? AND key=?', kind, hash(key));
        },
      };
    },
    load: id => households.getByName(id).load(),
    update: (id, revision, state) => households.getByName(id).update(revision, state),
  };
}

// Split UTF-8 bytes to fit small SQLite rows even for a full 2 MiB import.
export function householdStore(storage) {
  const sql = storage.sql;
  sql.exec('CREATE TABLE IF NOT EXISTS parts (idx INTEGER PRIMARY KEY, content BLOB NOT NULL)');
  const load = () => {
    const parts = sql.exec('SELECT content FROM parts ORDER BY idx').toArray();
    if (!parts.length) return { revision: 0, state: null };
    const decoder = new TextDecoder('utf-8', { fatal: true });
    return JSON.parse(parts.map(row => decoder.decode(row.content, { stream: true })).join('') + decoder.decode());
  };
  return {
    load,
    update(revision, state) {
      return storage.transactionSync(() => {
        if (load().revision !== revision) return null;
        const data = new TextEncoder().encode(JSON.stringify({ revision: revision + 1, state, updatedAt: new Date().toISOString() }));
        sql.exec('DELETE FROM parts');
        const size = 512 * 1024;
        for (let i = 0; i < data.length; i += size) {
          sql.exec('INSERT INTO parts VALUES (?,?)', i, data.slice(i, i + size).buffer);
        }
        return revision + 1;
      });
    },
  };
}
