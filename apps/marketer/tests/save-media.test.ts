// Saving a product's pictures and videos on her phone with an animated download button (owner's brief, 7 December
// 2026). Pure rules only: the file's name, what each media kind saves, the button's progress and words, its drawn
// shapes, and the Android manifest (save only: no reading her gallery).
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { arrowPath, checkPath, downloadLabel, percentLabel, progressRatio, wavePath } from "../../../packages/naturecare-ui/src/download.ts";
import { downloadUrl, mediaFileName, savedKind } from "../src/live/storefront/mediaFile.ts";

const require = createRequire(import.meta.url);
const { saveMediaManifest } = require("../plugins/save-media.js");
const app = require("../app.json");

// ---- The file -----------------------------------------------------------------------------------------------------

test("a saved file is named after the product and its place, with the extension of what it is", () => {
  assert.equal(mediaFileName("زيت الأرغان", 0, "https://cdn.example/p/argan.JPG?v=2", "image"), "زيت-الأرغان-1.jpg");
  assert.equal(mediaFileName("زيت الأرغان", 2, "https://cdn.example/p/clip.mp4", "video"), "زيت-الأرغان-3.mp4");
  assert.equal(mediaFileName("زيت الأرغان", 1, "https://cdn.example/p/room.webp#x", "panorama"), "زيت-الأرغان-2.webp");
});

test("a link with no known extension takes its kind's usual one", () => {
  assert.equal(mediaFileName("كريم", 0, "https://cdn.example/media/12345", "image"), "كريم-1.jpg");
  assert.equal(mediaFileName("كريم", 0, "https://cdn.example/media/12345", "video"), "كريم-1.mp4");
  assert.equal(mediaFileName("كريم", 0, "https://cdn.example/a.php", "image"), "كريم-1.jpg");
});

test("characters a file system refuses leave the name, and a long name is cut at a word", () => {
  assert.equal(mediaFileName('غاميز خل التفاح و b12 / "60" غاميز?', 0, "https://x/a.png", "image"), "غاميز-خل-التفاح-و-b12-60-غاميز-1.png");
  const long = mediaFileName("غاميز خل التفاح و b12 لروتين الرشاقة المتوازن - 60 غاميز بطعم التفاح الأخضر", 0, "https://x/a.png", "image");
  assert.ok(long.length <= 60, long);
  assert.ok(!/-{2,}|^-|-(?=-\d+\.png$)/.test(long), long);
  assert.equal(mediaFileName("   ", 0, "https://x/a.png", "image"), "NatureCare-1.png");
});

test("each kind saves its own file; a 360° view saves its first frame as a picture", () => {
  assert.equal(downloadUrl({ kind: "image", url: "https://x/a.jpg" }), "https://x/a.jpg");
  assert.equal(downloadUrl({ kind: "video", url: "https://x/v.mp4" }), "https://x/v.mp4");
  assert.equal(downloadUrl({ kind: "panorama", url: "https://x/p.jpg" }), "https://x/p.jpg");
  const frames = Array.from({ length: 8 }, (_, i) => `https://x/f${i}.jpg`);
  assert.equal(downloadUrl({ kind: "spin360", frames }), "https://x/f0.jpg");
  assert.equal(savedKind({ kind: "spin360", frames }), "image");
  assert.equal(savedKind({ kind: "panorama", url: "https://x/p.jpg" }), "image");
  assert.equal(savedKind({ kind: "video", url: "https://x/v.mp4" }), "video");
});

// ---- The button's progress and words ------------------------------------------------------------------------------

test("progress is a share of the file when its size is known, and unknown otherwise", () => {
  assert.equal(progressRatio(50, 200), 0.25);
  assert.equal(progressRatio(300, 200), 1);
  assert.equal(progressRatio(-5, 200), 0);
  assert.equal(progressRatio(50, 0), null);
  assert.equal(progressRatio(50, -1), null);
  assert.equal(progressRatio(Number.NaN, 200), null);
});

test("the percentage is whole and never reads 100% before the file is saved", () => {
  assert.equal(percentLabel(0), "0%");
  assert.equal(percentLabel(0.294), "29%");
  assert.equal(percentLabel(0.999), "99%");
  assert.equal(percentLabel(1), "99%");
});

test("each state says what the button does now", () => {
  assert.equal(downloadLabel("idle", null, "الصورة"), "تحميل الصورة على الجهاز");
  assert.equal(downloadLabel("downloading", 0.54, "الفيديو"), "جاري تحميل الفيديو، 54%");
  assert.equal(downloadLabel("downloading", null, "الفيديو"), "جاري تحميل الفيديو");
  assert.equal(downloadLabel("ready", null, "الفيديو"), "اضغطي لحفظ الفيديو");
  assert.equal(downloadLabel("done", null, "الصورة"), "تم حفظ الصورة على الجهاز");
  assert.equal(downloadLabel("failed", null, "الصورة"), "تعذّر تحميل الصورة. اضغطي لإعادة المحاولة");
});

// ---- The drawn shapes: arrow → line → wave → check ----------------------------------------------------------------

const ys = (d: string) => [...d.matchAll(/[ML]\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => Number(m[2]));
const xs = (d: string) => [...d.matchAll(/[ML]\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => Number(m[1]));

test("the arrow stands upright, then lies down into a flat line", () => {
  const up = arrowPath(0, 24);
  assert.ok(Math.max(...ys(up)) - Math.min(...ys(up)) > 10, up);
  const flat = arrowPath(1, 24);
  assert.ok(ys(flat).every((y) => Math.abs(y - 12) < 0.01), flat);
  assert.equal(Math.max(...xs(flat)) - Math.min(...xs(flat)), 12, flat);
});

test("the wave is the flat line at no amplitude and oscillates around it otherwise", () => {
  const still = wavePath(0, 0, 24);
  assert.ok(ys(still).every((y) => Math.abs(y - 12) < 0.01), still);
  const moving = wavePath(1, 0.7, 24);
  const spread = Math.max(...ys(moving)) - Math.min(...ys(moving));
  assert.ok(spread > 2 && spread < 8, moving);
  assert.deepEqual([Math.min(...xs(still)), Math.max(...xs(still))], [Math.min(...xs(arrowPath(1, 24))), Math.max(...xs(arrowPath(1, 24)))]);
});

test("the check grows out of the same line and ends as a tick", () => {
  const start = checkPath(0, 24);
  assert.ok(ys(start).every((y) => Math.abs(y - 12) < 0.01), start);
  const end = checkPath(1, 24);
  const [a, b, c] = ys(end);
  assert.ok(b > a && b > c && c < a, end);
});

// ---- Android: save only -------------------------------------------------------------------------------------------

type Node = { $: Record<string, string> };
const manifest = () => ({ manifest: { $: {}, "uses-permission": [
  { $: { "android:name": "android.permission.INTERNET" } },
  { $: { "android:name": "android.permission.WRITE_EXTERNAL_STORAGE" } },
  { $: { "android:name": "android.permission.READ_EXTERNAL_STORAGE" } },
  { $: { "android:name": "android.permission.READ_MEDIA_VISUAL_USER_SELECTED" } },
], application: [{ $: { "android:requestLegacyExternalStorage": "true" } }] } });
const named = (nodes: Node[], name: string) => nodes.filter((n) => n.$["android:name"] === name);

test("the app may write a saved file only on the Android versions that need a permission for it, and never reads her gallery", () => {
  const out = saveMediaManifest(manifest()).manifest;
  const write = named(out["uses-permission"], "android.permission.WRITE_EXTERNAL_STORAGE");
  assert.equal(write.length, 1);
  assert.equal(write[0].$["android:maxSdkVersion"], "28");
  for (const name of ["READ_EXTERNAL_STORAGE", "READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO", "READ_MEDIA_AUDIO", "READ_MEDIA_VISUAL_USER_SELECTED", "ACCESS_MEDIA_LOCATION"]) {
    const nodes = named(out["uses-permission"], `android.permission.${name}`);
    assert.equal(nodes.length, 1, name);
    assert.equal(nodes[0].$["tools:node"], "remove", name);
  }
  assert.equal(named(out["uses-permission"], "android.permission.INTERNET").length, 1);
  assert.equal(out.application[0].$["android:requestLegacyExternalStorage"], undefined);
});

test("running the save-media plugin twice adds nothing", () => {
  const once = saveMediaManifest(manifest()).manifest["uses-permission"].length;
  assert.equal(saveMediaManifest(saveMediaManifest(manifest())).manifest["uses-permission"].length, once);
});

test("the app config saves media with Arabic iPhone wording, asks for no gallery reading and keeps the write permission", () => {
  const plugins = app.expo.plugins as (string | [string, Record<string, unknown>])[];
  const library = plugins.find((p) => Array.isArray(p) && p[0] === "expo-media-library") as [string, Record<string, unknown>];
  assert.ok(library, "expo-media-library is configured");
  assert.deepEqual(library[1].granularPermissions, []);
  assert.match(String(library[1].savePhotosPermission), /[؀-ۿ]/);
  assert.equal(library[1].photosPermission, false);
  assert.ok(plugins.indexOf("./plugins/save-media.js") > plugins.indexOf(library), "save-media runs after the library's own plugin");
  assert.ok(!app.expo.android.blockedPermissions.includes("android.permission.WRITE_EXTERNAL_STORAGE"));
  assert.ok(app.expo.android.blockedPermissions.includes("android.permission.READ_EXTERNAL_STORAGE"));
});
