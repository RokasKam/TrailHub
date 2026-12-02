// expo-sqlite's synchronous API over Node's built-in SQLite, so tests run the app's real SQL.
//
// Databases live on globalThis, keyed by name: `jest.resetModules()` then behaves like an app restart (every module
// loads again, the data on "disk" is still there). `deleteDatabases()` wipes them, like reinstalling the app.
import { DatabaseSync } from 'node:sqlite';

type Params = (string | number | null)[];

// Shared through globalThis: the app gets this module through the 'expo-sqlite' mock and tests import it by path,
// which are two module instances (and more after each jest.resetModules()).
const shared = ((globalThis as { __sqlite?: { store: Map<string, DatabaseSync>; failures: { skip: number; writes: number } } }).__sqlite ??= {
  store: new Map(),
  failures: { skip: 0, writes: 0 },
});
const store = shared.store;

/** Makes `writes` writes (runSync / executeSync) throw, like a full disk, after letting `skip` more succeed. */
export const failures = shared.failures;

function failIfAsked() {
  if (failures.writes === 0) return;
  if (failures.skip > 0) {
    failures.skip--;
    return;
  }
  failures.writes--;
  throw new Error('database or disk is full');
}

export function deleteDatabases() {
  for (const db of store.values()) db.close();
  store.clear();
  failures.skip = 0;
  failures.writes = 0;
}

export function openDatabaseSync(name: string) {
  let db = store.get(name);
  if (!db) {
    db = new DatabaseSync(':memory:');
    store.set(name, db);
  }
  const sqlite = db;
  let depth = 0;

  return {
    execSync: (sql: string) => sqlite.exec(sql),
    runSync: (sql: string, params: Params = []) => {
      failIfAsked();
      const result = sqlite.prepare(sql).run(...params);
      return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
    },
    getFirstSync: <T>(sql: string, params: Params = []) => (sqlite.prepare(sql).get(...params) ?? null) as T | null,
    getAllSync: <T>(sql: string, params: Params = []) => sqlite.prepare(sql).all(...params) as T[],
    prepareSync: (sql: string) => {
      const statement = sqlite.prepare(sql);
      return {
        executeSync: (params: Params = []) => {
          failIfAsked();
          statement.run(...params);
        },
        finalizeSync: () => undefined,
      };
    },
    withTransactionSync: (task: () => void) => {
      // Nested calls join the outer transaction, as in expo-sqlite.
      if (depth > 0) return task();
      depth++;
      sqlite.exec('BEGIN');
      try {
        task();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      } finally {
        depth--;
      }
    },
  };
}
