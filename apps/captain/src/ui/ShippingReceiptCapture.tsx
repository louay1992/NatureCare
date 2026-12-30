// The company's paper: photographed inside the app, looked at once, and sent (kind "handoff" at the hand-over, "updated" after the parcel
// was given to another customer). The photo stands beside what became of it: on its way, on the phone only, or on the server.
// A photo that did not arrive is sent again with the SAME request id, so it is never stored twice; after 45s without an answer the wait
// ends and the photo stays. The upload is injectable (`upload`) so the flow is testable.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AccessibilityInfo, Image, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { L, LeafButton, LeafIcon, SkeletonBlock, Squeeze, leaf, useLeaf } from "@naturecare/ui";
import { ShippingCamera, type CapturedPhoto } from "./ShippingCamera";
import { buzz } from "./ShippingKit";
import { uploadFailureMessage, uploadNotice, uploadTiming } from "../domain/shipping-flow";
import type { ShippingReceipt, ShippingReceiptKind } from "../domain/shipping-stock";

/** A confirmed notice photo with the local copy used for the thumbnail. */
export type ConfirmedReceipt = { receipt: ShippingReceipt; uri: string };
type Upload = (order: string, file: { uri: string; file?: File; name: string; mimeType: string; size: number }, kind: ShippingReceiptKind, request?: string) => Promise<ShippingReceipt>;
type Phase = "idle" | "uploading" | "failed";
const row = { flexDirection: "row-reverse", alignItems: "center" } as const;

export function ShippingReceiptCapture({ order, kind, value, onChange, onBusy, readonly = false, error = "", upload, title, hint, question, openRef, testID = "shipping-receipt" }: {
  order: { id: string; order_no: number };
  kind: ShippingReceiptKind;
  /** The confirmed receipt (kept by the parent, so leaving and coming back to the step keeps it). */
  value: ConfirmedReceipt | null;
  onChange: (next: ConfirmedReceipt | null) => void;
  /** True while a photo is uploading: the parent locks back/close. */
  onBusy?: (busy: boolean) => void;
  readonly?: boolean;
  /** A message from the parent (e.g. «صوّر إشعار الشركة أولاً»), shown once under the tile. */
  error?: string;
  upload?: Upload;
  title?: string;
  hint?: string;
  /** What he checks on the photo before it is sent. */ question?: string;
  /** Opens the camera, for a button of the page. */ openRef?: React.MutableRefObject<(() => void) | null>;
  testID?: string;
}) {
  const c = useLeaf();
  const [camera, setCamera] = useState(false), [phase, setPhase] = useState<Phase>("idle"), [photo, setPhoto] = useState<CapturedPhoto | null>(null);
  const [message, setMessage] = useState(""), [elapsed, setElapsed] = useState(0);
  const request = useRef(""), alive = useRef(true), flight = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { onBusy?.(phase === "uploading"); }, [phase, onBusy]);
  useEffect(() => () => onBusy?.(false), [onBusy]);

  useLayoutEffect(() => { if (!openRef) return; openRef.current = readonly || phase === "uploading" ? null : () => setCamera(true); return () => { openRef.current = null; }; }, [openRef, readonly, phase]);

  // The waiting clock: ticks every second only while uploading (a slow hint and the give-up read it).
  useEffect(() => {
    if (phase !== "uploading") return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - t0), 1000);
    return () => clearInterval(id);
  }, [phase]);

  async function send(taken: CapturedPhoto) {
    if (flight.current || readonly) return;
    flight.current = true;
    setMessage(""); setElapsed(0); setPhase("uploading");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const run = upload ?? (async (...a: Parameters<Upload>) => (await import("../services/api")).api.uploadShippingReceipt(...a));
      const receipt = await Promise.race([
        run(order.id, { uri: taken.uri, file: taken.file, name: taken.name, mimeType: taken.mimeType, size: taken.size }, kind, request.current),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("STALLED")), uploadTiming.giveUp); }),
      ]);
      if (!alive.current) return;
      buzz("success");
      AccessibilityInfo.announceForAccessibility?.("وصلت الصورة إلى الخادم");
      setPhase("idle");
      onChange({ receipt, uri: taken.uri });
    } catch (e) {
      if (!alive.current) return;
      setMessage(uploadFailureMessage(e)); setPhase("failed");
      buzz("error");
      AccessibilityInfo.announceForAccessibility?.(uploadFailureMessage(e));
    } finally {
      if (timer) clearTimeout(timer);
      flight.current = false;
    }
  }
  const use = (taken: CapturedPhoto) => { setCamera(false); setPhoto(taken); request.current = randomUUID(); onChange(null); void send(taken); };
  const lens = camera ? <ShippingCamera orderNo={order.order_no} kind={kind} question={question ?? "هل رقم البوليصة واسم الزبون واضحان؟"} hint={hint} onPhoto={use} onCancel={() => setCamera(false)} testID={`${testID}-camera`} /> : null;

  const uri = phase !== "idle" ? photo?.uri : value?.uri;
  if (uri) {
    const busy = phase === "uploading", failed = phase === "failed", notice = uploadNotice(elapsed);
    const [head, line] = busy ? ["تُرفع الصورة", notice === "slow" ? "الاتصال بطيء، ما زلنا نرفع الصورة. لا تغلق الصفحة." : "تستطيع كتابة البوليصة الآن."]
      : failed ? ["الصورة على هاتفك فقط", message || "محفوظة هنا، ولن تتكرر إن أعدت رفعها."] : ["وصلت الصورة إلى الخادم", "تراها المسوّقة أيضاً."];
    return (
      <View testID={`${testID}-${busy ? "uploading" : failed ? "failed" : "done"}`} style={[row, { gap: 14, alignItems: "flex-start" }]}>
        <View style={[{ width: 96, height: 112, overflow: "hidden", backgroundColor: c.tint }, leaf("key")]}>
          <Image source={{ uri }} accessibilityLabel="صورة إشعار الشحن" resizeMode="cover" style={{ flex: 1, opacity: busy ? 0.4 : 1 }} />
          {busy && <View pointerEvents="none" style={{ position: "absolute", left: 10, right: 10, bottom: 12 }}><SkeletonBlock width="100%" height={8} radius={4} /></View>}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View accessible accessibilityRole={busy ? "progressbar" : failed ? "alert" : undefined} accessibilityLiveRegion="polite" accessibilityState={{ busy }} accessibilityLabel={head + "، " + line}>
            <L weight={700} color={failed ? c.warn : busy ? c.text : c.green}>{head}</L>
            <L size={14} color={c.muted}>{line}</L>
          </View>
          {!busy && <View style={[row, { flexWrap: "wrap", gap: 8, marginTop: 8 }]}>
            {failed && <LeafButton size="small" icon="refresh" label="ارفع الصورة نفسها" name="أعد المحاولة، ارفع الصورة نفسها" onPress={() => { if (photo) void send(photo); }} disabled={readonly} testID="shipping-receipt-send" />}
            <LeafButton kind="text" size="small" label="أعد التصوير" onPress={() => setCamera(true)} disabled={readonly} testID="shipping-receipt-retake" />
          </View>}
        </View>
        {lens}
      </View>
    );
  }
  return (
    <View testID={`${testID}-idle`}>
      <Squeeze testID="shipping-receipt-open" accessibilityRole="button" accessibilityLabel={title ?? "صوّر إشعار الشركة"} accessibilityHint="تفتح الكاميرا" accessibilityState={{ disabled: readonly }} disabled={readonly} onPress={() => setCamera(true)}
        style={{ opacity: readonly ? 0.6 : 1 }} face={[row, { gap: 14, minHeight: 92, paddingVertical: 14, paddingHorizontal: 18, backgroundColor: c.tint }, leaf("hold")]}>
        <LeafIcon name="camera" size={30} color={c.primary} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <L weight={700}>{title ?? "صوّر إشعار الشركة"}</L>
          <L size={14} color={c.muted}>{hint ?? "الوصل الذي أعطاك إياه الموظف. الصورة إلزامية"}</L>
        </View>
      </Squeeze>
      {!!error && <L accessibilityRole="alert" size={14} color={c.red} style={{ marginTop: 6 }}>{error}</L>}
      {lens}
    </View>
  );
}
