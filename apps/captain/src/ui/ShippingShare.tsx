// Telling the customer about the shipment: WhatsApp straight to his number with the details (whatsappNoticeLink), and the
// notice IMAGE through the system share sheet (expo-sharing), because a WhatsApp link cannot attach an image. The image is
// read from the private bucket with a short signed URL and downloaded to a cache file first. One inline message per
// component for failures (no toast). The pickup reminder is the same WhatsApp link with the captain's editable template.
import React, { useEffect, useRef, useState } from "react";
import { Linking, Platform, View } from "react-native";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { Text, useTheme } from "./primitives";
import { FieldError, PillButton, Reveal, buzz } from "./ShippingKit";
import { sharedNoticeName } from "../domain/shipping-flow";
import { whatsappNoticeLink, type ShippingCompany } from "../domain/shipping";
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

/** Downloads the notice from the private bucket and opens the system share sheet with it (web: opens the image). */
export async function shareNoticeImage(order: Pick<Order, "order_no">, receipt: Pick<ShippingReceipt, "bucket" | "path" | "mime_type">) {
  const { client } = await import("../services/api");
  const signed = await client.storage.from(receipt.bucket).createSignedUrl(receipt.path, 120);
  if (signed.error || !signed.data?.signedUrl) throw new Error("تعذّر الوصول إلى صورة الإشعار. تحقّق من الاتصال وأعد المحاولة.");
  if (Platform.OS === "web") { await Linking.openURL(signed.data.signedUrl); return; }
  if (!(await Sharing.isAvailableAsync())) throw new Error("المشاركة غير متاحة على هذا الجهاز.");
  const target = `${FileSystem.cacheDirectory ?? ""}${sharedNoticeName(order.order_no, receipt.mime_type)}`;
  const file = await FileSystem.downloadAsync(signed.data.signedUrl, target);
  if (file.status !== 200) throw new Error("تعذّر تنزيل صورة الإشعار. أعد المحاولة.");
  await Sharing.shareAsync(file.uri, { mimeType: receipt.mime_type || "image/jpeg", dialogTitle: "مشاركة إشعار الشحن" });
}

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّرت المشاركة. أعد المحاولة.");

/** Runs one async share with a busy flag and one inline error; ignores results after unmount. */
function useShareRun() {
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

/** Compact actions for the sheet header: WhatsApp to the customer + share the notice image (when a receipt exists). */
export function ShareActions({ context, receipt, readonly, testID = "shipping-share" }: { context: ShareContext; receipt: ShippingReceipt | null; readonly?: boolean; testID?: string }) {
  const { busy, error, run } = useShareRun();
  return (
    <View testID={testID} style={{ gap: 6 }}>
      <View style={{ flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" }}>
        <PillButton testID={`${testID}-whatsapp`} label="واتساب للزبون" icon="wa" kind="outline" disabled={readonly} busy={busy === "wa"} onPress={() => void run("wa", () => openWhatsApp(noticeWhatsApp(context)))} />
        {receipt ? <PillButton testID={`${testID}-image`} label="مشاركة صورة الإشعار" icon="receipt" kind="outline" disabled={readonly} busy={busy === "img"} onPress={() => void run("img", () => shareNoticeImage(context.order, receipt))} /> : null}
      </View>
      <FieldError message={error} />
    </View>
  );
}

/** The offer right after a successful hand-over (or an updated notice): both ways to tell the customer. */
export function ShareOffer({ context, receipt, readonly, title = "شارك الإشعار مع الزبون" }: { context: ShareContext; receipt: ShippingReceipt | null; readonly?: boolean; title?: string }) {
  const { colors } = useTheme();
  const { busy, error, run } = useShareRun();
  return (
    <Reveal>
      <View testID="shipping-share-offer" style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.soft, alignSelf: "stretch" }}>
        <Text accessibilityRole="header" style={{ fontWeight: "700" }}>{title}</Text>
        <Text style={{ fontSize: 13, color: colors.muted }}>واتساب يرسل التفاصيل ورابط التتبّع، أما الصورة فتُرسل من زر المشاركة لأن روابط واتساب لا ترفق الصور.</Text>
        <PillButton testID="shipping-offer-whatsapp" label="أرسل التفاصيل عبر واتساب" icon="wa" disabled={readonly} busy={busy === "wa"} onPress={() => void run("wa", () => openWhatsApp(noticeWhatsApp(context)))} />
        <PillButton testID="shipping-offer-image" label={receipt ? "شارك صورة الإشعار" : "صورة الإشعار غير متاحة الآن"} icon="receipt" kind="outline" disabled={readonly || !receipt} busy={busy === "img"} onPress={() => { if (receipt) void run("img", () => shareNoticeImage(context.order, receipt)); }} />
        <FieldError message={error} />
      </View>
    </Reveal>
  );
}

/** «ذكّر الزبون بالاستلام»: WhatsApp with the pickup reminder template. */
export function PickupReminder({ context, template, days, readonly }: { context: ShareContext; template?: string | null; days: number; readonly?: boolean }) {
  const { busy, error, run } = useShareRun();
  return (
    <View style={{ gap: 6 }}>
      <PillButton testID="shipping-pickup-reminder" kind="outline" label="ذكّر الزبون بالاستلام" icon="wa" disabled={readonly} busy={busy === "wa"} onPress={() => void run("wa", () => openWhatsApp(reminderWhatsApp({ ...context, template, days })))} />
      <FieldError message={error} />
    </View>
  );
}
