// What waits for an animation's end goes through the kit's landRun, landFade or landTiming, which land at a deadline when
// the phone never tells it (docs/entering-animations.ar.md, third table). A callback given to an animation plainly fails
// here, whether it is new or was put back; the reviewed ones below stay, each with its reason.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { endsIn, endsWaited } from "../../../packages/naturecare-ui/testing/endRule.ts";
import { stale, unreviewed, type Reviewed } from "../../../packages/naturecare-ui/testing/handRule.ts";
import { leafEnds } from "../../../packages/naturecare-ui/testing/leafReviewed.ts";
import { root } from "../../../packages/naturecare-ui/testing/screenRig.ts";

const marketer = "apps/marketer/src/live/", kit = "packages/naturecare-ui/src/";
/** Reviewed: file, the function, what tells the end, how many callbacks, and why it may stay plain. */
const reviewed: Reviewed[] = [
  [kit + "Celebration.tsx", "CelebrationWindow", "start", 1, "a timer of its own closes the window (exit + 120 ms)"],
  [kit + "HeroStage.tsx", "HeroStage", "withTiming", 2, "the panels' own turn, which her buttons and her finger make too; and a swipe's release, whose deadline is awaitRelease"],
  [kit + "PackPair.tsx", "PackPair", "start", 1, "decoration: the light between two packs, put back for its next run"],
  [kit + "PlacePicker.tsx", "PlaceSheet", "start", 2, "a timer of its own closes the sheet and delivers the pick (the exit + 160 ms)"],
  [kit + "PumpCounter.tsx", "Slot", "start", 1, "driven from JavaScript with the width, which always reports"],
  [kit + "RefreshControl.web.tsx", "RefreshControl", "start", 1, "the browser only, driven from JavaScript, which always reports"],
  [kit + "SlideToConfirm.tsx", "SlideToConfirm", "start", 2, "the short shake after a failure; the words already say it failed, and a timer brings the slide back"],
  [kit + "SortableList.tsx", "Row", "useAnimatedReaction", 1, "a light tick under the finger as the lifted row passes a place"],
  [kit + "SortableList.tsx", "Row", "withSpring", 1, "a row back in its own place: it only stops being drawn on top, and the next drag starts afresh"],
  [kit + "SwipeActions.tsx", "SwipeActions", "useAnimatedReaction", 1, "a light tick under the finger as the pull crosses its threshold"],
  [kit + "SwipeConfirm.tsx", "SwipeConfirm", "useAnimatedReaction", 1, "a light tick under the finger as the thumb crosses the point of no return"],
  [kit + "chat/ConnectionStrip.tsx", "ConnectionStrip", "start", 1, "driven from JavaScript with the height, which always reports"],
  [marketer + "plus/RewardWheelDial.tsx", "RewardWheelDial", "useAnimatedReaction", 2, "the ticks and the name read out while it turns; the prize comes with the landing"],
  [marketer + "plus/ambience/AmbienceLayer.tsx", "Occasion", "useAnimatedReaction", 1, "decoration: an occasion's scene behind the page, counted as seen"],
  [marketer + "plus/ambience/AmbienceLayer.tsx", "Occasion", "withTiming", 3, "decoration: an occasion's scene behind the page; it takes no touch and hides no words"],
  [marketer + "plus/portal/PlusPortal.tsx", "PlusPortal", "useAnimatedReaction", 1, "decoration: the word that follows the floating mark wakes with it"],
  [marketer + "plus/portal/PlusPortal.tsx", "PlusPortal", "withTiming", 2, "a timer of its own ends the scene (its time + 500 ms); and a full turn of the mark counted back to zero"],
  [marketer + "plus/portal/PortalFlight.tsx", "PortalFlight", "withTiming", 6, "the flight's steps: a timer finishes the whole flight as a tap would"],
  [marketer + "plus/portal/PortalFlight.tsx", "PortalFlight", "useAnimatedReaction", 1, "the flight's landing: a timer finishes the whole flight as a tap would"],
  [marketer + "rank/RankBadge.tsx", "RankBadge", "withTiming", 4, "a timer of its own ends each scene of the badge; and a light tick half way through one"],
  [marketer + "screens/wallet/BalanceCard.tsx", "RopeTag", "withRepeat", 1, "decoration: the arrow that hints at the pull"],
  [marketer + "storefront/Gallery.tsx", "Zoomable", "useAnimatedReaction", 1, "follows the picture's own size, not an end: which zoom buttons have somewhere to go"],
  [marketer + "storefront/GardenPlant.tsx", "GardenPlant", "useAnimatedReaction", 2, "the plant's own growth counted for the garden, whose timeline has a deadline of its own"],
  [marketer + "storefront/controls.tsx", "Sheet", "withTiming", 2, "a timer of its own closes the sheet (the exit + 160 ms, or 300 ms)"],
  [marketer + "web/InstallInvite.tsx", "ShareCoach", "start", 1, "the browser only, driven from JavaScript, which always reports"],
  ...leafEnds,
];
const all = endsIn(["apps/marketer/src", "packages/naturecare-ui/src"]);

test("what waits for an animation's end lands through the kit", () => {
  assert.deepEqual(unreviewed(all, reviewed), [], "hand it to landRun, landFade or landTiming; only what strands nobody may join the reviewed list, with its reason");
  assert.ok(all.filter((one) => one.landed).length >= 5, "and the scan really sees them");
});

test("the reviewed list says what is really there", () => {
  assert.deepEqual(stale(all, reviewed), []);
});

test("the reviewed reasons that rest on the code are so in the code", () => {
  const code = (file: string) => readFileSync(path.join(root, file), "utf8");
  const timers: [string, RegExp, number][] = [
    [kit + "Celebration.tsx", /const safety = setTimeout\(done, celebrationTiming\.exit \+ 120\);/g, 1],
    [kit + "HeroStage.tsx", /scheduleOnRN\(awaitRelease, by\);\n\s*drag\.set\(withTiming\(by \* width/g, 1],
    [kit + "PlacePicker.tsx", /\blater\(finish, .*\+ 160\);/g, 2],
    [kit + "PumpCounter.tsx", /Animated\.timing\(presence, \{[^}]*useNativeDriver: false/g, 1],
    [kit + "RefreshControl.web.tsx", /Animated\.timing\(pull, \{[^}]*useNativeDriver: false \}\)\.start\(/g, 1],
    [kit + "SlideToConfirm.tsx", /failTimer\.current = setTimeout\(\(\) => \{ if \(modeRef\.current === "failed"\) show\("idle"\); \}, FAILED_MS\);/g, 1],
    [kit + "SlideToConfirm.tsx", /springHome\([^()]*, \(\) =>/g, 1],
    [kit + "chat/ConnectionStrip.tsx", /Animated\.timing\(open, \{[^}]*useNativeDriver: false/g, 1],
    [marketer + "plus/portal/PlusPortal.tsx", /timers\.current\.fallback = setTimeout\(\(\) => endScene\(token\), scene\.total \+ 500\);/g, 1],
    [marketer + "plus/portal/PortalFlight.tsx", /const limit = setTimeout\(\(\) => finish\.current\(\), total \+ VEIL\.melt \+ LANDING_GRACE\);/g, 1],
    [marketer + "rank/RankBadge.tsx", /timer\.current = setTimeout\(\(\) => end\(id\), (?:duration \+ 600|RANK_TIMING\.settle \+ 400)\);/g, 3],
    [marketer + "storefront/controls.tsx", /closeTimer\.current = setTimeout\(finishClose, (?:duration \+ 160|300)\);/g, 2],
    [marketer + "web/InstallInvite.tsx", /Animated\.timing\(enter, \{ toValue: 0, [^}]*useNativeDriver: false \}\)\.start\(/g, 1],
  ];
  for (const [file, line, times] of timers) assert.equal(code(file).match(line)?.length ?? 0, times, `${file}: ${line.source}`);
});

test("the rule sees a plain one, however it is written", () => {
  const plain = (code: string) => endsWaited("x.tsx", code).filter((one) => !one.landed).length;
  const piece = (body: string) => plain(`function Piece() { const v = useRef(new Animated.Value(0)).current; useEffect(() => { ${body} }, []); }`);
  const move = "Animated.timing(v, { toValue: 1, duration: 200, useNativeDriver: native })";
  assert.equal(piece(`${move}.start(() => setOpen(false));`), 1);
  assert.equal(piece(`${move}.start(({ finished }) => { if (finished) done(); });`), 1, "that looks at how it ended");
  assert.equal(piece(`${move}?.start?.(() => done());`), 1);
  assert.equal(piece(`${move}.start(onClose);`), 1, "a named function");
  assert.equal(piece(`${move}.start(done.current);`), 1, "one held in a ref");
  assert.equal(piece(`${move}.start(after(finish));`), 1, "one made there");
  assert.equal(piece(`Animated.sequence([${move}, Animated.delay(80)]).start(done);`), 1, "a sequence");
  assert.equal(piece(`Animated.parallel([${move}, other]).start(() => { setStep(2); });`), 1, "a group");
  assert.equal(piece(`Animated.stagger(40, rows).start(done);`), 1);
  assert.equal(piece(`Animated.loop(${move}, { iterations: 3 }).start(() => stopWaiting());`), 1, "a loop's exit");
  assert.equal(piece(`const run = ${move}; run.start(done);`), 1, "through a variable");
  assert.equal(piece(`const run = quick ? ${move} : Animated.spring(v, { toValue: 1 }); run.start(done);`), 1, "one of two");
  assert.equal(plain(`const exit = (v, ms) => Animated.timing(v, { toValue: 0, duration: ms }); function Piece() { exit(v, 200).start(done); }`), 1, "through a helper");
  assert.equal(plain(`function Piece() { const run = useRef(null); run.current = ${move}; run.current.start(done); }`), 1, "through a ref");
  assert.equal(plain(`const play = (run, done) => run.start(done); play(${move}, close);`), 1, "given to a helper that starts it");
  assert.equal(piece(`landRun(${move}, () => { v.setValue(0); ${move}.start(done); }, 200);`), 1, "in the landing itself: a second animation needs its own");
  assert.equal(piece(`landFade((ended) => { ${move}.start(() => done()); return stop; }, land, 380);`), 1, "beside a landing it never tells");
  assert.equal(piece(`landRun(${move}, done, 200);`), 0);
  assert.equal(piece(`landFade((ended) => { ${move}.start(ended); return stop; }, land, 380);`), 0);
  assert.equal(piece(`landRun({ start: (ended) => run.start(({ finished }) => { whole = finished; ended?.(); }), stop }, land, 200);`), 0);
  assert.equal(piece(`${move}.start(); ${move}.start(undefined);`), 0, "nothing waits");
  assert.equal(piece(`room.start("orders"); flight.start({ x, y }); otp.start(purpose, phone);`), 0, "no animation");
});

test("the rule sees Reanimated's callbacks too", () => {
  const plain = (code: string) => endsWaited("x.tsx", code).filter((one) => !one.landed).length;
  assert.equal(plain("x.set(withTiming(1, { duration: 200 }, (finished) => { if (finished) scheduleOnRN(done); }));"), 1);
  assert.equal(plain("x.value = withTiming(1, undefined, told);"), 1, "a named function");
  assert.equal(plain("x.set(withTiming(1, config, last ? (finished) => { scheduleOnRN(done); } : undefined));"), 1, "one that is there or not");
  assert.equal(plain("x.set(withDelay(80, withSpring(0, home, () => { busy.set(0); })));"), 1);
  assert.equal(plain("x.set(withDecay({ velocity }, () => { scheduleOnRN(done); }));"), 1);
  assert.equal(plain("x.set(withRepeat(withTiming(1), 3, false, (finished) => { if (finished) looping.set(0); }));"), 1, "a loop's exit");
  assert.equal(plain("x.set(withSequence(withTiming(1), withTiming(0, back, (finished) => { scheduleOnRN(done); })));"), 1, "the last of a sequence");
  assert.equal(plain('import { withTiming as move } from "react-native-reanimated"; x.set(move(1, config, done));'), 1, "under another name");
  assert.equal(plain("const leave = FadeOut.duration(200).withCallback((finished) => { scheduleOnRN(done); });"), 1, "an exit's");
  assert.equal(plain("useAnimatedReaction(() => x.get() === 1, (now) => { if (now) scheduleOnRN(done); });"), 1, "watched instead");
  assert.equal(plain("LayoutAnimation.configureNext(short, done); InteractionManager.runAfterInteractions(() => load());"), 2);
  assert.equal(plain("return landFade((ended) => { x.set(withTiming(1, config, (finished) => { if (finished) scheduleOnRN(ended); })); return stop; }, land, 380);"), 0);
  assert.equal(plain("x.set(withTiming(1, { duration: 200 })); x.set(withRepeat(spin, -1, false, undefined, ReduceMotion.System)); useAnimatedReaction(() => x.get(), (now) => { y.set(now); });"), 0, "nothing waits");
});
