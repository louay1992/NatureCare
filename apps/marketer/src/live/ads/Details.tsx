import React, { useEffect, useState } from "react";
import { Platform, Share, StyleSheet, View } from "react-native";
import { CopyCode, EventTimeline, PumpCounter } from "@naturecare/ui";
import { Card, Field, Row, Txt } from "../../design/kit";
import { formatAmount, formatDate, formatQty } from "../../design/format";
import { Receipt } from "../../design/Receipt";
import { space } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { rtlRow, Sheet } from "../storefront/controls";
import { AdCreativePreview } from "./Composer";
import { StatusBadge } from "./Presentation";
import { AdButton, AdOutcome } from "./Motion";
import type { AdAction } from "./api";
import { canEdit, closedStatuses, platformName, quoteValid, type AdCampaign, type AdPage, type AdQuote } from "./model";

export const money = (value: number, currency: string, hidden: boolean) => hidden ? "••••" : `${formatAmount(value)} ${currency}`;

const cancellable = new Set(["draft", "submitted", "changes_needed", "quoted", "funded"]);
const pausable = new Set(["active", "meta_review"]);
const reportLabels = ["مرات الظهور", "النقرات", "المحادثات"];
const rateFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 6 });

export function AdMetrics({ campaign, currency, hidden }: { campaign: AdCampaign; currency: string; hidden: boolean }) {
  const report = campaign.report;
  const receipt = campaign.receipt;
  const metrics = report ? [report.impressions, report.clicks, report.messages] : [];
  return <Card style={styles.group}>
    <Txt kind="heading" accessibilityRole="header">نتائج الحملة</Txt>
    {report || receipt ? <>
      <Row label={receipt ? "مصروف الإعلان الفعلي" : "مصروف الإعلان حتى آخر تقرير"} value={money(Number(receipt?.actual_media_spent ?? receipt?.spent ?? report?.spent), currency, hidden)} stacked />
      {!receipt && report?.provider_spent != null && report.provider_currency && <Row label="المصروف بعملة Meta" value={money(report.provider_spent, report.provider_currency, hidden)} stacked />}
      {report ? <Txt kind="small" tone="soft">آخر تحديث موثّق · {formatDate(report.created_at)}</Txt> : null}
      {metrics.map((value, i) => value === undefined || value === null ? null : <Row key={reportLabels[i]} label={reportLabels[i]} value={formatQty(Number(value))} />)}
      {report?.note ? <Txt kind="small" tone="soft">{report.note}</Txt> : null}
    </> : <Txt kind="small" tone="soft">ما وصلنا تقرير موثّق لهالحملة لسا.</Txt>}
    {campaign.delivered_orders !== undefined && campaign.delivered_orders !== null && <Row label="الطلبات المسلّمة المنسوبة" value={formatQty(Number(campaign.delivered_orders))} />}
    {campaign.cost_per_delivered_order !== undefined && campaign.cost_per_delivered_order !== null &&
      <Row label="تكلفة الطلب المسلّم" value={money(Number(campaign.cost_per_delivered_order), currency, hidden)} stacked />}
  </Card>;
}

function QuoteAmounts({ quote, hidden }: { quote: AdQuote; hidden: boolean }) {
  const wallet = quote.wallet_currency || "ل.س";
  const color = usePalette();
  const finance = useFinanceStyles();
  return <>
    <Row label="ميزانية الإعلان" value={money(quote.media_budget, wallet, hidden)} />
    <Row label="رسوم الخدمة" value={money(quote.fee, wallet, hidden)} />
    <Row label="الضرائب" value={money(quote.tax, wallet, hidden)} />
    <View style={finance.total}>
      <Txt kind="small" tone="brand">إجمالي الحجز</Txt>
      <PumpCounter value={Number(quote.total)} size={26} hidden={hidden} currency={wallet} color={color.brand}
        testID="ads-quote-total" />
    </View>
    {!!quote.fx_rate && (quote.requires_provider_spent || Number(quote.fx_rate) !== 1) && <Row label={`سعر التحويل لكل ${quote.currency}`} value={hidden ? "••••" : `${rateFormat.format(quote.fx_rate)} ${wallet}`} stacked />}
  </>;
}

export function AdsDetails({ campaign, page, currency, available, hidden, enabled, busy, operation, error, onEdit, onSubmit, onAccept, onCancel, onPause, onDuplicate, onArchive, onSupport }: {
  campaign: AdCampaign; page?: AdPage; currency: string; available?: number; hidden: boolean; enabled: boolean; busy: boolean; operation?: AdAction; error: string;
  onEdit: () => void; onSubmit: () => Promise<boolean>; onAccept: (quoteId: string) => Promise<boolean>; onCancel: () => Promise<boolean>;
  onPause: () => Promise<boolean>; onDuplicate: () => Promise<boolean>; onArchive: () => Promise<boolean>; onSupport: (message: string) => Promise<boolean>;
}) {
  const [dialog, setDialog] = useState<"quote" | "cancel" | "pause" | "support">();
  const [notice, setNotice] = useState("");
  const [text, setText] = useState("");
  const [now, setNow] = useState(Date.now);
  const quote = campaign.quote;
  const color = usePalette();
  const finance = useFinanceStyles();
  const receipt = campaign.receipt;
  const notes = campaign.events?.filter((event) => !!event.note) ?? [];
  const review = campaign.status === "quoted" && quote;
  const expiresAt = quote?.expires_at;
  useEffect(() => {
    if (!expiresAt) return;
    const remaining = Date.parse(expiresAt) - Date.now();
    if (remaining <= 0 || !Number.isFinite(remaining)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(remaining + 25, 2_000_000_000));
    return () => clearTimeout(timer);
  }, [expiresAt]);
  const expired = quote ? !quoteValid(quote, now) : false;
  const overspend = quote && available !== undefined && quote.total > available;
  const ready = enabled && !!page && page.status === "verified";
  const clipboard = Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  const authorize = !!review && ready && !expired && !overspend;
  function shareReceipt() {
    if (!receipt) return;
    const text = [
      "إيصال تسوية الإعلان · NatureCare",
      campaign.title,
      "مرجع الحملة " + campaign.id,
      "إجمالي المصروف " + money(receipt.total, currency, hidden),
      "المبلغ المحرّر " + money(receipt.released, currency, hidden),
      formatDate(receipt.settled_at),
    ].join("\n");
    if (Platform.OS === "web") {
      const file = new Blob([text], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `NatureCare-Ads-${campaign.id.slice(0, 8)}.txt`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    void Share.share({ message: text, title: "إيصال تسوية الإعلان" }).catch(() => setNotice("تعذّرت مشاركة الإيصال على هذا الجهاز."));
  }
  async function confirm() {
    const clear = dialog === "quote" && quote && quoteValid(quote) ? await onAccept(quote.id)
      : dialog === "pause" ? await onPause()
        : dialog === "cancel" ? await onCancel()
          : dialog === "support" && text.trim().length > 0 ? await onSupport(text.trim()) : false;
    if (clear) { setDialog(undefined); setText(""); }
  }
  const heading = dialog === "quote" ? "راجعي حجز الميزانية" : dialog === "pause" ? "طلب إيقاف الحملة" : dialog === "cancel" ? "إلغاء طلب الإعلان" : "إبلاغ عن مشكلة";
  const confirmTitle = dialog === "quote" ? "أكّدي حجز المبلغ" : dialog === "pause" ? "أرسلي طلب الإيقاف" : dialog === "cancel" ? "أكّدي الإلغاء" : "أرسلي الطلب";
  const activeDialog = dialog === "quote" ? "accept_quote" : dialog ?? undefined;
  const dialogMark = dialog === "quote" ? "fund" : dialog === "pause" ? "pause" : dialog === "cancel" ? "cancel" : "help";
  const funded = campaign.status === "funded" || campaign.status === "meta_review";

  return <View style={styles.group} testID="ads-details">
    <Card style={styles.group}>
      <View style={styles.row}><Txt kind="heading" accessibilityRole="header" style={styles.flex}>{campaign.title}</Txt><StatusBadge campaign={campaign} animate /></View>
      <Row label="الصفحة" value={page ? `${page.label} · ${platformName[page.platform]}` : "الصفحة المسجّلة للحملة"} stacked />
      <Row label="المنطقة" value={campaign.region} />
      <Row label="وجهة الاستفسارات" value={campaign.destination} stacked />
      <Row label="المدة المطلوبة" value={`${campaign.duration_days} يوم`} />
      <Row label="مرجع الطلب" value={campaign.id} stacked ltr />
    </Card>
    {notice && <AdOutcome meaning="attention" label={notice} />}
    {funded && <AdOutcome meaning="done" label="حُجزت ميزانية الحملة"
      detail={campaign.status === "meta_review" ? "الحملة بانتظار نتيجة مراجعة Meta." : "ظهور الإعلان بيبدأ بعد التأكيد من Meta."} />}
    {campaign.status === "pause_requested" && <AdOutcome meaning="info" label="تلقّت الإدارة طلب الإيقاف"
      detail="يظهر التأكيد بعد التحقق من حالة الحملة ومصروفها." />}
    {campaign.status === "rejected" && <AdOutcome meaning="problem" label="لم تتم الموافقة على الحملة"
      detail="راجعي سبب القرار في سجل الحملة أو تواصلي مع الدعم." />}
    {campaign.status === "cancelled" && <AdOutcome meaning="info" label="أُلغي طلب الحملة" />}

    {quote && <View testID="ads-quote"><Card style={styles.group}>
      <Txt kind="heading" accessibilityRole="header">{review ? "عرض التكلفة" : "تفاصيل عرض التكلفة"}</Txt>
      <QuoteAmounts quote={quote} hidden={hidden} />
      <Row label="صالح حتى" value={formatDate(quote.expires_at)} />
      {quote.note && <Txt kind="small" tone="soft">{quote.note}</Txt>}
      {review && (expired ? <AdOutcome meaning="attention" label="انتهت صلاحية العرض. أرسلي طلب مراجعة من الدعم." />
        : overspend ? <AdOutcome meaning="attention" label="الرصيد المتاح لا يكفي لهذا العرض." />
        : !ready ? <AdOutcome meaning="attention" label="تحققي من صلاحية الصفحة وتوفر التمويل قبل تأكيد العرض." />
        : <AdButton title="راجعي العرض ووافقي" testID="ads-accept-quote" mark="fund" disabled={!authorize || busy} onPress={() => setDialog("quote")} />)}
    </Card></View>}
    {campaign.tracking_code && <Card>
      <Txt kind="heading" accessibilityRole="header">رمز إسناد الطلبات</Txt>
      <CopyCode label="رمز الحملة" testID="ads-tracking-code" code={campaign.tracking_code}
        hint="أضيفي الرمز إلى ملاحظة الطلب القابل للإسناد." mode={clipboard ? "copy" : "share"} onCopy={async (code) => {
          if (clipboard) await clipboard.writeText(code);
          else await Share.share({ message: code });
          return true;
        }} />
    </Card>}
    {receipt && <View testID="ads-receipt" style={styles.group}>
      <Receipt title="إيصال التسوية" number={campaign.id.slice(0, 8).toUpperCase()} rows={[
        { label: "تم حجزه", value: money(receipt.reserved, currency, hidden) },
        { label: "مصروف الإعلان المحمّل عليكِ", value: money(receipt.spent, currency, hidden), stacked: true },
        ...(receipt.provider_spent != null && receipt.provider_currency ? [{ label: "مصروف Meta بعملتها",
          value: money(receipt.provider_spent, receipt.provider_currency, hidden), stacked: true }] : []),
        { label: "رسوم الخدمة", value: money(receipt.fee, currency, hidden) },
        { label: "الضرائب", value: money(receipt.tax, currency, hidden) },
        ...(Number(receipt.company_covered_amount) > 0 ? [{ label: "فرق تغطّيه NatureCare",
          value: money(Number(receipt.company_covered_amount), currency, hidden), stacked: true }] : []),
      ]}>
        <View style={finance.total}>
          <Txt kind="small" tone="brand">خُصم فعلياً من رصيدكِ</Txt>
          <PumpCounter value={Number(receipt.total)} hidden={hidden} color={color.brand} size={26} currency={currency}
            testID="ads-receipt-total" />
        </View>
        <Row label="عاد إلى الرصيد المتاح" value={money(receipt.released, currency, hidden)} stacked />
        <Row label="تاريخ التسوية" value={formatDate(receipt.settled_at)} stacked />
        {receipt.note && <Txt kind="small" tone="soft">{receipt.note}</Txt>}
      </Receipt>
      <AdButton title={Platform.OS === "web" ? "نزّلي الإيصال" : "شاركي الإيصال"} mark="receipt" variant="secondary" onPress={shareReceipt} />
    </View>}
    <AdCreativePreview type={campaign.creative_type} reference={campaign.creative_url} page={page} title={campaign.headline || campaign.title} body={campaign.body} />
    <AdMetrics campaign={campaign} currency={currency} hidden={hidden} />
    {!!notes.length && <Card style={styles.group}>
      <Txt kind="heading" accessibilityRole="header">سجل الحملة</Txt>
      <EventTimeline items={notes.map((event, index) => ({ key: `${event.created_at}-${index}`, title: event.note ?? "", meta: formatDate(event.created_at) }))} />
    </Card>}
    <View style={styles.group}>
      {ready && canEdit(campaign) && <AdButton title="عدّلي المسودة" mark="save" variant="secondary" disabled={busy} onPress={onEdit} />}
      {ready && campaign.status === "draft" && <AdButton title="أرسلي للمراجعة" testID="ads-submit" mark="send" loading={operation === "submit"} disabled={busy && operation !== "submit"} onPress={() => void onSubmit()} />}
      {pausable.has(campaign.status) && <AdButton title="اطلبي إيقاف الحملة" mark="pause" variant="secondary" disabled={busy} onPress={() => setDialog("pause")} testID="ads-pause" />}
      {cancellable.has(campaign.status) && <AdButton title="ألغِي الطلب" mark="cancel" variant="ghost" small disabled={busy} onPress={() => setDialog("cancel")} />}
      {ready && campaign.status !== "draft" && <AdButton title="أنشئي نسخة كمسودة" variant="ghost" mark="save" small loading={operation === "duplicate"} disabled={busy && operation !== "duplicate"} onPress={() => void onDuplicate()} />}
      {closedStatuses.has(campaign.status) && <AdButton title={campaign.archived_at ? "أعيدي الحملة إلى القائمة" : "أرشفي الحملة"} testID="ads-archive"
        mark={campaign.archived_at ? "back" : "save"} variant="ghost" small loading={operation === "archive" || operation === "restore_archive"} disabled={busy && operation !== "archive" && operation !== "restore_archive"} onPress={() => void onArchive()} />}
      {campaign.submitted_at && <AdButton title="أبلغي عن مشكلة" mark="help" variant="ghost" disabled={busy} onPress={() => setDialog("support")} testID="ads-support" />}
    </View>
    {dialog && <Sheet title={heading} onClose={() => setDialog(undefined)} busy={busy} footer={
      <AdButton title={confirmTitle} mark={dialogMark} testID={dialog === "quote" ? "ads-accept-review" : "ads-dialog-approve"} loading={busy && operation === activeDialog}
        disabled={busy && operation !== activeDialog || dialog === "quote" && !authorize || dialog === "support" && text.trim().length < 3} variant={dialog === "cancel" ? "danger" : "primary"} onPress={() => void confirm()} />
    }>
      {dialog === "quote" && quote && <>
        <Txt>سيظهر الإعلان باسم «{page?.label}».</Txt>
        <Row label="وجهة الاستفسارات" value={campaign.destination} stacked />
        <QuoteAmounts quote={quote} hidden={false} />
        <Txt kind="small" tone="soft">يتحول الحجز إلى خصم وتسوية موثّقة عند الإقفال.</Txt>
      </>}
      {dialog === "pause" && <Txt>تتابع الإدارة طلبكِ مع Meta ويُسوّى المصروف الفعلي بعد تأكيد الإيقاف.</Txt>}
      {dialog === "cancel" && <Txt>سيتم إلغاء «{campaign.title}». إذا كان هناك حجز يُحرّر حسب حالة التشغيل والمصروف الموثّق.</Txt>}
      {dialog === "support" && <Field label="صفي المشكلة" value={text} onChangeText={setText} multiline maxLength={1000} testID="ads-support-message" />}
      {!!error && <AdOutcome meaning="problem" label={error} />}
    </Sheet>}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: space.md },
  row: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  flex: { flex: 1, minWidth: 105 },
});


const useFinanceStyles = themedStyles((color, corners) => StyleSheet.create({
  total: { gap: space.xs, padding: space.sm, borderRadius: corners.sm, backgroundColor: color.brandSoft, alignItems: "flex-end" },
}));
