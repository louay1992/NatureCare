import React, { memo, useCallback, useDeferredValue, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, StyleSheet, View, type ScrollView } from "react-native";
import { randomUUID } from "expo-crypto";
import { ChartNoAxesColumn, CircleHelp, FileText, House, Link2, Megaphone, Wallet } from "lucide-react-native";
import { RefreshControl, Segmented, useToast } from "@naturecare/ui";
import { Banner, Button, Card, Empty, Field, Row, Skeleton, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { confirmOnDevice } from "../authProtection";
import { ToolRow } from "../goals/parts";
import { SectionTitle } from "../invest/parts";
import type { Catalog } from "../model";
import { SceneTabs } from "../goals/PlusScene";
import type { TabItem } from "../plus/PlusTabs";
import { changeAdsWorkspace, readAdsWorkspace, type AdAction } from "./api";
import { ConnectSheet, connectReadiness, simulationOutcome, type SavedChannel, type SimulationScenario } from "./Connect";
import { chosenIdentity, linkOnly, type ConnectOrigin } from "./connectFlow";
import { refreshPageAccess, linkMetaAssets, metaAvailability, recheckMetaPage, type MetaAvailability } from "./meta";
import { facebookAppInstalled, metaAppBuilt } from "./metaApp";
import { activateSelection, canActivate, beginConnect, cancelConnect, clearConnect, closeConnect, connectRunning, resumeConnect, subscribeConnect, type ConnectView } from "./metaConnect";
import { AdsDetails, AdMetrics, money, resultsCsv, shareText } from "./Details";
import { AdsPageRequestSheet, AdsPages } from "./Pages";
import { AdsWizard, type WizardApproval, type WizardIntent, type WizardSaved, type DraftDeletion } from "./Wizard";
import { copyAt, newLocal } from "./localDrafts";
import { WebRefreshBar } from "../storefront/WebRefresh";
import {
  activeStatuses, campaignTracks, canEdit, closedStatuses, neededStatuses,
  type AdCampaign, type AdDraft, type AdPlatform, type AdsWorkspace,
} from "./model";
import { AdsHero, StatusBadge } from "./Presentation";
import { AdButton, AdOutcome, AdScene, AdScroll, AdWait, type AdDirection } from "./Motion";
import { arrivalOffset, recordPlace, restoreStep, wizardOrigin, wizardReturn, type ListPlaces, type ListRoute } from "./listPlace";

/** How long a list has to lay out after a route change before an unfinished restore is clamped and ended (listPlace.ts). */
const RESTORE_SETTLE_MS = 500;
type MainTab = "home" | "pages" | "campaigns";
type Tab = MainTab | "results" | "statement" | "help";
/** The wizard keeps where it was opened from (a tab, or a campaign's details), so closing it returns her there. */
type Route = ListRoute<Tab> | { compose: string | null; key: string; from: ListRoute<Tab> };
type Filter = "all" | "drafts" | "action" | "active" | "closed";
type Channel = "all" | "facebook" | "instagram";
type Period = "all" | "week" | "month";
type PageSheet = { kind: "connect"; platform: AdPlatform; origin: ConnectOrigin; focusKey?: string } | { kind: "manual"; platform?: AdPlatform };
const tabs: TabItem<MainTab>[] = [
  { key: "home", label: "الرئيسية", icon: House, testID: "ads-tab-home" },
  { key: "pages", label: "صفحاتي", icon: Link2, testID: "ads-tab-pages" },
  { key: "campaigns", label: "الحملات", icon: Megaphone, testID: "ads-tab-campaigns" },
];
const filters: { key: Filter; label: string; testID: string }[] = [
  { key: "all", label: "الكل", testID: "ads-filter-all" }, { key: "drafts", label: "المسودات", testID: "ads-filter-drafts" },
  { key: "action", label: "تحتاج إجراء", testID: "ads-filter-action" }, { key: "active", label: "نشطة", testID: "ads-filter-active" },
  { key: "closed", label: "منتهية", testID: "ads-filter-closed" },
];
const platforms: { key: Channel; label: string }[] = [
  { key: "all", label: "كل المنصات" }, { key: "facebook", label: "فيسبوك" }, { key: "instagram", label: "إنستغرام" },
];
const periods: { key: Period; label: string }[] = [
  { key: "all", label: "كل المدة" }, { key: "week", label: "7 أيام" }, { key: "month", label: "30 يوماً" },
];
const usablePage = new Set(["pending", "awaiting_meta", "verification", "verified"]);
const needsAction = (c: AdCampaign) => neededStatuses.has(c.status) || !!c.hold_pending;
/** The version of a campaign in a workspace the server returned (its updated_at), for the wizard's copy on the phone. */
const versionIn = (data: AdsWorkspace | undefined, id: string) => data?.campaigns?.find((campaign) => campaign.id === id)?.updated_at ?? null;

/** Where a notice opens «إعلاناتي» (server 20261206170000): her campaign and the offer it announced, or a tab. */
export type AdsEntry = { campaign?: string; quote?: string; version?: number; tab?: "pages" | "campaigns"; at: number };

export function AdsRoot({ owner, catalog, hidden: forcedHide, requireVerification, registerBack, onChanged, entry }: {
  owner: string; catalog: Catalog; hidden: boolean; requireVerification: boolean;
  /** Opened from a notice: Back from where it landed returns to the notification centre. */
  entry?: AdsEntry;
  /** Kept for the shell's signature: a Facebook connection survives a closed «إعلاناتي» through metaConnect.ts. */
  preserveMetaOnBackground?: boolean;
  registerBack: (handler: (() => boolean) | null) => void; onChanged: () => void;
}) {
  const [route, setRoute] = useState<Route>(() => entry?.campaign ? { id: entry.campaign, from: "campaigns" } : { tab: entry?.tab ?? "home" });
  // Still where the notice opened: Back leaves «إعلاناتي» for the notification centre instead of walking its tabs.
  const viaNotice = useRef(!!entry);
  const [direction, setDirection] = useState<AdDirection>("peer");
  const [workspace, setWorkspace] = useState<AdsWorkspace>();
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [operation, setOperation] = useState<AdAction>();
  const [pageSheet, setPageSheet] = useState<PageSheet>();
  const [connectResult, setConnectResult] = useState<SimulationScenario>();
  const [connectView, setConnectView] = useState<ConnectView | null>(null);
  const [availability, setAvailability] = useState<MetaAvailability>();
  // The identity she connected from a wizard, for that wizard only (its route key).
  const [selectIdentity, setSelectIdentity] = useState<{ key: string; pageId: string }>();
  const [checkingMetaPage, setCheckingMetaPage] = useState<string>();
  const busy = operation !== undefined;
  const [filter, setFilter] = useState<Filter>("all");
  const [archived, setArchived] = useState(false);
  const [channel, setChannel] = useState<Channel>("all");
  const [period, setPeriod] = useState<Period>("all");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [now, setNow] = useState(Date.now);
  const guard = useRef(false);
  const life = useRef(true);
  const latest = useRef(0);
  const requestIds = useRef(new Map<string, string>());
  const wizardBack = useRef<(() => boolean) | null>(null);
  const registerWizardBack = useCallback((handler: (() => boolean) | null) => { wizardBack.current = handler; }, []);
  const toast = useToast();
  // Local to the advertising workspace. The account-level privacy lock always wins.
  const [hideFunds, setHideFunds] = useState(false);
  const hidden = forcedHide || hideFunds;
  const toggleFunds = () => {
    if (forcedHide) toast.show({ title: "المبالغ مخفية من إعدادات «حسابي»", message: "أظهريها من هناك لتظهر هنا أيضاً.", meaning: "info" });
    else setHideFunds((current) => !current);
  };
  const color = usePalette();
  const pages = useMemo(() => workspace?.pages ?? [], [workspace]);
  const campaigns = useMemo(() => workspace?.campaigns ?? [], [workspace]);
  const currency = workspace?.settings?.currency || "ل.س";
  const campaignCurrency = (campaign: AdCampaign) => campaign.quote?.wallet_currency || currency;
  const enabled = workspace?.enabled === true;
  const instant = workspace?.settings?.pricing?.available === true;
  const simulation = workspace?.settings?.simulation === true;
  const tab = "tab" in route ? route.tab : null;
  const mainTab = tab === "home" || tab === "pages" || tab === "campaigns" ? tab : null;
  const detail = "id" in route ? campaigns.find((campaign) => campaign.id === route.id) : undefined;
  const returnTab = "id" in route ? route.from : "campaigns";
  const composing = "compose" in route;
  const draft = composing ? campaigns.find((campaign) => campaign.id === route.compose) : undefined;
  const pagesById = useMemo(() => new Map(pages.map((page) => [page.id, page])), [pages]);
  const identities = pages.filter((page) => usablePage.has(page.status));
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
  // Her place in the list survives a visit to a campaign or the wizard, as in the products list: Back returns her to the
  // same card, with the same filters (they are state here, and this screen stays mounted for the whole ads layer). The
  // list and a campaign share one ScrollView and the wizard replaces the tree, so the place is kept per tab in refs
  // (listPlace.ts says why nothing native can keep it). Refs only: a scroll never re-renders this screen.
  const listScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const places = useRef<ListPlaces>({});
  const here = useRef<Tab | null>("tab" in route ? route.tab : null);
  const restoreTo = useRef<number | null>(null);
  const size = useRef({ content: 0, viewport: 0 });
  // A restore lasts only while the list lays out after the route change. Left pending, an unreachable place (the card
  // she archived from its details was the last one) would ignore every scroll she made and pull the list back on the
  // next filter or search; and her own scroll cannot always end it (react-native-web never emits onScrollBeginDrag,
  // and a wheel, keyboard or programmatic scroll is no drag). The settle timer makes the last, clamped attempt.
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const endRestore = useCallback(() => { clearTimeout(settle.current); restoreTo.current = null; }, []);
  const applyPlace = useCallback((settled = false) => {
    const target = restoreTo.current;
    const list = listScroll.current;
    if (target === null || !list && !settled) return;
    const step = restoreStep(target, size.current.content, size.current.viewport, settled);
    // A return, not motion: no animation (reduced motion needs nothing more); the AdScene arrival still plays.
    list?.scrollTo({ y: step.y, animated: false });
    // A clamped landing is her place now: the next Back from a card she opens without scrolling returns here, not to
    // the place the list can no longer reach.
    if (settled && list) places.current = recordPlace(places.current, here.current, step.y, false);
    if (step.done) endRestore();
  }, [endRestore]);
  useEffect(() => () => clearTimeout(settle.current), []);
  /** Every route change carries its movement: the AdScene plays it, and it decides whether the list's place returns.
   * `arrival` differs only for Back from a peer tab to home, which settles in place but still returns her place. */
  const move = useCallback((next: Route, movement: AdDirection, arrival: AdDirection = movement) => {
    viaNotice.current = false;
    // Set before the commit: the clamped offsets the shared ScrollView reports once a campaign replaces the list must
    // not be recorded as the list's place.
    here.current = "tab" in next ? next.tab : null;
    clearTimeout(settle.current);
    restoreTo.current = arrivalOffset(places.current, next, arrival);
    setDirection(movement);
    setRoute(next);
  }, []);
  // A draft she deleted from inside the wizard: its details are no place to return to.
  const deleted = useRef<string | null>(null);
  /** Every way out of the wizard (its first step's Back, «العودة لإعلاناتي», a deleted draft) returns to where it was
   * opened from, with the arrival that brings back that list's place: home's resume card returns to home, «أنشئي
   * إعلاناً» in «حملاتي» to «حملاتي», «تعديل» to the campaign's details (and their Back to the tab they came from). */
  const closeWizard = useCallback(() => {
    if (guard.current || !("compose" in route)) return;
    setError("");
    setConnectResult(undefined);
    setSelectIdentity(undefined);
    move(wizardReturn(route.from, (id) => id === deleted.current || !campaigns.some((campaign) => campaign.id === id)), "back");
  }, [route, campaigns, move]);
  // A new ad whose save never reached the server waits on the phone (localDrafts.ts): home offers it back, as it offers
  // the last server draft. Read on every arrival at home, which includes closing the wizard (the chain in localDrafts
  // orders this read after the copy the closing wizard writes).
  const [unsaved, setUnsaved] = useState<{ at: number; title: string } | null>(null);
  useEffect(() => {
    if (tab !== "home") return;
    let current = true;
    void newLocal(owner).then((value) => { if (current) setUnsaved(value); });
    return () => { current = false; };
  }, [owner, tab]);
  // A saved campaign's unsaved edits on the phone (a save failed and she left keeping them, as the wizard's sheet
  // promised): its details say so, since «أرسلي للمراجعة» there would send the server's version without them. Read on
  // every arrival at the details, after the closing wizard's last copy (the same chain orders them).
  const [copied, setCopied] = useState<{ id: string; at: number } | null>(null);
  const detailId = detail?.id;
  const detailStatus = detail?.status;
  useEffect(() => {
    if (!detailId || !detailStatus) return;
    let current = true;
    void copyAt(owner, detailId, { status: detailStatus }).then((at) => { if (current) setCopied(at === null ? null : { id: detailId, at }); });
    // Forgotten on leaving: a copy the wizard saves meanwhile must not flash its notice on the way back.
    return () => { current = false; setCopied(null); };
  }, [owner, detailId, detailStatus]);
  // A Facebook connection outlives this screen (the wallet lock closes it while she is in the Facebook app): pick it up
  // and return her to where she started, with the sheet showing the result.
  useEffect(() => subscribeConnect(owner, setConnectView), [owner]);
  useEffect(() => {
    let current = true;
    void resumeConnect(owner).then((view) => {
      const record = view && "record" in view ? view.record : undefined;
      if (!current || !view || !record) return;
      setConnectView(view);
      // The wallet lock unmounted «إعلاناتي» with the route in it, so where the wizard was opened from is not known: a saved
      // draft lives in «حملاتي», a new one began at home.
      move(record.origin.kind === "compose"
        ? { compose: record.origin.draftId, key: record.origin.key, from: { tab: record.origin.draftId ? "campaigns" : "home" } }
        : { tab: record.origin.tab }, "peer");
      setPageSheet({ kind: "connect", platform: record.platform, origin: record.origin, focusKey: record.focusKey });
      void metaAvailability().then((value) => { if (current) setAvailability(value); });
    });
    return () => { current = false; };
  }, [owner, move]);
  const closeFromBack = useEffectEvent(() => closeSheet());
  useEffect(() => {
    registerBack(() => {
      if (guard.current) return true;
      if (pageSheet) { closeFromBack(); return true; }
      if (composing && wizardBack.current?.()) return true;
      if (viaNotice.current && !composing) return false;
      if (composing) { closeWizard(); return true; }
      if (detail) { move({ tab: returnTab }, "back"); setError(""); return true; }
      if (tab && tab !== "home") { move({ tab: "home" }, mainTab ? "peer" : "back", "back"); setError(""); return true; }
      return false;
    });
    return () => registerBack(null);
  }, [registerBack, tab, mainTab, detail, composing, returnTab, pageSheet, move, closeWizard]);
  // The list's ScrollView is gone while the wizard (or a loading or unavailable screen) shows: its measures are stale,
  // and a fresh one must be measured again before a restore can count as done.
  const listShown = !!workspace && (enabled || campaigns.length > 0) && !composing;
  useLayoutEffect(() => { if (!listShown) size.current = { content: 0, viewport: 0 }; }, [listShown]);
  // Each route lands at its offset; onContentSizeChange and onLayout retry until the content is tall enough, and the
  // settle timer ends whatever is still pending once the list has had time to lay out (the timer starts only once the
  // list is on screen: a Back from the wizard waits for the remounted list, a load for the workspace).
  useLayoutEffect(() => {
    applyPlace();
    if (restoreTo.current === null || !listShown) return;
    clearTimeout(settle.current);
    settle.current = setTimeout(() => applyPlace(true), RESTORE_SETTLE_MS);
  }, [route, listShown, applyPlace]);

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
        if (action === "accept_quote" || action === "cancel" || action === "submit") onChanged();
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

  /** The wizard's quiet save: no busy state, no toast; a lost reply on a new draft is recovered by its request id. */
  async function autosave(form: AdDraft, id: string | null): Promise<WizardSaved | null> {
    if (guard.current) return null;
    const requestId = randomUUID();
    try {
      const data = await changeAdsWorkspace("save_draft", id, { ...form }, requestId);
      if (life.current && !guard.current) setWorkspace(data);
      const savedId = data.selected_id ?? id ?? requestId;
      return { id: savedId, version: versionIn(data, savedId), done: true };
    } catch {
      if (id) return null;
      const current = await readAdsWorkspace().catch(() => undefined);
      if (current?.campaigns?.some((campaign) => campaign.id === requestId)) {
        if (life.current && !guard.current) setWorkspace(current);
        return { id: requestId, version: versionIn(current, requestId), done: true };
      }
      return null;
    }
  }
  async function saveWizard(form: AdDraft, id: string | null, intent: WizardIntent, approval?: WizardApproval): Promise<WizardSaved | null> {
    if (intent === "auto") return autosave(form, id);
    if (intent === "submit" && approval && requireVerification && !await confirmOnDevice("تأكيد حجز ميزانية الإعلان")) return null;
    if (!life.current) return null;
    const saved = await act("save_draft", id, { ...form }, intent === "draft" ? "حُفظت المسودة" : undefined);
    if (!saved) return null;
    const savedId = saved.selected_id ?? id;
    if (!savedId) return null;
    const version = versionIn(saved, savedId);
    if (intent === "draft") { move({ id: savedId, from: "campaigns" }, "forward"); return { id: savedId, version, done: true }; }
    const sent = await act("submit", savedId, approval ? { ...approval } : {});
    // The draft is saved, the sending failed (refused, short of funds): the wizard keeps that failure by its buttons.
    if (!sent) return { id: savedId, version, done: false };
    const result = sent.campaigns?.find((campaign) => campaign.id === savedId);
    toast.show({ meaning: "done", title: !approval ? "أُرسل الطلب للمراجعة"
      : result?.hold_pending ? "أُرسل الطلب، والحجز بعد اكتمال التفويض" : "أُرسل الطلب وحُجز السقف" });
    move({ id: savedId, from: "campaigns" }, "forward");
    return { id: savedId, version: versionIn(sent, savedId), done: true };
  }
  async function deleteDraft(id: string): Promise<DraftDeletion> {
    // A retry after the archive step failed: the draft is already cancelled, so only the archive is asked again.
    if (deleted.current !== id) {
      if (!await act("cancel", id)) return "failed";
      // Closing follows at once, before the workspace without the draft has rendered: closeWizard reads this instead.
      deleted.current = id;
    }
    // The wizard closes only once the draft has left her list; a failed archive keeps the sheet open with its error
    // (go() would otherwise clear it on the way out, and she would see neither the toast nor the failure). The draft
    // is cancelled by then, so the wizard stops editing it ("cancelled"): the server takes no more saves for it.
    return await act("archive", id, {}, "حُذفت المسودة") ? "removed" : "cancelled";
  }

  function go(next: Tab, movement: AdDirection = "peer") {
    if (guard.current) return;
    setError("");
    setConnectResult(undefined);
    setSelectIdentity(undefined);
    move({ tab: next }, movement);
  }
  function show(campaign: AdCampaign) {
    if (guard.current) return;
    setError("");
    move({ id: campaign.id, from: tab ?? "campaigns" }, "forward");
  }
  // One stable opener for every card, so a memoised card does not render again because its callback changed.
  const showRef = useRef(show);
  useLayoutEffect(() => { showRef.current = show; });
  const openCampaign = useCallback((campaign: AdCampaign) => showRef.current(campaign), []);
  function compose(id: string | null) {
    if (guard.current) return;
    setError("");
    setConnectResult(undefined);
    setSelectIdentity(undefined);
    move({ compose: id, key: id ?? randomUUID(), from: wizardOrigin(route) }, "forward");
  }
  function create() {
    if (identities.length) compose(null);
    else go("pages", "peer");
  }
  function openManual(platform?: AdPlatform) {
    if (busy) return;
    setError("");
    setPageSheet({ kind: "manual", platform });
  }
  function openConnect(platform: AdPlatform, context?: { draftId: string | null; step: number }) {
    if (busy) return;
    setError("");
    setConnectResult(undefined);
    setSelectIdentity(undefined);
    const origin: ConnectOrigin = "compose" in route
      ? { kind: "compose", draftId: context?.draftId ?? route.compose, key: route.key, step: context?.step ?? 0 }
      : { kind: "tab", tab: tab === "pages" ? "pages" : "home" };
    if (!connectRunning(owner)) { void clearConnect(owner); setConnectView(null); }
    setPageSheet({ kind: "connect", platform, origin });
    void metaAvailability().then((value) => { if (life.current) setAvailability(value); });
  }
  function beginFacebook(focusKey?: string) {
    if (pageSheet?.kind !== "connect") return;
    const { platform, origin } = pageSheet;
    setPageSheet({ ...pageSheet, focusKey });
    void beginConnect({ owner, platform, origin, draftId: origin.kind === "compose" ? origin.draftId : null, focusKey });
  }
  async function saveChannels(keys: string[], activateKey?: string): Promise<{ saved: SavedChannel[]; problem?: string } | null> {
    const attemptId = connectView?.phase === "ready" ? connectView.record.attemptId : undefined;
    if (!attemptId || guard.current) return null;
    guard.current = true;
    try {
      // A Page saved before its Instagram account failed comes back with the reason, and stays saved.
      const result = await linkMetaAssets(attemptId, keys, !!activateKey);
      const { problem } = result;
      const saved: SavedChannel[] = result.pages;
      const target = saved.find((page) => page.key === activateKey);
      if (target && target.status !== "verified" && connectView?.phase === "ready"
          && connectView.result.assets.some((asset) => asset.key === target.key && asset.platform === "facebook")) {
        const state = await activateSelection(owner, attemptId, target.pageId).catch(() => "unknown");
        if (state === "verified" || state === "already_verified") target.status = "verified";
        else if (state === "pending") target.status = "awaiting_meta";
        target.accessState = state;
      }
      void clearConnect(owner);
      return { saved, problem };
    } finally {
      await refresh();
      guard.current = false;
    }
  }
  /** Every ending returns her where she started; from the wizard, the identity she just connected is chosen for her. */
  function closeSheet(saved?: SavedChannel[]) {
    if (pageSheet?.kind === "connect") {
      void closeConnect(owner);
      setConnectView(null);
      const { origin } = pageSheet;
      if (origin.kind === "tab" && saved?.some((entry) => entry.accessState === "pending")) {
        move({ tab: "pages" }, "peer");
      }
      const pageId = saved?.length && origin.kind === "compose" ? chosenIdentity(pageSheet.platform, saved) : undefined;
      if (pageId && origin.kind === "compose") setSelectIdentity({ key: origin.key, pageId });
    }
    setPageSheet(undefined);
    setError("");
  }
  const needsAccess = tab === "pages" && !simulation && enabled && metaAppBuilt && pages.some((page) =>
    page.platform === "facebook" && page.meta_discovered_id && page.status === "pending" && (!page.access_state || ["renew", "permissions", "account"].includes(page.access_state)));
  useEffect(() => {
    if (!needsAccess || availability) return;
    let active = true;
    void metaAvailability().then((value) => { if (active) setAvailability(value); });
    return () => { active = false; };
  }, [needsAccess, availability]);
  const approvalTarget = useRef<string | undefined>(undefined);
  // Returning from Meta is a read, never a declaration that approval succeeded.
  const resumeApproval = useEffectEvent(async () => {
    const id = approvalTarget.current;
    if (!id || busy || forcedHide) return;
    approvalTarget.current = undefined;
    await refreshPageAccess(id).catch(() => undefined);
    if (life.current) await refresh();
  });
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void resumeApproval();
    });
    return () => listener.remove();
  }, []);
  async function checkMeta(id: string) {
    if (checkingMetaPage) return;
    setCheckingMetaPage(id);
    setError("");
    try {
      const result = await recheckMetaPage(id);
      await refresh();
      toast.show(result.status === "verified" ? { title: "جاهزة للإعلان", meaning: "done" }
        : { title: "متصلة، وبانتظار صلاحية الإعلان في حساب NatureCare", meaning: "info" });
    } catch (problem) {
      if (life.current) setError(problem instanceof Error ? problem.message : "تعذّر التحقق الآن. جرّبي بعد قليل.");
    } finally {
      if (life.current) setCheckingMetaPage(undefined);
    }
  }
  async function simulate(platform: AdPlatform, scenario: SimulationScenario) {
    const data = await act("simulate_connect", null, { platform, scenario });
    if (!data) return false;
    setConnectResult(scenario);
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

  const active = displayCampaigns.filter((campaign) => activeStatuses.has(campaign.status) && !campaign.archived_at);
  const pending = displayCampaigns.filter((campaign) => needsAction(campaign) && !campaign.archived_at);
  const resumable = displayCampaigns.find((campaign) => campaign.status === "draft" && !campaign.archived_at);
  const byChannel = (campaign: AdCampaign) => channel === "all" || pagesById.get(campaign.page_id)?.platform === channel;
  const since = (campaign: AdCampaign) => period === "all" || Date.parse(campaign.updated_at) >= now - (period === "week" ? 7 : 30) * 86_400_000;
  // The list filters on a deferred copy of the search: each keystroke updates the field at once, and the cards follow
  // when React has time (the cards themselves are memoised, so only the ones that change render again).
  const needle = deferredSearch.trim();
  const listing = displayCampaigns.filter((campaign) => byChannel(campaign) && since(campaign)
    && (!needle || campaign.title.includes(needle) || (pagesById.get(campaign.page_id)?.label ?? "").includes(needle))
    && (archived ? !!campaign.archived_at : !campaign.archived_at && (filter === "all"
      || filter === "drafts" && campaign.status === "draft"
      || filter === "action" && needsAction(campaign)
      || filter === "active" && activeStatuses.has(campaign.status)
      || filter === "closed" && closedStatuses.has(campaign.status))));
  const reports = displayCampaigns.filter((campaign) => byChannel(campaign) && (campaign.report || campaign.receipt || campaign.delivered_orders)
    && (period === "all" || Date.parse(campaign.report?.created_at ?? campaign.receipt?.settled_at ?? campaign.updated_at) >= now - (period === "week" ? 7 : 30) * 86_400_000));
  const statement = displayCampaigns.filter((campaign) => campaign.receipt || campaign.quote && activeStatuses.has(campaign.status));
  const featured = pending[0] ?? active[0];
  const channels = <Segmented label="المنصة الإعلانية" options={platforms} value={channel} onChange={setChannel} />;
  const divider = <View style={[styles.divider, { backgroundColor: color.line }]} />;
  const adsRootBanner = operation ? <AdWait action={operation} /> : error && !composing ? <AdOutcome meaning="problem" label={error} />
    : loadError ? <Banner tone="warning" message={loadError} action={{ title: "تحديث", onPress: () => void refresh() }} /> : null;
  const resultBanner = connectResult && <View testID="ads-connect-result">
    <AdOutcome {...simulationOutcome[connectResult]} />
  </View>;
  // The browser without the review journey's login: adding by link is the way in, and the entries say so.
  const byLinkOnly = linkOnly(Platform.OS, metaAppBuilt);
  const pageOverlay = pageSheet?.kind === "connect" ? <ConnectSheet platform={pageSheet.platform}
    readiness={connectReadiness(availability, metaAppBuilt, metaAppBuilt && facebookAppInstalled(), Platform.OS)} view={connectView}
    returnsToDraft={pageSheet.origin.kind === "compose"} draftSaved={pageSheet.origin.kind === "compose" && !!pageSheet.origin.draftId}
    automaticAccess={!simulation && connectView?.phase === "ready" && canActivate(owner, connectView.record.attemptId)}
    onApproval={(id) => { approvalTarget.current = id; }}
    focusKey={pageSheet.focusKey}
    simulation={simulation} busy={busy} operation={operation} error={error}
    onBegin={() => beginFacebook()} onStop={() => void cancelConnect(owner)} onSave={saveChannels}
    onLinkInstagram={(pageKey) => beginFacebook(pageKey)}
    onSimulate={(scenario) => simulate(pageSheet.platform, scenario)}
    onManual={() => { void clearConnect(owner); setConnectView(null); openManual(pageSheet.platform); }}
    onFinish={closeSheet} />
    : pageSheet?.kind === "manual" ? <AdsPageRequestSheet busy={busy} operation={operation} error={error} initialPlatform={pageSheet.platform}
      onRequest={async (payload) => !!(await act("request_page", null, payload, "تم تسجيل طلب التفويض"))}
      onClose={() => { setPageSheet(undefined); setError(""); }} /> : null;

  if (composing) return <>
    <AdScene direction={direction} key={route.key} style={[styles.page, styles.composing]}>
      {operation ? <AdWait action={operation} /> : null}
      {resultBanner}
      <AdsWizard linkOnly={byLinkOnly} owner={owner} campaign={draft} pages={pages} catalog={catalog} settings={workspace.settings} wallet={workspace.wallet}
        busy={busy} operation={operation} error={error} hidden={hidden} onSave={saveWizard} onDelete={deleteDraft}
        onConnect={openConnect} select={selectIdentity && "key" in route && selectIdentity.key === route.key ? selectIdentity.pageId : undefined}
        onSelected={() => setSelectIdentity(undefined)} onClose={closeWizard} registerBack={registerWizardBack} />
    </AdScene>
    {pageOverlay}
  </>;

  const card = (campaign: AdCampaign) => <Card key={campaign.id} style={styles.toolCard}>
    <CampaignCard campaign={campaign} pageName={pagesById.get(campaign.page_id)?.label} now={now} onOpen={openCampaign} />
  </Card>;
  return <><AdScroll contentContainerStyle={styles.page} scroll={listScroll}
    onLayout={(e) => { size.current.viewport = e.nativeEvent.layout.height; applyPlace(); }}
    onContentSizeChange={(_w, h) => { size.current.content = h; applyPlace(); }}
    onScroll={(e) => { places.current = recordPlace(places.current, here.current, e.nativeEvent.contentOffset.y, restoreTo.current !== null); }}
    // Her finger always wins over an unfinished restore: a touch on native and on a touch screen on the web (where
    // onScrollBeginDrag never comes), a drag on native. A wheel or keyboard scroll waits at most for the settle timer.
    onTouchStart={endRestore}
    onScrollBeginDrag={endRestore}
    refreshControl={<RefreshControl refreshing={refreshing} tintColor={color.brand} onRefresh={() => { if (!guard.current) void refresh(); }} />}>
    <WebRefreshBar refreshing={refreshing} onRefresh={() => { if (!guard.current) void refresh(); }} />
    {mainTab && <SceneTabs label="أقسام إعلاناتي" items={tabs} value={mainTab} onChange={go} disabled={busy} />}
    {adsRootBanner}
    {resultBanner}
    {!enabled && <Banner tone="info" message="تم إيقاف استقبال الطلبات الجديدة. تابعي الحملات والتمويل المسجل." />}
    <AdScene key={tab ?? detail?.id ?? "missing"} direction={direction} style={styles.group}>
      {tab === "home" && <View style={styles.group} testID="ads-home">
        <AdsHero wallet={workspace.wallet} hidden={hidden} currency={currency} onToggle={toggleFunds} />
        {enabled && <AdButton title={identities.length ? "أنشئي إعلاناً" : "اربطي هويتكِ الإعلانية"} testID="ads-create"
          mark={identities.length ? "create" : "identity"} disabled={busy} onPress={create} />}
        {enabled && unsaved && <View testID="ads-local-resume-card"><Card style={styles.group}>
          <Txt kind="caption" tone="soft" style={styles.cardLabel}>مسودة غير محفوظة على جهازكِ</Txt>
          <Txt kind="heading" numberOfLines={2}>{unsaved.title || "إعلان بدون اسم"}</Txt>
          <Txt kind="small" tone="soft">{"آخر تعديل " + formatDate(new Date(unsaved.at).toISOString())}</Txt>
          <Button title="كمّلي المسودة" small testID="ads-local-resume" disabled={busy} onPress={() => compose(null)} />
        </Card></View>}
        {enabled && resumable && <View testID="ads-resume-card"><Card style={styles.group}>
          <Txt kind="caption" tone="soft" style={styles.cardLabel}>كمّلي من حيث وقفتِ</Txt>
          <Txt kind="heading" numberOfLines={2}>{resumable.title}</Txt>
          <Txt kind="small" tone="soft">{[pagesById.get(resumable.page_id)?.label, "آخر حفظ " + formatDate(resumable.updated_at)].filter(Boolean).join(" · ")}</Txt>
          <Button title="كمّلي المسودة" small testID="ads-resume" disabled={busy} onPress={() => compose(resumable.id)} />
        </Card></View>}
        {featured && <Card style={styles.toolCard}>
          <Txt kind="caption" tone="soft" style={[styles.cardLabel, styles.labelPad]}>{pending.length ? "بحاجة إلى إجراء منكِ" : "آخر حملة مفتوحة"}</Txt>
          <CampaignCard campaign={featured} pageName={pagesById.get(featured.page_id)?.label} now={now} onOpen={openCampaign} />
        </Card>}
        <SectionTitle title="إدارة الإعلانات" />
        <ToolRow standalone title="حملاتي" detail={active.length ? `${active.length} حملة مفتوحة` : "المسودات والطلبات والنتائج"} testID="ads-open-campaigns"
            icon={Megaphone} onPress={() => go("campaigns")} />
        <ToolRow standalone title="نتائج الحملات" detail="الأداء والطلبات المسلّمة" icon={ChartNoAxesColumn} testID="ads-open-results" onPress={() => go("results", "forward")} />
        <ToolRow standalone title="كشف التمويل" detail="الحجز والخصم والإيصالات" icon={Wallet} testID="ads-open-statement" onPress={() => go("statement", "forward")} />
        <ToolRow standalone title="صفحاتي وحساباتي" detail={identities.length ? `${identities.length} هوية مضافة` : "اربطي فيسبوك أو إنستغرام"} icon={Link2}
            testID="ads-open-pages" onPress={() => go("pages")} />
        <ToolRow standalone title="المساعدة" detail="الربط والتمويل ودعم الحملات" icon={CircleHelp} testID="ads-open-help" onPress={() => go("help", "forward")} />
      </View>}
      {tab === "pages" && <AdsPages pages={pages} enabled={enabled} busy={busy} operation={operation} error={error}
        automaticAccess={availability?.automaticAccess === true && !simulation && enabled && metaAppBuilt && facebookAppInstalled()}
        onApproval={(id) => { approvalTarget.current = id; }}
        onAddPage={() => openManual()} onConnect={openConnect} linkOnly={byLinkOnly} checkingMetaPage={checkingMetaPage} onCheckMeta={checkMeta}
        onConfirm={async (id) => !!(await act("page_confirm", id, {}, "أُرسلت الموافقة للتحقق"))}
        onDisconnect={async (id) => !!(await act("disconnect_page", id, {}, "أزيلت الصفحة من قائمة الإعلانات"))} />}
      {tab === "campaigns" && <>
        <SectionTitle title="حملاتي" />
        {enabled && <AdButton title="أنشئي إعلاناً" mark="create" testID="ads-create" disabled={busy} onPress={create} />}
        <Segmented label="حالة الحملة" options={filters} value={filter} onChange={(next) => { setArchived(false); setFilter(next); }} testID="ads-filters" />
        <Field label="ابحثي في الحملات" hideLabel placeholder="ابحثي باسم الإعلان أو الهوية" testID="ads-search" value={search} onChangeText={setSearch} maxLength={80} />
        {channels}
        <Segmented label="مدة آخر تحديث" options={periods} value={period} onChange={setPeriod} />
        {!listing.length && <Empty title={archived ? "لا حملات مؤرشفة" : "لا حملات في هذا العرض"}
          body={needle ? "جرّبي كلمة بحث أخرى أو امسحي البحث." : "تظهر الحملات والمسودات التي تطابق الفلاتر المختارة."} />}
        {listing.map(card)}
        <Button title={archived ? "عودي إلى الحملات" : "عرض المؤرشفة"} small variant="ghost" testID="ads-archived" onPress={() => setArchived((value) => !value)} />
      </>}
      {tab === "results" && <>
        <SectionTitle title="النتائج" />{channels}
        <Segmented label="مدة النتائج" options={periods} value={period} onChange={setPeriod} />
        {!reports.length && <Empty title="لا نتائج بعد" body="تظهر النتائج بعد تسجيل أول تقرير من Meta أو إسناد طلب مسلّم." />}
        {reports.length > 0 && <Button title="نزّلي النتائج CSV" small variant="secondary" testID="ads-export-csv" onPress={() => {
          void shareText(resultsCsv(reports, (c) => pagesById.get(c.page_id)?.label ?? "", campaignCurrency), "NatureCare-Ads-results.csv", "text/csv;charset=utf-8")
            .catch(() => setError("تعذّر تصدير النتائج على هذا الجهاز."));
        }} />}
        {reports.map((campaign) => <View key={campaign.id} style={styles.group}>
          {card(campaign)}
          <AdMetrics campaign={campaign} currency={campaignCurrency(campaign)} hidden={hidden} />
        </View>)}
      </>}
      {tab === "statement" && <>
        <SectionTitle title="كشف التمويل" />
        {workspace.wallet && <Card>
          <Row label="الرصيد المتاح" value={money(workspace.wallet.available, currency, hidden)} strong tone="brand" selectable numeric />
          <Row label="المحجوز للإعلانات" value={money(workspace.wallet.reserved, currency, hidden)} selectable numeric />
        </Card>}
        {!statement.length && <Empty title="لا حركات إعلانية بعد" body="بعد إرسال الطلب والموافقة على الحجز، يظهر الحجز هنا. وتظهر التسوية والإيصال عند الإقفال." />}
        {statement.map((campaign) => <Card key={campaign.id}>
          <CampaignCard campaign={campaign} pageName={pagesById.get(campaign.page_id)?.label} now={now} onOpen={openCampaign} />
          {campaign.receipt ? <>
            <Row label="الخصم النهائي" value={money(campaign.receipt.total, campaignCurrency(campaign), hidden)} selectable numeric />
            <Row label="المبلغ المحرّر" value={money(campaign.receipt.released, campaignCurrency(campaign), hidden)} selectable numeric />
          </> : campaign.quote && <Row label="الحجز" value={money(campaign.quote.total, campaignCurrency(campaign), hidden)} selectable numeric />}
        </Card>)}
      </>}
      {tab === "help" && <>
        <SectionTitle title="المساعدة" />
        <Card style={styles.toolCard}>
          <ToolRow title="مشكلة في حملة" detail="افتحي الحملة واختاري «أبلغي عن مشكلة»." icon={CircleHelp} onPress={() => go("campaigns")} />
          {divider}
          <ToolRow title="ربط صفحة أو حساب" detail="حالة الربط والتحقق من الصلاحيات" icon={Link2} onPress={() => go("pages")} />
        </Card>
        <Card style={styles.group}>
          <Txt kind="heading">كيف بيشتغل التمويل؟</Txt>
          <Txt kind="small" tone="soft">بتوافقي على سقف خصم واضح قبل الإرسال. بنحجز السقف من رصيدكِ، وبنخصم الصرف الفعلي عند الإقفال، والباقي بيرجع تلقائياً. ما في أي خصم فوق السقف بدون موافقتكِ.</Txt>
        </Card>
      </>}
      {detail && entry?.campaign === detail.id && <NoticeOffer entry={entry} campaign={detail} />}
      {detail && copied?.id === detail.id && canEdit(detail) && <View style={styles.group} testID="ads-details-local-copy">
        <AdOutcome meaning="attention" label="عندكِ تعديلات على جهازكِ ما انحفظت"
          detail={"آخر تعديل " + formatDate(new Date(copied.at).toISOString()) + " · ما بتنبعت مع الطلب قبل ما تنحفظ"} />
        <Button title="راجعي تعديلاتكِ" small testID="ads-details-local-review" disabled={busy} onPress={() => compose(detail.id)} />
      </View>}
      {detail && <AdsDetails key={detail.id} campaign={detail} page={pagesById.get(detail.page_id)} currency={campaignCurrency(detail)}
        available={workspace.wallet?.available} hidden={hidden} enabled={enabled} busy={busy} operation={operation} error={error}
        onEdit={() => compose(detail.id)}
        onSubmit={async () => {
          if (instant) { compose(detail.id); return false; }
          // Edits on the phone that the server does not have: sending from here would leave them out, so the wizard
          // opens with them restored, and she sends from there what she sees.
          if (await copyAt(owner, detail.id, detail) !== null) {
            toast.show({ title: "رجّعنا تعديلاتكِ اللي على جهازكِ", message: "راجعيها وأرسلي الطلب من هون.", meaning: "info" });
            compose(detail.id);
            return false;
          }
          return !!(await act("submit", detail.id, {}, "أُرسلت الحملة للمراجعة"));
        }}
        onAccept={(id) => approve(detail.id, id)}
        onCancel={async () => !!(await act("cancel", detail.id, {}, "تم إلغاء الطلب"))}
        onPause={async () => !!(await act("pause", detail.id, {}, "أُرسل طلب الإيقاف"))}
        onDuplicate={async () => {
          const duplicate = await act("duplicate", detail.id, {}, "أُنشئت مسودة جديدة");
          if (duplicate?.selected_id) compose(duplicate.selected_id);
          return !!duplicate;
        }}
        onArchive={async () => !!(await act(detail.archived_at ? "restore_archive" : "archive", detail.id, {},
          detail.archived_at ? "عادت الحملة إلى قائمتكِ" : "أُرشفت الحملة"))}
        onSupport={async (message) => !!(await act("support", detail.id, { message }, "أُرسلت ملاحظتكِ للدعم"))} />}
      {!tab && !detail && <Empty title={entry?.campaign && "id" in route && route.id === entry.campaign ? "هذه الحملة غير متاحة في حسابكِ" : "تعذّر فتح الحملة"}
        body={entry?.campaign && "id" in route && route.id === entry.campaign ? "قد تكون حُذفت أو تخص حساباً آخر. حملاتكِ كلها في «حملاتي»." : undefined}
        action={{ title: "عودي إلى حملاتكِ", onPress: () => go("campaigns") }} />}
    </AdScene>
  </AdScroll>{pageOverlay}</>;
}

/** Opened from a notice: which campaign this is (two campaigns of hers may wait for offers), and what became of the
 * offer the notice announced: still the one to review, replaced by a newer one, or no longer waiting. */
function NoticeOffer({ entry, campaign }: { entry: AdsEntry; campaign: AdCampaign }) {
  const color = usePalette();
  const current = campaign.quote;
  const message = !entry.quote ? undefined
    : current && current.id !== entry.quote ? `استُبدل العرض الذي وصلكِ${entry.version ? ` (النسخة ${entry.version})` : ""} بعرض أحدث${current.version ? ` (النسخة ${current.version})` : ""}. راجعي العرض الحالي قبل أي تأكيد.`
    : campaign.status !== "quoted" ? "لم يعد هذا العرض بانتظار موافقتكِ. تجدين حالة الحملة الآن في تفاصيلها." : undefined;
  return <View testID="ads-notice-offer" style={styles.noticeOffer}>
    <View style={styles.noticeName}>
      <FileText size={16} color={color.brand} aria-hidden />
      <Txt kind="small" tone="soft" style={styles.flex} numberOfLines={2}>الحملة: <Txt kind="small" style={styles.bold}>{campaign.title}</Txt></Txt>
    </View>
    {message && <Banner tone="info" message={message} />}
  </View>;
}

const CampaignCard = memo(function CampaignCard({ campaign, pageName, now, onOpen }: {
  campaign: AdCampaign; pageName?: string; now: number; onOpen: (campaign: AdCampaign) => void;
}) {
  const tracks = campaignTracks(campaign, now);
  return <View>
    <ToolRow title={campaign.title} detail={[pageName, campaign.updated_at && formatDate(campaign.updated_at)].filter(Boolean).join(" · ")}
      icon={FileText} testID={"ads-campaign-" + campaign.id} onPress={() => onOpen(campaign)} />
    <View style={styles.campaignState}>
      <StatusBadge campaign={campaign} />
      {tracks.next ? <Txt kind="caption" tone="brand">{tracks.next}</Txt> : null}
    </View>
  </View>;
});

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xxl, gap: space.md },
  composing: { flex: 1, paddingBottom: 0 },
  group: { gap: space.md },
  toolCard: { padding: space.xs, gap: 0 },
  cardLabel: { fontFamily: font.bold },
  labelPad: { paddingHorizontal: space.md, paddingTop: space.sm },
  campaignState: { paddingHorizontal: space.md, paddingBottom: space.sm, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: space.md },
  noticeOffer: { gap: space.sm },
  noticeName: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
});
