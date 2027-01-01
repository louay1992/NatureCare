import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { REFERENCE_MS, referenceRead, referenceScope } from "../src/live/referenceReads.ts";
import { photoLinks } from "../src/live/showcase/photoLinks.ts";
import { templateIndex, visibleTemplates } from "../src/live/studio/templateIndex.ts";
import type { Template } from "../src/live/studio/model.ts";

function hold<T>() {
  let finish!: (value: T) => void;
  const promise = new Promise<T>((resolve) => { finish = resolve; });
  return { promise, finish };
}

test("reference requests join only for the same read, expire after five minutes and never restore a cancelled result", async () => {
  let now = 1000, calls = 0;
  const entry = referenceRead<number>((n) => n > 0, REFERENCE_MS, () => now);
  const load = async () => ++calls;
  assert.deepEqual(await Promise.all(Array.from({ length: 10 }, () => entry.read(load))), Array(10).fill(1));
  assert.equal(await entry.read(load), 1);
  now += REFERENCE_MS;
  assert.equal(await entry.read(load), 2);
  now -= REFERENCE_MS;
  assert.equal(await entry.read(load), 3, "a clock rollback does not extend the slot");
  const old = hold<number>();
  entry.clear();
  const late = entry.read(() => old.promise);
  entry.clear();
  assert.equal(await entry.read(load), 4);
  old.finish(11);
  await assert.rejects(late, { name: "AbortError" });
  assert.equal(await entry.read(load), 4);
  entry.clear();
  await assert.rejects(entry.read(async () => { throw Error("offline"); }));
  assert.equal(await entry.read(async () => 0), 0);
  assert.equal(await entry.read(load), 5, "neither failure nor an empty answer became a cached decision");
});

test("restricted photos batch distinct paths, share on-wire reads and reject a late link after access is lost", async () => {
  const scope = referenceScope();
  const calls: string[][] = [];
  let now = 1000;
  scope.update("supervisor/A");
  const first = hold<Map<string, string>>();
  const read = photoLinks(async (paths) => {
    calls.push(paths);
    if (calls.length === 1) return first.promise;
    return new Map(paths.map((path) => [path, path + "-" + calls.length]));
  }, scope, () => now);
  const old = [read("photo"), read("cover")];
  await Promise.resolve();
  old.push(read("photo"));
  await Promise.resolve();
  assert.deepEqual(calls, [["photo", "cover"]]);
  scope.update("supervisor/B");
  assert.equal(await read("photo"), "photo-2");
  first.finish(new Map([["photo", "former"], ["cover", "former"]]));
  assert.deepEqual(await Promise.all(old), [undefined, undefined, undefined]);
  assert.equal(await read("photo"), "photo-2");
  now += 50 * 60_000;
  assert.equal(await read("photo"), "photo-3");
  scope.update("marketer/B");
  assert.equal(await read("photo"), "photo-4");
  const waiting = read("cover");
  scope.update();
  assert.equal(await waiting, undefined);
  assert.equal(calls.length, 4, "sign-out before a batch sends nothing");
});

const template = (revision: number, end?: number): Template => ({
  id: "p", revision,
  spec: { title: "حملة", theme: 1, layout: 1, font: 1, badge: "", gallery: true, phrases: [],
    category: null, product: null, photo: null, background: null, end: end ? new Date(end).toISOString() : null },
});

test("studio shares ten reads, retains an immutable edition and drops a withdrawn offer at its earlier boundary", async () => {
  let now = 10_000, calls = 0;
  const load = async () => {
    calls++;
    return [{ ...template(1, 900_000), until: new Date(500_000).toISOString() }];
  };
  const index = templateIndex(load, true, undefined, () => now);
  const [[first]] = await Promise.all(Array.from({ length: 10 }, () => index.read()));
  assert.equal(calls, 1);
  assert.equal(first.supervisor, true);
  assert.equal((await index.read())[0], first);
  now += REFERENCE_MS;
  assert.equal((await index.read())[0].spec, first.spec);
  assert.equal(calls, 2);
  assert.equal(index.deadline(), 500_000);
  now = index.deadline();
  assert.deepEqual(await index.read(), []);
  assert.equal(calls, 3);
  assert.deepEqual(await index.read(), [], "an authorized empty list is reusable");
  assert.equal(calls, 3);
});

test("the next authorized opening wakes even an empty studio and obsolete responses cannot restore a previous role", async () => {
  let now = 1000;
  const index = templateIndex(async () => now < 3000 ? [] : [template(1)], false, 3000, () => now);
  assert.deepEqual(await index.read(), []);
  assert.equal(index.deadline(), 3000);
  now = 3000;
  assert.equal((await index.read())[0].revision, 1);
  const previous = hold<Template[]>();
  const pending = templateIndex(() => previous.promise, true);
  const old = pending.read();
  pending.clear();
  previous.finish([template(1)]);
  await assert.rejects(old, { name: "AbortError" });
  assert.equal(pending.deadline(), 0);
});

test("the studio listens to its own profile revision, never to wallet changes", () => {
  const shell = readFileSync(new URL("../src/live/Shell.tsx", import.meta.url), "utf8");
  const source = shell.slice(shell.indexOf("const studioScope ="), shell.indexOf("const [studio, setStudio]"));
  assert.match(source, /refs\?\.studio/);
  assert.doesNotMatch(source, /walletAt/);
  assert.match(shell, /profile\.refs\?\.home \?\? resumedAt/);
  assert.match(shell, /personalOpen \|\| checkedPersonal\.current === personalKey/);
  assert.match(shell, /onSaved=\{\(settings: HomeLayout\) => \{\s*\+\+personalRevision\.current/);
});

test("a studio refresh keeps the open edition only for the same viewer and never past its expiry", () => {
  const list = [template(2, 5000), template(3)];
  const rows = { index: { scope: "owner/team", supervisor: false, revision: 1 }, list };
  assert.equal(visibleTemplates(rows, "owner/team", false, 4999), list);
  assert.deepEqual(visibleTemplates(rows, "owner/other", false, 4999), []);
  assert.deepEqual(visibleTemplates(rows, "owner/team", true, 4999), []);
  assert.deepEqual(visibleTemplates(rows, "other/team", false, 4999), []);
  assert.deepEqual(visibleTemplates(rows, "owner/team", false, 5000), [list[1]]);
});

test("an unavailable Google settings endpoint is never a provider decision or a signup permission", () => {
  const read = (path: string) => readFileSync(new URL("../src/live/" + path, import.meta.url), "utf8");
  const google = read("google.ts");
  assert.match(google, /if \(!response.ok\) throw/);
  assert.match(google, /return \(await googleSettings\(\)\)\?\.enabled/);
  assert.match(google, /!current\?\.enabled \|\| !current.signupDisabled/);
  assert.equal(read("App.tsx").match(/on !== undefined\) setGoogle\(on\)/g)?.length, 2);
  assert.match(read("screens/GoogleAccount.tsx"), /offered === false \? "hidden" : "failed"/);
});
