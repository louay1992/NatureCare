import React, { useState } from "react";
import { Keyboard, Linking, StyleSheet, View } from "react-native";
import { Link2 } from "lucide-react-native";
import { Segmented, StatePanel } from "@naturecare/ui";
import { Card, Field, Row, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { SectionTitle } from "../invest/parts";
import { rtlRow, Sheet } from "../storefront/controls";
import { metaLink, platformName, type AdPage, type AdPlatform } from "./model";
import { StatusBadge } from "./Presentation";
import { AdButton, AdOutcome } from "./Motion";
import type { AdAction } from "./api";

const platforms = [
  { key: "facebook", label: platformName.facebook, testID: "ads-platform-facebook" },
  { key: "instagram", label: platformName.instagram, testID: "ads-platform-instagram" },
] satisfies { key: AdPlatform; label: string; testID: string }[];

export function AdsPages({ pages, enabled, busy, operation, error, onRequest, onConfirm, onDisconnect }: {
  pages: AdPage[]; enabled: boolean; busy: boolean; operation?: AdAction; error?: string;
  onRequest: (payload: { platform: AdPlatform; url: string; label: string }) => Promise<boolean>;
  onConfirm: (id: string) => Promise<boolean>; onDisconnect: (id: string) => Promise<boolean>;
}) {
  const [form, setForm] = useState(false);
  const [platform, setPlatform] = useState<AdPlatform>("facebook");
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [checked, setChecked] = useState(false);
  const [notice, setNotice] = useState("");
  const [closing, setClosing] = useState<AdPage>();
  const [disconnectAttempted, setDisconnectAttempted] = useState(false);
  const color = usePalette();
  const normalized = metaLink(url, platform);
  const pageError = checked && !normalized ? `أضيفي رابطاً صالحاً على ${platformName[platform]}.` : undefined;
  const labelError = checked && label.trim().length < 2 ? "أضيفي اسم الصفحة الظاهر للعملاء." : undefined;
  async function submit() {
    Keyboard.dismiss();
    setChecked(true);
    if (!normalized || label.trim().length < 2) return;
    if (await onRequest({ platform, url: normalized, label: label.trim() })) {
      setLabel(""); setUrl(""); setChecked(false); setForm(false);
    }
  }

  const addPage = enabled && !form && <AdButton title="أضيفي صفحة" testID="ads-add-page" mark="identity" disabled={busy} onPress={() => setForm(true)} />;

  return <View style={styles.group}>
    <SectionTitle title="صفحاتي الإعلانية" note="أضيفي الصفحة التي سيظهر الإعلان باسمها. تتم الموافقة على صلاحية الإعلانات داخل Meta." />
    {notice && <AdOutcome meaning="attention" label={notice} />}
    {pages.length ? addPage : <StatePanel title="صفحتكِ أول خطوة" body="أضيفي صفحة فيسبوك أو حساب إنستغرام مهني لطلب التفويض."
      icon={<Link2 size={26} color={color.brand} strokeWidth={1.8} aria-hidden />}
      action={addPage ? <View style={styles.full}>{addPage}</View> : undefined} />}
    {enabled && form && <Sheet title="أضيفي صفحة" busy={busy} onClose={() => { setForm(false); setChecked(false); }} footer={
      <AdButton title="اطلبي التفويض" mark="identity" testID="ads-page-request" loading={operation === "request_page"} disabled={busy && operation !== "request_page"} onPress={() => void submit()} />
    }>
      <Segmented label="المنصة" options={platforms} value={platform} onChange={setPlatform} disabled={busy} />
      <Field label="اسم الصفحة" testID="ads-page-label" value={label} error={labelError} onChangeText={setLabel} maxLength={120} />
      <Field label="رابط الصفحة" testID="ads-page-url" ltr value={url} error={pageError} keyboardType="url" autoCapitalize="none" maxLength={2048} onChangeText={setUrl}
        placeholder={platform === "facebook" ? "https://facebook.com/..." : "https://instagram.com/..."} />
      {checked && !pageError && !labelError && !!error && <AdOutcome meaning="problem" label={error} />}
    </Sheet>}
    {pages.map((page) => {
      const approveUrl = page.approval_url ? metaLink(page.approval_url, "facebook") ?? metaLink(page.approval_url, "instagram") : null;
      const canDisconnect = page.status !== "revoked" && page.status !== "rejected";
      return <Card key={page.id} style={styles.group}>
        <View style={styles.options}>
          <View style={styles.flex}>
            <Txt kind="heading" accessibilityRole="header">{page.label}</Txt>
            <Txt kind="caption" tone="soft">{platformName[page.platform]}</Txt>
          </View>
          <StatusBadge page={page} animate />
        </View>
        {page.verified_at && <Row label="آخر تحقق" value={formatDate(page.verified_at)} />}
        {page.note && <Txt kind="small" tone="soft">{page.note}</Txt>}
        {page.status === "awaiting_meta" && <>
          <Txt kind="small" tone="soft">وافقِي على الطلب من حسابكِ المخوّل في Meta، ثم عودي لتخبري فريق NatureCare بالموافقة.</Txt>
          <AdButton title="افتحي Meta للموافقة" mark="identity" variant="secondary" disabled={busy} onPress={() => {
            setNotice("");
            void Linking.openURL(approveUrl ?? "https://business.facebook.com/settings/requests/").catch(() => setNotice("تعذّر فتح Meta. افتحي طلبات محفظة الأعمال من المتصفح."));
          }} />
          <AdButton title="وافقتُ في Meta" mark="send" variant="ghost" testID={"ads-page-confirm-" + page.id} loading={operation === "page_confirm"} disabled={busy && operation !== "page_confirm"} onPress={() => void onConfirm(page.id)} />
        </>}
        {page.status === "verification" && <AdOutcome meaning="info" label="جارٍ التحقق من الهوية"
          detail="يتحقق الفريق من ظهور اسم صفحتكِ في معاينة Meta قبل إتاحتها." />}
        {page.status === "verified" && <AdOutcome meaning="done" label="يمكن استخدام هذه الصفحة الآن"
          detail="بيظهر اسمها في معاينة الحملة قبل ما تؤكدي الحجز." />}
        {page.status === "revoked" && <AdOutcome meaning="attention" label="أضيفي طلب تفويض جديد لاستخدام الصفحة" />}
        {canDisconnect && <AdButton title="إزالة الصفحة من إعلاناتي" mark="cancel" small variant="ghost" disabled={busy} onPress={() => { setDisconnectAttempted(false); setClosing(page); }} />}
      </Card>;
    })}
    {closing && <Sheet title="إزالة الصفحة" onClose={() => setClosing(undefined)} busy={busy} footer={
      <AdButton title="أزيلي الصفحة" mark="cancel" variant="danger" loading={operation === "disconnect_page"} disabled={busy && operation !== "disconnect_page"} onPress={async () => {
        setDisconnectAttempted(true);
        if (await onDisconnect(closing.id)) setClosing(undefined);
      }} />
    }>
      <Txt>ستُزال «{closing.label}» من الصفحات المتاحة لحملاتكِ الجديدة. لإلغاء وصول NatureCare لدى Meta راجعي إعدادات الصفحة في Meta.</Txt>
      {disconnectAttempted && !!error && <AdOutcome meaning="problem" label={error} />}
    </Sheet>}
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: space.md },
  options: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  flex: { flex: 1, minWidth: 120 },
  full: { alignSelf: "stretch" },
});
