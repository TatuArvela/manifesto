import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { runMigrations } from "./migrations.ts";

export type SqliteDB = Database.Database;

/**
 * Write something, and take it back. When the files belong to another user,
 * SQLite can open the database without an error, and only the first write
 * fails. Without this, that was the request of a user, on a server that said
 * that it was healthy. The write lock alone is not a test: SQLite gives it also
 * on a file that it can only read. A lock that another process holds is not a reason to
 * stop: this process can write when it is free.
 */
function assertWritable(db: SqliteDB): void {
  try {
    db.exec("BEGIN IMMEDIATE; CREATE TABLE write_test (x); ROLLBACK");
  } catch (err) {
    if (
      err instanceof Database.SqliteError &&
      err.code.startsWith("SQLITE_BUSY")
    ) {
      return;
    }
    db.close();
    throw err;
  }
}

export function openDatabase(path: string): SqliteDB {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  assertWritable(db);
  // The built-in LOWER() of SQLite folds only ASCII. Thus, `LOWER('ÄITI')` is
  // `Äiti`, and a search for "äiti" misses the note. Postgres, whose LOWER()
  // knows the locale, finds it. An override with the function of JS gives both
  // drivers the same case folding. That is what a search means to a user who
  // types in a language with more letters than English.
  db.function("lower", { deterministic: true }, (value: unknown) =>
    typeof value === "string" ? value.toLowerCase() : (value as null),
  );
  runMigrations(db);
  return db;
}
