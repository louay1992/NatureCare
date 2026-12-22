// An entrance written by hand (`Animated.timing` on a value an opacity is read from) goes through the kit's landRun, which
// ends readable even when the phone loses the animation (docs/entering-animations.ar.md, second table). One that is
// played plainly fails here, whether it is new or was put back; the reviewed ones below stay, each with its reason.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { handPlays, playsIn, stale, unreviewed, type Reviewed } from "../../../packages/naturecare-ui/testing/handRule.ts";
import { root } from "../../../packages/naturecare-ui/testing/screenRig.ts";

const marketer = "apps/marketer/src/live/", kit = "packages/naturecare-ui/src/";
const reviewed: Reviewed[] = [
  [marketer + "natureAi/Companion.tsx", "Flower", "phase", 1, "decoration: the companion's flower; the words are beside it"],
  [marketer + "web/InstallInvite.tsx", "ShareCoach", "enter", 1, "the browser only, driven from JavaScript, which always reports"],
  [kit + "AnimatedLogo.tsx", "AnimatedLogo", "v", 1, "decoration: the logo's petals"],
  [kit + "AvailabilityBadge.tsx", "HeightReveal", "shown", 1, "driven from JavaScript with the height, which always reports"],
  [kit + "Basket.tsx", "BasketBar", "ring", 1, "decoration: a ring that breathes out and leaves"],
  [kit + "Basket.tsx", "BasketBar", "wash", 1, "decoration: a wash that comes and leaves"],
  [kit + "Basket.tsx", "BasketBar", "s", 1, "decoration: the sparkles"],
  [kit + "BasketGift.tsx", "GiftStack", "p", 1, "decoration: the gifts' small pictures, hidden from screen readers; the names are written beside them"],
  [kit + "Brand.tsx", "StoreButton", "press", 1, "the press itself, following the finger"],
  [kit + "Celebration.tsx", "WaitingDots", "d", 2, "decoration: three dots breathing beside the waiting label"],
  [kit + "Celebration.tsx", "CelebrationWindow", "ring", 2, "decoration: a ring that breathes out and leaves"],
  [kit + "ChangesBar.tsx", "run", "value", 1, "the bar's exits and its lift; what must be read there lands through landRun"],
  [kit + "Choice.tsx", "ChoiceCard", "dot", 1, "a mark that follows a state; the card's border says it too"],
  [kit + "CustomerChannelMark.tsx", "Bag", "shown", 1, "decoration: the channel's icon; its name stands beside it"],
  [kit + "DuplicateMark.tsx", "Sheets", "out", 1, "decoration: the drawing of two sheets"],
  [kit + "FreeOffer.tsx", "FreeLine", "gone", 1, "the picture dims to a half, never under; the words say «تُزال» beside it"],
  [kit + "GlowNote.tsx", "GlowNote", "breath", 1, "decoration: the glow behind the note"],
  [kit + "GoalBar.tsx", "GoalBar", "value", 1, "marks that fill as the bar reaches them; the amounts are written beside the bar"],
  [kit + "IncentiveMedal.tsx", "IncentiveMedal", "glow", 1, "decoration: the medal's rays"],
  [kit + "IncentiveMedal.tsx", "IncentiveMedal", "sweep", 1, "decoration: light passing over the medal"],
  [kit + "IncentiveMedal.tsx", "IncentiveMedal", "swap", 1, "read from its first frame: the medal starts at 0.4, and its name stands beside it"],
  [kit + "InstallGuide.tsx", "InstallHero", "s", 1, "decoration: the grey tiles of the drawn phone"],
  [kit + "InstallGuide.tsx", "InstallHero", "land", 1, "decoration: the app's icon landing among them"],
  [kit + "InstallGuide.tsx", "InstallHero", "glow", 1, "decoration: a gold glow, once"],
  [kit + "InstallGuide.tsx", "InstallBanner", "land", 1, "decoration: the app's icon; its name and line are beside it"],
  [kit + "InstallGuide.tsx", "InstallBanner", "glow", 1, "decoration: a gold glow, once"],
  [kit + "Money.tsx", "SyncChip", "dot", 3, "decoration: the dot beside the words that say how fresh the figures are"],
  [kit + "Money.tsx", "Waterfall", "g", 1, "bars by width, driven from JavaScript; the amounts are written above them"],
  [kit + "PackPair.tsx", "PackPair", "travel", 1, "decoration: light travelling between the two packs"],
  [kit + "PackPair.tsx", "PackPair", "glow", 1, "decoration: a glow that comes and leaves"],
  [kit + "PendingDot.tsx", "PendingDot", "show", 1, "a mark that follows a state; what it marks is said in words"],
  [kit + "PeopleRow.tsx", "PeopleRow", "arrive", 1, "decoration: a person's small picture; the row's label names the people"],
  [kit + "PlacePicker.tsx", "PlaceSheet", "drag", 1, "an exit: the panel leaving with the finger"],
  [kit + "PlacePicker.tsx", "PlaceSheet", "show", 1, "an exit: the panel closing, with a timer of its own"],
  [kit + "PlacePicker.tsx", "NoAreas", "settle", 1, "decoration: the pin over the words and the button"],
  [kit + "PlacePicker.tsx", "AreaRow", "clock", 1, "the chosen row's colour spreading over words that stay readable under it"],
  [kit + "PlacePicker.tsx", "SuggestionCard", "on", 1, "the chosen card's colour over words that stay readable under it"],
  [kit + "PumpCounter.tsx", "Slot", "presence", 1, "driven from JavaScript with the width, which always reports"],
  [kit + "RefreshControl.web.tsx", "PullMark", "turn", 2, "the browser only: the refresh mark turning"],
  [kit + "ScreenSwap.tsx", "Layer", "out", 1, "an exit: the screen that leaves"],
  [kit + "ScreenTransition.tsx", "ScreenTransition", "t", 1, "has its own deadline on Android (duration + 160 ms) and settles when the app comes back"],
  [kit + "Showcase.tsx", "ShowcaseCover", "fresh", 1, "the cover's colours behind the words, over the previous colours"],
  [kit + "SlideToConfirm.tsx", "SlideToConfirm", "offset", 6, "a drag: the thumb follows the finger"],
  [kit + "SlideToConfirm.tsx", "SlideToConfirm", "train", 1, "decoration: the hint running along the track"],
  [kit + "SlideToConfirm.tsx", "SlideToConfirm", "dock", 1, "a mark that follows a state: where the thumb will rest"],
  [kit + "SlideToConfirm.tsx", "SlideToConfirm", "launch", 1, "the thumb leaving once confirmed; the state is written in words"],
  [kit + "SlideToConfirm.tsx", "SlideToConfirm", "halo", 1, "decoration: a halo in a loop round the thumb"],
  [kit + "SlideToConfirm.tsx", "SlideToConfirm", "sheen", 1, "decoration: light passing over the track"],
  [kit + "StageTrack.tsx", "StageTrack", "scale", 1, "bars by width; the counts are written under them"],
  [kit + "TransferRoute.tsx", "TransferRoute", "flow", 1, "decoration: dots running along the route"],
  [kit + "chat/ConnectionStrip.tsx", "ConnectionStrip", "open", 1, "driven from JavaScript with the height, which always reports"],
  [kit + "chat/TypingDots.tsx", "TypingDots", "dot", 1, "decoration: three dots in a loop"],
  [kit + "motion.ts", "pressTo", "value", 1, "the press itself, following the finger"],
  [kit + "skeletonClock.ts", "run", "skeletonClock", 1, "decoration: the grey shapes of a wait, in a loop"],
];
const all = playsIn(["apps/marketer/src", "packages/naturecare-ui/src"]);

test("an entrance written by hand lands through the kit's landRun", () => {
  assert.deepEqual(unreviewed(all, reviewed), [], "hand it to landRun; only what carries no result, error, instruction or button may join the reviewed list, with its reason");
  assert.ok(all.filter((one) => one.landed).length >= 50, "and the scan really sees them");
});

test("the reviewed list says what is really there", () => {
  assert.deepEqual(stale(all, reviewed), []);
});

test("the reviewed reasons that rest on the code are so in the code", () => {
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  for (const [file, value] of [[marketer + "web/InstallInvite.tsx", "enter"], [kit + "AvailabilityBadge.tsx", "shown"], [kit + "PumpCounter.tsx", "presence"], [kit + "Money.tsx", "g"], [kit + "chat/ConnectionStrip.tsx", "open"]])
    assert.match(read(file), new RegExp(`Animated\\.timing\\(${value}, \\{[^}]*useNativeDriver: false`), `${file}: from JavaScript`);
  assert.match(read(kit + "ScreenTransition.tsx"), /const timer = setTimeout\(settle, delay \+ ms \+ 160\);/);
});

test("the rule sees a plain one, however it is written", () => {
  const piece = (play: string, look = "opacity: v") => `function Piece() { const v = useRef(new Animated.Value(0)).current; useEffect(() => { ${play} }, []); return <Animated.View style={{ ${look} }} />; }`;
  const seen = (code: string) => handPlays("x.tsx", code).filter((one) => !one.landed).length;
  const move = "Animated.timing(v, { toValue: 1, duration: 200, useNativeDriver: native })";
  assert.equal(seen(piece(`${move}.start();`)), 1);
  assert.equal(seen(piece(`const run = ${move}; run.start(); return () => run.stop();`)), 1, "through a variable");
  assert.equal(seen(piece(`Animated.parallel([Animated.spring(v, { toValue: 1 }), other]).start();`)), 1, "in a group");
  assert.equal(seen(piece(`${move}.start();`, "opacity: Animated.multiply(v, w)")), 1, "read through another value");
  assert.equal(seen(piece(`const look = v.interpolate(range); ${move}.start();`, "opacity: v.interpolate(range)")), 1);
  assert.equal(seen("function Rows() { const all = useRef([0, 1].map(() => new Animated.Value(0))).current; all.forEach((one) => Animated.timing(one, { toValue: 1 }).start()); return <A style={{ opacity: all[0] }} />; }"), 1, "one of a list");
  assert.equal(seen("function useIt() { const fade = useAnimatedValue(0); Animated.timing(fade, { toValue: 1 }).start(); return { opacity: fade }; }"), 1, "a hook");
  assert.equal(seen(piece(`if (reduced) { const run = ${move}; run.start(); return; } const run = ${move}; return landRun(run, land, 200);`)), 1, "beside a landed one of the same name");
  assert.equal(seen("function Two() { const [v] = useState(new Animated.Value(1)), scrim = useRef(new Animated.Value(0)).current; [scrim].map((v) => Animated.timing(v, { toValue: 1 })).forEach((one) => one.start()); return <A style={{ opacity: scrim, transform: [{ scale: v }] }} />; }"), 1, "under a name that means another value outside");
  assert.equal(seen("function Two() { const v = useAnimatedValue(0); const a = () => { const look = v; return { opacity: look }; }; const b = () => { const look = 1; return look; }; Animated.timing(v, { toValue: 1 }).start(); return [a, b]; }"), 1, "read through a name used twice");
  assert.equal(seen(piece(`landRun(${move}, () => v.setValue(1), 200);`)), 0);
  assert.equal(seen(piece(`const parts = [${move}]; return landRun(Animated.parallel(parts), land, 200);`)), 0);
  assert.equal(seen(piece("Animated.timing(v, { toValue: 0, duration: 200 }).start();")), 0, "an exit");
  assert.equal(seen(piece(`${move}.start();`, "transform: [{ scale: v }]")), 0, "nothing hides");
});
