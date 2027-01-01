// The photo of a receipt, a notice or a bill, for the administration: the camera, or a picture already on the phone (a Sham Cash
// screenshot). It is uploaded at once to private storage, so sending stays quick and a retry reuses the same upload.
import React, { useEffect, useRef } from "react";
import { AccessibilityInfo, Image, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { randomUUID } from "expo-crypto";
import { L, LeafButton, Note, Waiting, leaf, useLeaf } from "@naturecare/ui";
import { proofFileName, proofHint, proofNeed, proofSubject, requestRefusal, type PaymentProof, type RequestDraft } from "../domain/payment-requests";
import type { api as captainApi } from "../services/api";
import { usePackHaptic } from "./usePackHaptic";
import { ShippingCamera, type CapturedPhoto } from "./ShippingCamera";
import { native } from "./ShippingKit";

export type Photo = { phase: "idle" | "camera" | "uploading" | "done" | "failed"; local?: CapturedPhoto; proof?: PaymentProof; request?: string; message?: string };
export function ProofField({ api, draft, photo, setPhoto, readonly }: { api: Pick<typeof captainApi, "uploadPaymentProof">; draft: RequestDraft; photo: Photo; setPhoto: (p: Photo) => void; readonly: boolean }) {
  const c = useLeaf(), haptic = usePackHaptic(), alive = useRef(true), subject = proofSubject(draft.kind, draft.method), required = proofNeed(draft.kind, draft.method) === "required";
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function upload(local: CapturedPhoto, request = randomUUID()) {
    setPhoto({ phase: "uploading", local, request });
    try {
      const proof = await api.uploadPaymentProof({ uri: local.uri, file: local.file, name: local.name, mimeType: local.mimeType, size: local.size }, request);
      if (!alive.current) return;
      haptic("success");
      AccessibilityInfo.announceForAccessibility?.("أُرفقت صورة " + subject);
      setPhoto({ phase: "done", local, proof, request });
    } catch (e) {
      if (!alive.current) return;
      haptic("error");
      setPhoto({ phase: "failed", local, request, message: requestRefusal(e) });
    }
  }
  async function pick() {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ["image/jpeg", "image/png"], multiple: false, copyToCacheDirectory: true });
      if (result.canceled) return;
      const a = result.assets[0], mime = a.mimeType === "image/png" ? "image/png" : "image/jpeg";
      void upload({ uri: a.uri, file: a.file, name: proofFileName(draft.kind, draft.method, mime), mimeType: mime, size: a.size ?? 0 });
    } catch (e) { setPhoto({ phase: "failed", message: requestRefusal(e) }); }
  }
  if (photo.phase === "camera") {
    return <ShippingCamera orderNo={0} kind="handoff" subject={subject} hint={proofHint(draft.kind, draft.method)} fileName={(mime) => proofFileName(draft.kind, draft.method, mime)}
      onPhoto={(p) => void upload(p)} onCancel={() => setPhoto({ phase: "idle" })} testID="payment-camera" />;
  }
  const again = () => setPhoto({ phase: "idle" }), busy = photo.phase === "uploading";
  if (photo.phase === "failed") {
    return (
      <Note testID="payment-proof-failed" icon="unavailable" tone="bad" title="لم تُرفع الصورة" alert action={
        <View style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
          {!!photo.local && <LeafButton testID="payment-proof-retry" size="small" kind="dangerQuiet" icon="refresh" label="ارفعها من جديد" disabled={readonly} onPress={() => { if (photo.local) void upload(photo.local, photo.request); }} />}
          <LeafButton testID="payment-proof-replace" size="small" kind="text" label="صورة أخرى" disabled={readonly} onPress={again} />
        </View>}>{`${photo.message ?? ""} بقي كل ما كتبته هنا.`.trim()}</Note>
    );
  }
  if (photo.local && photo.phase !== "idle") {
    return (
      <View testID={"payment-proof-" + photo.phase} accessibilityLiveRegion="polite" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14 }}>
        <View style={[{ width: 68, height: 68, overflow: "hidden", backgroundColor: c.wash }, leaf("tile")]}>
          <Image source={{ uri: photo.local.uri }} accessibilityLabel={"صورة " + subject} resizeMode="cover" style={{ flex: 1, opacity: busy ? 0.4 : 1 }} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {busy ? <><View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}><L weight={700}>تُرفع الصورة</L><Waiting color={c.primary} /></View><L size={13} color={c.muted}>لا تُغلق الشاشة حتى تنتهي</L></>
            : <><L weight={700}>الصورة مرفقة</L><L size={13} color={c.muted}>تراها الإدارة وحدها مع الطلب</L></>}
        </View>
        {!busy && <LeafButton testID="payment-proof-replace" kind="text" size="small" label="غيّرها" name="غيّر الصورة" disabled={readonly} onPress={again} />}
      </View>
    );
  }
  return (
    <View testID="payment-proof-idle" style={{ gap: 6 }}>
      <View style={{ flexDirection: "row-reverse", gap: 8 }}>
        {native && <LeafButton testID="payment-proof-camera" size="medium" kind="second" icon="camera" label="صوّرها الآن" disabled={readonly} onPress={() => setPhoto({ phase: "camera" })} style={{ flex: 1 }} />}
        <LeafButton testID="payment-proof-pick" size="medium" kind="second" icon={native ? undefined : "camera"} label={native ? "من الصور" : "اختر الصورة"} disabled={readonly} onPress={() => void pick()} style={{ flex: 1 }} />
      </View>
      {required && <L size={13} color={c.muted}>{draft.method === "shamcash" ? "يظهر فيها المبلغ ورقم العملية" : "يظهر فيها المبلغ ورقم الحوالة"}</L>}
    </View>
  );
}
