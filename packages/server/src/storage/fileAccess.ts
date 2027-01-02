import { accessSync, constants, existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ServerConfig } from "#/config.ts";

/**
 * The data files belong to a user that is not the user of the server. The
 * start-up code prints it as it is: nothing is wrong with the server or with
 * the data, and a stack would hide what to do.
 */
export class StorageAccessError extends Error {
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = "StorageAccessError";
  }
}

type FileConfig = Pick<
  ServerConfig,
  "dataDir" | "dbPath" | "storageDriver" | "dataEncryptionKey" | "dataKeyFile"
>;

/** What the server must be able to do with each file that it keeps. */
function neededFiles(cfg: FileConfig): { path: string; mode: number }[] {
  const { R_OK, W_OK } = constants;
  const files: { path: string; mode: number }[] = [];
  if (cfg.storageDriver === "sqlite" && cfg.dbPath !== ":memory:") {
    const db = resolve(cfg.dbPath);
    // SQLite makes and removes the files next to the database. Thus, it must
    // also write to the directory.
    for (const path of [dirname(db), db, `${db}-wal`, `${db}-shm`]) {
      files.push({ path, mode: R_OK | W_OK });
    }
  }
  if (!cfg.dataEncryptionKey && cfg.dataDir !== ":memory:") {
    // Only read: a key file can be a read-only mount.
    const path = resolve(cfg.dataKeyFile ?? `${cfg.dataDir}/server.key`);
    files.push({ path, mode: R_OK });
  }
  return files;
}

/**
 * The error to report for `err`, which the storage threw while it opened. If
 * one of the data files refuses this process, that is a `StorageAccessError`
 * that names the file, its owner and the user of the process. All other errors
 * come back as they are.
 */
export function explainAccess(err: unknown, cfg: FileConfig): unknown {
  for (const { path, mode } of neededFiles(cfg)) {
    if (!existsSync(path)) continue;
    try {
      accessSync(path, mode);
    } catch {
      const { uid, gid } = statSync(path);
      const user = `${process.getuid?.()}:${process.getgid?.()}`;
      return new StorageAccessError(
        `The server runs as user ${user} and cannot use ${path}, which ` +
          `belongs to ${uid}:${gid}. Give the data directory to the server ` +
          `(chown -R ${user}), or run the server as the owner of the files. ` +
          `See "Who owns the data" in ` +
          `docs/specification/server/deployment.md.`,
        err,
      );
    }
  }
  return err;
}
