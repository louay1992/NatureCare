// The occasion's window, opened from its title on the membership card: the scene large on the card's band (its entrance
// plays as the window opens, and again on request), the full greeting, «حكايتنا» for NatureCare's founding (the stations
// the administration sets), and a greeting to share: she picks her signature (and on Mother's Day whom it is for, with a
// dedication line), sees the card exactly as it will be sent, then the phone's share sheet opens.
// The app Sheet: keyboard-safe, closed by Back, the scrim or ✕. Nothing here reaches the server.
import React, { useEffect, useRef, useState } from "react";
import { Platform, Share, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import * as Sharing from "expo-sharing";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { BookOpen, ChevronLeft, ChevronRight, RotateCcw, Share2 } from "lucide-react-native";
import { cancelAnimation, Easing, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useToast } from "@naturecare/ui";
import { ENTRANCE_MS, type OccasionId } from "@naturecare/ui/src/ambience";
import { Button, Chip, Field, Txt } from "../../../design/kit";
import { schemes } from "../../../design/palettes";
import { usePalette, useThemeName } from "../../../design/Theme";
import { font, radius, space } from "../../../design/tokens";
import { useReducedMotionSetting } from "../../../design/motion";
import { Sheet } from "../../storefront/controls";
import { sceneEntry, type SceneTexts } from "./catalog";
import type { Ambience } from "./model";
import { useEvening } from "./AmbienceLayer";
import { SceneArt } from "./SceneArt";
import { DEDICATION_MAX, RECIPIENT_MAX, SIGNATURE_MAX, shareCopy, shareProblems, shareReady, type Recipient, type ShareCopy, type Signature } from "./share";

const SHARE = { width: 360, height: 450, scale: 3 } as const;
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

/** The scene on the card's band, large. */
function Stage({ ambience, p, height, u, night }: { ambience: Ambience; p: ReturnType<typeof useEntrance>["p"]; height: number; u: number; night: boolean }) {
  const evening = useEvening();
  const palette = night ? schemes.night.palette : schemes.nature.palette;
  return (
    <LinearGradient colors={[palette.heroFrom, palette.heroTo]} style={[styles.stage, { height }]}>
      <SceneArt scene={ambience.scene as OccasionId} u={u} p={p} night={night} evening={evening} year={ambience.year} years={ambience.years} />
    </LinearGradient>
  );
}

/** The card that is shared: only the occasion, the text and the signature. Fixed design, never scaled with the text. */
const ShareCard = React.forwardRef<React.ComponentRef<typeof View>, { ambience: Ambience; copy: ShareCopy; scale?: number }>(
  function ShareCard({ ambience, copy, scale = 1 }, ref) {
    const p = useSharedValue(1);
    const palette = schemes.nature.palette;
    const u = 3.3;
    return (
      <View ref={ref} collapsable={false} style={[styles.shareCard, scale !== 1 && { transform: [{ scale }], transformOrigin: "left top" }]}>
        <LinearGradient colors={[palette.heroFrom, palette.heroTo]} style={StyleSheet.absoluteFill} />
        {!!copy.to && <Text allowFontScaling={false} style={[styles.shareTo, { color: palette.goldSoft }]}>{copy.to}</Text>}
        {/* The art's settled corner (grid x 0–64, y 40–100), centred. */}
        <View style={{ width: 64 * u, height: 60 * u, overflow: "hidden", alignSelf: "center", marginTop: copy.to ? 6 : 26 }}>
          <SceneArt scene={ambience.scene as OccasionId} u={u} p={p} night={false} evening={false} year={ambience.year} years={ambience.years} />
        </View>
        <View style={styles.shareCopy}>
          <Text allowFontScaling={false} style={[styles.shareTitle, { color: palette.goldSoft }]} numberOfLines={2}>{copy.title}</Text>
          {!!copy.subtitle && <Text allowFontScaling={false} style={[styles.shareSubtitle, { color: palette.onHero }]} numberOfLines={1}>{copy.subtitle}</Text>}
          {!!copy.greeting && <Text allowFontScaling={false} style={[styles.shareGreeting, { color: palette.onHero }]} numberOfLines={3}>{copy.greeting}</Text>}
          {!!copy.dedication && <Text allowFontScaling={false} style={[styles.shareDedication, { color: palette.goldSoft }]} numberOfLines={2}>{copy.dedication}</Text>}
        </View>
        {!!copy.signature && <Text allowFontScaling={false} style={[styles.shareSign, { color: palette.goldSoft }]} numberOfLines={1}>— {copy.signature}</Text>}
      </View>
    );
  },
);

export function AmbienceSheet({ ambience, texts, me, onClose }: { ambience: Ambience; texts: SceneTexts; me: string; onClose: () => void }) {
  const c = usePalette();
  const night = useThemeName() === "night";
  const reduced = useReducedMotionSetting();
  const toast = useToast();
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
  const { p, play } = useEntrance(reduced);
  // The entrance plays once the window has opened.
  useEffect(() => { play(320); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const uri of handed.current.splice(0)) releaseCapture(uri); }, []);

  const input = { scene: ambience.scene, title: texts.title, subtitle: texts.subtitle, greeting: texts.greeting, me, signature,
    recipient: entry.dedication ? recipient : null, dedication };
  const problems = shareProblems(input);
  const copy = shareCopy(input);
  const story = ambience.story;

  async function share() {
    if (busy || !shareReady(problems)) return;
    setBusy(true);
    setProblem("");
    setCapturing(true);
    let uri: string | undefined, keep = false;
    try {
      // Two frames for the card's layout and SVG to paint before it is captured.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!shot.current) throw Error("card not ready");
      uri = await captureRef(shot.current, { format: "png", width: SHARE.width * SHARE.scale, height: SHARE.height * SHARE.scale,
        result: Platform.OS === "web" ? "data-uri" : "tmpfile" });
      if (Platform.OS === "web") {
        const blob = await fetch(uri).then((response) => response.blob());
        const file = new globalThis.File([blob], copy.filename, { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: copy.message });
        else if (navigator.share) await navigator.share({ text: copy.message });
        else {
          const url = URL.createObjectURL(file);
          const link = document.createElement("a");
          link.href = url;
          link.download = copy.filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast.show({ title: "حُفظت صورة التهنئة للتنزيل", meaning: "done" });
        }
      } else if (await Sharing.isAvailableAsync()) {
        keep = true;
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "شاركي التهنئة", UTI: "public.png" });
      } else {
        await Share.share({ message: copy.message });
      }
    } catch (error) {
      const e = error as Error;
      if (e?.name !== "AbortError" && !/cancel/i.test(e?.message ?? "")) setProblem("تعذّر تجهيز صورة التهنئة. أعيدي المحاولة بعد لحظة.");
    } finally {
      if (uri && Platform.OS !== "web") { if (keep) handed.current.push(uri); else releaseCapture(uri); }
      setCapturing(false);
      setBusy(false);
    }
  }

  const replayLabel = entry.replay ?? "إعادة الحركة";
  const footer = step === "greeting" ? (
    <View style={styles.footer}>
      {entry.share && <Button title="شاركي التهنئة" icon={Share2} onPress={() => setStep("share")} testID="ambience-share" />}
      <Button title={replayLabel} variant="secondary" icon={RotateCcw} onPress={() => play()} hint="يعيد حركة المشهد" testID="ambience-replay" />
    </View>
  ) : step === "share" ? (
    <View style={styles.footer}>
      <Button title="مشاركة" icon={Share2} loading={busy} disabled={!shareReady(problems)} onPress={() => void share()}
        hint="يجهّز صورة التهنئة ويفتح المشاركة في الهاتف" testID="ambience-share-send" />
      <Button title="رجوع إلى التهنئة" variant="ghost" onPress={() => setStep("greeting")} />
    </View>
  ) : (
    <View style={styles.footer}>
      <View style={styles.pager}>
        <Button small title="السابقة" variant="secondary" icon={ChevronRight} disabled={station === 0} onPress={() => setStation((n) => Math.max(0, n - 1))} />
        <Button small title="التالية" variant="secondary" icon={ChevronLeft} disabled={station >= story.length - 1} onPress={() => setStation((n) => Math.min(story.length - 1, n + 1))} />
      </View>
      <Button title="رجوع إلى التهنئة" variant="ghost" onPress={() => setStep("greeting")} />
    </View>
  );

  return (
    <Sheet title={entry.name} onClose={onClose} footer={footer} busy={busy} expanded={step !== "greeting"}>
      {step === "greeting" && (
        <View style={{ gap: space.md }}>
          <Stage ambience={ambience} p={p} height={176} u={1.7} night={night} />
          <View style={{ gap: space.xs }}>
            <Txt kind="heading" accessibilityRole="header">{texts.title}</Txt>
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
          <Txt kind="small" tone="soft">{`حكايتنا · ${station + 1} من ${story.length}`}</Txt>
          {story[station].image && (
            <Image source={{ uri: story[station].image! }} contentFit="cover" transition={reduced ? 0 : 180} accessibilityIgnoresInvertColors
              style={[styles.stationImage, { backgroundColor: c.surfaceAlt }]} accessible={false} />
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
              <Txt kind="small" tone="soft">لمن التهنئة؟</Txt>
              <View style={styles.choices}>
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
            <Txt kind="small" tone="soft">التوقيع</Txt>
            <View style={styles.choices}>
              <Chip radio title={me.trim() ? `باسمي: ${me.trim()}` : "باسمي"} active={signature.kind === "me"} disabled={!me.trim()}
                onPress={() => setSignature((s) => ({ ...s, kind: "me" }))} />
              <Chip radio title="بدون توقيع" active={signature.kind === "none"} onPress={() => setSignature((s) => ({ ...s, kind: "none" }))} />
              <Chip radio title="توقيع آخر" active={signature.kind === "custom"} onPress={() => setSignature((s) => ({ ...s, kind: "custom" }))} />
            </View>
            {signature.kind === "custom" && (
              <Field label="التوقيع" value={signature.text} maxLength={SIGNATURE_MAX} onChangeText={(text) => setSignature({ kind: "custom", text })}
                error={problems.signature} placeholder="مثلاً: عائلة الأحمد" />
            )}
          </View>
          <Txt kind="small" tone="soft">هكذا تصل التهنئة</Txt>
          {/* The preview is the card itself, scaled down: what she sees is what is sent. */}
          <View style={styles.previewBox} accessible accessibilityLabel={`معاينة التهنئة: ${copy.message.replace(/\n/g, "، ")}`}>
            <ShareCard ambience={ambience} copy={copy} scale={PREVIEW_SCALE} />
          </View>
          {!!problem && <Txt kind="small" tone="danger" accessibilityLiveRegion="assertive">{problem}</Txt>}
        </View>
      )}
      {capturing && (
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden style={styles.offscreen}>
          <ShareCard ref={shot} ambience={ambience} copy={copy} />
        </View>
      )}
    </Sheet>
  );
}

const PREVIEW_SCALE = 0.62;
const styles = StyleSheet.create({
  stage: { borderRadius: radius.lg, overflow: "hidden", borderCurve: "continuous" },
  footer: { gap: space.sm },
  pager: { flexDirection: "row-reverse", gap: space.sm, justifyContent: "space-between" },
  choices: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  stationImage: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.lg },
  dots: { flexDirection: "row-reverse", gap: 6, alignSelf: "center" },
  dot: { height: 6, borderRadius: 3 },
  previewBox: { width: SHARE.width * PREVIEW_SCALE, height: SHARE.height * PREVIEW_SCALE, alignSelf: "center", borderRadius: 14, overflow: "hidden" },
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
