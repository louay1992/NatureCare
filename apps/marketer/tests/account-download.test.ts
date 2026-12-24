import { test } from "node:test";
import assert from "node:assert/strict";
import { assignedFile, destination, distribution, release, verifiedBuild, versionCode } from "../src/live/AccountDownloadPolicy.ts";
import { downloadOffer, reportHandoff } from "../src/live/AccountDownloadFeed.web.ts";

const member = { role: "marketer", membership: "approved", sales_title: null, must_change_password: false };
const chief = { ...member, role:"supervisor", membership:null, supervision:{ state:"active", teams:[{ id:"one" }] } };

test("only the verified current assignment can open her existing Android release", () => {
  assert.equal(destination(member),"marketer");
  assert.equal(destination(chief),"supervisor");
  for (const role of ["marketer","supervisor"] as const) {
    const profile = role === "marketer" ? member : chief;
    const offer = { build: release[role], paused: false };
    const item = assignedFile(role,profile,offer);
    assert.equal(item?.url, "https://github.com/louay1992/NatureCare/releases/download/" + (role === "marketer"
      ? "marketer-v1.9.3/NatureCare-Marketer-1.9.3.apk"
      : "supervisor-v1.1.2/NatureCare-Supervisor-1.1.2.apk"));
    assert.equal(assignedFile(role,role === "marketer" ? chief : member,offer),null);
    for (const bad of [null, {...profile,must_change_password:true},{...profile,must_change_password:undefined},
      {...profile,sales_title:"team"},{...profile,sales_title:undefined},{...profile,role:"unknown"}]) {
      assert.equal(assignedFile(role,bad,offer),null);
    }
  }
  for(const membership of ["pending","blocked",null])assert.equal(destination({...member,membership}),null);
  for(const info of [undefined,{state:"idle",teams:[{id:"1"}]},{state:"active",teams:[]},{state:"active",teams:[{id:" "}]}])
    assert.equal(destination({...chief,supervision:info}),null);
});

test("Arabic, Persian and Latin versions compare by component, not lexical order",()=>{
  assert.equal(versionCode("١٫٩٫٣"),10903);
  assert.equal(versionCode("۱.۱.۲"),10102);
  assert.equal(versionCode("1.10.0"),11000);
  for (const text of ["", "1.01.0", "0.0.1", "1.1", "1.9.3-test", "1.1.200"]) assert.equal(versionCode(text),null);
});

const next = {
  ...release.marketer, version: "1.10.0", code: 11000, bytes: 94_000_000, sha256: "d".repeat(64),
  publishedAt: "2026-12-25T13:00:00Z", assetId: 900000001, url: "https://example.invalid/wrong.apk",
};

test("a rollout advances only the assigned role using its known issuer and canonical name", () => {
  const approved = verifiedBuild("marketer", next);
  assert.ok(approved);
  assert.ok(!("url" in approved));
  const offer = { build: approved, paused: false };
  assert.equal(assignedFile("marketer", member, offer)?.url,
    "https://github.com/louay1992/NatureCare/releases/download/marketer-v1.10.0/NatureCare-Marketer-1.10.0.apk");
  assert.equal(assignedFile("supervisor", chief, offer), null);
  assert.equal(assignedFile("marketer", chief, offer), null);
  assert.equal(assignedFile("marketer", member, { ...offer, paused: true }), null);
  assert.equal(assignedFile("marketer", member, { ...offer, build: { ...approved, version: "../1.10.0" } }), null);
  for (const patch of [
    { code: 10903 }, { version: "1.10.00" }, { version: "1.10.0 " }, { version: "١.١٠.٠" },
    { version: "1.9.2", code: 10902 }, { assetId: 0 }, { assetId: release.marketer.assetId },
    { certificate: release.supervisor.certificate }, { package: release.supervisor.package },
    { bytes: 0 }, { bytes: NaN }, { bytes: 256 * 1024 * 1024 + 1 }, { publishedAt: "2026-11-31T10:30:00Z" },
    { publishedAt: "2025-02-02T10:30:00Z" }, { sha256: "abc" }, { sha256: release.marketer.sha256 },
  ]) assert.equal(verifiedBuild("marketer", { ...next, ...patch }), null);
  for (const patch of [{ assetId: next.assetId }, { bytes: next.bytes }, { sha256: next.sha256 }])
    assert.equal(verifiedBuild("marketer", { ...release.marketer, ...patch }), null);
});

test("a published pause is scoped by server role and malformed flags never mean enabled", () => {
  const content = { distribution: { supervisor: { paused: true, reason: "  تحديث  ", notes: "معلومة" } } };
  assert.deepEqual(distribution("supervisor", content), { paused: true, reason: "تحديث", notes: "معلومة" });
  assert.equal(distribution("marketer", content).paused, false);
  for (const raw of [null, [], false, {error:"offline"}, {live:content}, {distribution:{marketer:{pause:true}}},
    { distribution: null }, { distribution: { marketer: null } },
    { distribution: { marketer: { paused: "false" } } }, { distribution: { marketer: [] } }])
    assert.throws(() => distribution("marketer", raw));
});

test("the approval registry cannot grant authorization, override a pause, roll back or replace a build", async t => {
  const urls: string[] = [];
  let live: unknown = {};
  let manifest: unknown = null;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    urls.push(url);
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    assert.equal(options.credentials, "omit");
    assert.equal(options.headers, undefined);
    if (url.includes("raw.githubusercontent.com") || url.endsWith("?releases=1")) {
      if (!manifest) throw Error("offline registry");
      return Response.json(manifest);
    }
    assert.equal(url, "https://dashboard.nature-care.net/api/download-page?live=1");
    if (!live) throw Error("offline policy");
    return Response.json(live);
  });
  const read = () => downloadOffer("marketer", new AbortController().signal, true);
  assert.equal((await read()).build.code, release.marketer.code);
  manifest = { schema: 1, apps: { marketer: next } };
  assert.equal((await read()).build.code, next.code);
  live = { distribution: { marketer: { paused: true } } };
  assert.equal(assignedFile("marketer", member, await read()), null);
  manifest = null;
  assert.equal((await read()).build.code, next.code);
  assert.equal(urls.length, 10);
  assert.equal(urls.filter(u => u.includes("raw.githubusercontent.com")).length, 2);
  live = null;
  await assert.rejects(read);
  live = {};
  for (const bad of [release.marketer, { ...next, assetId: next.assetId + 1 }, { ...next, sha256: "a".repeat(64) }]) {
    manifest = { schema: 1, apps: { marketer: bad } };
    await assert.rejects(read);
  }
  manifest = { schema: 2, apps: { marketer: next } };
  await assert.rejects(read);
  await assert.rejects(downloadOffer("marketer", AbortSignal.abort(), true));
});

test("the handoff count omits profile data, does not follow redirects, and never forwards preview credentials to production", async t => {
  const calls: {url: string; options: RequestInit}[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => { calls.push({url,options}); });
  await reportHandoff(false, "test-session", "supervisor");
  assert.equal(calls[0].url, "/api/download-page");
  const { options } = calls[0];
  assert.equal(options.keepalive, true);
  assert.equal(options.redirect, "error");
  assert.equal(options.mode, "same-origin");
  const { id, ...body } = JSON.parse(String(options.body));
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(body, {event:"download",device:"android",role:"supervisor"});
});

test("the web account reads the approved feed via Netlify first and only retries transport failures", async t => {
  const base = "https://dashboard.nature-care.net/api/download-page";
  const direct = "https://raw.githubusercontent.com/louay1992/NatureCare/approved-downloads/downloads.json";
  const urls: string[] = [];
  let mode = "normal";
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    urls.push(url);
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.headers, undefined);
    if (url === base + "?live=1") return Response.json({ distribution: { supervisor: { paused: true } } });
    if (url === base + "?releases=1") {
      if (mode === "down") throw Error("offline");
      if (mode === "invalid") return Response.json(null);
      if (mode === "replaced") return Response.json({ schema: 1, apps: { supervisor: { ...release.supervisor, sha256: "1".repeat(64) } } });
    }
    return Response.json({ schema: 1, apps: { supervisor: release.supervisor } });
  });
  const read = () => downloadOffer("supervisor", new AbortController().signal, true);
  assert.equal((await read()).paused, true);
  assert.deepEqual(urls.splice(0), [base + "?releases=1", base + "?live=1"]);
  mode = "down";
  assert.equal((await read()).fallback, false);
  assert.deepEqual(urls.splice(0), [base + "?releases=1", direct, base + "?live=1"]);
  for (mode of ["invalid", "replaced"]) {
    await assert.rejects(read);
    assert.deepEqual(urls.splice(0), [base + "?releases=1"]);
  }
  await assert.rejects(downloadOffer("supervisor", AbortSignal.abort(), true));
  assert.deepEqual(urls, []);
});
