import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import * as policy from "../../../packages/naturecare-ui/intro/policy.ts";
import type { Film } from "../../../packages/naturecare-ui/intro/policy.ts";
const ts = createRequire(import.meta.url)("typescript");

function fixture() {
  const map = new Map<string, string>(),
    files = new Map<string, { size: number; hash: string }>();
  const f: Film = {
    digest: "a".repeat(64),
    bytes: 5000,
    duration: 6800,
    frequency: "film",
    sound: true,
    skippable: true,
    trial: false,
    until: Date.now() + 100000,
  };
  let value: Film | null = f,
    online = true,
    downloadCount = 0,
    hash = f.digest;
  const fs = {
    documentDirectory: "file://doc/",
    getInfoAsync: async (k: string) => ({
      exists: files.has(k),
      size: files.get(k)?.size,
    }),
    makeDirectoryAsync: async () => {},
    deleteAsync: async (k: string) => {
      for (const path of files.keys())
        if (path.startsWith(k)) files.delete(path);
    },
    readDirectoryAsync: async (k: string) =>
      [...files.keys()]
        .filter((x) => x.startsWith(k))
        .map((x) => x.slice(k.length)),
    moveAsync: async ({ from, to }: { from: string; to: string }) => {
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    createDownloadResumable: (
      _: string,
      path: string,
      _opts: unknown,
      progress: (v: { totalBytesWritten: number }) => void,
      offset?: string,
    ) => {
      const save = async (status: number) => {
        downloadCount++;
        progress({ totalBytesWritten: 5000 });
        files.set(path, { size: 5000, hash });
        return { status };
      };
      return {
        downloadAsync: () => save(200),
        resumeAsync: () => {
          assert.equal(offset, "1000");
          return save(206);
        },
      };
    },
  };
  const mocks: Record<string, unknown> = {
    "./policy": policy,
    "expo-crypto": { randomUUID: () => "test" },
    "@react-native-async-storage/async-storage": {
      __esModule: true,
      default: {
        getItem: async (k: string) => map.get(k),
        setItem: async (k: string, v: string) => map.set(k, v),
        removeItem: async (k: string) => map.delete(k),
      },
    },
    "expo-file-system/legacy": fs,
    "expo-file-system": {
      File: class {
        path: string;
        constructor(p: string) {
          this.path = p;
        }
        get exists() {
          return files.has(this.path);
        }
        get size() {
          return files.get(this.path)?.size;
        }
        async digest() {
          return files.get(this.path)?.hash;
        }
      },
    },
  };
  const client = {
    rpc: () => ({
      abortSignal: async () => (online ? { data: value } : { error: true }),
    }),
    storage: {
      from: () => ({
        createSignedUrl: async () => ({
          data: { signedUrl: "https://test.invalid/movie" },
        }),
      }),
    },
  };
  const src = readFileSync(
    new URL("../../../packages/naturecare-ui/intro/cache.ts", import.meta.url),
    "utf8",
  );
  const api: Record<string, Function> = {};
  runInNewContext(
    ts.transpileModule(src, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports: api,
      require: (k: string) => mocks[k],
      AbortController,
      setTimeout,
      clearTimeout,
    },
  );
  return {
    api,
    client,
    f,
    files,
    downloads: () => downloadCount,
    setOnline: (v: boolean) => (online = v),
    setManifest: (v: Film | null) => (value = v),
    setHash: (v: string) => (hash = v),
  };
}
test("coalesces requests, verifies before promotion and keeps playback local across sound changes and offline launches", async () => {
  const { api, client, f, downloads, setOnline, setManifest } = fixture();
  const load = () => api.manifest(client, "marketer");
  assert.equal((await load()).item.digest, f.digest);
  const [first, again] = await Promise.all(
    [0, 1].map(() => api.prepare(client, "marketer", f, () => {})),
  );
  assert.equal(first, again);
  assert.equal(downloads(), 1);
  setManifest({ ...f, sound: false });
  await load();
  setOnline(false);
  const saved = await load();
  assert.equal(saved.offline, true);
  assert.equal(saved.item.sound, false);
  assert.equal(await api.local("marketer", saved.item), first);
  assert.equal(await api.local("captain", f), null);
  assert.equal(downloads(), 1);
  setOnline(true);
  setManifest(null);
  await load();
  setOnline(false);
  assert.equal((await load()).item, null);
  assert.equal(await api.local("marketer", f), null);
});
test("a corrupt fresh download preserves last good file, a partial transfer resumes and trials stay out of public history", async () => {
  const { api, client, f, files, setHash, setOnline, setManifest } = fixture();
  const good = await api.prepare(client, "supervisor", f, () => {});
  const next = { ...f, digest: "b".repeat(64) };
  await assert.rejects(api.prepare(client, "supervisor", next, () => {}));
  assert.equal(await api.local("supervisor", f), good);
  files.set(good.replace(f.digest, next.digest) + ".part", {
    size: 1000,
    hash: "",
  });
  setHash(next.digest);
  await api.prepare(client, "supervisor", next, () => {});
  assert.equal(await api.local("supervisor", f), null);
  setManifest({ ...next, trial: true });
  await api.manifest(client, "supervisor");
  setOnline(false);
  assert.equal((await api.manifest(client, "supervisor")).item, null);
});
