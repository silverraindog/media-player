import type { Database, SqlValue } from 'sql.js';

export function queryRows<T>(db: Database, sql: string, params: SqlValue[] = []): T[] {
  const stmt = db.prepare(sql);
  try {
    if (params.length > 0) {
      stmt.bind(params);
    }
    const items: T[] = [];
    while (stmt.step()) {
      items.push(stmt.getAsObject() as unknown as T);
    }
    return items;
  } finally {
    stmt.free();
  }
}

export function queryFirstRow<T>(db: Database, sql: string, params: SqlValue[] = []): T | null {
  const stmt = db.prepare(sql);
  try {
    if (params.length > 0) {
      stmt.bind(params);
    }
    if (!stmt.step()) {
      return null;
    }
    return stmt.getAsObject() as unknown as T;
  } finally {
    stmt.free();
  }
}
