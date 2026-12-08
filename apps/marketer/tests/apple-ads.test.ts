// P8 of the Apple pass on «إعلاناتي»: what the ads screens promise on every platform (Android APK, iPhone Safari and
// Android Chrome on the web build), read from the pure helpers and from the sources' shape.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { joinArabic, modeSwitchPlan, quickModeLoses, quickModeSentence } from "../src/live/ads/wizardMode.ts";

const read = (name: string) => readFileSync(new URL("../src/live/ads/" + name, import.meta.url), "utf8");
const root = read("AdsRoot.tsx");
const wizard = read("Wizard.tsx");
const details = read("Details.tsx");
const pages = read("Pages.tsx");
const preview = read("Preview.tsx");
const motionSource = read("Motion.tsx");

const blank = { mode: "advanced" as const, audience: "", placements: [] as string[], start_at: "" };

test("only advanced → quick asks, and only when quick would leave something out (owner item O-4)", () => {
  assert.deepEqual(quickModeLoses(blank), []);
  assert.deepEqual(quickModeLoses({ ...blank, audience: " نساء ٢٥-٤٠ ", placements: ["facebook_feed"], start_at: "2026-12-10T12:00+03:00" }),
    ["الجمهور", "المواضع", "موعد البدء"]);
  assert.deepEqual(quickModeLoses({ ...blank, audience: "   " }), []);
  // Quick → advanced loses nothing: it switches at once, whatever the draft holds.
  assert.equal(modeSwitchPlan({ ...blank, mode: "quick", audience: "x" }, "advanced"), "switch");
  assert.equal(modeSwitchPlan({ ...blank, placements: ["instagram_reels"] }, "quick"), "confirm");
  assert.equal(modeSwitchPlan(blank, "quick"), "switch");
  assert.equal(modeSwitchPlan(blank, "advanced"), "same");
  assert.equal(joinArabic(["الجمهور", "المواضع", "موعد البدء"]), "الجمهور والمواضع وموعد البدء");
  assert.equal(joinArabic(["المواضع"]), "المواضع");
});

test("the mode sheet's sentence is honest per item: Meta picks audience and placements, the start follows approval", () => {
  assert.equal(quickModeSentence(blank), "");
  assert.equal(quickModeSentence({ ...blank, audience: "نساء", placements: ["facebook_feed"], start_at: "2026-12-10T12:00+03:00" }),
    "اللي حددتِه في الجمهور والمواضع وموعد البدء ما بينحفظ مع الترويج السريع: Meta بتختار الجمهور والمواضع تلقائياً، والإعلان بيبدأ أول ما ينقبل.");
  // One item: no plural verb, and nothing claims Meta chooses the start time.
  assert.equal(quickModeSentence({ ...blank, placements: ["facebook_feed"] }),
    "اللي حددتِه في المواضع ما بينحفظ مع الترويج السريع: Meta بتختار المواضع تلقائياً.");
  assert.equal(quickModeSentence({ ...blank, start_at: "2026-12-10T12:00+03:00" }),
    "اللي حددتِه في موعد البدء ما بينحفظ مع الترويج السريع: الإعلان بيبدأ أول ما ينقبل.");
  assert.doesNotMatch(wizard, /وMeta بتختارها تلقائياً/);
  assert.match(wizard, /quickModeSentence\(form\)/);
});

test("the mode sheet says what quick leaves out instead of promising that everything stays", () => {
  assert.doesNotMatch(wizard, /كل ما أدخلتِه بيبقى بنفس المسودة/);
  assert.match(wizard, /modeSwitchPlan\(/);
  assert.match(wizard, /quickModeSentence\(/);
});

test("deleting a draft reports the archive step's result, and the sheet stays open with its error", () => {
  const body = root.slice(root.indexOf("async function deleteDraft"), root.indexOf("function go("));
  assert.match(body, /return await act\("archive", id, \{\}, "حُذفت المسودة"\) \? "removed" : "cancelled"/);
  assert.doesNotMatch(body, /\n\s*return true;/);
  // A retry after a cancelled-but-not-archived draft does not cancel it a second time.
  assert.match(body, /deleted\.current !== id/);
  const sheet = wizard.slice(wizard.indexOf("{deleteReview && draftId"), wizard.indexOf("{exitReview &&"));
  assert.match(sheet, /AdOutcome meaning="problem"/);
});

test("a draft cancelled but not archived is never edited again: every way out of its sheet closes the wizard", () => {
  const sheet = wizard.slice(wizard.indexOf("{deleteReview && draftId"), wizard.indexOf("{exitReview &&"));
  assert.match(sheet, /onClose=\{\(\) => \{ if \(cancelled\) leaveCancelled\(\); else setDeleteReview\(false\); \}\}/);
  assert.match(sheet, /if \(result === "cancelled"\) \{ setCancelled\(true\)/);
  assert.match(sheet, /testID="ads-delete-leave"[^>]*onPress=\{leaveCancelled\}/);
  // Back from the sheet, and no quiet save for a draft the server no longer takes saves for.
  assert.match(wizard, /if \(cancelled\) \{ leaveCancelled\(\); return true; \}/);
  assert.match(wizard, /if \(discarded\.current\) return draftRef\.current;/);
  assert.match(wizard, /\|\| sending \|\| cancelled\) return;\n\s*const timer = setTimeout\(autosave, AUTOSAVE_MS\)/);
});

test("a page request that was sent closes the sheet once busy drops, and cannot be sent twice", () => {
  assert.match(pages, /useEffect\(\(\) => \{ if \(sent && !busy\)/);
  assert.match(pages, /label: label.trim\(\) \}\)\) setSent\(true\)/);
  assert.match(pages, /holdClose=\{\(\) => \{ if \(!typed \|\| busy \|\| sent\) return false;/);
  assert.match(pages, /disabled=\{sent \|\|/);
});

test("leaving the wizard shows its wait on the button she pressed", () => {
  assert.match(wizard, /const \[leaving, setLeaving\] = useState\(false\)/);
  assert.match(wizard, /title="العودة لإعلاناتي"[^>]*loading=\{leaving\}/);
});

test("a failed explicit save or submit answers with the error notification on the phones", () => {
  assert.match(wizard, /useNotify\(\)/);
  assert.match(wizard, /notify\(false\)/);
});

test("a failed explicit save is brought into view when it lands below the screen edge", () => {
  assert.match(wizard, /ref=\{failureRef\}[^>]*testID="ads-save-failed"|testID="ads-save-failed"[^>]*ref=\{failureRef\}/);
  assert.match(wizard, /scrollIntoView\?\.\(\{ block: "nearest"/);
  assert.match(wizard, /measureInWindow\(/);
  assert.match(wizard, /useReducedMotionSetting\(\)/);
});

test("connecting from the wizard shows its pending state on the button", () => {
  assert.match(wizard, /const \[connectingTo, setConnectingTo\] = useState<AdPlatform>\(\)/);
  assert.match(wizard, /loading=\{connectingTo === platform\}/);
  assert.match(wizard, /disabled=\{disabled \|\| !!connectingTo\}/);
});

test("the tour card leaves room for the last actions and uses the shared depth and corners", () => {
  assert.match(wizard, /onLayout=\{\(e\) => onHeight\(e\.nativeEvent\.layout\.height\)\}/);
  assert.match(wizard, /tourRoom/);
  const tour = wizard.slice(wizard.indexOf("tour: {"), wizard.indexOf("}));", wizard.indexOf("tour: {")));
  assert.match(tour, /\.\.\.shadow\.raised/);
  assert.match(tour, /\.\.\.continuous/);
  assert.doesNotMatch(wizard, /shadowOpacity|elevation:/);
});

test("the summary toggle answers on pressIn with the surface tint", () => {
  assert.match(wizard, /pressTint\(pressed, color\.surfaceAlt\)/);
});

test("dividers follow the palette, rounded surfaces have continuous corners", () => {
  for (const source of [wizard, details]) assert.doesNotMatch(source, /rgba\(127,127,127,0\.4\)/);
  assert.match(details, /total: \{[^}]*\.\.\.continuous/);
  assert.match(wizard, /post: \{[^}]*\.\.\.continuous/);
  assert.match(wizard, /thumb: \{[^}]*\.\.\.continuous/);
  assert.match(preview, /media: \{[^}]*\.\.\.continuous/);
});

test("ads data can be copied and changing money keeps tabular digits", () => {
  assert.match(details, /label="مرجع الطلب" value=\{campaign\.id\}[^>]*selectable/);
  assert.match(details, /label="وجهة الإعلان" value=\{campaign\.destination\}[^>]*selectable/);
  assert.match(details, /label="ميزانية الإعلان" value=\{money\(quote\.media_budget[^>]*selectable numeric/);
  assert.match(wizard, /testID="ads-cap"[\s\S]{0,200}selectable numeric/);
  assert.match(wizard, /<Row stacked=\{narrow\} selectable numeric label="سقف الخصم" value=\{show\(price\.total/);
  assert.match(root, /label="الحجز" value=\{money\(campaign\.quote\.total[^>]*selectable numeric/);
});

test("a typed page request is not thrown away by the scrim, the close button or Back", () => {
  assert.match(pages, /holdClose=\{/);
  assert.match(pages, /label\.trim\(\) \|\| url\.trim\(\)/);
  assert.match(pages, /closeRef=\{/);
});

test("the campaigns list keeps its place and stays light while she searches", () => {
  // Per-tab places (listPlace.ts) and the memoised card with a deferred search (no FlatList: the list shares its
  // ScrollView with a campaign's details so that Back returns to the same card).
  assert.match(root, /places = useRef<ListPlaces>\(\{\}\)/);
  assert.match(root, /useDeferredValue\(search\)/);
  assert.match(root, /const CampaignCard = memo\(/);
});

test("on the web an ads scene never stays pinned where it arrived", () => {
  // Reanimated's web layer pins an element that entered with a custom keyframe (withInitialValues) to an absolute
  // position after its cleanup timeout, measured against the viewport: a step opened while the page was scrolled then
  // sits over the content above it and cannot be scrolled to. On the web the scenes arrive with the plain presets.
  assert.match(motionSource, /const webArrival = Platform\.OS === "web"/);
  assert.match(motionSource, /arriveForward = webArrival \? FadeInLeft/);
  assert.match(motionSource, /arriveBack = webArrival \? FadeInRight/);
});
