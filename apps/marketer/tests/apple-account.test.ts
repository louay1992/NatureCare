// The Apple pass of the account, settings and media screens (plan P6, 8 December 2026): what the node suite can prove
// without a device. Pure rules (the edit form's own checks) are called; the rest reads the screens' source, the way
// design.test.ts does, so a later edit cannot quietly bring back an error shown as «not linked», a success lost at the
// foot of the page, or a sheet that vanishes instead of leaving.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { editProblems, firstProblem } from "../src/live/screens/accountEdit.ts";

const read = (file: string) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
const settings = read("live/screens/AccountSettings.tsx");
const google = read("live/screens/GoogleAccount.tsx");
const account = read("live/screens/Account.tsx");
const storefront = read("live/storefront/StorefrontSettings.tsx");
const crop = read("live/media/PhotoCropSheet.tsx");
const save = read("live/share/ImageSaveSheet.tsx");
const icons = read("live/screens/IconStyleCards.tsx");
const appearance = read("live/screens/Appearance.tsx");

test("the edit form checks each field itself and says what is wrong under that field (ASM-17)", () => {
  const empty = { value: "", password: "", confirm: "" };
  assert.deepEqual(editProblems("name", { ...empty, value: "ليلى حسن" }), {});
  assert.match(editProblems("name", { ...empty, value: " ل " }).value ?? "", /الاسم/);
  const phone = editProblems("phone", { ...empty, value: "0812" });
  assert.match(phone.value ?? "", /09/);
  assert.match(phone.password ?? "", /كلمة المرور الحالية/);
  assert.deepEqual(editProblems("phone", { value: "0933 111 222", password: "secret", confirm: "" }), {});
  const short = editProblems("password", { value: "short", password: "", confirm: "other" });
  assert.match(short.password ?? "", /الحالية/);
  assert.match(short.value ?? "", /8/);
  assert.match(short.confirm ?? "", /متطابقتين/);
  assert.match(editProblems("password", { value: "samesame1", password: "samesame1", confirm: "samesame1" }).value ?? "", /مختلفة/);
  assert.match(editProblems("password", { value: "newpassword", password: "old", confirm: "" }).confirm ?? "", /أعيدي/);
  assert.deepEqual(editProblems("password", { value: "newpassword", password: "old", confirm: "newpassword" }), {});
  // The field to focus is the first one on screen with a problem: the current password sits above the new value.
  assert.equal(firstProblem({ value: "x", password: "y" }), "password");
  assert.equal(firstProblem({ confirm: "x", value: "y" }), "value");
  assert.equal(firstProblem({}), undefined);
});

test("«الملف والأمان» has real loading and error states, and confirms a save with a toast (ASM-01, ASM-02)", () => {
  assert.match(settings, /<Skeleton/, "placeholders shaped like the rows while the account loads");
  assert.match(settings, /loading && !account/, "the placeholders stand in for the rows until the account exists");
  assert.match(settings, /useToast\(\)/, "a save is confirmed by the toast from the top");
  assert.doesNotMatch(settings, /tone="success"/, "no success banner left at the foot of the page");
  // The load failure (with its retry) sits right under the hero, before the rows, GoogleAccount and Protection.
  const hero = settings.indexOf("styles.hero}"), retry = settings.indexOf("تحديث الحساب"), googleRow = settings.indexOf("<GoogleAccount");
  assert.ok(hero > 0 && retry > hero && retry < googleRow, "the load error with «تحديث الحساب» is under the hero");
});

test("a saved edit leaves with the sheet's own exit, and every outcome has its haptic (ASM-03, ASM-11)", () => {
  assert.match(settings, /closeRef=\{closeRef\}/);
  assert.match(settings, /if \(done && !busy\) closeRef\.current\?\.\(\)/, "closes after busy clears, so the exit is never refused");
  assert.match(settings, /useNotify\(\)/);
  assert.match(settings, /notify\(true\)/);
  assert.match(settings, /notify\(false\)/);
  assert.match(settings, /error: problemOf\(key\)/, "the kit Field's own error line, per field");
  assert.match(google, /closeRef=\{closeRef\}/);
  assert.match(google, /useSheetClose\(\)/, "«إبقاء الربط» closes with the sheet's exit");
  assert.match(google, /notify\(true\)/);
  assert.match(save, /useSheetClose\(\)/, "«تم» closes the save sheet with its exit");
});

test("Google: a failed read is never shown as «not linked», and the row keeps its place while it loads (ASM-04, ASM-16)", () => {
  assert.doesNotMatch(google, /googleIdentity\(\)\.catch\(\(\) => null\)/);
  assert.match(google, /"failed"/);
  assert.match(google, /تعذّر التحقق من ربط Google/);
  assert.match(google, /<Skeleton/);
  assert.match(google, /!!error && !confirm/, "the row's error is not repeated behind the unlink sheet");
  assert.doesNotMatch(google, /from "react-native-reanimated"/);
  assert.match(google, /useReducedMotionSetting\(\)/);
});

test("Google: a done unlink or link is never taken over by the read that follows it", () => {
  const body = (name: string) => google.slice(google.indexOf(`async function ${name}()`), google.indexOf("} finally", google.indexOf(`async function ${name}()`)));
  for (const name of ["link", "unlink"]) {
    assert.doesNotMatch(body(name), /await read\(\)/, `${name}: a failed re-read cannot unmount the sheet or drop the success message`);
    assert.match(body(name), /refresh\(\)/, `${name}: the row is refreshed in the background`);
  }
  assert.match(body("unlink"), /setState\(\{ email: null \}\)/, "unlinked: the row says so at once");
  assert.match(google, /const refresh = useCallback/, "a quiet refresh that keeps what is shown when it fails");
  assert.match(google, /const leaveRow = \(next: "failed" \| "hidden"\) => \{ setConfirm\(false\); setUnlinked\(false\); setState\(next\)/,
    "leaving the linked form closes the confirm state, so a retry never brings the sheet back");
  assert.doesNotMatch(google, /setState\("(failed|hidden)"\)/, "every way out of the linked form goes through leaveRow");
});

test("the delivery actions on the phone wait, confirm and refuse a second tap (ASM-05)", () => {
  assert.match(storefront, /running\.current/);
  assert.match(storefront, /ActivityIndicator/);
  assert.match(storefront, /pushStatus\.set/, "the other surfaces learn the new binding");
  assert.match(storefront, /useNotify\(\)/);
  assert.match(storefront, /tone="danger"/);
  assert.doesNotMatch(storefront, /tone="warning" message=\{actionError\}/);
});

test("«حسابي»: the notifications row follows the shared status, and only the running row spins (ASM-06, ASM-10, ASM-12, ASM-13)", () => {
  assert.doesNotMatch(account, /!shared\?\.web/, "the row follows the shared status on the phones too");
  assert.match(account, /useSignal\(pushStatus\)/);
  assert.match(account, /disabled\?: boolean/, "SettingsRow has a dimmed, spinner-free state");
  assert.doesNotMatch(account, /title="تسجيل الخروج" danger busy=\{busy\}/, "sign-out does not spin for a refresh");
  assert.match(account, /busy=\{refreshing\}/, "the refresh row spins for its own refresh only");
  assert.match(account, /selectable>\{version\}/, "the version support asks for can be copied");
  assert.match(account, /numeric/, "changing figures keep their width");
});

test("the crop sheet: rubber band, release spring, pinch and trackpad zoom (ASM-07, ASM-08, ASM-12)", () => {
  assert.match(crop, /onPanResponderRelease/);
  assert.match(crop, /onPanResponderTerminate/);
  assert.match(crop, /cancelAnimation\(tx\)/, "a grab mid-glide starts from what is shown, no jump");
  assert.match(crop, /springRelease\(/);
  assert.match(crop, /dragPan\(/);
  assert.match(crop, /releasePan\(/);
  assert.match(crop, /pinchScale\(/);
  assert.match(crop, /pinchPan\(/);
  assert.match(crop, /ctrlKey/);
  assert.match(crop, /passive: false/, "the trackpad pinch can keep the browser from zooming the page");
  assert.match(crop, /numeric/);
  assert.doesNotMatch(crop, /duration: 200\b/);
  assert.match(crop, /releaseVelocity\(/, "a finger that stopped before lifting throws nothing");
  assert.match(crop, /pinched \|\| reduced/, "reduced motion: no fling");
  assert.match(crop, /"dragstart", keep/, "a mouse drag never turns into the browser's own drag (it cancels the pointer)");
});

test("rows that wait say so to the browser's screen reader too (the web drops accessibilityState)", () => {
  for (const [name, source] of [["Account", account], ["AccountSettings", settings], ["GoogleAccount", google], ["StorefrontSettings", storefront]] as const)
    assert.match(source, /aria-busy=\{/, name + " passes aria-busy");
});

test("durations come from the motion tokens and rounded surfaces use continuous corners (ASM-15, ASM-20)", () => {
  assert.doesNotMatch(save, /duration: 240/);
  assert.doesNotMatch(icons, /duration\(1[58]0\)/);
  for (const [name, source] of [["Account", account], ["AccountSettings", settings], ["GoogleAccount", google], ["Appearance", appearance],
    ["IconStyleCards", icons], ["PhotoCropSheet", crop], ["ImageSaveSheet", save], ["StorefrontSettings", storefront]] as const)
    assert.match(source, /continuous/, name + " uses continuous corners");
});
