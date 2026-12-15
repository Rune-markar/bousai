import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { directoryStore, householdStore } from './storage.mjs';

const databases = [];
function sqlite() {
  const db = new DatabaseSync(':memory:');
  databases.push(db);
  return {
    sql: {
      exec(query, ...args) {
        if (query.startsWith('CREATE')) return db.exec(query);
        const rows = db.prepare(query).all(...args.map(v => v instanceof ArrayBuffer ? new Uint8Array(v) : v));
        return { toArray: () => rows, one: () => rows[0] };
      },
    },
    transactionSync(callback) {
      db.exec('BEGIN');
      try {
        const result = callback();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
afterEach(() => { for (const db of databases.splice(0)) db.close(); });

describe('personal SQLite persistence', () => {
  it('replaces the credential index on recovery and rolls back duplicate registrations', () => {
    const storage = sqlite();
    const directory = directoryStore(storage);
    directory.put({ id: 'A', credentials: [{ id: 'old' }] });
    directory.put({ id: 'B', credentials: [{ id: 'other' }] });
    directory.put({ id: 'A', credentials: [{ id: 'new' }] });
    expect(() => directory.put({ id: 'B', credentials: [{ id: 'new' }] })).toThrow();
    const reopened = directoryStore(storage);
    expect(reopened.count()).toBe(2);
    expect(reopened.byCredential('old')).toBeUndefined();
    expect(reopened.byCredential('new').id).toBe('A');
    expect(reopened.byCredential('other').id).toBe('B');
  });

  it('retains live sessions across restarts and separates, expires and revokes leases', () => {
    const storage = sqlite();
    const leases = directoryStore(storage).expiring('sessions', 2);
    const live = { expiresAt: Date.now() + 60000, userId: 'A' };
    leases.set('expired', { expiresAt: Date.now() - 1 });
    expect(leases.get('expired')).toBeUndefined();
    leases.set('token', live);
    expect(directoryStore(storage).expiring('sessions', 2).get('token')).toEqual(live);
    expect(directoryStore(storage).expiring('ceremonies', 2).get('token')).toBeUndefined();
    leases.set('next', live);
    leases.set('last', live);
    expect(leases.get('token')).toBeUndefined();
    leases.delete('last');
    expect(leases.get('last')).toBeUndefined();
  });

  it('keeps Japanese records across SQLite chunks and prevents stale updates', () => {
    const partitions = new Map([['a', sqlite()], ['b', sqlite()]]);
    const directory = directoryStore(sqlite(), { getByName: id => householdStore(partitions.get(id)) });
    const state = { note: '倉庫と避難先'.repeat(100000) };
    expect(directory.update('a', 0, state)).toBe(1);
    expect(directory.update('a', 0, {})).toBeNull();
    expect(directory.load('a').state.note === state.note).toBe(true);
    expect(directory.load('b')).toEqual({ revision: 0, state: null });
    expect(directory.update('a', 1, { note: '新規' })).toBe(2);
    expect(directory.load('a').state).toEqual({ note: '新規' });
  });
});
