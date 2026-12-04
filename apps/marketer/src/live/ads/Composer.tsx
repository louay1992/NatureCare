import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Image, Keyboard, Linking, ScrollView, StyleSheet, View } from "react-native";
import { ImagePlus, Link2, Megaphone, MessageCircle, MousePointerClick, Video } from "lucide-react-native";
import { ChoiceCards, Segmented } from "@naturecare/ui";
import * as ImagePicker from "expo-image-picker";
import { VideoView, useVideoPlayer } from "expo-video";
import { Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatAmount } from "../../design/format";
import { space } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import type { Catalog } from "../model";
import { creativePreview, uploadAdsCreative, type AdAction } from "./api";
import { rtlRow, Sheet } from "../storefront/controls";
import { AdButton, AdOutcome, AdScene, AdScroll, AdStepper, AdWait, type AdDirection } from "./Motion";
import { metaLink, platformName, type AdCampaign, type AdDraft, type AdPage, type AdsWorkspace, type CreativeType } from "./model";

const steps = ["المادة والهوية", "الجمهور والهدف", "الميزانية والمراجعة"];
const modes = [
  { key: "quick", label: "ترويج سريع", testID: "ads-mode-quick" },
  { key: "advanced", label: "ترويج متقدّم", testID: "ads-mode-advanced" },
] satisfies { key: AdDraft["mode"]; label: string; testID: string }[];
const noBudget = { min_budget: 1, max_budget: 0, max_duration_days: 0 };
const normalize = (value: string) => value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
  .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/[٬,]/g, "").replace(/٫/g, ".").trim();

type DraftForm = Omit<AdDraft, "budget" | "duration_days" | "start_at"> & { budget: string; duration_days: string; start_at: string };
export type AdsComposerSnapshot = { initial: DraftForm; form: DraftForm; step: number; checked: boolean };
function seed(campaign: AdCampaign | undefined, pages: AdPage[]): DraftForm {
  const d = campaign;
  return { page_id: d?.page_id ?? (pages.length === 1 ? pages[0].id : ""), title: d?.title ?? "", product_id: d?.product_id ?? null,
    creative_type: d?.creative_type ?? "post", creative_url: d?.creative_url ?? "", body: d?.body ?? "",
    headline: d?.headline ?? "", objective: d?.objective ?? "messages", destination: d?.destination ?? "",
    region: d?.region ?? "", duration_days: d?.duration_days ? String(d.duration_days) : "",
    budget: d?.budget ? String(d.budget) : "", mode: d?.mode ?? "quick", placements: d?.placements ?? [],
    start_at: d?.start_at ?? "", audience: d?.audience ?? "" };
}
const asError = (reason: unknown) => reason instanceof Error ? reason.message : "تعذّر حفظ الحملة. أعيدي المحاولة.";

export function AdCreativePreview({ type, reference, page, title, body }: { type: CreativeType; reference: string; page: AdPage | undefined; title: string; body?: string }) {
  const [preview, setPreview] = useState<{ reference: string; uri: string }>();
  const [failed, setFailed] = useState<string>();
  const color = usePalette();
  const previewStyles = usePreviewStyles();
  const privateFile = reference.startsWith("ads-creatives/");
  useEffect(() => {
    if (!privateFile) return;
    let current = true;
    void creativePreview(reference).then((uri) => {
      if (!current) return;
      if (uri) setPreview({ reference, uri });
      else setFailed(reference);
    }).catch(() => { if (current) setFailed(reference); });
    return () => { current = false; };
  }, [privateFile, reference]);
  const uri = preview?.reference === reference ? preview.uri : null;
  const postUrl = type === "post" ? metaLink(reference, page?.platform) : null;
  return <Card style={styles.group}>
    <View style={styles.row}>
      <View style={previewStyles.iconTile} aria-hidden>
        <Megaphone size={21} strokeWidth={1.8} color={color.brand} />
      </View>
      <View style={styles.flex}>
        <Txt kind="caption" tone="soft">معاينة الهوية الإعلانية</Txt>
        <Txt kind="heading">{page?.label || "اختاري الصفحة"}</Txt>
        {page && <Txt kind="small" tone="soft">{platformName[page.platform]} · إعلان ممول</Txt>}
      </View>
    </View>
    {title.length > 0 && <Txt kind="body">{title}</Txt>}
    {type !== "post" && !!body && <Txt kind="small" tone="soft">{body}</Txt>}
    {uri && type === "image" && <Image accessibilityLabel="صورة الإعلان" source={{ uri }} resizeMode="contain"
      style={[styles.preview, previewStyles.media]} onError={() => setFailed(reference)} />}
    {uri && type === "video" && <CreativeVideo uri={uri} />}
    {failed === reference && <Txt kind="small" tone="danger">تعذّرت معاينة الملف حالياً.</Txt>}
    {postUrl && <Button title="افتحي المنشور الأصلي" small variant="ghost" icon={Link2} onPress={() => void Linking.openURL(postUrl).catch(() => setFailed(reference))} />}
  </Card>;
}

function CreativeVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => { instance.loop = false; });
  const previewStyles = usePreviewStyles();
  return <VideoView style={[styles.preview, previewStyles.media]} player={player} nativeControls accessibilityLabel="معاينة فيديو الإعلان" />;
}

export function AdsComposer({ owner, verifiedPages, campaign, catalog, settings, busy, operation, onSave, onPages, canConnect, linkedPageId, restore, registerSnapshot, onClose, registerBack }: {
  owner: string; verifiedPages: AdPage[]; campaign?: AdCampaign; catalog: Catalog; settings?: AdsWorkspace["settings"];
  busy: boolean; operation?: AdAction; onSave: (draft: AdDraft, submit: boolean) => Promise<boolean>; onPages: () => void; onClose: () => void;
  canConnect: boolean; linkedPageId?: string;
  restore?: AdsComposerSnapshot; registerSnapshot: (capture: (() => AdsComposerSnapshot) | null) => void;
  registerBack: (handler: (() => boolean) | null) => void;
}) {
  const [initial] = useState(() => restore?.initial ?? seed(campaign, verifiedPages));
  const [form, setForm] = useState(() => restore?.form ?? initial);
  const [step, setStep] = useState(restore?.step ?? 0);
  const [direction, setDirection] = useState<AdDirection>("peer");
  const [exitReview, setExitReview] = useState(false);
  const [sending, setSending] = useState<"submit" | "draft">();
  const [now, setNow] = useState(Date.now);
  const [checked, setChecked] = useState(restore?.checked ?? false);
  const [uploading, setUploading] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [search, setSearch] = useState<string | null>(null);
  const alive = useRef(true);
  const appliedLink = useRef<string | undefined>(undefined);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const colors = usePalette();
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const page = verifiedPages.find((p) => p.id === form.page_id);
  const products = search === null ? [] : catalog.products.filter((item) => item.name.includes(search.trim())).slice(0, 5);
  const limit = settings ?? noBudget;
  const currency = settings?.currency || "ل.س";
  const amountText = normalize(form.budget);
  const budget = /^\d+(?:\.\d{1,2})?$/.test(amountText) ? Number(amountText) : NaN;
  const dayText = normalize(form.duration_days);
  const duration = /^\d+$/.test(dayText) ? Number(dayText) : NaN;
  const start = form.start_at.trim();
  const validStart = !start || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(start) && Date.parse(start) > now;
  const fields = {
    page: page ? "" : "اختاري صفحة جاهزة للإعلان.",
    title: form.title.trim().length >= 2 ? "" : "أضيفي عنواناً للحملة.",
    creative: form.creative_type === "post"
      ? metaLink(form.creative_url, page?.platform) ? "" : "أضيفي رابط منشور صالح على المنصة المختارة."
      : form.creative_url.startsWith("ads-creatives/") ? "" : "ارفعي ملف الإعلان.",
    destination: form.objective === "traffic" ? metaLink(form.destination) ? "" : "أضيفي رابط صفحة عرض صالحاً يبدأ بـ HTTPS."
      : form.destination.trim() ? "" : "أضيفي وجهة الاستفسارات.",
    region: form.region.trim() ? "" : "حددي المنطقة المستهدفة.",
    budget: !Number.isFinite(budget) || budget < limit.min_budget || (limit.max_budget > 0 && budget > limit.max_budget)
      ? limit.max_budget > 0 ? `الميزانية من ${formatAmount(limit.min_budget)} إلى ${formatAmount(limit.max_budget)} ${currency}.` : "أدخلي ميزانية صحيحة." : "",
    duration: !Number.isInteger(duration) || duration < 1 || (limit.max_duration_days > 0 && duration > limit.max_duration_days)
      ? limit.max_duration_days > 0 ? `اختاري مدة من يوم إلى ${limit.max_duration_days} يوماً.` : "أدخلي عدد أيام صحيحاً." : "",
    start: validStart ? "" : "أدخلي تاريخاً مستقبلياً مع المنطقة الزمنية، مثل 2026-12-10T12:00+03:00.",
  };
  const problem = step === 0 ? fields.page || fields.title || fields.creative : step === 1 ? fields.destination || fields.region || fields.start : fields.budget || fields.duration;
  function edit<K extends keyof DraftForm>(key: K, value: DraftForm[K]) {
    setForm((draft) => ({ ...draft, [key]: value }));
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useLayoutEffect(() => {
    registerSnapshot(() => ({ initial, form, step, checked }));
    return () => registerSnapshot(null);
  }, [registerSnapshot, initial, form, step, checked]);
  const linkedPage = linkedPageId ? verifiedPages.find((candidate) => candidate.id === linkedPageId) : undefined;
  useEffect(() => {
    if (!linkedPageId) { appliedLink.current = undefined; return; }
    if (!linkedPage || appliedLink.current === linkedPageId) return;
    appliedLink.current = linkedPageId;
    // Keep the entire open draft. Only placements that the new platform cannot use have to be cleared.
    setForm((draft) => ({ ...draft, page_id: linkedPage.id,
      placements: draft.placements.filter((placement) => placement.startsWith(linkedPage.platform + "_")) }));
  }, [linkedPage, linkedPageId]);
  const reviewExit = () => {
    if (!dirty) { onClose(); return; }
    Keyboard.dismiss();
    setExitReview(true);
  };
  useEffect(() => {
    registerBack(() => {
      if (uploading || busy) return true;
      if (step === 0 && !dirty) return false;
      if (step === 0) { Keyboard.dismiss(); setExitReview(true); return true; }
      setChecked(false);
      setDirection("back");
      setStep((s) => s - 1);
      return true;
    });
    return () => registerBack(null);
  }, [registerBack, step, busy, uploading, dirty]);
  useEffect(() => { scroller.current?.scrollTo({ y: 0, animated: false }); }, [step]);

  async function pick(type: "image" | "video") {
    setMediaError("");
    setUploading(true);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [type === "image" ? "images" : "videos"], quality: 1 });
      if (picked.canceled) return;
      const reference = await uploadAdsCreative(owner, picked.assets[0], type);
      if (alive.current) setForm((previous) => ({ ...previous, creative_type: type, creative_url: reference }));
    } catch (reason) { if (alive.current) setMediaError(asError(reason)); }
    finally { if (alive.current) setUploading(false); }
  }
  function advance() {
    Keyboard.dismiss();
    const present = Date.now();
    setNow(present);
    setChecked(true);
    if (problem || uploading || (step === 1 && form.mode === "advanced" && !!start && Date.parse(start) <= present)) return;
    setDirection("forward");
    setStep((n) => n + 1);
    setChecked(false);
  }
  function toPayload(submit: boolean): AdDraft {
    return { ...form, title: form.title.trim(), region: form.region.trim(), destination: form.destination.trim(),
      creative_url: form.creative_url.trim(), budget: Number.isFinite(budget) ? budget : 0, duration_days: Number.isInteger(duration) ? duration : 1,
      start_at: form.mode === "advanced" && start && (submit || validStart) ? new Date(start).toISOString() : null,
      audience: form.mode === "advanced" ? form.audience?.trim() || null : null,
      placements: form.mode === "advanced" ? form.placements : [] };
  }
  async function save(submit: boolean) {
    Keyboard.dismiss();
    const present = Date.now();
    setNow(present);
    setChecked(true);
    const invalid = submit ? Object.values(fields).some(Boolean) : fields.page || fields.title || (form.creative_url.trim() && fields.creative);
    if (invalid || busy || uploading || (submit && form.mode === "advanced" && !!start && Date.parse(start) <= present)) return;
    setSending(submit ? "submit" : "draft");
    try { await onSave(toPayload(submit), submit); }
    finally { if (alive.current) setSending(undefined); }
  }
  function switchPage(next: AdPage) {
    setForm((previous) => ({ ...previous, page_id: next.id, placements: [],
      creative_url: previous.creative_type === "post" && page?.platform !== next.platform ? "" : previous.creative_url }));
  }
  const availablePlacements = page?.platform === "facebook"
    ? [{ key: "facebook_feed", label: "موجز فيسبوك" }, { key: "facebook_stories", label: "قصص فيسبوك" }, { key: "facebook_reels", label: "ريلز فيسبوك" }]
    : [{ key: "instagram_feed", label: "موجز إنستغرام" }, { key: "instagram_stories", label: "قصص إنستغرام" }, { key: "instagram_reels", label: "ريلز إنستغرام" }];

  return <AdScroll scroll={scroller} contentContainerStyle={styles.body}>
    <AdStepper labels={steps} step={step} />
    <AdScene key={step} direction={direction} style={styles.body}>
      {step === 0 && <>
        <View style={styles.group}>
          <Segmented label="نوع الترويج" value={form.mode} options={modes} onChange={(mode) => edit("mode", mode)} disabled={busy || uploading} />
          <Txt kind="small" tone="soft">{form.mode === "quick" ? "حددي المادة والهدف والمدة وسنراجع إعدادات التشغيل." : "حددي مواضع الظهور والجدولة والجمهور عند الحاجة."}</Txt>
        </View>
        <Card style={styles.group}>
          <Txt kind="heading" accessibilityRole="header">من أي صفحة سيظهر الإعلان؟</Txt>
          {verifiedPages.length ? <ChoiceCards label="صفحة الإعلان" value={form.page_id || null}
            onChange={(id) => { const selected = verifiedPages.find((candidate) => candidate.id === id); if (selected) switchPage(selected); }}
            options={verifiedPages.map((candidate) => ({ key: candidate.id, title: candidate.label, detail: platformName[candidate.platform],
              testID: "ads-identity-" + candidate.id, disabled: busy || uploading }))} /> : null}
          {(canConnect || !verifiedPages.length) && <AdButton title={canConnect ? "اربطي فيسبوك" : "تفويض صفحة إعلانية"}
            testID={canConnect ? "ads-meta-open-composer" : "ads-open-manual-composer"} mark="identity" variant="secondary"
            disabled={busy || uploading} onPress={onPages} />}
          {checked && fields.page && <Txt kind="small" tone="danger">{fields.page}</Txt>}
        </Card>
        <Card style={styles.group}>
          <Field label="عنوان الحملة" testID="ads-title" value={form.title} maxLength={120} error={checked ? fields.title : undefined} onChangeText={(text) => edit("title", text)} />
          {catalog.products.length > 0 && <Button title={search === null ? "ابدئي من منتج" : "طيّ قائمة المنتجات"} variant="ghost" small
            onPress={() => setSearch((value) => value === null ? "" : null)} />}
          {search !== null && <>
            <Field label="اسم المنتج" value={search} onChangeText={setSearch} />
            {products.map((product) => <Button key={product.id} title={product.name} variant="ghost" small onPress={() => {
              setForm((previous) => ({ ...previous, title: product.name.slice(0, 120), product_id: product.id, headline: product.name.slice(0, 120), body: previous.body || (product.summary ?? product.description).slice(0, 1000) }));
              setSearch(null);
            }} />)}
            {!products.length && <Txt kind="small" tone="soft">لا منتجات مطابقة.</Txt>}
          </>}
          <View style={styles.wrap}>
            <Chip title="منشور موجود" active={form.creative_type === "post"} testID="ads-creative-post" onPress={() => {
              if (form.creative_type !== "post") setForm((old) => ({ ...old, creative_type: "post", creative_url: "" }));
            }} />
            <Button title="رفع صورة" icon={ImagePlus} small variant="secondary" disabled={uploading || busy} testID="ads-upload-image" onPress={() => void pick("image")} />
            <Button title="رفع فيديو" icon={Video} small variant="secondary" disabled={uploading || busy} testID="ads-upload-video" onPress={() => void pick("video")} />
          </View>
          {form.creative_type === "post" ? <Field label="رابط المنشور" testID="ads-creative-url" value={form.creative_url} ltr autoCapitalize="none" keyboardType="url"
            maxLength={2048} error={checked ? fields.creative : undefined} onChangeText={(text) => edit("creative_url", text)} />
            : <Txt kind="small" tone="success">{form.creative_type === "image" ? "صورة جاهزة للمعاينة" : "فيديو جاهز للمعاينة"}</Txt>}
          {uploading && <AdWait label="جارٍ رفع مادة الإعلان…" />}
          {mediaError && <AdOutcome meaning="problem" label={mediaError} />}
          {form.creative_type !== "post" && <Field label="نص الإعلان" value={form.body} maxLength={1000} multiline
            onChangeText={(text) => edit("body", text)} />}
          {form.mode === "advanced" && <Field label="العنوان الظاهر في الإعلان" value={form.headline} maxLength={120}
            onChangeText={(text) => edit("headline", text)} />}
        </Card>
        {page && form.creative_url.length > 0 && <AdCreativePreview type={form.creative_type} reference={form.creative_url} page={page} title={form.headline || form.title} body={form.body} />}
      </>}
      {step === 1 && <Card style={styles.group}>
        <Txt kind="heading" accessibilityRole="header">ما هدف الحملة؟</Txt>
        <ChoiceCards label="هدف الحملة" value={form.objective} onChange={(objective) => edit("objective", objective)} options={[
          { key: "messages", title: "استقبال الاستفسارات", icon: <MessageCircle size={19} color={colors.brand} aria-hidden />, disabled: busy },
          { key: "traffic", title: "زيارات صفحة العرض", icon: <MousePointerClick size={19} color={colors.brand} aria-hidden />, disabled: busy },
        ]} />
        <Field label="وجهة الاستفسارات أو رابط العرض" testID="ads-destination" value={form.destination} maxLength={500}
          error={checked ? fields.destination : undefined} onChangeText={(text) => edit("destination", text)} />
        <Field label="المنطقة المستهدفة" testID="ads-region" value={form.region} maxLength={120} error={checked ? fields.region : undefined}
          onChangeText={(text) => edit("region", text)} />
        {form.mode === "advanced" && <>
          <Field label="مواصفات الجمهور" hint="اختياري" value={form.audience ?? ""} multiline maxLength={500} onChangeText={(text) => edit("audience", text)} />
          <Txt kind="small" tone="soft">مواضع العرض</Txt>
          <View style={styles.wrap}>{availablePlacements.map((item) => <Chip key={item.key} title={item.label} active={form.placements.includes(item.key)}
            onPress={() => edit("placements", form.placements.includes(item.key) ? form.placements.filter((value) => value !== item.key) : [...form.placements, item.key])} />)}</View>
          <Field label="موعد البدء" hint="اختياري · مثال 2026-12-10T12:00+03:00" value={form.start_at} ltr autoCapitalize="none"
            error={checked ? fields.start : undefined} onChangeText={(text) => edit("start_at", text)} />
        </>}
      </Card>}
      {step === 2 && <>
        <Card style={styles.group}>
          <Txt kind="heading" accessibilityRole="header">حددي الميزانية والمدة</Txt>
          <Field label="ميزانية الإعلان الإجمالية" testID="ads-budget" value={form.budget} keyboardType="decimal-pad" ltr suffix={currency}
            maxLength={18} error={checked ? fields.budget : undefined} onChangeText={(text) => edit("budget", text)} />
          <Field label="المدة بالأيام" testID="ads-duration" value={form.duration_days} keyboardType="number-pad" ltr maxLength={3}
            error={checked ? fields.duration : undefined} onChangeText={(text) => edit("duration_days", text)} />
          <Row label="منطقة العرض" value={form.region} stacked />
          <Row label="وجهة الإعلان" value={form.destination} stacked />
          {checked && fields.start && <Txt kind="small" tone="warning">{fields.start}</Txt>}
          <Txt kind="small" tone="soft">بتشوفي عرض التكلفة بعد مراجعة الإدارة. الحجز بيبدأ بعد موافقتكِ.</Txt>
        </Card>
        <AdCreativePreview type={form.creative_type} reference={form.creative_url} page={page} title={form.headline || form.title} body={form.body} />
      </>}
      <View style={styles.group}>
        {!!(checked && problem) && <AdOutcome meaning="attention" label={problem} />}
        {step < 2 ? <AdButton title="التالي" mark="forward" disabled={uploading || busy} testID="ads-next" onPress={advance} /> :
          <AdButton title="أرسلي للمراجعة" mark="send" testID="ads-submit" loading={busy && sending === "submit"} disabled={busy && sending !== "submit"}
            onPress={() => void save(true)} />}
        <AdButton title="احفظي مسودة" mark="save" testID="ads-save" variant="secondary" loading={busy && sending === "draft"}
          disabled={uploading || busy && sending !== "draft" || !!fields.page || !!fields.title} onPress={() => void save(false)} />
        {step > 0 ? <AdButton title="الخطوة السابقة" mark="back" variant="ghost" small disabled={busy} onPress={() => {
          Keyboard.dismiss(); setChecked(false); setDirection("back"); setStep((n) => n - 1);
        }} /> : <AdButton title="العودة للحملات" mark="back" variant="ghost" small disabled={uploading || busy} onPress={reviewExit} />}
      </View>
    </AdScene>
    {exitReview && <Sheet title="تغييرات المسودة" busy={busy} onClose={() => setExitReview(false)} footer={
      <View style={styles.group}>
        <AdButton title="احفظي مسودة" mark="save" loading={busy && operation === "save_draft"} disabled={!!(fields.page || fields.title || form.creative_url.trim() && fields.creative)}
          onPress={() => void save(false)} />
        <AdButton title="اخرجي دون حفظ" mark="back" variant="ghost" disabled={busy} onPress={onClose} />
      </View>
    }><Txt>احفظي التغييرات إذا بدك تكمّلي الحملة لاحقاً.</Txt></Sheet>}
  </AdScroll>;
}

const styles = StyleSheet.create({
  body: { paddingBottom: space.lg, gap: space.lg },
  group: { gap: space.md },
  row: { ...rtlRow, gap: space.md },
  wrap: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  preview: { width: "100%", aspectRatio: 1.4 },
});

const usePreviewStyles = themedStyles((color, corners) => StyleSheet.create({
  iconTile: { width: 44, height: 44, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: color.brandSoft,
    alignItems: "center", justifyContent: "center", flexShrink: 0 },
  media: { borderRadius: corners.md, backgroundColor: color.surfaceAlt, overflow: "hidden" },
}));
