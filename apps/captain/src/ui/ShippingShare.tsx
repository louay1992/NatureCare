// Telling the customer about the shipment: a message he chooses and may change, opened in WhatsApp to his number, and the notice IMAGE
// through the system share sheet (expo-sharing), because a WhatsApp link cannot attach an image. The image is read from the private bucket
// with a short signed URL and downloaded to a cache file first. A failure is said where it happened, with the way on.
import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, Platform, View } from "react-native";
import { Chip, Field, L, LeafButton, Note, SkeletonBlock, SkeletonRegion, leaf, useLeaf } from "@naturecare/ui";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { buzz } from "./ShippingKit";
import { ShippingWindow } from "./ShippingParts";
import { sharedNoticeName } from "../domain/shipping-flow";
import { whatsappNoticeLink, type ShippingCompany } from "../domain/shipping";
import type { ParcelMessage } from "../domain/shipping-parcel";
import type { ShippingReceipt } from "../domain/shipping-stock";
import type { Order } from "../domain/types";

type NoticeOrder = Pick<Order, "customer_name" | "customer_phone" | "order_no" | "waybill_no">;
export type ShareContext = { order: NoticeOrder; company?: Pick<ShippingCompany, "name" | "tracking_url"> | null; country?: string };

/** The wa.me link with the shipment details, or null without a usable phone. */
export const noticeWhatsApp = (c: ShareContext) =>
  whatsappNoticeLink(c.order, null, { company: c.company?.name, trackingTemplate: c.company?.tracking_url, country: c.country });
/** The wa.me link of the pickup reminder (the captain's template, default from the domain). */
export const reminderWhatsApp = (c: ShareContext & { template?: string | null; days?: number }) =>
  whatsappNoticeLink(c.order, null, { purpose: "pickup_reminder", template: c.template, days: c.days, company: c.company?.name, trackingTemplate: c.company?.tracking_url, country: c.country });

const NO_PHONE = "لا يوجد رقم هاتف صالح للزبون في هذا الطلب.";

/** Opens WhatsApp with a link; throws an Arabic message when it cannot. */
export async function openWhatsApp(link: string | null) {
  if (!link) throw new Error(NO_PHONE);
  try { await Linking.openURL(link); } catch { throw new Error("تعذّر فتح واتساب على هذا الجهاز."); }
}

type Stored = Pick<ShippingReceipt, "bucket" | "path" | "mime_type">;
/** A short-lived address of a notice in its private bucket. */
async function noticeUrl(receipt: Stored) {
  const { client } = await import("../services/api");
  const signed = await client.storage.from(receipt.bucket).createSignedUrl(receipt.path, 120);
  if (signed.error || !signed.data?.signedUrl) throw new Error("تعذّر الوصول إلى صورة الإشعار. تحقّق من الاتصال وأعد المحاولة.");
  return signed.data.signedUrl;
}
/** Downloads the notice from the private bucket and opens the system share sheet with it (web: opens the image). */
export async function shareNoticeImage(order: Pick<Order, "order_no">, receipt: Stored) {
  const url = await noticeUrl(receipt);
  if (Platform.OS === "web") { await Linking.openURL(url); return; }
  if (!(await Sharing.isAvailableAsync())) throw new Error("المشاركة غير متاحة على هذا الجهاز.");
  const target = `${FileSystem.cacheDirectory ?? ""}${sharedNoticeName(order.order_no, receipt.mime_type)}`;
  const file = await FileSystem.downloadAsync(url, target);
  if (file.status !== 200) throw new Error("تعذّر تنزيل صورة الإشعار. أعد المحاولة.");
  await Sharing.shareAsync(file.uri, { mimeType: receipt.mime_type || "image/jpeg", dialogTitle: "مشاركة إشعار الشحن" });
}

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّرت المشاركة. أعد المحاولة.");

/** Runs one async share with a busy flag and one inline error; ignores results after unmount. */
export function useShareRun() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  async function run(key: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(key); setError("");
    try { await work(); buzz("select"); } catch (e) { if (alive.current) { setError(message(e)); buzz("error"); } } finally { if (alive.current) setBusy(null); }
  }
  return { busy, error, run };
}


/** «رسالة واتساب»: he starts from a ready message, may change it, and sends it himself in WhatsApp. */
export function MessageWindow({ who, phone, messages, first, amountHidden, onShareImage, sharing, shareError, onOpened, onClose, linkOf }: {
  who: string; phone: string; messages: ParcelMessage[]; /** The one it opens on. */ first?: ParcelMessage["key"]; amountHidden?: boolean;
  onShareImage?: () => void; sharing?: boolean; shareError?: string; /** WhatsApp opened with this message. */ onOpened?: (key: ParcelMessage["key"]) => void; onClose: () => void; linkOf: (text: string) => string | null;
}) {
  const c = useLeaf(), closeRef = useRef<(() => void) | null>(null), start = messages.find((m) => m.key === first) ?? messages[0];
  const [key, setKey] = useState(start.key), [text, setText] = useState(start.text), { busy, error, run } = useShareRun();
  const pick = (m: ParcelMessage) => { buzz("select"); setKey(m.key); setText(m.text); };
  const open = () => void run("wa", async () => { await openWhatsApp(linkOf(text.trim())); onOpened?.(key); closeRef.current?.(); });
  return (
    <ShippingWindow title="رسالة واتساب" detail={who} testID="shipping-message" closeRef={closeRef} onClose={onClose} footer={
      <View style={{ gap: 4 }}>
        {!!(error || shareError) && <L accessibilityRole="alert" size={14} color={c.red} style={{ marginBottom: 6 }}>{error || shareError}</L>}
        <LeafButton size="large" icon="wa" label="افتح واتساب" busy={busy === "wa"} soft={!text.trim()} onPress={() => { if (text.trim()) open(); }} testID="shipping-message-open" />
        {!!onShareImage && <LeafButton kind="text" icon="share" label="شارك صورة الإشعار" busy={sharing} onPress={onShareImage} testID="shipping-message-image" />}
      </View>}>
      <View style={{ gap: 14 }}>
        {messages.length > 1 && <View accessibilityRole="radiogroup" accessibilityLabel="نوع الرسالة" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
          {messages.map((m) => <Chip key={m.key} role="radio" label={m.label} on={m.key === key} onPress={() => pick(m)} testID={"shipping-message-" + m.key} />)}
        </View>}
        <Field testID="shipping-message-text" label={"إلى " + phone} name="نص الرسالة" value={text} onChangeText={setText} multiline maxLength={1000} numberOfLines={Platform.OS === "web" ? 6 : undefined} />
        <L size={14} color={c.muted}>{"يفتح واتساب ومعه النص، والإرسال من هناك." + (amountHidden ? " المبالغ مخفية على هاتفك، فلم نكتب المبلغ." : "") + (onShareImage ? " صورة الإشعار تُرسل وحدها من «شاركها»." : "")}</L>
      </View>
    </ShippingWindow>
  );
}

/** The company's paper as it was photographed, and the way to give it to the customer. */
export function NoticeWindow({ who, receipt, old, onShare, sharing, shareError, onClose }: { who: string; receipt: Stored; /** It still carries the name of the customer the parcel was taken from. */ old?: boolean; onShare: () => void; sharing: boolean; shareError: string; onClose: () => void }) {
  const c = useLeaf(), [url, setUrl] = useState(""), [error, setError] = useState(""), [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    noticeUrl(receipt).then((x) => { if (live) setUrl(x); }).catch((e) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [receipt, round]);
  return (
    <ShippingWindow title="صورة إشعار الشركة" detail={who} testID="shipping-notice" onClose={onClose} footer={
      <View style={{ gap: 8 }}>
        {!!shareError && <L accessibilityRole="alert" size={14} color={c.red}>{shareError}</L>}
        <LeafButton kind="second" size="large" icon="share" label="شاركها مع الزبون" busy={sharing} onPress={onShare} testID="shipping-notice-share" />
      </View>}>
      <View style={{ gap: 12 }}>
        {error ? <Note alert tone="warn" icon="unavailable" title="لم تصل الصورة" action={<LeafButton kind="second" size="small" icon="refresh" label="أعد المحاولة" onPress={() => { setError(""); setRound((n) => n + 1); }} />}>{error}</Note>
          : url ? <Image source={{ uri: url }} accessibilityLabel="صورة إشعار الشحن" resizeMode="contain" onError={() => { setUrl(""); setError("انقطع تحميل الصورة."); }} style={[{ width: "100%", height: 380, backgroundColor: c.wash }, leaf("body")]} />
            : <SkeletonRegion label="تُجلب صورة الإشعار"><SkeletonBlock width="100%" height={380} radius={26} /></SkeletonRegion>}
        {old && <Note tone="warn" icon="tag">الاسم القديم ما زال عليها. صوّر الإشعار بعد أن تعدّله الشركة.</Note>}
      </View>
    </ShippingWindow>
  );
}
