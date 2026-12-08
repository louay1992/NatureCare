// «أزهر مستوى جديد»: the marketer's celebration of a new club tier, in the kit's Celebration window. The hero is the
// tier's own plant from her garden (same species and colours), replaying its growth while the window is open: seed,
// sprout, leaves, bud, the flower opening and a burst of gold pollen (the kit's gold ring breathes with each burst), the
// open flower held for 1.6 s, then it dims (never out of sight, the ground stays) as the seed takes its place for the next
// replay; after four replays the open flower rests. It pauses while she shares or the app is in the background, and when
// she is back the replay that was cut short starts again from the seed (counted once, never more than four in all).
// Reduced motion shows the open flower, still.
//
// «شاركي إنجازك» shares an image card drawn off screen and captured: the NatureCare identity (always the NatureCare
// palette, whatever the app theme, with the NatureCare Plus mark of 3 December 2026: the company's flower and «PLUS»,
// nothing else, in one gold that reads on the green band; plus/PlusMark.tsx), the bloomed plant,
// «أزهر مستوى … في NatureCare Plus» and the day on the Damascus
// clock. Never balances, money, phone numbers or other private data. Waiting has its own state on the button; a failure
// says so in Arabic and the window stays. On the web the image goes to the browser's share: straight from the tap when
// the browser still allows it after the capture, otherwise the button turns into «شاركي الصورة الآن» (the gold ring
// breathes) and the next tap shares the image already made. Where pictures cannot be shared it opens to be saved.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, Share, StyleSheet, Text, View } from "react-native";
import * as Sharing from "expo-sharing";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Ellipse } from "react-native-svg";
import { captureRef, releaseCapture } from "react-native-view-shot";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Celebration, NatureCareFlower, PlusWord, type CelebrationArtState } from "@naturecare/ui";
import { usePalette, useThemeName } from "../../design/Theme";
import { schemes } from "../../design/palettes";
import { font } from "../../design/tokens";
import { EASE_OUT } from "../../design/motion";
import { GardenPlant, moundEllipse, type PlantColors } from "./GardenPlant";
import { plantColors } from "./ClubGarden";
import { plantForm, type Origin, type PlantForm } from "./gardenArt";
import { sortTiers, type GardenTier, type PlantScript } from "./garden";
import { celebrationCopy, celebrationLoop, shareCardCopy } from "./celebration";
import { activationActive, dataUriToFile, shareFilesNow } from "../share/webShare";
import { ImageSaveSheet } from "../share/ImageSaveSheet";

const SEED: PlantScript = { from: 0, steps: [] };
const OPEN: PlantScript = { from: 1, steps: [] };
const SHARE = { width: 360, height: 450, scale: 3 } as const;
const fadeTo = (to: number, duration: number) => withTiming(to, { duration, easing: EASE_OUT, reduceMotion: ReduceMotion.Never });

function useTierArt(tier: GardenTier, tiers: readonly GardenTier[]) {
  const sorted = useMemo(() => sortTiers(tiers), [tiers]);
  const index = Math.max(0, sorted.findIndex((t) => t.id === tier.id));
  return useMemo(() => plantForm(index, Math.max(sorted.length, index + 1)), [index, sorted.length]);
}

export function TierCelebration({ tier, tiers, visible, onClose, onShown, onHidden }: {
  /** The tier to celebrate; kept on screen while the window leaves. */
  tier: GardenTier;
  tiers: readonly GardenTier[];
  visible: boolean;
  onClose: () => void;
  /** The window arrived: the host plays the success haptic (its preference) and remembers the tier as celebrated. */
  onShown: () => void;
  onHidden?: () => void;
}) {
  const c = usePalette(), night = useThemeName() === "night";
  const form = useTierArt(tier, tiers);
  const colors = useMemo(() => plantColors(c, night, form.species), [c, night, form.species]);
  const copy = celebrationCopy(tiers, tier);
  const [pulse, setPulse] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [card, setCard] = useState<ReturnType<typeof shareCardCopy> | null>(null);
  const shot = useRef<React.ComponentRef<typeof View>>(null);
  const ready = useRef<(() => void) | null>(null);
  const handed = useRef<string[]>([]);
  const running = useRef(false);
  const burst = useCallback(() => setPulse((n) => n + 1), []);
  const release = useCallback(() => {
    // Files handed to the share sheet are kept until she is back and the window closes: the receiving app may read
    // them while she composes.
    for (const uri of handed.current.splice(0)) releaseCapture(uri);
  }, []);
  useEffect(() => release, [release]);

  // Web: the card, once captured, is kept for this tier; a share the browser no longer allows after the capture (iOS
  // Safari counts only the tap itself) turns the button into «شاركي الصورة الآن», which shares it at once.
  const webFile = useRef<{ tier: GardenTier["id"]; file: globalThis.File } | null>(null);
  const [tapAgain, setTapAgain] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [save, setSave] = useState<{ file: globalThis.File; message: string; reason: string } | null>(null);

  function shareOnWeb(file: globalThis.File) {
    const text = shareCardCopy(tier, Date.now());
    setTapAgain(false);
    setProblem("");
    setSharing(true);
    // navigator.share is called here, inside the tap; the replay waits while the share sheet is open.
    void shareFilesNow(navigator, [file], { title: text.headline, text: text.message }).then((result) => {
      setSharing(false);
      if (result === "blocked") setTapAgain(true);
      else if (result === "unsupported") setSave({ file, message: text.message, reason: "هذا المتصفح لا يرسل الصور إلى التطبيقات مباشرة، فاحفظي صورة إنجازك وأرسليها بنفسك." });
      else if (result === "failed") setSave({ file, message: text.message, reason: "تعذّر فتح المشاركة، فاحفظي صورة إنجازك وأرسليها بنفسك." });
    });
  }

  async function share() {
    if (running.current) return;
    const kept = Platform.OS === "web" && webFile.current?.tier === tier.id ? webFile.current.file : null;
    if (kept) { shareOnWeb(kept); return; }
    running.current = true;
    setBusy(true);
    setProblem("");
    setTapAgain(false);
    let uri: string | undefined, keep = false;
    try {
      const loaded = new Promise<void>((resolve) => { ready.current = resolve; setTimeout(resolve, 1500); });
      setCard(shareCardCopy(tier, Date.now()));
      await loaded;
      // Two frames for the card's layout and SVG to paint before it is captured.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!shot.current) throw Error("card not ready");
      const text = shareCardCopy(tier, Date.now());
      uri = await captureRef(shot.current, { format: "png", width: SHARE.width * SHARE.scale, height: SHARE.height * SHARE.scale,
        result: Platform.OS === "web" ? "data-uri" : "tmpfile" });
      if (Platform.OS === "web") {
        // Decoded in memory: the production CSP refuses fetch() of a data: URI.
        const file = dataUriToFile(uri, text.filename);
        webFile.current = { tier: tier.id, file };
        if (activationActive(navigator)) shareOnWeb(file);
        else { setTapAgain(true); burst(); }
      } else if (await Sharing.isAvailableAsync()) {
        keep = true;
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "شاركي إنجازك", UTI: "public.png" });
      } else {
        await Share.share({ message: text.message });
      }
    } catch (error) {
      const e = error as Error;
      if (e?.name !== "AbortError" && !/cancel/i.test(e?.message ?? "")) setProblem("تعذّر تجهيز صورة إنجازك. أعيدي المحاولة بعد لحظة.");
    } finally {
      if (uri && Platform.OS !== "web") { if (keep) handed.current.push(uri); else releaseCapture(uri); }
      ready.current = null;
      setCard(null);
      running.current = false;
      setBusy(false);
    }
  }

  const art = useCallback((state: CelebrationArtState) => (
    <CelebrationPlant form={form} colors={colors} height={state.heroHeight} entered={state.entered} reduced={state.reduced} paused={busy || sharing} onBurst={burst} />
  ), [form, colors, busy, sharing, burst]);

  return (
    <>
      <Celebration visible={visible} testID="tier-celebration" eyebrow={copy.eyebrow} title={copy.title} body={copy.body} note={copy.next} label={copy.label}
        art={art} pulse={pulse} problem={problem} onClose={onClose} onShown={onShown}
        onHidden={() => { release(); setProblem(""); setTapAgain(false); setSave(null); onHidden?.(); }}
        primary={{ label: tapAgain ? "شاركي الصورة الآن" : "شاركي إنجازك", busy: busy || sharing, busyLabel: sharing ? "المشاركة مفتوحة" : "نجهّز صورة إنجازك",
          hint: tapAgain ? "صورة إنجازك جاهزة. يفتح المشاركة" : "يجهّز صورة لإنجازك ويفتح المشاركة", onPress: () => void share(), testID: "celebration-share" }}
        secondary={{ label: "متابعة", onPress: onClose, testID: "celebration-continue" }} />
      {card && <ShareCard ref={shot} tier={tier} form={form} copy={card} onReady={() => ready.current?.()} />}
      {save && <ImageSaveSheet file={save.file} label={`صورة إنجازك: ${copy.title}`} message={save.message} reason={save.reason} onClose={() => setSave(null)} />}
    </>
  );
}

/** The tier's plant, replaying its growth while the window is open (a bloom → hold → fade → seed loop). */
function CelebrationPlant({ form, colors, height, entered, reduced, paused, onBurst }: {
  form: PlantForm; colors: PlantColors; height: number; entered: boolean; reduced: boolean;
  /** Sharing: no replay starts or is spent behind the share sheet. */
  paused: boolean;
  onBurst: () => void;
}) {
  const loop = useMemo(() => celebrationLoop(), []);
  const [token, setToken] = useState(0);
  const [stage, setStage] = useState(0);
  const [awake, setAwake] = useState(AppState.currentState !== "background");
  // Hidden until the card has nearly landed; the first replay fades in with the seed. Reduced motion: shown at once.
  const fade = useSharedValue(reduced ? 1 : 0);
  // A replay counts once its hold is over. One cut short by a pause (the share sheet, the home screen) starts again from
  // the seed when she is back and still counts once; when none are left the open flower stays at rest.
  const played = useRef(0);
  const started = useRef(false);
  const width = Math.round(height * 0.9);
  const origin = useMemo<Origin>(() => ({ x: width / 2, y: height - 14, s: (height - 26) / 120 }), [width, height]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setAwake(state !== "background"));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (reduced) { cancelAnimation(fade); fade.set(1); return; }
    if (!entered || played.current >= loop.plays) return;
    // Paused, the plant stays in full view (a fade under way completes) and nothing new starts.
    if (paused || !awake) { if (started.current) fade.set(fadeTo(1, loop.fadeIn)); return; }
    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (ms: number, then: () => void) => { timers.push(setTimeout(() => { if (alive) then(); }, ms)); };
    const play = (fadeIn: number) => {
      setToken((n) => n + 1);
      setStage(0);
      fade.set(fadeTo(1, fadeIn));
      // The last replay rests on the open flower.
      later(loop.cycle - loop.fade, () => { if (++played.current < loop.plays) next(); });
    };
    // Between replays the plant dims to a visible floor (never to nothing) and the seed takes its place there.
    const next = () => {
      fade.set(fadeTo(loop.floor, loop.fade));
      later(loop.fade, () => play(loop.fadeIn));
    };
    if (started.current) next();
    else { started.current = true; play(loop.firstIn); }
    return () => { alive = false; timers.forEach(clearTimeout); cancelAnimation(fade); };
  }, [entered, reduced, paused, awake, loop, fade]);
  const style = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const script = reduced ? OPEN : token > 0 ? loop.script : SEED;
  return (
    <View style={{ width, height }}>
      {/* The ground stays in full view while the plant dims between replays. */}
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} accessible={false} aria-hidden>
        <Ellipse {...moundEllipse(origin)} fill={colors.mound} />
      </Svg>
      <Animated.View style={style} {...({ dataSet: { stage: String(stage), cycle: String(token) } } as object)}>
        <GardenPlant form={form} origin={origin} width={width} height={height} colors={colors} script={script} token={reduced ? -1 : token}
          reduced={reduced} silhouette={false} onBloom={reduced ? undefined : onBurst} onStage={setStage} />
      </Animated.View>
    </View>
  );
}

/** The shared image: drawn at 360×450 and captured at 3×. NatureCare's own palette, never the app theme. */
const ShareCard = React.forwardRef<React.ComponentRef<typeof View>, { tier: GardenTier; form: PlantForm; copy: ReturnType<typeof shareCardCopy>; onReady: () => void }>(
  function ShareCard({ form, copy, onReady }, ref) {
    const p = schemes.nature.palette;
    const colors = useMemo(() => plantColors(p, false, form.species), [p, form.species]);
    const origin = useMemo<Origin>(() => ({ x: 90, y: 166, s: 1.18 }), []);
    // «NatureCare Plus» stays on one line, the brand in its own wordmark face (as in the band above).
    const brandAt = copy.headline.lastIndexOf(" NatureCare Plus");
    const lead = brandAt >= 0 ? copy.headline.slice(0, brandAt) + "\u00A0" : copy.headline;
    // The Plus mark in one colour: the band is the brand's green, where the logo's own green would vanish.
    const gold = useMemo(() => ({ crest: p.gold, body: p.gold, edge: p.gold, side: p.goldInk, rim: p.goldInk }), [p]);
    // Ready once laid out (two frames later the SVG marks have painted): no image to wait for, so the capture never hangs.
    const laidOut = useRef(false);
    return (
      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden style={styles.offscreen}>
        <View ref={ref} collapsable={false} style={[styles.card, { backgroundColor: "#faf4e5" }]}
          onLayout={() => { if (!laidOut.current) { laidOut.current = true; requestAnimationFrame(onReady); } }}>
          <LinearGradient colors={[p.heroFrom, p.heroTo]} style={styles.band}>
            {/* The NatureCare Plus mark (owner, 3 December 2026): the flower and «PLUS», nothing else; RTL like the header. */}
            <View style={styles.brandRow} testID="share-card-mark">
              <NatureCareFlower size={36} color={p.gold} />
              <PlusWord cap={14} halo={null} relief={gold} />
            </View>
            <View style={[styles.medallion, { backgroundColor: "#faf4e5", borderColor: p.gold }]}>
              <GardenPlant form={form} origin={origin} width={180} height={180} colors={colors} script={OPEN} token={0} reduced silhouette={false} />
            </View>
          </LinearGradient>
          <View style={styles.copy}>
            <Text style={[styles.eyebrow, { color: p.goldInk, backgroundColor: p.goldSoft }]}>أزهر مستوى جديد</Text>
            <Text style={[styles.headline, { color: p.brandDeep }]}>
              {lead}{brandAt >= 0 && <Text style={styles.headlineBrand}>{"NatureCare\u00A0Plus"}</Text>}
            </Text>
            <View style={[styles.rule, { backgroundColor: p.gold }]} />
            <Text style={[styles.date, { color: p.inkSoft }]}>{copy.date}</Text>
          </View>
        </View>
      </View>
    );
  });

const styles = StyleSheet.create({
  offscreen: { position: "absolute", top: 0, left: -10000, width: SHARE.width, height: SHARE.height },
  card: { width: SHARE.width, height: SHARE.height, overflow: "hidden" },
  band: { height: 268, alignItems: "center", paddingTop: 18, gap: 14 },
  brandRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, minHeight: 36 },
  medallion: { width: 196, height: 196, borderRadius: 98, borderWidth: 3, alignItems: "center", justifyContent: "center", overflow: "hidden", paddingTop: 4 },
  copy: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, gap: 8 },
  eyebrow: { fontFamily: font.bold, fontSize: 13, lineHeight: 20, paddingHorizontal: 12, paddingVertical: 2, borderRadius: 999, overflow: "hidden", textAlign: "center", writingDirection: "rtl" },
  headline: { fontFamily: font.bold, fontSize: 21, lineHeight: 32, textAlign: "center", writingDirection: "rtl" },
  headlineBrand: { fontFamily: font.wordmark, fontSize: 22, letterSpacing: 0.2 },
  rule: { width: 36, height: 2, borderRadius: 1 },
  date: { fontFamily: font.regular, fontSize: 14, lineHeight: 22, textAlign: "center", writingDirection: "rtl" },
});
