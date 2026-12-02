// Photograph, preview and upload the shipping notice (kind "handoff" at the hand-over, "updated" after a reassign).
// States: idle -> camera -> preview -> uploading -> confirmed (value) | failed (retry with the SAME request id).
// Waiting is the NatureCare emblem (fetch variant), a slow-connection hint after 8s and a give-up after 45s that keeps the
// photo and the request id, so «أعد المحاولة» never duplicates the receipt. Motion: transform/opacity native; reduced
// motion shows each state at once. The upload is injectable (`upload`) so the flow is testable.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Image, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Card, Text, useTheme } from "./primitives";
import { ShippingCamera, type CapturedPhoto } from "./ShippingCamera";
import { FieldError, PillButton, Reveal, buzz, useStill } from "./ShippingKit";
import { NatureLogoLoader, ShippingGlyph, useShake } from "./ShippingMotion";
import { uploadFailureMessage, uploadNotice, uploadTiming } from "../domain/shipping-flow";
import type { ShippingReceipt, ShippingReceiptKind } from "../domain/shipping-stock";

/** A confirmed notice photo with the local copy used for the thumbnail. */
export type ConfirmedReceipt = { receipt: ShippingReceipt; uri: string };
type Upload = (order: string, file: { uri: string; file?: File; name: string; mimeType: string; size: number }, kind: ShippingReceiptKind, request?: string) => Promise<ShippingReceipt>;
type Phase = "idle" | "camera" | "preview" | "uploading" | "failed";

export function ShippingReceiptCapture({ order, kind, value, onChange, onBusy, readonly = false, error = "", upload, title, hint, testID = "shipping-receipt" }: {
  order: { id: string; order_no: number };
  kind: ShippingReceiptKind;
  /** The confirmed receipt (kept by the parent, so leaving and coming back to the step keeps it). */
  value: ConfirmedReceipt | null;
  onChange: (next: ConfirmedReceipt | null) => void;
  /** True while a photo is uploading: the parent locks back/close. */
  onBusy?: (busy: boolean) => void;
  readonly?: boolean;
  /** A message from the parent (e.g. «صوّر الإشعار أولاً»), shown once under the card. */
  error?: string;
  upload?: Upload;
  title?: string;
  hint?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const still = useStill();
  const [phase, setPhase] = useState<Phase>("idle");
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null);
  const [message, setMessage] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const request = useRef("");
  const alive = useRef(true);
  const flight = useRef(false);
  const shake = useShake();
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => { onBusy?.(phase === "uploading"); }, [phase, onBusy]);
  useEffect(() => () => onBusy?.(false), [onBusy]);

  // The waiting clock: ticks every second only while uploading (a slow hint and the give-up read it).
  useEffect(() => {
    if (phase !== "uploading") return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - t0), 1000);
    return () => clearInterval(id);
  }, [phase]);
  const notice = uploadNotice(elapsed);

  const take = (p: CapturedPhoto) => { setPhoto(p); request.current = randomUUID(); setMessage(""); setPhase("preview"); };

  async function send() {
    if (!photo || flight.current || readonly) return;
    flight.current = true;
    setMessage(""); setElapsed(0); setPhase("uploading");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const run = upload ?? (async (...a: Parameters<Upload>) => (await import("../services/api")).api.uploadShippingReceipt(...a));
      const receipt = await Promise.race([
        run(order.id, { uri: photo.uri, file: photo.file, name: photo.name, mimeType: photo.mimeType, size: photo.size }, kind, request.current),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("STALLED")), uploadTiming.giveUp); }),
      ]);
      if (!alive.current) return;
      setFinishing(true);
      buzz("success");
      AccessibilityInfo.announceForAccessibility?.("تم رفع إشعار الشحن");
      setTimeout(() => {
        if (!alive.current) return;
        setFinishing(false); setPhase("idle");
        onChange({ receipt, uri: photo.uri });
      }, still ? 0 : uploadTiming.doneShow);
    } catch (e) {
      if (!alive.current) return;
      setMessage(uploadFailureMessage(e)); setPhase("failed");
      shake.run(); buzz("error");
      AccessibilityInfo.announceForAccessibility?.(uploadFailureMessage(e));
    } finally {
      if (timer) clearTimeout(timer);
      flight.current = false;
    }
  }

  const retake = () => { setPhoto(null); setMessage(""); onChange(null); setPhase("camera"); };
  const frame = { borderRadius: 18, borderWidth: 1, borderColor: colors.border, overflow: "hidden" as const };

  if (phase === "camera") {
    return <ShippingCamera orderNo={order.order_no} kind={kind} onPhoto={take} onCancel={() => setPhase(photo ? "preview" : "idle")} testID={`${testID}-camera`} />;
  }

  if (phase === "preview" || phase === "uploading" || phase === "failed") {
    const busy = phase === "uploading";
    return (
      <Animated.View testID={`${testID}-${phase}`} style={{ gap: 10, transform: [{ translateX: shake.x }] }}>
        <View style={[frame, { height: 240, backgroundColor: colors.soft }]}>
          {photo ? <Image source={{ uri: photo.uri }} accessibilityLabel="الصورة الملتقطة لإشعار الشحن" resizeMode="contain" style={{ flex: 1, opacity: busy ? 0.35 : 1 }} /> : null}
          {busy ? (
            <View accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite" accessibilityState={{ busy: true }}
              accessibilityLabel={notice === "slow" ? "الاتصال بطيء، ما زلنا نرفع الصورة" : "جارٍ رفع إشعار الشحن"}
              style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center", gap: 8 }}>
              <NatureLogoLoader variant={finishing ? "done" : "fetch"} size={64} label="جارٍ رفع إشعار الشحن" />
              <Text style={{ fontWeight: "700", textAlign: "center" }}>{finishing ? "تم رفع الصورة" : "جارٍ رفع إشعار الشحن…"}</Text>
              {notice === "slow" && !finishing ? <Reveal kind="fade"><Text style={{ fontSize: 13, color: colors.muted, textAlign: "center", paddingHorizontal: 12 }}>الاتصال بطيء، ما زلنا نرفع الصورة. لا تغلق النافذة.</Text></Reveal> : null}
            </View>
          ) : null}
        </View>
        {phase === "failed" ? <FieldError message={message} /> : null}
        {!busy ? (
          <View style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
            <PillButton testID="shipping-receipt-send" label={phase === "failed" ? "أعد المحاولة" : "استخدم هذه الصورة"} icon={phase === "failed" ? "refresh" : "checkc"} onPress={() => void send()} disabled={readonly} grow />
            <PillButton testID="shipping-receipt-retake" label="إعادة التصوير" icon="camera" kind="outline" onPress={retake} disabled={readonly} />
          </View>
        ) : null}
      </Animated.View>
    );
  }

  if (value) {
    return (
      <Reveal>
        <Card testID={`${testID}-done`} style={{ gap: 10 }}>
          <View accessible accessibilityLiveRegion="polite" accessibilityLabel="تم رفع إشعار الشحن" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12 }}>
            <View style={[frame, { width: 72, height: 72, backgroundColor: colors.soft }]}>
              <Image source={{ uri: value.uri }} accessibilityLabel="صورة إشعار الشحن" resizeMode="cover" style={{ flex: 1 }} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 6 }}>
                <ShippingGlyph name="check" size={22} color={colors.green} />
                <Text style={{ fontWeight: "700", color: colors.green }}>تم رفع إشعار الشحن</Text>
              </View>
              <Text style={{ fontSize: 13, color: colors.muted }}>الصورة محفوظة ويراها المسوّق.</Text>
            </View>
          </View>
          <PillButton label="إعادة التصوير" icon="camera" kind="outline" onPress={retake} disabled={readonly} />
        </Card>
      </Reveal>
    );
  }

  return (
    <View testID={`${testID}-idle`} style={{ gap: 8 }}>
      <View style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: error ? colors.red : colors.border, borderStyle: "dashed", backgroundColor: colors.soft }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>
          <ShippingGlyph name="parcel" size={32} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "700" }}>{title ?? "صوّر إشعار الشحن"}</Text>
            <Text style={{ fontSize: 13, color: colors.muted }}>{hint ?? "التقط صورة واضحة للإشعار الذي سلّمته لك الشركة. هذه الخطوة إلزامية."}</Text>
          </View>
        </View>
        <PillButton testID="shipping-receipt-open" label="افتح الكاميرا" icon="camera" kind="outline" onPress={() => setPhase("camera")} disabled={readonly} />
      </View>
      <FieldError message={error} />
    </View>
  );
}
