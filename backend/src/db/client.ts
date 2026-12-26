import { DatabaseSync, type StatementSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

/**
 * SQLite via Node's built-in `node:sqlite` (no native module to compile, so it installs cleanly on
 * any current Node). A thin wrapper gives the rest of the code a small, typed repository API and
 * smooths over the driver's strictness (it rejects `undefined` and booleans as parameters).
 */

type Param = string | number | bigint | null | boolean | undefined | Uint8Array;

function norm(params: Param[]) {
  return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p)) as (string | number | bigint | null | Uint8Array)[];
}

export class Statement {
  constructor(private stmt: StatementSync) {}
  get<T = any>(...params: Param[]): T | undefined {
    return this.stmt.get(...norm(params)) as T | undefined;
  }
  all<T = any>(...params: Param[]): T[] {
    return this.stmt.all(...norm(params)) as T[];
  }
  run(...params: Param[]): { changes: number; lastInsertRowid: number } {
    const r = this.stmt.run(...norm(params));
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  }
}

export class Db {
  private cache = new Map<string, Statement>();
  constructor(private raw: DatabaseSync) {}

  exec(sql: string) {
    this.raw.exec(sql);
  }

  prepare(sql: string): Statement {
    let s = this.cache.get(sql);
    if (!s) {
      s = new Statement(this.raw.prepare(sql));
      this.cache.set(sql, s);
    }
    return s;
  }

  /** Wrap `fn` so it runs atomically (BEGIN IMMEDIATE … COMMIT, rolled back on error). */
  transaction<T>(fn: () => T): () => T {
    return () => {
      this.raw.exec('BEGIN IMMEDIATE');
      try {
        const out = fn();
        this.raw.exec('COMMIT');
        return out;
      } catch (e) {
        this.raw.exec('ROLLBACK');
        throw e;
      }
    };
  }

  close() {
    this.cache.clear();
    this.raw.close();
  }
}

let db: Db | null = null;

export function getDb(): Db {
  if (!db) db = createDb();
  return db;
}

function createDb(): Db {
  const dbPath = config.dbPath;
  const dir = path.dirname(dbPath);
  if (dir && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA journal_mode = WAL');
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec('PRAGMA busy_timeout = 5000');
  return new Db(raw);
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}
