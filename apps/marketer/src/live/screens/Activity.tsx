import { TeamAnnouncement } from "../storefront/TeamAnnouncement";
import { supervisorApp } from "../variant";
import { TeamChat } from "../storefront/TeamChat";
import { damascusDay } from "../storefront/calendar";
import { useSound } from "../../sound/SoundProvider";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { UsersRound, Bell, CalendarClock, ChevronDown, ChevronLeft, CircleCheck, Link2, Megaphone, PackageCheck, ReceiptText, Tag, Undo2, Wallet, X, type LucideIcon, PackageSearch } from "lucide-react-native";
import Animated, { FadeIn, FadeInUp, ReduceMotion } from "react-native-reanimated";
import { FlashList, type ViewToken } from "@shopify/flash-list";
import { RefreshControl, Segmented, SkeletonBlock } from "@naturecare/ui";
import { Banner, Button, Card, Empty, Txt } from "../../design/kit";
import { BrandLoading } from "../../design/BrandLoading";
import { useFeedback } from "../../design/Feedback";
import { ValuePulse } from "../../design/ValuePulse";
import { moveFocus } from "../../design/moveFocus";
import { useReducedMotionSetting } from "../../design/motion";
import { continuous, font, radius, space, touch } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { useIconStyle } from "../../design/icons";
import { requestRpc } from "../api";
import type { Order } from "../model";
import type { Activity, Followup, Notice, NoticeKind } from "../storefront/activity";
import { ContactButtons } from "../storefront/ContactButtons";
import { noticeCategory, inboxEmpty, maskAmounts, noticeActionLabel, noticeCount, noticeKinds, noticeTarget, noticeTime, presentNotice, restoreRow,
  type NoticeTarget, type NoticeViewMemory } from "../storefront/noticePresentation";
import { IconButton, rtlRow, Sheet, useSheetClose } from "../storefront/controls";
import { WebRefreshButton } from "../storefront/WebRefresh";

function noticeDay(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "إشعارات سابقة";
  const today = damascusDay(), day = damascusDay(date);
  if (day === today) return "اليوم";
  const yesterday = new Date(today + "T12:00:00Z"); yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return day === damascusDay(yesterday) ? "أمس" : new Intl.DateTimeFormat("ar-SY", { weekday: "long", month: "long", day: "numeric", timeZone: "Asia/Damascus" }).format(date);
}

const kindIcons: Record<NoticeKind, LucideIcon> = { team: UsersRound, order: PackageCheck, pickup: ReceiptText, points: CircleCheck, offer: Tag, update: CalendarClock, system: Bell, product: PackageSearch };
const eventIcons: Record<NoticeKind | "returned" | "paid" | "ad" | "adPages", LucideIcon> = { ...kindIcons, returned: Undo2, paid: Wallet, ad: Megaphone, adPages: Link2 };
/** The icon of the event itself, where the words tell it apart (a return is not a delivery, an offer is not news). */
function eventIcon(notice: Notice, target?: NoticeTarget): keyof typeof eventIcons {
  if (notice.kind === "order" && notice.body.startsWith("مرتجع")) return "returned";
  if (notice.kind === "pickup" && notice.body === "تم صرف الطلب") return "paid";
  if (target?.kind === "announcement") return "ad";
  if (target?.kind === "ads_campaign" || target?.kind === "ads") return "ad";
  if (target?.kind === "ads_pages") return "adPages";
  if (noticeCategory(notice) === "team") return "team";
  return notice.kind in kindIcons ? notice.kind : "system";
}
const readFilters = (unread: number) => [
  { key: "all" as const, label: "الكل" },
  { key: "unread" as const, label: "غير المقروء", accessibilityLabel: unread ? `غير المقروء، ${unread}` : "غير المقروء" },
  { key: "read" as const, label: "المقروء" },
];
type Item = { type: "day"; key: string; label: string } | { type: "notice"; key: string; notice: Notice };

export function ActivityScreen({ activity, reload, open, markAll, loading = false, loadError = "", memory, onMemoryChange, hideAmounts = false, ads = false, openWatches }: {
  memory?: NoticeViewMemory; onMemoryChange?: (value: NoticeViewMemory) => void;
  activity?: Activity; loading?: boolean; loadError?: string; reload: () => Promise<void>;
  /** Opens where the notice leads; false when she cancelled on the way (the wallet lock), so it stays as it was. */
  open: (notice: Notice, target?: NoticeTarget) => Promise<boolean | void>;
  /** Marks read every notice up to the newest one on her screen (a notice arriving meanwhile stays unread). */
  markAll: (until?: string) => Promise<void>;
  hideAmounts?: boolean;
  /** «إعلاناتي» is open to her account: ad notices lead to their campaign, offer, pages or list. */
  ads?: boolean;
  /** Opens «تنبيهات التوفّر» (her «نبّهيني عند التوفّر» requests: edit the place, cancel, open the product). */
  openWatches?: () => void;
}) {
  const color = usePalette();
  const tick = useFeedback();
  const reduced = useReducedMotionSetting();
  const animatedIcons = useIconStyle() === "animated";
  const [filter, setFilter] = useState<NoticeViewMemory["filter"]>(memory?.filter ?? "all");
  const [kind, setKind] = useState<NoticeKind | undefined>(memory?.kind);
  const [announcement,setAnnouncement] = useState<{revision?:string}>();
  const [chat, setChat] = useState<{ member?: string; team?: string; thread?: string }>();
  const [choosing, setChoosing] = useState(false);
  const list = useRef<React.ComponentRef<typeof FlashList<Item>>>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pulling, setPulling] = useState(false);
  const running = useRef(false);
  const [older, setOlder] = useState<Notice[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [fetchingOlder, setFetchingOlder] = useState(false);
  // The row to return to (memory), applied once the rows are there; then the row TalkBack is moved to.
  const restoring = useRef(memory?.anchor);
  const [focusId, setFocusId] = useState<string>();
  // The latest choices, for the callbacks the list keeps (it must not be handed a new one on every render).
  const state = useRef({ filter, kind, anchor: memory?.anchor, onMemoryChange });
  useEffect(() => { state.current = { ...state.current, filter, kind, onMemoryChange }; }, [filter, kind, onMemoryChange]);
  const remember = useCallback((anchor: NoticeViewMemory["anchor"]) => {
    state.current.anchor = anchor;
    const { filter: f, kind: k, onMemoryChange: write } = state.current;
    write?.({ filter: f, kind: k, anchor });
  }, []);

  const sound = useSound();
  async function act(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setError("");
    setBusy(true);
    try { await action(); } catch (problem) { setError((problem as Error).message); }
    finally { running.current = false; setBusy(false); }
  }
  const notices = useMemo(() => {
    const known = new Set(activity?.notices.map((notice) => notice.id));
    return [...(activity?.notices ?? []), ...older.filter((notice) => !known.has(notice.id))];
  }, [activity, older]);
  async function olderPage() {
    const cursor = notices[notices.length - 1];
    if (!cursor) return;
    setFetchingOlder(true);
    const { data, error } = await requestRpc("marketer_notice_history", { p_before: cursor.created_at, p_id: cursor.id }).finally(() => setFetchingOlder(false));
    if (error) throw Error("تعذّر تحميل الإشعارات الأقدم. أعيدي المحاولة.");
    if (!Array.isArray(data)) throw Error("تعذّرت قراءة سجل الإشعارات.");
    const page = data as Notice[];
    setOlder((previous) => [...previous, ...page.filter((notice) => !notices.some((existing) => existing.id === notice.id))]);
    setExhausted(page.length < 100);
  }
  async function refreshInbox() {
    await reload();
    setOlder([]);
    setExhausted(false);
  }
  async function pull() {
    setPulling(true);
    sound("refresh_pull");
    let fresh = false;
    try { await act(async () => { await refreshInbox(); fresh = true; }); } finally { setPulling(false); }
    if (fresh) sound("refresh_done");
  }
  async function readAll() {
    const until = notices[0]?.created_at;
    await markAll(until);
    const stamp = new Date().toISOString();
    setOlder((previous) => previous.map((notice) => ({ ...notice, read_at: notice.read_at ?? stamp })));
  }
  async function openNotice(notice: Notice, target?: NoticeTarget) {
    remember({ id: notice.id, at: notice.created_at });
    // The exact revision confirms its own notice after its body is actually displayed.
    if (target?.kind === "announcement") { setAnnouncement(target); return; }
    if (await open(notice, target) === false) return;
    if (target?.kind === "chat") setChat(target);
    setOlder((previous) => previous.map((item) => item.id === notice.id ? { ...item, read_at: item.read_at ?? new Date().toISOString() } : item));
  }
  const byRead = useMemo(() => notices.filter((notice) => filter === "all" || !!notice.read_at === (filter === "read")), [notices, filter]);
  const entries = useMemo(() => byRead.filter((notice) => !kind || noticeCategory(notice) === kind), [byRead, kind]);
  const items = useMemo(() => {
    const rows: Item[] = [];
    let day = "";
    for (const notice of entries) {
      const label = noticeDay(notice.created_at);
      if (label !== day) { rows.push({ type: "day", key: "day:" + label + ":" + notice.id, label }); day = label; }
      rows.push({ type: "notice", key: notice.id, notice });
    }
    return rows;
  }, [entries]);
  // Keep the team filter as an entry to announcements even when their bell rows are on an older page.
  const kindCounts = useMemo(() => {
    const counts = new Map<NoticeKind, number>();
    for (const notice of byRead) counts.set(noticeCategory(notice), (counts.get(noticeCategory(notice)) ?? 0) + 1);
    return (Object.keys(noticeKinds) as NoticeKind[]).filter((key) => (!supervisorApp && key === "team") || counts.has(key) || key === kind || notices.some((n) => noticeCategory(n) === key))
      .map((key) => ({ key, count: counts.get(key) ?? 0 }));
  }, [byRead, kind, notices]);

  // Back from a record, or a refresh: the row she left, or the nearest remaining one when it has left the filter.
  useEffect(() => {
    const target = restoring.current;
    if (!target || !entries.length) return;
    restoring.current = undefined;
    const index = restoreRow(entries, target);
    if (index < 0) return;
    const row = entries[index];
    const at = items.findIndex((item) => item.type === "notice" && item.notice.id === row.id);
    // The day heading above it stays in view with it.
    const scrollTo = Math.max(0, at - (at > 0 && items[at - 1].type === "day" ? 1 : 0));
    requestAnimationFrame(() => list.current?.scrollToIndex({ index: scrollTo, animated: false }));
    setFocusId(row.id);
  }, [entries, items]);

  function chooseRead(next: NoticeViewMemory["filter"]) {
    tick();
    setFilter(next);
    state.current = { ...state.current, filter: next, anchor: undefined };
    onMemoryChange?.({ filter: next, kind, anchor: undefined });
  }
  function chooseKind(next?: NoticeKind) {
    setKind(next);
    state.current = { ...state.current, kind: next, anchor: undefined };
    onMemoryChange?.({ filter, kind: next, anchor: undefined });
  }
  // The first row fully on screen is where she is reading (kept for a refresh, a record opened, the centre closed).
  const viewable = useCallback(({ viewableItems }: { viewableItems: ViewToken<Item>[] }) => {
    const first = viewableItems.find((token) => token.item?.type === "notice" && token.isViewable);
    if (first?.item?.type === "notice") remember({ id: first.item.notice.id, at: first.item.notice.created_at });
  }, [remember]);

  const unread = activity?.unread ?? 0;
  const failed = !!(error || loadError);
  const empty = inboxEmpty({ failed: failed && !activity, filter, kind, total: notices.length });
  const emptyAction = empty.action === "all" ? { title: "عرض الكل", onPress: () => chooseRead("all") }
    : empty.action === "clear" ? { title: "مسح الفلتر", onPress: () => chooseKind(undefined) }
    : { title: empty.action === "retry" ? "إعادة المحاولة" : "تحديث الإشعارات", onPress: () => void act(refreshInbox) };
  const refreshing = (loading || busy) && !!activity && !pulling;
  const kindLabel = kind ? noticeKinds[kind] : "كل الأنواع";

  // The header stays above the list: choosing a read state or a type never scrolls the choices away.
  const header = <View style={[styles.pinned, { borderColor: color.line }]}>
    <Segmented dense label="حالة القراءة" options={readFilters(unread)} value={filter} onChange={chooseRead} testID="notice-read-filter" />
    <View style={styles.tools}>
      <Pressable testID="notice-kind" accessibilityRole="button" accessibilityLabel={`النوع: ${kindLabel}`} accessibilityHint="يفتح قائمة أنواع الإشعارات"
        onPress={() => { tick(); setChoosing(true); }} hitSlop={4}
        style={({ pressed }) => [styles.kind, { borderColor: kind ? color.brand : color.lineStrong, backgroundColor: kind ? color.brandSoft : color.surface,
          transform: [{ scale: pressed && !reduced ? 0.97 : 1 }] }]}>
        <Txt kind="small" tone="soft">النوع:</Txt>
        <Txt kind="small" tone="brand" numberOfLines={1} style={styles.kindValue}>{kindLabel}</Txt>
        <ChevronDown size={16} color={color.brand} aria-hidden />
      </Pressable>
      {!!kind && <IconButton icon={X} label="مسح فلتر النوع" onPress={() => chooseKind(undefined)} />}
      {/* The count and the refresh mark share the row's free middle: never on a filter, never on a button. */}
      <View style={styles.status} accessibilityLiveRegion="polite">
        <ValuePulse value={entries.length}><Txt kind="caption" tone="soft" numeric numberOfLines={1} testID="notice-count">{activity ? noticeCount(entries.length) : " "}</Txt></ValuePulse>
        {refreshing && <View testID="notice-refreshing"><BrandLoading compact quiet size={18} label="نحدّث الإشعارات…" /></View>}
      </View>
      {!!unread && <Pressable accessibilityRole="button" accessibilityLabel="تعليم الجميع كمقروء" hitSlop={4}
        accessibilityHint={kind ? "يشمل كل الأنواع، لا هذا النوع وحده" : "يشمل الإشعارات المعروضة حتى الآن"} disabled={busy}
        onPress={() => void act(readAll)} style={({ pressed }) => [styles.readAll, pressed && { opacity: 0.7 }]}>
        <Txt kind="small" tone="brand" style={styles.bold}>قراءة الجميع</Txt>
      </Pressable>}
      {/* A computer refreshes here (a phone pulls the list); the row's own mark shows the refresh. Slim like the row's
          other controls, so the filters stay as tall and the first notice as high as on a phone. */}
      <WebRefreshButton quiet slim failed={failed} refreshing={pulling} onRefresh={() => void pull()} />
    </View>
    {chat && <TeamChat {...chat} close={() => { setChat(undefined); void act(refreshInbox); }} />}
    {announcement && <TeamAnnouncement initial={announcement.revision} hidden={hideAmounts}
      close={()=>{setAnnouncement(undefined);void act(refreshInbox);}}/>}
    {kind==="team" && !supervisorApp && <Button small icon={Megaphone} title="إعلانات الفريق" variant="secondary"
      testID="announcement-history" onPress={()=>setAnnouncement({})}/>}
    {!!openWatches && kind!=="team" && <Pressable testID="notice-watches" accessibilityRole="button" accessibilityLabel="تنبيهات التوفّر"
      accessibilityHint="يعرض طلبات «نبّهيني عند التوفّر» لتعديلها أو إلغائها" hitSlop={4}
      onPress={() => { tick(); openWatches(); }}
      style={({ pressed }) => [styles.watches, { borderColor: color.line, backgroundColor: color.surface, transform: [{ scale: pressed && !reduced ? 0.98 : 1 }] }]}>
      <Bell size={16} color={color.brand} aria-hidden />
      <Txt kind="small" tone="brand" numberOfLines={1} style={[styles.bold, { flexShrink: 0 }]}>تنبيهات التوفّر</Txt>
      <Txt kind="caption" tone="soft" numberOfLines={1} style={{ flexShrink: 1 }}>تعديلها أو إلغاؤها</Txt>
      <ChevronLeft size={16} color={color.brand} aria-hidden style={{ marginStart: "auto" }} />
    </Pressable>}
    {!!kind && !!unread && <Txt kind="caption" tone="faint" numberOfLines={1}>«قراءة الجميع» تشمل كل الأنواع، لا هذا النوع وحده.</Txt>}
    {failed && !!activity && <Banner tone="warning" message={error || loadError} action={{ title: "إعادة المحاولة", onPress: () => void act(refreshInbox) }} />}
  </View>;

  return <View style={styles.fill}>
    {header}
    {!activity && loading ? <View style={styles.skeletons} accessibilityRole="progressbar" accessibilityLabel="نحمّل الإشعارات">
      {Array.from({ length: 6 }, (_, i) => <RowSkeleton key={i} />)}
    </View> : <Animated.View key={filter + ":" + (kind ?? "")} entering={reduced ? undefined : FadeIn.duration(140)} style={styles.fill}>
      <FlashList ref={list} data={items} keyExtractor={(item) => item.key} getItemType={(item) => item.type} style={styles.fill}
        contentContainerStyle={styles.page} maintainVisibleContentPosition={{ disabled: true }}
        viewabilityConfig={{ itemVisiblePercentThreshold: 90, minimumViewTime: 250 }} onViewableItemsChanged={viewable}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void pull()} tintColor={color.brand} colors={[color.brand]} />}
        ListEmptyComponent={<View style={styles.empty}><Empty title={empty.title} body={empty.body} action={emptyAction} /></View>}
        renderItem={({ item, index }) => {
          if (item.type === "day") return <Txt kind="small" tone="soft" accessibilityRole="header" style={[styles.day, index === 0 && { marginTop: 0 }]}>{item.label}</Txt>;
          const next = items[index + 1], previous = items[index - 1];
          return <NoticeRow notice={item.notice} hidden={hideAmounts} ads={ads} busy={busy} first={!previous || previous.type === "day"} last={!next || next.type === "day"}
            focus={focusId === item.notice.id} onFocused={() => setFocusId(undefined)} enter={animatedIcons && !reduced && index < 10 ? index : -1}
            onOpen={(target) => void act(() => openNotice(item.notice, target))} />;
        }}
        ListFooterComponent={<View style={styles.footer}>
          {activity && activity.notices.length >= 100 && !exhausted && (fetchingOlder
            ? <BrandLoading compact size={22} label="نحمّل الإشعارات الأقدم…" />
            : <Button title="تحميل إشعارات أقدم" variant="secondary" disabled={loading || busy} onPress={() => void act(olderPage)} />)}
        </View>} />
    </Animated.View>}
    {choosing && <KindSheet kinds={kindCounts} value={kind} total={byRead.length} onClose={() => setChoosing(false)} onChoose={chooseKind} />}
  </View>;
}

function NoticeRow({ notice, hidden, ads, busy, first, last, focus, onFocused, enter, onOpen }: {
  notice: Notice; hidden: boolean; ads: boolean; busy: boolean; first: boolean; last: boolean; focus: boolean; onFocused: () => void; enter: number;
  onOpen: (target?: NoticeTarget) => void;
}) {
  const color = usePalette();
  const node = useRef<React.ComponentRef<typeof View>>(null);
  const view = presentNotice(notice);
  const target = noticeTarget(notice, { ads });
  const action = noticeActionLabel(target, notice);
  const Icon = eventIcons[eventIcon(notice, target)];
  const unread = !notice.read_at;
  const pressable = !!target || unread;
  const time = noticeTime(notice.created_at);
  const heading = maskAmounts(view.heading, hidden);
  const detail = view.detail && maskAmounts(view.detail, hidden);
  const effect = view.effect && maskAmounts(view.effect, hidden);
  const offer = target?.kind === "ads_campaign" && action === "مراجعة العرض";
  useEffect(() => {
    if (!focus) return;
    // TalkBack and VoiceOver land on the row she came back to; in a browser the row takes the keyboard focus.
    moveFocus(node.current);
    onFocused();
  }, [focus, onFocused]);
  // TalkBack reads the row as one: its state, the event, what it says (amounts hidden as on screen), the time, the action.
  const category = noticeCategory(notice) === "team" ? "الفريق" : "";
  const spoken = [category, unread ? "غير مقروء" : "", heading, detail, effect, time ? "الساعة " + time : "", pressable ? action ?? "تحديد كمقروء" : ""]
    .filter(Boolean).join("، ");
  const body = <View style={styles.rowInner}>
    <View style={[styles.icon, { backgroundColor: unread ? color.brandSoft : color.surfaceAlt }]}>
      <Icon size={18} color={unread ? color.brand : color.inkSoft} aria-hidden />
    </View>
    <View style={styles.flex}>
      {!!category && <Txt kind="caption" tone="brand" style={styles.bold}>{category}</Txt>}
      <Txt kind="small" style={[styles.bold, { color: color.ink }]}>{heading}</Txt>
      {!!detail && <Txt kind="caption" tone="soft" numberOfLines={3}>{detail}</Txt>}
      {!!effect && <Txt kind="caption" tone="brand">{effect}</Txt>}
      {offer && <View style={[styles.action, { backgroundColor: color.brand }]}>
        <Txt kind="caption" tone="onBrand" style={styles.bold}>مراجعة العرض</Txt>
        <ChevronLeft size={14} color={color.onBrand} aria-hidden />
      </View>}
      {!offer && !!action && (target?.kind?.startsWith("ads") || noticeCategory(notice) === "team") && <Txt kind="caption" tone="brand" style={styles.bold}>{action}{"\u00A0‹"}</Txt>}
    </View>
    {/* The time and the unread mark fit beside the icon, so a one-line notice stays one icon tall. */}
    <View style={styles.trail}>
      <Txt kind="caption" tone="faint">{time}</Txt>
      {unread ? <View testID="notice-unread-dot" style={[styles.dot, { backgroundColor: color.gold }]} /> : null}
    </View>
    {target ? <ChevronLeft size={16} color={color.inkSoft} aria-hidden style={styles.chevron} /> : <View style={styles.chevronSpace} />}
  </View>;
  const line = !last && <View style={[styles.divider, { backgroundColor: color.line }]} />;
  const row = pressable ? <Pressable ref={node} testID={"notice-" + notice.id} accessibilityRole="button" accessibilityLabel={spoken}
    disabled={busy} onPress={() => onOpen(target)}
    style={({ pressed }) => [styles.row, { backgroundColor: pressed ? color.brandSoft : "transparent" }]}>{body}</Pressable>
    : <View ref={node} accessible accessibilityLabel={spoken} style={styles.row}>{body}</View>;
  return <Animated.View entering={enter >= 0 ? FadeInUp.duration(180).delay(Math.min(enter, 6) * 24).reduceMotion(ReduceMotion.System) : undefined}
    style={[styles.group, first && styles.groupTop, last && styles.groupEnd, { backgroundColor: color.surface, borderColor: color.line }]}>{row}{line}</Animated.View>;
}

/** A notice row while the inbox loads: the icon tile and two lines, the kit's placeholder (its light sweeps right to left and
 *  stops under reduced motion), the size of the rows that replace it. */
function RowSkeleton() {
  return <View style={[styles.rowInner, styles.row]}>
    <SkeletonBlock width={34} height={34} radius={12} style={styles.skeletonIcon} />
    <View style={[styles.flex, styles.skeletonLines]}>
      <SkeletonBlock width="70%" height={12} radius={6} />
      <SkeletonBlock width="45%" height={12} radius={6} />
    </View>
  </View>;
}

function KindSheet({ kinds, value, total, onClose, onChoose }: {
  kinds: { key: NoticeKind; count: number }[]; value?: NoticeKind; total: number; onClose: () => void; onChoose: (kind?: NoticeKind) => void;
}) {
  return <Sheet title="نوع الإشعار" onClose={onClose}>
    <KindOptions kinds={kinds} value={value} total={total} onChoose={onChoose} />
  </Sheet>;
}
function KindOptions({ kinds, value, total, onChoose }: { kinds: { key: NoticeKind; count: number }[]; value?: NoticeKind; total: number; onChoose: (kind?: NoticeKind) => void }) {
  const close = useSheetClose();
  const tick = useFeedback();
  const color = usePalette();
  const option = (key: NoticeKind | undefined, title: string, count: number) => {
    const active = value === key;
    const Icon = key ? kindIcons[key] : Bell;
    return <Pressable key={key ?? "all"} accessibilityRole="radio" accessibilityState={{ checked: active }} aria-checked={active}
      accessibilityLabel={`${title}، ${noticeCount(count)}`} testID={"notice-kind-" + (key ?? "all")}
      onPress={() => { tick(); onChoose(key); close(); }}
      style={({ pressed }) => [styles.option, { backgroundColor: active ? color.brandSoft : pressed ? color.surfaceAlt : "transparent", borderColor: active ? color.brand : color.line }]}>
      <Icon size={18} color={active ? color.brand : color.inkSoft} aria-hidden />
      <Txt kind="body" style={[styles.flex, active && styles.bold]}>{title}</Txt>
      <Txt kind="caption" tone="soft" numeric>{count}</Txt>
      <View style={[styles.radio, { borderColor: active ? color.brand : color.lineStrong }]}>{active && <View style={[styles.radioDot, { backgroundColor: color.brand }]} />}</View>
    </Pressable>;
  };
  return <View accessibilityRole="radiogroup" accessibilityLabel="نوع الإشعار" style={{ gap: space.xs }}>
    {option(undefined, "كل الأنواع", total)}
    {kinds.map(({ key, count }) => option(key, noticeKinds[key], count))}
  </View>;
}

export function FollowupCard({ task, order, confirm }: { task: Followup; order: Order; confirm: (task: Followup) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function finish() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try { await confirm(task); } catch (problem) { setError((problem as Error).message); }
    finally { running.current = false; setBusy(false); }
  }
  return <Animated.View entering={FadeInUp.duration(180).reduceMotion(ReduceMotion.System)}>
    <Card>
      <View style={styles.heading}>
        <Txt kind="heading" style={styles.flex}>لم يردّ الزبون</Txt>
        <ContactButtons name={order.customer_name} phone={order.customer_phone} orderNo={order.order_no} />
      </View>
      <Txt kind="small" tone="soft">طلب {order.order_no} · {order.customer_name}</Txt>
      {!!error && <Banner tone="warning" message={error} />}
      <Button title="أكّد الزبون الطلب" loading={busy} small onPress={() => void finish()} />
    </Card>
  </Animated.View>;
}
const styles = StyleSheet.create({
  fill: { flex: 1, width: "100%" },
  pinned: { paddingHorizontal: space.md, paddingTop: space.xs + 2, paddingBottom: space.xs, gap: space.xs + 2, borderBottomWidth: StyleSheet.hairlineWidth },
  // At 320 points with the largest text, a chosen type and unread notices, the pieces outgrow one line: «قراءة الجميع» and
  // the computer's refresh then wrap to a second line instead of running off the screen; the type's pill gives way first.
  tools: { ...rtlRow, flexWrap: "wrap", rowGap: space.xs, columnGap: space.xs },
  // 40dp tall with a 4dp slop all round: a 48dp target in a slimmer row.
  kind: { ...rtlRow, gap: space.xs, minHeight: touch - 8, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, maxWidth: "58%", flexShrink: 1 },
  kindValue: { fontFamily: font.bold, flexShrink: 1 },
  watches: { ...rtlRow, gap: space.xs, minHeight: touch - 8, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1 },
  readAll: { minHeight: touch - 8, justifyContent: "center", paddingHorizontal: space.sm, flexShrink: 0 },
  status: { ...rtlRow, flex: 1, minWidth: 0, gap: space.xs, paddingHorizontal: space.xs },
  page: { paddingHorizontal: space.md, paddingBottom: space.md, paddingTop: space.xs },
  skeletons: { padding: space.md, gap: 0 },
  day: { marginTop: space.md, marginBottom: space.xs, fontFamily: font.bold },
  // One surface per day: rows share it, divided by hairlines.
  group: { borderLeftWidth: 1, borderRightWidth: 1, overflow: "hidden", ...continuous },
  groupTop: { borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  groupEnd: { borderBottomWidth: 1, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  row: { paddingHorizontal: space.md, paddingVertical: space.sm + 2 },
  rowInner: { ...rtlRow, alignItems: "flex-start", gap: space.md },
  icon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 2 },
  trail: { alignItems: "center", gap: space.xs, minWidth: 40, paddingTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chevron: { alignSelf: "center" },
  chevronSpace: { width: 16 },
  action: { ...rtlRow, alignSelf: "flex-end", gap: 2, marginTop: space.xs, paddingHorizontal: space.md, minHeight: 32, borderRadius: radius.pill },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: space.md },
  skeletonIcon: { marginTop: 2 },
  skeletonLines: { gap: space.xs, alignItems: "flex-end" },
  empty: { paddingVertical: space.xl },
  footer: { gap: space.sm, paddingVertical: space.md },
  option: { ...rtlRow, gap: space.md, minHeight: touch + 4, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  heading: { ...rtlRow, gap: space.sm },
  bold: { fontFamily: font.bold },
  flex: { flex: 1, minWidth: 0 },
});
