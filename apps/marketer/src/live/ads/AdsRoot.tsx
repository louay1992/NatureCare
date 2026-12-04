import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { ChartNoAxesColumn, CircleHelp, FileText, House, Link2, Megaphone, Wallet } from "lucide-react-native";
import { Segmented, useToast } from "@naturecare/ui";
import { Banner, Card, Empty, Row, Skeleton, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { confirmOnDevice } from "../authProtection";
import { ToolRow } from "../goals/parts";
import { SectionTitle } from "../invest/parts";
import type { Catalog } from "../model";
import { PlusTabs, type TabItem } from "../plus/PlusTabs";
import { changeAdsWorkspace, readAdsWorkspace, type AdAction } from "./api";
import { AdsComposer } from "./Composer";
import { AdsDetails, AdMetrics, money } from "./Details";
import { AdsPages } from "./Pages";
import { activeStatuses, closedStatuses, neededStatuses, type AdCampaign, type AdDraft, type AdsWorkspace } from "./model";
import { AdsHero, StatusBadge } from "./Presentation";
import { AdButton, AdOutcome, AdScene, AdScroll, AdWait, type AdDirection } from "./Motion";

type MainTab = "home" | "pages" | "campaigns";
type Tab = MainTab | "results" | "statement" | "help";
type Route = { tab: Tab } | { id: string; from: Tab } | { compose: string | null };
type Filter = "all" | "ready" | "active" | "closed" | "archived";
type Channel = "all" | "facebook" | "instagram";
type Period = "all" | "week" | "month";
const tabs: TabItem<MainTab>[] = [
  { key: "home", label: "الرئيسية", icon: House, testID: "ads-tab-home" },
  { key: "pages", label: "صفحاتي", icon: Link2, testID: "ads-tab-pages" },
  { key: "campaigns", label: "الحملات", icon: Megaphone, testID: "ads-tab-campaigns" },
];
const filters: { key: Filter; label: string }[] = [
  { key: "all", label: "الكل" }, { key: "ready", label: "بانتظار إجراء" }, { key: "active", label: "قيد التشغيل أو التسوية" },
  { key: "closed", label: "منتهية" }, { key: "archived", label: "مؤرشفة" },
];
const platforms: { key: Channel; label: string }[] = [
  { key: "all", label: "كل المنصات" }, { key: "facebook", label: "فيسبوك" }, { key: "instagram", label: "إنستغرام" },
];
const periods: { key: Period; label: string }[] = [
  { key: "all", label: "كل المدة" }, { key: "week", label: "7 أيام" }, { key: "month", label: "30 يوماً" },
];

export function AdsRoot({ owner, catalog, hidden, requireVerification, registerBack, onChanged }: {
  owner: string; catalog: Catalog; hidden: boolean; requireVerification: boolean;
  registerBack: (handler: (() => boolean) | null) => void; onChanged: () => void;
}) {
  const [route, setRoute] = useState<Route>({ tab: "home" });
  const [direction, setDirection] = useState<AdDirection>("peer");
  const [workspace, setWorkspace] = useState<AdsWorkspace>();
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [operation, setOperation] = useState<AdAction>();
  const busy = operation !== undefined;
  const [filter, setFilter] = useState<Filter>("all");
  const [channel, setChannel] = useState<Channel>("all");
  const [period, setPeriod] = useState<Period>("all");
  const [now, setNow] = useState(Date.now);
  const guard = useRef(false);
  const life = useRef(true);
  const latest = useRef(0);
  const requestIds = useRef(new Map<string, string>());
  const wizardBack = useRef<(() => boolean) | null>(null);
  const registerWizardBack = useCallback((handler: (() => boolean) | null) => { wizardBack.current = handler; }, []);
  const toast = useToast();
  const color = usePalette();
  const pages = useMemo(() => workspace?.pages ?? [], [workspace]);
  const campaigns = useMemo(() => workspace?.campaigns ?? [], [workspace]);
  const currency = workspace?.settings?.currency || "ل.س";
  const campaignCurrency = (campaign: AdCampaign) => campaign.quote?.wallet_currency || currency;
  const enabled = workspace?.enabled === true;
  const tab = "tab" in route ? route.tab : null;
  const mainTab = tab === "home" || tab === "pages" || tab === "campaigns" ? tab : null;
  const detail = "id" in route ? campaigns.find((campaign) => campaign.id === route.id) : undefined;
  const returnTab = "id" in route ? route.from : "campaigns";
  const composing = "compose" in route;
  const draft = composing ? campaigns.find((campaign) => campaign.id === route.compose) : undefined;
  const pagesById = useMemo(() => new Map(pages.map((page) => [page.id, page])), [pages]);
  const verified = pages.filter((page) => page.status === "verified");
  const displayCampaigns = useMemo(() => [...campaigns].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)), [campaigns]);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    setRefreshing(true);
    try {
      const current = await readAdsWorkspace();
      if (life.current && turn === latest.current) { setWorkspace(current); setLoadError(""); setNow(Date.now()); }
    } catch (problem) {
      if (life.current && turn === latest.current) setLoadError(problem instanceof Error ? problem.message : "تعذّر تحميل حملاتكِ.");
    } finally { if (life.current && turn === latest.current) setRefreshing(false); }
  }, []);
  useEffect(() => {
    life.current = true;
    void Promise.resolve().then(() => { if (life.current) void refresh(); });
    return () => { life.current = false; };
  }, [refresh]);
  useEffect(() => {
    registerBack(() => {
      if (guard.current) return true;
      if (composing && wizardBack.current?.()) return true;
      if (composing || detail) { setDirection("back"); setRoute({ tab: returnTab }); setError(""); return true; }
      if (tab && tab !== "home") { setDirection(mainTab ? "peer" : "back"); setRoute({ tab: "home" }); setError(""); return true; }
      return false;
    });
    return () => registerBack(null);
  }, [registerBack, tab, mainTab, detail, composing, returnTab]);

  async function act(action: AdAction, id: string | null, payload: Record<string, unknown> = {}, success?: string) {
    if (guard.current) return undefined;
    guard.current = true;
    const turn = ++latest.current;
    setOperation(action);
    setError("");
    setRefreshing(false);
    const intent = JSON.stringify([action, id, payload]);
    let requestId = requestIds.current.get(intent);
    if (!requestId) {
      requestId = randomUUID();
      requestIds.current.set(intent, requestId);
    }
    try {
      const data = await changeAdsWorkspace(action, id, payload, requestId);
      requestIds.current.delete(intent);
      if (life.current && latest.current === turn) {
        setWorkspace(data); setLoadError("");
        if (success) toast.show({ title: success, meaning: "done" });
        if (action === "accept_quote" || action === "cancel") onChanged();
      }
      return data;
    } catch (problem) {
      if (life.current && latest.current === turn) setError(problem instanceof Error ? problem.message : "تعذّر تنفيذ الطلب. أعيدي المحاولة.");
      return undefined;
    } finally {
      guard.current = false;
      if (life.current) setOperation(undefined);
    }
  }

  function go(next: Tab, movement: AdDirection = "peer") {
    if (guard.current) return;
    setError("");
    setDirection(movement);
    setRoute({ tab: next });
  }
  function show(campaign: AdCampaign) {
    if (guard.current) return;
    setError("");
    setDirection("forward");
    setRoute({ id: campaign.id, from: tab ?? "campaigns" });
  }
  function create() {
    if (guard.current) return;
    setError("");
    setDirection("forward");
    setRoute(verified.length ? { compose: null } : { tab: "pages" });
  }

  async function save(form: AdDraft, submit: boolean) {
    const data = await act("save_draft", draft?.id ?? null, { ...form }, submit ? undefined : "حُفظت المسودة");
    if (!data) return false;
    const id = data.selected_id ?? draft?.id;
    const saved = data.campaigns?.find((row) => row.id === id);
    if (!saved) { go("campaigns"); return false; }
    show(saved);
    if (submit) return !!(await act("submit", saved.id, {}, "أُرسلت الحملة للمراجعة"));
    return true;
  }
  async function approve(id: string, quoteId: string) {
    if (guard.current) return false;
    if (requireVerification && !await confirmOnDevice("تأكيد حجز ميزانية الإعلان")) return false;
    if (!life.current) return false;
    return !!(await act("accept_quote", id, { quote_id: quoteId }, "تم حجز ميزانية الحملة"));
  }

  if (!workspace) return <AdScroll contentContainerStyle={styles.page}>
    {loadError ? <>
      <AdOutcome meaning="problem" label={loadError} />
      <AdButton title="حاولي مجدداً" mark="forward" loading={refreshing} onPress={() => void refresh()} />
    </> : <><AdWait /><Skeleton height={178} /><Skeleton height={76} /></>}
  </AdScroll>;
  if (!enabled && !campaigns.length) return <AdScroll contentContainerStyle={styles.page}>
    <AdOutcome meaning="info" label="التمويل الإعلاني غير متاح لحسابكِ الآن"
      detail="تظهر المنصة عندما تفعّل الإدارة الوصول لحسابكِ." />
  </AdScroll>;

  const active = displayCampaigns.filter((campaign) => activeStatuses.has(campaign.status));
  const pending = displayCampaigns.filter((campaign) => neededStatuses.has(campaign.status));
  const byChannel = (campaign: AdCampaign) => channel === "all" || pagesById.get(campaign.page_id)?.platform === channel;
  const listing = displayCampaigns.filter((campaign) => byChannel(campaign) && (
    filter === "archived" ? !!campaign.archived_at : !campaign.archived_at && (filter === "all"
      || filter === "ready" && (campaign.status === "draft" || neededStatuses.has(campaign.status))
      || filter === "active" && activeStatuses.has(campaign.status) || filter === "closed" && closedStatuses.has(campaign.status))));
  const reports = displayCampaigns.filter((campaign) => byChannel(campaign) && (campaign.report || campaign.receipt || campaign.delivered_orders)
    && (period === "all" || Date.parse(campaign.report?.created_at ?? campaign.receipt?.settled_at ?? campaign.updated_at) >= now - (period === "week" ? 7 : 30) * 86_400_000));
  const statement = displayCampaigns.filter((campaign) => campaign.receipt || campaign.quote && activeStatuses.has(campaign.status));
  const featured = pending[0] ?? active[0];
  const channels = <Segmented label="المنصة الإعلانية" options={platforms} value={channel} onChange={setChannel} />;
  const divider = <View style={[styles.divider, { backgroundColor: color.line }]} />;
  const adsRootBanner = operation ? <AdWait action={operation} /> : error ? <AdOutcome meaning="problem" label={error} />
    : loadError ? <Banner tone="warning" message={loadError} action={{ title: "تحديث", onPress: () => void refresh() }} /> : null;

  if (composing) return <AdScene direction={direction} key={route.compose ?? "new"} style={[styles.page, styles.composing]}>
    {adsRootBanner}
    <AdsComposer owner={owner} campaign={draft} catalog={catalog} verifiedPages={verified}
      settings={workspace.settings} busy={busy} operation={operation} onSave={save} onPages={() => go("pages", "back")}
      onClose={() => go("campaigns", "back")} registerBack={registerWizardBack} />
  </AdScene>;

  return <AdScroll contentContainerStyle={styles.page}
    refreshControl={<RefreshControl refreshing={refreshing} tintColor={color.brand} onRefresh={() => { if (!guard.current) void refresh(); }} />}>
    {mainTab && <PlusTabs label="أقسام إعلاناتي" items={tabs} value={mainTab} onChange={go} disabled={busy} />}
    {adsRootBanner}
    {!enabled && <Banner tone="info" message="تم إيقاف استقبال الطلبات الجديدة. تابعي الحملات والتمويل المسجل." />}
    <AdScene key={tab ?? detail?.id ?? "missing"} direction={direction} style={styles.group}>
      {tab === "home" && <View style={styles.group} testID="ads-home">
        <AdsHero wallet={workspace.wallet} hidden={hidden} currency={currency} />
        {enabled && <AdButton title={verified.length ? "أنشئي حملة" : "أضيفي صفحتكِ الإعلانية"} testID="ads-create" mark={verified.length ? "create" : "identity"} disabled={busy} onPress={create} />}
        {featured && <Card style={styles.toolCard}>
          <Txt kind="caption" tone="soft" style={styles.cardLabel}>{pending.length ? "بحاجة إلى إجراء منكِ" : "آخر حملة مفتوحة"}</Txt>
          <CampaignCard campaign={featured} pageName={pagesById.get(featured.page_id)?.label} onOpen={() => show(featured)} />
        </Card>}
        <Card style={styles.toolCard}>
          <ToolRow title="حملاتي" detail={active.length ? `${active.length} حملة مفتوحة` : "المسودات وحالات المراجعة"} testID="ads-open-campaigns"
            icon={Megaphone} onPress={() => go("campaigns")} />
          {divider}
          <ToolRow title="كشف التمويل" detail="الحجز والخصم والإيصالات" icon={Wallet} testID="ads-open-statement" onPress={() => go("statement", "forward")} />
          {divider}
          <ToolRow title="نتائج الحملات" detail="تقارير الأداء والطلبات المسلّمة" icon={ChartNoAxesColumn} testID="ads-open-results" onPress={() => go("results", "forward")} />
          {divider}
          <ToolRow title="المساعدة" detail="التفويض ودعم الحملات" icon={CircleHelp} testID="ads-open-help" onPress={() => go("help", "forward")} />
        </Card>
      </View>}
      {tab === "pages" && <AdsPages pages={pages} enabled={enabled} busy={busy} operation={operation} error={error}
        onRequest={async (payload) => !!(await act("request_page", null, payload, "تم تسجيل طلب التفويض"))}
        onConfirm={async (id) => !!(await act("page_confirm", id, {}, "أُرسلت الموافقة للتحقق"))}
        onDisconnect={async (id) => !!(await act("disconnect_page", id, {}, "أزيلت الصفحة من قائمة الإعلانات"))} />}
      {tab === "campaigns" && <>
        <SectionTitle title="حملاتي" />
        {enabled && <AdButton title="أنشئي حملة" mark="create" testID="ads-create" disabled={busy} onPress={create} />}
        {channels}
        <Segmented label="حالة الحملة" options={filters} value={filter} onChange={setFilter} />
        {!listing.length && <Empty title="لا حملات في هذا العرض" body="تظهر الحملات والمسودات التي تطابق الفلاتر المختارة." />}
        {listing.map((campaign) => <Card key={campaign.id} style={styles.toolCard}><CampaignCard campaign={campaign} pageName={pagesById.get(campaign.page_id)?.label} onOpen={() => show(campaign)} /></Card>)}
      </>}
      {tab === "results" && <>
        <SectionTitle title="النتائج" />{channels}
        <Segmented label="مدة النتائج" options={periods} value={period} onChange={setPeriod} />
        {!reports.length && <Empty title="لا نتائج موثّقة حالياً" body="تظهر النتائج بعد تسجيل أول تقرير من Meta أو إسناد طلب مسلّم." />}
        {reports.map((campaign) => <View key={campaign.id} style={styles.group}>
          <Card style={styles.toolCard}><CampaignCard campaign={campaign} pageName={pagesById.get(campaign.page_id)?.label} onOpen={() => show(campaign)} /></Card>
          <AdMetrics campaign={campaign} currency={campaignCurrency(campaign)} hidden={hidden} />
        </View>)}
      </>}
      {tab === "statement" && <>
        <SectionTitle title="كشف التمويل" />
        {workspace.wallet && <Card>
          <Row label="الرصيد المتاح" value={money(workspace.wallet.available, currency, hidden)} strong tone="brand" />
          <Row label="المحجوز للإعلانات" value={money(workspace.wallet.reserved, currency, hidden)} />
        </Card>}
        {!statement.length && <Empty title="لا حركات إعلانية بعد" body="بعد تأكيد عرض السعر، يظهر الحجز هنا. وتظهر التسوية والإيصال عند الإقفال." />}
        {statement.map((campaign) => <Card key={campaign.id}>
          <CampaignCard campaign={campaign} pageName={pagesById.get(campaign.page_id)?.label} onOpen={() => show(campaign)} />
          {campaign.receipt ? <>
            <Row label="الخصم النهائي" value={money(campaign.receipt.total, campaignCurrency(campaign), hidden)} />
            <Row label="المبلغ المحرّر" value={money(campaign.receipt.released, campaignCurrency(campaign), hidden)} />
          </> : campaign.quote && <Row label="الحجز" value={money(campaign.quote.total, campaignCurrency(campaign), hidden)} />}
        </Card>)}
      </>}
      {tab === "help" && <>
        <SectionTitle title="المساعدة" />
        <Card style={styles.toolCard}>
          <ToolRow title="مشكلة في حملة" detail="اختاري الحملة وافتحي «أبلغي عن مشكلة»." icon={CircleHelp} onPress={() => go("campaigns")} />
          {divider}
          <ToolRow title="تفويض صفحة جديدة" detail="حالة الوصول للصفحة أو الحساب المهني" icon={Link2} onPress={() => go("pages")} />
        </Card>
      </>}
      {detail && <AdsDetails key={detail.id} campaign={detail} page={pagesById.get(detail.page_id)} currency={campaignCurrency(detail)}
        available={workspace.wallet?.available} hidden={hidden} enabled={enabled} busy={busy} operation={operation} error={error}
        onEdit={() => { setError(""); setDirection("forward"); setRoute({ compose: detail.id }); }}
        onSubmit={async () => !!(await act("submit", detail.id, {}, "أُرسلت الحملة للمراجعة"))}
        onAccept={(id) => approve(detail.id, id)}
        onCancel={async () => !!(await act("cancel", detail.id, {}, "تم إلغاء الطلب"))}
        onPause={async () => !!(await act("pause", detail.id, {}, "أُرسل طلب الإيقاف"))}
        onDuplicate={async () => {
          const duplicate = await act("duplicate", detail.id, {}, "أُنشئت مسودة جديدة");
          if (duplicate?.selected_id) { setDirection("forward"); setRoute({ compose: duplicate.selected_id }); }
          return !!duplicate;
        }}
        onArchive={async () => !!(await act(detail.archived_at ? "restore_archive" : "archive", detail.id, {},
          detail.archived_at ? "عادت الحملة إلى قائمتكِ" : "أُرشفت الحملة"))}
        onSupport={async (message) => !!(await act("support", detail.id, { message }, "أُرسلت ملاحظتكِ للدعم"))} />}
      {!tab && !detail && <Empty title="تعذّر فتح الحملة" action={{ title: "عودي إلى حملاتكِ", onPress: () => go("campaigns") }} />}
    </AdScene>
  </AdScroll>;
}

function CampaignCard({ campaign, pageName, onOpen }: { campaign: AdCampaign; pageName?: string; onOpen: () => void }) {
  return <View>
    <ToolRow title={campaign.title} detail={[pageName, campaign.updated_at && formatDate(campaign.updated_at)].filter(Boolean).join(" · ")}
      icon={FileText} testID={"ads-campaign-" + campaign.id} onPress={onOpen} />
    <View style={styles.campaignState}><StatusBadge campaign={campaign} /></View>
  </View>;
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xxl, gap: space.md },
  composing: { flex: 1, paddingBottom: 0 },
  group: { gap: space.md },
  toolCard: { padding: space.xs, gap: 0 },
  cardLabel: { fontFamily: font.bold, paddingHorizontal: space.md, paddingTop: space.sm },
  campaignState: { paddingHorizontal: space.md, paddingBottom: space.sm },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: space.md },
});
