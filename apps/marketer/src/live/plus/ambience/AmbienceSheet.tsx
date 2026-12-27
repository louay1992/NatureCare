// The occasion's window, opened from its title on the membership card: the scene large on the card's band (its entrance
// plays as the window opens, and again on request), the full greeting, «حكايتنا» for NatureCare's founding (the stations
// the administration sets), and a greeting to share: she picks her signature (and on Mother's Day whom it is for, with a
// dedication line), sees the card exactly as it will be sent, then the phone's share sheet opens.
// The app Sheet: keyboard-safe, closed by Back, the scrim or ✕. Nothing here reaches the server.
// Each step names itself in the sheet's title («شاركي التهنئة», «حكايتنا»), and the screen reader's focus returns to it
// when the step changes, so a second tap never lands on the button that replaced the one pressed.
import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Share, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import * as Sharing from "expo-sharing";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { BookOpen, ChevronLeft, ChevronRight, RotateCcw, Share2 } from "lucide-react-native";
import { cancelAnimation, Easing, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { ENTRANCE_MS, GRID_H, GRID_W, type OccasionId } from "@naturecare/ui/src/ambience";
import { Button, Chip, Field, Txt } from "../../../design/kit";
import { useCorners, usePalette, useThemeName } from "../../../design/Theme";
import { font, space } from "../../../design/tokens";
import { useReducedMotionSetting } from "../../../design/motion";
import { Sheet } from "../../storefront/controls";
import { sceneEntry, type SceneTexts } from "./catalog";
import type { Ambience } from "./model";
import { useEvening } from "./AmbienceLayer";
import { SceneArt } from "./SceneArt";
import { captureFile, useCardPreparation, usePendingShare } from "../../share/preparedImage";
import { activationActive, shareFilesNow } from "../../share/webShare";
import { ImageSaveSheet } from "../../share/ImageSaveSheet";
import { DEDICATION_MAX, RECIPIENT_MAX, SIGNATURE_MAX, shareCopy, shareProblems, shareReady, type Recipient, type ShareCopy, type Signature } from "./share";

const web = Platform.OS === "web";
// The phone sends the card at 3x; the web build at 2x (720 x 900, sharp in a chat), since html2canvas draws it on the main
// thread and 3x holds the page up about twice as long on a mid-range phone.
const SHARE = { width: 360, height: 450, scale: web ? 2 : 3 } as const;
/** Milliseconds since a moment (Date.now() for 0), read in event handlers only. */
const msSince = (t: number) => Date.now() - t;
type Step = "greeting" | "story" | "share";

/** The scene's own entrance, played when asked (and with reduced motion, the settled art). */
function useEntrance(reduced: boolean) {
  const p = useSharedValue(reduced ? 1 : 0);
  const play = (delay = 0) => {
    cancelAnimation(p);
    if (reduced) { p.set(1); return; }
    p.set(0);
    p.set(withDelay(delay, withTiming(1, { duration: ENTRANCE_MS, easing: Easing.linear })));
  };
  return { p, play };
}

/** Where every scene settles on its grid (core.js: x 2–58, y 46–99): its centre is put at the band's centre. */
const SETTLED = { x: 30, y: 72.5 } as const;
/** The window's padding on each side of the band (the sheet's content padding). */
const BAND_INSET = space.lg;

/** The scene on the card's band, large and centred. The whole grid is drawn (an entrance may start above the settled
 * corner) and the band clips what lies outside it; a short window (landscape, a keyboard) gets a lower band. */
function Stage({ ambience, p, night }: { ambience: Ambience; p: ReturnType<typeof useEntrance>["p"]; night: boolean }) {
  const evening = useEvening();
  const screen = useWindowDimensions();
  const palette = usePalette();
  const corners = useCorners();
  const height = Math.round(Math.max(80, Math.min(176, screen.height * 0.26)));
  const width = Math.min(screen.width, 580) - 2 * BAND_INSET;
  const u = Math.min(2.2, (height - 16) / 60);
  return (
    <LinearGradient colors={[palette.heroFrom, palette.heroTo]} style={[styles.stage, { height, borderRadius: corners.lg }]}>
      <View pointerEvents="none" testID="ambience-stage-grid"
        style={{ position: "absolute", left: width / 2 - SETTLED.x * u, top: height / 2 - SETTLED.y * u, width: GRID_W * u, height: GRID_H * u }}>
        <SceneArt scene={ambience.scene as OccasionId} u={u} p={p} night={night} evening={evening} year={ambience.year} years={ambience.years} />
      </View>
    </LinearGradient>
  );
}

/** A caption read through its group's own label instead (hidden from the screen reader, so it is not read twice). */
const captionOnly = { accessible: false, importantForAccessibility: "no", accessibilityElementsHidden: true, "aria-hidden": true } as const;

/** Whether the phone's keyboard is open (iOS tells before it moves, Android once it has). */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return open;
}

/** The card that is shared: only the occasion, the text and the signature. Fixed design, never scaled with the text. */
const ShareCard = React.forwardRef<React.ComponentRef<typeof View>, { ambience: Ambience; copy: ShareCopy; scale?: number }>(
  function ShareCard({ ambience, copy, scale = 1 }, ref) {
    const p = useSharedValue(1);
    const palette = usePalette();
    const night = useThemeName() === "night";
    const u = 3.3;
    return (
      <View ref={ref} collapsable={false} style={[styles.shareCard, scale !== 1 && { transform: [{ scale }], transformOrigin: "left top" }]}>
        <LinearGradient colors={[palette.heroFrom, palette.heroTo]} style={StyleSheet.absoluteFill} />
        {!!copy.to && <Text allowFontScaling={false} style={[styles.shareTo, { color: palette.heroAccent }]}>{copy.to}</Text>}
        {/* The art's settled corner (grid x 0–64, y 40–100), centred. */}
        <View style={{ width: 64 * u, height: 60 * u, overflow: "hidden", alignSelf: "center", marginTop: copy.to ? 6 : 26 }}>
          <SceneArt scene={ambience.scene as OccasionId} u={u} p={p} night={night} evening={false} year={ambience.year} years={ambience.years} />
        </View>
        <View style={styles.shareCopy}>
          <Text allowFontScaling={false} style={[styles.shareTitle, { color: palette.heroAccent }]} numberOfLines={2}>{copy.title}</Text>
          {!!copy.subtitle && <Text allowFontScaling={false} style={[styles.shareSubtitle, { color: palette.onHero }]} numberOfLines={1}>{copy.subtitle}</Text>}
          {!!copy.greeting && <Text allowFontScaling={false} style={[styles.shareGreeting, { color: palette.onHero }]} numberOfLines={3}>{copy.greeting}</Text>}
          {!!copy.dedication && <Text allowFontScaling={false} style={[styles.shareDedication, { color: palette.heroAccent }]} numberOfLines={2}>{copy.dedication}</Text>}
        </View>
        {!!copy.signature && <Text allowFontScaling={false} style={[styles.shareSign, { color: palette.heroAccent }]} numberOfLines={1}>— {copy.signature}</Text>}
      </View>
    );
  },
);

export function AmbienceSheet({ ambience, texts, me, onClose }: { ambience: Ambience; texts: SceneTexts; me: string; onClose: () => void }) {
  const c = usePalette();
  const corners = useCorners();
  const theme = useThemeName();
  const night = theme === "night";
  const reduced = useReducedMotionSetting();
  const entry = sceneEntry(ambience.scene);
  const [step, setStep] = useState<Step>("greeting");
  const [station, setStation] = useState(0);
  const [signature, setSignature] = useState<Signature>({ kind: me.trim() ? "me" : "none", text: "" });
  const [recipient, setRecipient] = useState<Recipient>({ kind: "mother", name: "" });
  const [dedication, setDedication] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [capturing, setCapturing] = useState(false);
  const shot = useRef<React.ComponentRef<typeof View>>(null);
  const handed = useRef<string[]>([]);
  // A second tap where «شاركي التهنئة» was must not send at once: «مشاركة» takes its place in the footer.
  const shareShown = useRef(0);
  const keyboard = useKeyboardOpen();
  const screen = useWindowDimensions();
  // The preview shrinks in a short window (a small phone with larger text), so the card she sends stays near the fields.
  const previewScale = Math.min(0.62, Math.max(0.45, (screen.height - 330) / 450));
  const { p, play } = useEntrance(reduced);
  // The entrance plays once the window has opened.
  useEffect(() => { play(320); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const uri of handed.current.splice(0)) releaseCapture(uri); }, []);

  const input = { scene: ambience.scene, title: texts.title, subtitle: texts.subtitle, greeting: texts.greeting, me, signature,
    recipient: entry.dedication ? recipient : null, dedication };
  const problems = shareProblems(input);
  const copy = shareCopy(input);
  const story = ambience.story;

  // Web: the card is captured while she looks at the preview (after each change, once it has been still a moment, and
  // never while she types her signature or dedication: it waits for the field to lose focus), so «مشاركة» opens the
  // browser's share sheet straight from the tap (iOS Safari allows it only within the tap). A tap straight from the field
  // captures, then shares if the browser still counts the tap, else asks for one more tap.
  const sharing = usePendingShare();
  const [tapAgainFor, setTapAgainFor] = useState("");
  const [save, setSave] = useState<{ file: globalThis.File; reason: string } | null>(null);
  const cardKey = `${theme}|${copy.filename}|${copy.message}`;
  const card = useCardPreparation({ key: cardKey, settled: step === "share" && shareReady(problems), settleMs: 650, render: () => {
    if (!shot.current) return Promise.reject(Error("card not ready"));
    return captureFile(shot.current, copy.filename, { width: SHARE.width * SHARE.scale, height: SHARE.height * SHARE.scale });
  } });
  const webFile = card.file;
  const webFailed = card.failed;
  const webPreparing = card.waiting;
  const tapAgain = web && tapAgainFor === cardKey;

  function shareOnWeb(file: globalThis.File) {
    const shared = cardKey;
    setTapAgainFor("");
    setProblem("");
    // Inside the tap: navigator.share runs before anything is awaited. A tap while the sheet is open is ignored.
    const started = sharing.run(() => shareFilesNow(navigator, [file], { text: copy.message }));
    void started?.then((result) => {
      if (result === "blocked") setTapAgainFor(shared);
      else if (result === "unsupported") setSave({ file, reason: "هذا المتصفح لا يرسل الصور إلى التطبيقات مباشرة، فاحفظي صورة التهنئة وأرسليها بنفسك." });
      else if (result === "failed") setSave({ file, reason: "تعذّر فتح المشاركة، فاحفظي صورة التهنئة وأرسليها بنفسك." });
    });
  }

  async function share() {
    if (busy || !shareReady(problems) || msSince(shareShown.current) < 400) return;
    if (web) {
      if (sharing.pending) return;
      if (webFile) { shareOnWeb(webFile); return; }
      // Not captured yet (she tapped straight from a field) or a failed capture: captured now, from the tap.
      setProblem("");
      const shared = cardKey;
      const file = await card.ensure();
      if (!file) return;
      if (activationActive(navigator)) shareOnWeb(file);
      else setTapAgainFor(shared);
      return;
    }
    setBusy(true);
    setProblem("");
    setCapturing(true);
    let uri: string | undefined, keep = false;
    try {
      // Two frames for the card's layout and SVG to paint before it is captured.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!shot.current) throw Error("card not ready");
      uri = await captureRef(shot.current, { format: "png", width: SHARE.width * SHARE.scale, height: SHARE.height * SHARE.scale, result: "tmpfile" });
      if (await Sharing.isAvailableAsync()) {
        keep = true;
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "شاركي التهنئة", UTI: "public.png" });
      } else {
        await Share.share({ message: copy.message });
      }
    } catch (error) {
      const e = error as Error;
      if (e?.name !== "AbortError" && !/cancel/i.test(e?.message ?? "")) setProblem("تعذّر تجهيز صورة التهنئة. أعيدي المحاولة بعد لحظة.");
    } finally {
      if (uri) { if (keep) handed.current.push(uri); else releaseCapture(uri); }
      setCapturing(false);
      setBusy(false);
    }
  }

  const replayLabel = entry.replay ?? "إعادة الحركة";
  // Each step's footer is its own view (keyed): the pressed button leaves with its step instead of turning into the next
  // step's button under the finger or the focus. With reduced motion there is no replay (the art is already settled).
  const footer = step === "greeting" ? (entry.share || !reduced) && (
    <View key="greeting" style={styles.footer}>
      {entry.share && <Button title="شاركي التهنئة" icon={Share2} onPress={() => { shareShown.current = msSince(0); setStep("share"); }} testID="ambience-share" />}
      {!reduced && <Button title={replayLabel} variant="secondary" icon={RotateCcw} onPress={() => play()} hint="يعيد حركة المشهد" testID="ambience-replay" />}
    </View>
  ) : step === "share" ? (
    <View key="share" style={styles.footer}>
      <Button title={sharing.pending ? "المشاركة مفتوحة" : tapAgain ? "اضغطي للمشاركة" : "مشاركة"} icon={Share2}
        loading={busy || webPreparing || sharing.pending} accent={tapAgain && !sharing.pending}
        disabled={!shareReady(problems)} onPress={() => void share()}
        hint={sharing.pending ? "قائمة المشاركة مفتوحة" : webPreparing ? "نجهّز صورة التهنئة" : "يجهّز صورة التهنئة ويفتح المشاركة في الهاتف"}
        testID="ambience-share-send" />
      {/* With the keyboard open the field and «مشاركة» keep the room; the way back returns with the keyboard's close. */}
      {!keyboard && <Button title="رجوع إلى التهنئة" variant="ghost" onPress={() => setStep("greeting")} testID="ambience-share-back" />}
    </View>
  ) : (
    <View key="story" style={styles.footer}>
      <View style={styles.pager}>
        <Button small title="السابقة" variant="secondary" icon={ChevronRight} disabled={station === 0} onPress={() => setStation((n) => Math.max(0, n - 1))} />
        <Button small title="التالية" variant="secondary" icon={ChevronLeft} disabled={station >= story.length - 1} onPress={() => setStation((n) => Math.min(story.length - 1, n + 1))} />
      </View>
      <Button title="رجوع إلى التهنئة" variant="ghost" onPress={() => setStep("greeting")} />
    </View>
  );

  return (
    <Sheet title={step === "share" ? "شاركي التهنئة" : step === "story" ? "حكايتنا" : entry.name} focusKey={step}
      onClose={onClose} footer={footer || undefined} busy={busy} expanded={step !== "greeting"}>
      {step === "greeting" && (
        <View style={{ gap: space.md }}>
          <Stage ambience={ambience} p={p} night={night} />
          <View style={{ gap: space.xs }}>
            {/* A second heading only when it says something new (Liberation Day's title is the window's own title). */}
            {texts.title === entry.name
              ? <Txt kind="heading" {...captionOnly}>{texts.title}</Txt>
              : <Txt kind="heading" accessibilityRole="header">{texts.title}</Txt>}
            {!!texts.subtitle && <Txt kind="small" tone="soft">{texts.subtitle}</Txt>}
          </View>
          {texts.greeting !== texts.title && <Txt kind="body">{texts.greeting}</Txt>}
          {entry.story && story.length > 0 && (
            <Button title="حكايتنا" variant="secondary" icon={BookOpen} onPress={() => { setStation(0); setStep("story"); }}
              hint={`${story.length === 1 ? "محطة واحدة" : `${story.length} محطات`} من حكاية NatureCare`} testID="ambience-story" />
          )}
        </View>
      )}
      {step === "story" && story[station] && (
        <View style={{ gap: space.md }} accessibilityLiveRegion="polite">
          <Txt kind="small" tone="soft">{`المحطة ${station + 1} من ${story.length}`}</Txt>
          {story[station].image && (
            <Image source={{ uri: story[station].image! }} contentFit="cover" transition={reduced ? 0 : 180} accessibilityIgnoresInvertColors
              style={[styles.stationImage, { backgroundColor: c.surfaceAlt, borderRadius: corners.lg }]} accessible={false} />
          )}
          {!!story[station].title && <Txt kind="heading" accessibilityRole="header">{story[station].title}</Txt>}
          {!!story[station].body && <Txt kind="body">{story[station].body}</Txt>}
          <View style={styles.dots} accessible={false} importantForAccessibility="no-hide-descendants">
            {story.map((_, i) => <View key={i} style={[styles.dot, { backgroundColor: i === station ? c.brand : c.lineStrong, width: i === station ? 18 : 6 }]} />)}
          </View>
        </View>
      )}
      {step === "share" && (
        <View style={{ gap: space.md }}>
          {entry.dedication && (
            <View style={{ gap: space.sm }}>
              <Txt kind="small" tone="soft" {...captionOnly}>لمن التهنئة؟</Txt>
              <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="لمن التهنئة؟" testID="ambience-recipient">
                <Chip radio title="إلى أمي" active={recipient.kind === "mother"} onPress={() => setRecipient((r) => ({ ...r, kind: "mother" }))} />
                <Chip radio title="إلى من تحبّين" active={recipient.kind === "custom"} onPress={() => setRecipient((r) => ({ ...r, kind: "custom" }))} />
              </View>
              {recipient.kind === "custom" && (
                <Field label="اسمها" value={recipient.name} maxLength={RECIPIENT_MAX} onChangeText={(name) => setRecipient({ kind: "custom", name })}
                  error={problems.recipient} placeholder="مثلاً: جدتي، أختي، ليلى" />
              )}
              <Field label="سطر الإهداء (اختياري)" value={dedication} maxLength={DEDICATION_MAX} onChangeText={setDedication}
                error={problems.dedication} placeholder="مثلاً: يا أغلى الناس" />
            </View>
          )}
          <View style={{ gap: space.sm }}>
            <Txt kind="small" tone="soft" {...captionOnly}>التوقيع</Txt>
            <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="التوقيع" testID="ambience-signature">
              <Chip radio title={me.trim() ? `باسمي: ${me.trim()}` : "باسمي"} active={signature.kind === "me"} disabled={!me.trim()}
                onPress={() => setSignature((s) => ({ ...s, kind: "me" }))} />
              <Chip radio title="بدون توقيع" active={signature.kind === "none"} onPress={() => setSignature((s) => ({ ...s, kind: "none" }))} />
              <Chip radio title="توقيع آخر" active={signature.kind === "custom"} onPress={() => setSignature((s) => ({ ...s, kind: "custom" }))} />
            </View>
            {signature.kind === "custom" && (
              <Field label="اسم التوقيع" value={signature.text} maxLength={SIGNATURE_MAX} onChangeText={(text) => setSignature({ kind: "custom", text })}
                error={problems.signature} placeholder="مثلاً: عائلة الأحمد" />
            )}
          </View>
          <Txt kind="small" tone="soft">هكذا تصل التهنئة</Txt>
          {/* The preview is the card itself, scaled down: what she sees is what is sent. */}
          <View style={[styles.previewBox, { borderRadius: corners.md, width: SHARE.width * previewScale, height: SHARE.height * previewScale }]} accessible
            accessibilityLabel={`معاينة التهنئة: ${copy.message.replace(/\n/g, "، ")}`} testID="ambience-preview">
            <ShareCard ambience={ambience} copy={copy} scale={previewScale} />
          </View>
          {!!problem && <Txt kind="small" tone="danger" accessibilityLiveRegion="assertive">{problem}</Txt>}
          {webFailed && <Txt kind="small" tone="danger" accessibilityLiveRegion="assertive">تعذّر تجهيز صورة التهنئة. اضغطي «مشاركة» لإعادة المحاولة.</Txt>}
          {tapAgain && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite" testID="ambience-share-again">صورة التهنئة جاهزة. اضغطي الزر مرة أخرى لتفتح قائمة المشاركة.</Txt>}
        </View>
      )}
      {(capturing || (web && step === "share")) && (
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden style={styles.offscreen}>
          <ShareCard ref={shot} ambience={ambience} copy={copy} />
        </View>
      )}
      {save && <ImageSaveSheet file={save.file} label={`معاينة التهنئة: ${copy.message.replace(/\n/g, "، ")}`} message={copy.message} reason={save.reason}
        onClose={() => setSave(null)} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: "hidden", borderCurve: "continuous" },
  footer: { gap: space.sm },
  pager: { flexDirection: "row-reverse", gap: space.sm, justifyContent: "space-between" },
  choices: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  stationImage: { width: "100%", aspectRatio: 16 / 9 },
  dots: { flexDirection: "row-reverse", gap: 6, alignSelf: "center" },
  dot: { height: 6, borderRadius: 3 },
  previewBox: { alignSelf: "center", overflow: "hidden" },
  offscreen: { position: "absolute", top: 0, left: -10000, width: SHARE.width, height: SHARE.height },
  shareCard: { width: SHARE.width, height: SHARE.height, overflow: "hidden", paddingHorizontal: 28, paddingBottom: 24 },
  shareTo: { fontFamily: font.bold, fontSize: 16, lineHeight: 26, textAlign: "center", marginTop: 22 },
  shareCopy: { gap: 6, alignItems: "center", marginTop: 4 },
  shareTitle: { fontFamily: font.bold, fontSize: 27, lineHeight: 40, textAlign: "center" },
  shareSubtitle: { fontFamily: font.regular, fontSize: 14, lineHeight: 22, textAlign: "center", opacity: 0.85 },
  shareGreeting: { fontFamily: font.regular, fontSize: 17, lineHeight: 28, textAlign: "center" },
  shareDedication: { fontFamily: font.regular, fontSize: 15, lineHeight: 24, textAlign: "center" },
  shareSign: { fontFamily: font.bold, fontSize: 15, lineHeight: 24, textAlign: "right", position: "absolute", bottom: 22, right: 28, left: 28 },
});
