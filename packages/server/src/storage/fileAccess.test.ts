import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TEST_CONFIG } from "#/test/setup.ts";
import { explainAccess, StorageAccessError } from "./fileAccess.ts";
import { createStorage } from "./index.ts";

// Root can write to each file, whatever its mode is.
describe.skipIf(process.getuid?.() === 0)("data files of another user", () => {
  let dir: string;
  let cfg: typeof TEST_CONFIG;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "manifesto-access-"));
    cfg = {
      ...TEST_CONFIG,
      dataDir: dir,
      dbPath: join(dir, "manifesto.db"),
      dataEncryptionKey: null,
      dataKeyFile: null,
    };
  });

  afterEach(() => {
    chmodSync(dir, 0o700);
    rmSync(dir, { recursive: true, force: true });
  });

  it("stops at the start when an open database cannot be written", async () => {
    // SQLite opens a file that it can only read without an error. The first
    // write then failed, in a request.
    await (await createStorage(cfg)).close();
    chmodSync(cfg.dbPath, 0o400);

    const refused = createStorage(cfg);
    await expect(refused).rejects.toBeInstanceOf(StorageAccessError);
    await expect(refused).rejects.toThrow(`cannot use ${cfg.dbPath}`);
    await expect(refused).rejects.toThrow(
      `user ${process.getuid?.()}:${process.getgid?.()}`,
    );
  });

  it("names a key file that it cannot read", async () => {
    const key = join(dir, "server.key");
    writeFileSync(key, "x");
    chmodSync(key, 0o000);
    await expect(createStorage(cfg)).rejects.toThrow(`cannot use ${key}`);
  });

  it("leaves an error alone when the files are not the reason", () => {
    const err = new Error("something else");
    expect(explainAccess(err, cfg)).toBe(err);
  });
});
