import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Linking, Platform, StyleSheet, View } from "react-native";
import { Link2 } from "lucide-react-native";
import { connectWording } from "./connectFlow";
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

type PageRequest = { platform: AdPlatform; url: string; label: string };

export function AdsPageRequestSheet({ busy, operation, error, initialPlatform = "facebook", onRequest, onClose }: {
  busy: boolean; operation?: AdAction; error?: string; initialPlatform?: AdPlatform;
  onRequest: (payload: PageRequest) => Promise<boolean>; onClose: () => void;
}) {
  const [platform, setPlatform] = useState<AdPlatform>(initialPlatform);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [checked, setChecked] = useState(false);
  const normalized = metaLink(url, platform);
  const pageError = checked && !normalized ? `أضيفي رابطاً صالحاً على ${platformName[platform]}.` : undefined;
  const labelError = checked && label.trim().length < 2 ? "أضيفي اسم الصفحة الظاهر للعملاء." : undefined;
  // A typed name or a pasted link is not thrown away by the scrim, the close button or Back: the footer asks first
  // (keep editing, or let it go), as the goal editor does. A sent request closes through closeRef, past the question,
  // from an effect once busy has dropped: the closeRef captured while busy refuses to close (ChallengeEditor, DraftSheet).
  const [leaving, setLeaving] = useState(false);
  const [sent, setSent] = useState(false);
  const close = useRef<(() => void) | null>(null);
  const typed = !!(label.trim() || url.trim());
  useEffect(() => { if (sent && !busy) { if (close.current) close.current(); else onClose(); } }, [sent, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  async function submit() {
    if (sent) return;
    Keyboard.dismiss();
    setChecked(true);
    if (!normalized || label.trim().length < 2) return;
    if (await onRequest({ platform, url: normalized, label: label.trim() })) setSent(true);
  }
  const footer = leaving ? <View style={styles.group} testID="ads-page-leave">
    <Txt kind="small">تتركي ما كتبتِه؟ ما انبعت الطلب بعد.</Txt>
    <View style={styles.connectRow}>
      <View style={styles.grow}><AdButton title="كمّلي الطلب" mark="forward" variant="secondary" testID="ads-page-keep" onPress={() => setLeaving(false)} /></View>
      <View style={styles.grow}><AdButton title="اتركيه" mark="cancel" variant="danger" testID="ads-page-discard" onPress={() => close.current?.()} /></View>
    </View>
  </View>
    : <AdButton title="اطلبي التفويض" mark="identity" testID="ads-page-request" loading={operation === "request_page"} disabled={sent || (busy && operation !== "request_page")} onPress={() => void submit()} />;
  return <Sheet title="إضافة صفحة بالرابط" busy={busy} onClose={onClose} closeRef={close} footer={footer}
    holdClose={() => { if (!typed || busy || sent) return false; Keyboard.dismiss(); setLeaving(true); return true; }}>
    <Segmented label="المنصة" options={platforms} value={platform} onChange={setPlatform} disabled={busy} />
    <Field label="اسم الصفحة" testID="ads-page-label" value={label} error={labelError} onChangeText={setLabel} maxLength={120} />
    <Field label="رابط الصفحة" testID="ads-page-url" ltr value={url} error={pageError} keyboardType="url" autoCapitalize="none" maxLength={2048} onChangeText={setUrl}
      placeholder={platform === "facebook" ? "https://facebook.com/..." : "https://instagram.com/..."} />
    {checked && !pageError && !labelError && !!error && <AdOutcome meaning="problem" label={error} />}
  </Sheet>;
}

export function AdsPages({ onApproval, automaticAccess, pages, enabled, busy, operation, error, onAddPage, onConnect, onConfirm, onDisconnect, checkingMetaPage, onCheckMeta, linkOnly = false }: {
  onApproval?: (id: string) => void; automaticAccess?: boolean; pages: AdPage[]; enabled: boolean; busy: boolean; operation?: AdAction; error?: string;
  onAddPage: () => void; onConnect?: (platform: AdPlatform) => void;
  /** Adding by link is the only way in here (the browser, connectFlow.linkOnly): it leads, and the two connect buttons
   *  say they open the explanation of that path. */
  linkOnly?: boolean;
  onConfirm: (id: string) => Promise<boolean>; onDisconnect: (id: string) => Promise<boolean>;
  checkingMetaPage?: string; onCheckMeta?: (id: string) => Promise<void>;
}) {
  const [notice, setNotice] = useState("");
  const [closing, setClosing] = useState<AdPage>();
  const [disconnectAttempted, setDisconnectAttempted] = useState(false);
  const color = usePalette();
  // In the browser adding by link is the way in (Meta's consent runs only in the Facebook app, Connect.tsx), so it leads
  // and the two connect buttons, which open that explanation, follow as secondary ones.
  const linkFirst = !!onConnect && linkOnly;
  const byLink = <AdButton title={onConnect ? "إضافة بالرابط" : "أضيفي صفحة"} testID="ads-add-page" mark="identity" disabled={busy}
    variant={onConnect && !linkFirst ? "secondary" : undefined} onPress={onAddPage} />;
  const addPage = enabled && <View style={styles.group}>
    {linkFirst && byLink}
    {onConnect && <View style={styles.connectRow}>
      <View style={styles.grow}><AdButton title={connectWording("facebook", linkFirst).pages} testID="ads-connect-facebook" mark="identity" disabled={busy} variant={linkFirst ? "secondary" : undefined} onPress={() => onConnect("facebook")} /></View>
      <View style={styles.grow}><AdButton title={connectWording("instagram", linkFirst).pages} testID="ads-connect-instagram" mark="identity" disabled={busy} variant={linkFirst ? "secondary" : undefined} onPress={() => onConnect("instagram")} /></View>
    </View>}
    {!linkFirst && byLink}
  </View>;

  return <View style={styles.group}>
    <SectionTitle title="صفحاتي وحساباتي" note="لما تظهر «جاهزة للإعلان» فيكِ تختاري الصفحة لحملتكِ." />
    {notice && <AdOutcome meaning="attention" label={notice} />}
    {pages.length ? addPage : <StatePanel title="صفحتكِ أول خطوة" body={linkFirst
      ? "أضيفي صفحة فيسبوك أو حساب إنستغرام مهني بالرابط، والفريق بيراجعه ليصير جاهز للإعلان."
      : onConnect ? "اربطي صفحة فيسبوك أو حساب إنستغرام مهني، أو أضيفيه بالرابط ليراجعه الفريق."
      : "أضيفي صفحة فيسبوك أو حساب إنستغرام مهني لطلب التفويض."}
      icon={<Link2 size={26} color={color.brand} strokeWidth={1.8} aria-hidden />}
      action={addPage ? <View style={styles.full}>{addPage}</View> : undefined} />}
    {pages.map((page) => {
      const approveUrl = page.approval_url ? metaLink(page.approval_url, "facebook") ?? metaLink(page.approval_url, "instagram") : null;
      const canDisconnect = page.status !== "revoked" && page.status !== "rejected";
      const autoLinked = !!page.meta_discovered_id;
      const managed = autoLinked && page.platform === "facebook" && !page.simulated && canDisconnect && page.status !== "verified";
      const auto = managed && !!page.access_state;
      const canActivate = managed && automaticAccess && page.status === "pending" && (!page.access_state || ["renew", "permissions", "account"].includes(page.access_state));
      const approval = auto && page.status === "awaiting_meta" && page.access_state === "pending";
      const requiresCheck = page.status === "verification" || page.status === "pending";
      return <Card key={page.id} style={styles.group}>
        <View style={styles.options}>
          <View style={styles.flex}>
            <Txt kind="heading" accessibilityRole="header">{page.label}</Txt>
            <Txt kind="caption" tone="soft">{platformName[page.platform]}{page.simulated ? " · تجريبي (محاكاة)" : ""}</Txt>
          </View>
          <StatusBadge page={page} animate />
        </View>
        {page.verified_at && <Row label="آخر تحقق" value={formatDate(page.verified_at)} />}
        {!auto && page.note && <Txt kind="small" tone="soft">{page.note}</Txt>}
        {page.status === "awaiting_meta" && (!auto || approval) && <>
          <Txt kind="small" tone="soft">{approval
            ? "مسؤول الصفحة بيوافق على طلب NatureCare في Meta. بنتحقق تلقائياً، وما في داعي تأكدي هون."
            : "راجعي الطلب من حساب مسؤول الصفحة في Meta، وبعد الموافقة أكّدي من هون."}</Txt>
          <AdButton title="افتحي Meta للموافقة" mark="identity" variant="secondary" disabled={busy} onPress={() => {
            setNotice("");
            if (approval) onApproval?.(page.id);
            void Linking.openURL(approveUrl ?? "https://business.facebook.com/settings/requests/").catch(() => setNotice("تعذّر فتح Meta. افتحي طلبات محفظة الأعمال من المتصفح."));
          }} />
          {approval ? <Txt kind="small" tone="soft">إذا فتح التطبيق الإعدادات العامة، افتحي طلبات محفظة الأعمال المالكة من المتصفح أو راجعي «الوصول إلى الصفحة».</Txt>
            : <AdButton title="وافقتُ في Meta" mark="send" variant="ghost" testID={"ads-page-confirm-" + page.id}
            loading={operation === "page_confirm"} disabled={busy && operation !== "page_confirm"} onPress={() => void onConfirm(page.id)} />}
        </>}
        {canActivate && ["permissions", "account"].includes(page.access_state ?? "") && <Txt kind="small" tone="soft">نراجع إعدادات الشركة. بعد حل المشكلة فيكِ تكمّلي التفعيل من هون.</Txt>}
        {canActivate && onConnect && <AdButton title={page.access_state ? "إعادة التحقق مع فيسبوك" : "كمّلي تفعيل الإعلان"} mark="identity" disabled={busy}
          testID={"ads-activate-" + page.id} onPress={() => onConnect("facebook")} />}
        {auto && !canActivate && !approval && <Txt kind="small" tone="soft">{
          ["unknown", "checking", "retry"].includes(page.access_state!)
            ? "عم نتحقق من حالة الطلب. ما في داعي تعيدي الإرسال."
            : "التفعيل بحاجة لمتابعة من فريق NatureCare. ما في داعي تعيدي الربط."
        }</Txt>}
        {!auto && !canActivate && autoLinked && page.status === "pending" && <Txt kind="small" tone="soft">يتحقق فريق NatureCare من صلاحية الإعلان ويرسل طلب تفويض إذا لزم الأمر.</Txt>}
        {!auto && page.status === "verification" && <AdOutcome meaning="info" label="جارٍ التحقق من الهوية"
          detail={autoLinked ? "يتحقق NatureCare من صلاحية استخدام صفحتكِ للإعلان قبل إتاحتها." : "يتحقق الفريق من ظهور اسم صفحتكِ في معاينة Meta قبل إتاحتها."} />}
        {!auto && !canActivate && autoLinked && requiresCheck && onCheckMeta && <AdButton title="تحققي من التفويض" mark="identity" variant="secondary"
          testID={`ads-meta-check-${page.id}`} loading={checkingMetaPage === page.id} disabled={busy && checkingMetaPage !== page.id}
          onPress={() => void onCheckMeta(page.id)} />}
        {page.status === "verified" && <AdOutcome meaning="done" label="يمكن استخدام هذه الصفحة الآن"
          detail="بيظهر اسمها في معاينة الحملة قبل ما تؤكدي الحجز." />}
        {page.status === "revoked" && <AdOutcome meaning="attention" label="أضيفي طلب تفويض جديد لاستخدام الصفحة" />}
        {/* In the browser a new authorisation goes by link, straight to its form (no connection to promise here). */}
        {page.status === "revoked" && onConnect && <AdButton title={linkFirst ? "أضيفيها بالرابط من جديد" : "أعيدي الربط"} mark="identity" variant="secondary"
          testID={`ads-meta-reconnect-${page.id}`} disabled={busy} onPress={() => (linkFirst ? onAddPage() : onConnect(page.platform))} />}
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
  connectRow: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  // The browser's longer labels («فيسبوك: كيف أضيفها؟») sit side by side only where each keeps to one line (about 200 px
  // with its mark), stacked on a phone; the phones keep the two connect buttons side by side, as they always were.
  grow: { flexGrow: 1, flexBasis: Platform.OS === "web" ? 200 : 140 },
});
