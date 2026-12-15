// The marketer web build (web.nature-care.net) beside the phone apps: what the browser cannot do is said and designed,
// never a dead control or a silent difference (owner's quality bar, 7 December 2026).
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const src = new URL("../src/", import.meta.url).pathname;
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.tsx?$/.test(name) ? [full] : [];
  });
}

test("only the shared helper asks whether a screen reader is on (react-native-web always answers «on»)", () => {
  // The helper reports «off» on the web, so the home carousel and the other timed motion keep playing in the browser;
  // controls.tsx only moves the focus with the answer and is guarded on the web itself.
  const askers = files(src).filter((file) => readFileSync(file, "utf8").includes("isScreenReaderEnabled("))
    .map((file) => file.slice(src.length)).sort();
  assert.deepEqual(askers, ["design/screenReader.ts", "live/storefront/controls.tsx"]);
  const helper = readFileSync(join(src, "design/screenReader.ts"), "utf8");
  assert.match(helper, /os === "web"\) return/, "the web never asks");
});

test("the home stage stands still while any Android accessibility service is on, not only TalkBack", async () => {
  // Switch Access, Voice Access and UIAutomator read the screen too. A segment that fills every frame never lets the
  // window go quiet, so they cannot read the screen at all (the device acceptance journey failed on it), and WCAG 2.2.2
  // asks that content which moves by itself can be stopped by people using them.
  const helper = readFileSync(join(src, "design/screenReader.ts"), "utf8");
  assert.match(helper, /export function watchAssistiveService/);
  assert.match(helper, /isAccessibilityServiceEnabled\(\)/);
  assert.match(helper, /"accessibilityServiceChanged"/);
  assert.match(helper, /os !== "android"\) return/, "only Android can tell (the call rejects elsewhere)");
  const asked: string[] = [];
  const { watchAssistiveService } = await import("../src/design/screenReader.ts").catch(() => ({ watchAssistiveService: undefined }));
  if (watchAssistiveService) {
    for (const os of ["web", "ios"]) watchAssistiveService(() => asked.push(os), os)();
    assert.deepEqual(asked, [], "the web and iOS report nothing, so the panels keep turning there");
  }
  const stage = readFileSync(join(src, "live/storefront/HomeStage.tsx"), "utf8");
  assert.match(stage, /watchAssistiveService\(setAssisted\)/);
  assert.match(stage, /const autoplay = [^;]*!assisted/);
});

test("Meta connect in the browser leads with adding by link, and names Android only to an Android visitor", async () => {
  const { connectReadiness, mentionsAndroidApp } = await import("../src/live/ads/connectFlow.ts");
  const ready = { available: true, app: true };
  // The browser: no Facebook app login can run (owner's decision: never a browser OAuth), whatever the server says.
  assert.equal(connectReadiness(ready, false, false, "web"), "web");
  assert.equal(connectReadiness(undefined, false, false, "web"), "web", "nothing to wait for in the browser");
  assert.equal(connectReadiness({ available: false, app: false }, false, false, "web"), "web");
  // The browser review journey stands in for the Facebook app (metaApp.ts): it keeps the phone's path.
  assert.equal(connectReadiness(ready, true, true, "web"), "ready");
  // The phones, unchanged.
  assert.equal(connectReadiness(undefined, true, true, "android"), "checking");
  assert.equal(connectReadiness(ready, false, false, "ios"), "build");
  assert.equal(connectReadiness(ready, true, false, "android"), "facebook_missing");
  assert.equal(connectReadiness(ready, true, true, "android"), "ready");
  assert.equal(mentionsAndroidApp("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36"), true);
  assert.equal(mentionsAndroidApp("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1"), false);
  assert.equal(mentionsAndroidApp("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.1 Safari/605.1.15"), false);
  assert.equal(mentionsAndroidApp(undefined), false);
});

test("in the browser the connect buttons and sheet say what they open, and the steps are the add-by-link path that runs", async () => {
  const { connectWording, linkOnly, webAddSteps } = await import("../src/live/ads/connectFlow.ts");
  // The same rule as connectReadiness: the browser without the review journey's built login.
  assert.equal(linkOnly("web", false), true);
  assert.equal(linkOnly("web", true), false);
  assert.equal(linkOnly("android", false), false);
  assert.equal(linkOnly("ios", true), false);
  // The phones keep their promise of a connection.
  assert.deepEqual(connectWording("facebook", false), { sheet: "اربطي فيسبوك", pages: "اربطي فيسبوك", wizard: "اربطي صفحة فيسبوك" });
  assert.deepEqual(connectWording("instagram", false), { sheet: "اربطي إنستغرام", pages: "اربطي إنستغرام", wizard: "اربطي حساب إنستغرام" });
  // The browser promises no connection it cannot make: each label names the explanation it opens.
  for (const platform of ["facebook", "instagram"] as const) {
    const words = connectWording(platform, true);
    for (const label of Object.values(words)) assert.doesNotMatch(label, /اربطي/, `«${label}» promises a connection`);
    assert.match(words.sheet, /كيف أضيف/);
  }
  // The real flow of a page added by link: the name and link, the request, her approval in Meta, the team's check.
  for (const platform of ["facebook", "instagram"] as const) {
    const steps = webAddSteps(platform);
    assert.equal(steps.length, 4);
    assert.match(steps[1], /«إضافة بالرابط»/);
    assert.match(steps[1], /الاسم/);
    assert.match(steps[1], /«اطلبي التفويض»/);
    assert.match(steps[2], /Meta/);
    assert.match(steps[3], /«جاهز للإعلان»/);
  }
});

test("delivery tracking in the browser names the Android app only to an Android visitor", async () => {
  const { trackingNoteBody } = await import("../src/live/storefront/trackingNote.ts");
  const android = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36";
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1";
  assert.match(trackingNoteBody(android), /أندرويد/);
  assert.doesNotMatch(trackingNoteBody(iphone), /أندرويد/);
  assert.doesNotMatch(trackingNoteBody(undefined), /أندرويد/);
  for (const body of [trackingNoteBody(iphone), trackingNoteBody(android)]) assert.match(body, /بطاقته/);
  // Only the browser shows the note; the phones keep their switches whatever the build carries.
  const settings = readFileSync(join(src, "live/storefront/StorefrontSettings.tsx"), "utf8");
  assert.match(settings, /section === "tracking" && Platform\.OS === "web" && <PlatformNote/);
  assert.match(settings, /section === "tracking" && Platform\.OS !== "web" && </);
});

test("the browser's reading column: phones and narrow windows keep their width, wide ones read in a centred column", async () => {
  const { WEB_COLUMN, columnWidth, columnSpan } = await import("../src/design/webColumn.ts");
  assert.equal(WEB_COLUMN, 760, "the same column as «إعلاناتي» and the product page");
  assert.equal(columnWidth(390, "web"), 390);
  assert.equal(columnWidth(1280, "web"), 760);
  assert.equal(columnWidth(1280, "android"), 1280, "a native tablet keeps its layout");
  assert.deepEqual(columnSpan(1280, "web"), { left: 260, right: 1020 });
  assert.deepEqual(columnSpan(412, "web"), { left: 0, right: 412 });
  assert.deepEqual(columnSpan(1280, "ios"), { left: 0, right: 1280 });
});

test("the platform note numbers its steps like the kit's stepper (one numeral style in the kit)", () => {
  const note = readFileSync(join(src, "../../../packages/naturecare-ui/src/PlatformNote.tsx"), "utf8");
  const stepper = readFileSync(join(src, "../../../packages/naturecare-ui/src/Stepper.tsx"), "utf8");
  // Both number with the kit's one helper (steps.ts arabicDigits), never a digit table of their own.
  assert.match(stepper, /arabicDigits\(/);
  assert.match(note, /import \{ arabicDigits \} from "\.\/steps"/);
  assert.doesNotMatch(note, /٠١٢٣٤٥٦٧٨٩/);
  assert.doesNotMatch(note, /toLocaleString\("ar"\)/);
});

test("the pages tab keeps the phones' side-by-side connect buttons; only the browser stacks them", () => {
  const pages = readFileSync(join(src, "live/ads/Pages.tsx"), "utf8");
  assert.match(pages, /flexBasis: Platform\.OS === "web" \? 200 : 140/);
});

test("the team gesture dock stays out of the initial web bundle and loads directly on native", () => {
  const read = (name: string) => readFileSync(join(src, "live", name), "utf8");
  const portal = read("plus/portal/PortalHost.tsx");
  const web = read("storefront/TeamDockEntry.web.tsx");
  assert.match(portal, /from "\.\.\/\.\.\/storefront\/TeamDockEntry"/);
  assert.match(web, /import\("\.\/TeamDock"\)/);
  assert.doesNotMatch(web, /^import .+ from "\.\/TeamDock"/m);
  assert.match(read("storefront/TeamDockEntry.tsx"), /export .*TeamDock.* from "\.\/TeamDock"/);
});

test("account settings load separately on web, support retry and stay synchronous on native", () => {
  const read = (file: string) => readFileSync(join(src, "live", file), "utf8");
  assert.match(read("Shell.tsx"), /from "\.\/screens\/AccountSettingsEntry"/);
  assert.match(read("screens/AccountSettingsEntry.tsx"), /export \{ AccountSettings \} from "\.\/AccountSettings"/);
  const web = read("screens/AccountSettingsEntry.web.tsx");
  assert.match(web, /import\("\.\/AccountSettings"\)\.then/);
  assert.match(web, /if \(active\) setLoaded\(module\)/);
  assert.match(web, /active = false/);
  assert.match(web, /إعادة المحاولة.*setLoaded\(undefined\)/);
  assert.match(web, /<loaded\.AccountSettings \{\.\.\.props\}/);
});

test("Plus loads the studio on demand with a retry and a way back, keeping native direct", () => {
  const read = (file: string) => readFileSync(join(src, "live", file), "utf8");
  assert.match(read("Shell.tsx"), /from "\.\/studio\/StudioEntry"/);
  assert.match(read("studio/StudioEntry.tsx"), /export \{ Studio \} from "\.\/Studio"/);
  const web = read("studio/StudioEntry.web.tsx");
  assert.match(web, /import\("\.\/Studio"\)\.then/);
  assert.match(web, /إعادة المحاولة.*setLoaded\(null\)/);
  assert.match(web, /useWebBack\(!loaded, props\.close\)/);
  assert.match(web, /active = false/);
});
