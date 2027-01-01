// The notification centre (owner, 25 December 2026: as the marketer's and the supervisor's): everything that happened to
// her orders and her conversation, newest first under its day, with what she has not read marked in gold. It opens out of the
// bell over the page she is on, which stays as it was under it: the whole screen on a phone, a panel at the bell's side on a
// wide window. A notice leads to its order or its conversation, and Back from there returns here, to the same choice and
// place. The address is /notices, so the browser's Back closes it and a reload opens it again.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WatchList } from "./WatchNotices";
import { Animated, FlatList, Platform, Pressable, ScrollView, View, useWindowDimensions, type ListRenderItem } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckCheck, ChevronLeft, X } from "lucide-react-native";
import { StatePanel } from "@naturecare/ui/src/StatePanel";
import { NoticeBellMark } from "@naturecare/ui/src/NoticeBellMark";
import { Landing } from "@naturecare/ui/src/Landing";
import { Segmented } from "@naturecare/ui/src/Segmented";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { StateGlyph } from "@naturecare/ui/src/StateGlyph";
import { curve, duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { meaningColors, useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { arDigits, damascusTime } from "./format";
import { leaf, round, segments, type ViewNode } from "./identity";
import type { Origin } from "./NoticeBell";
import { NOTICE_KINDS, kindOfNotice, noNotices, noticeDays, noticeRoute, noticesText, noticeWords, shownNotices, unreadText, type Notice, type NoticeKind, type ReadFilter } from "./notices";
import { olderNotices, readAllNotices, readNotice, refreshNotices, useNotices } from "./noticeStore";
import { EventGlyph, tabular } from "./orderParts";
import { Over } from "./Over";
import { PushSettingsRow } from "./PushNotice";
import type { Route } from "./route";
import { Rail } from "./scroll";
import { Chip, IconButton, Press, PrimaryButton, T, rtlRow } from "./ui";
import { useDialogFocus } from "./useDialogFocus";

const WIDE = 840, PANEL = 460, IN = 340, OUT = 200;
type Row = { type: "day"; key: string; label: string } | { type: "notice"; key: string; notice: Notice; first: boolean; last: boolean };
/** What she chose and where she was, for the way back from a notice: hers for this visit, forgotten on a fresh opening. */
let kept: { read: ReadFilter; kind: NoticeKind | null; y: number } = { read: "all", kind: null, y: 0 };

export function NoticeCentre({ open, origin, returning, close, go, shop, signIn, settings }: {
  open: boolean; origin?: Origin; /** Back from a notice: the same choice and place. */ returning: boolean; close: () => void;
  go: (to: Route) => void; shop: () => void; signIn: () => void; settings?: () => void;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { width, height } = useWindowDimensions();
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const [fade] = useState(() => new Animated.Value(0));
  const panel = useRef<ViewNode>(null);
  const wide = width >= WIDE, left = 0, w = wide ? PANEL : width;
  const x = Math.min(w, Math.max(0, (origin?.x ?? 34) - left)), y = Math.min(height, Math.max(0, origin?.y ?? 80));
  // It opens as a circle out of the bell and goes back into it: the browser draws both off the main thread, from wherever
  // the other one had got to. Elsewhere, and with less motion, it fades.
  const drawn = useRef<{ animation: globalThis.Animation; from: number } | null>(null);
  const at = useRef({ x, y, w, height });
  useEffect(() => { at.current = { x, y, w, height }; });
  useLayoutEffect(() => {
    if (!mounted) return;
    const node = panel.current as unknown as HTMLElement | null;
    const run = Animated.timing(fade, { toValue: open ? 1 : 0, duration: reduced ? 120 : open ? duration.feedback : OUT, easing: ease.out, useNativeDriver: native });
    if (!reduced && Platform.OS === "web" && node?.animate) {
      const p = at.current, far = Math.ceil(Math.hypot(Math.max(p.x, p.w - p.x), Math.max(p.y, p.height - p.y)));
      const now = drawn.current ? getComputedStyle(node).clipPath : `circle(${open ? 0 : far}px at ${p.x}px ${p.y}px)`;
      drawn.current?.animation.cancel();
      const animation = node.animate([{ clipPath: now === "none" ? `circle(${far}px at ${p.x}px ${p.y}px)` : now }, { clipPath: `circle(${open ? far : 22}px at ${p.x}px ${p.y}px)` }],
        { duration: open ? IN : OUT, easing: `cubic-bezier(${curve.out.join(",")})`, fill: "both" });
      drawn.current = { animation, from: far };
      // Open, nothing clips it any more (a turned phone, a wider window).
      if (open) animation.onfinish = () => { if (drawn.current?.animation === animation) { animation.cancel(); drawn.current = null; } };
    }
    return landRun(run, () => { if (open) fade.setValue(1); else { drawn.current = null; setMounted(false); } }, open ? duration.feedback : OUT);
  }, [open, mounted, reduced, fade]);
  useDialogFocus(open && mounted, close, panel);
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const was = document.title;
    document.title = "الإشعارات · NatureCare";
    return () => { if (document.title === "الإشعارات · NatureCare") document.title = was; };
  }, [open]);
  if (!mounted) return null;
  return (
    <Over>
      <View style={{ position: (Platform.OS === "web" ? "fixed" : "absolute") as "absolute", top: 0, left: 0, width, height }} testID="notices-layer">
        {wide && <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: theme.scrim, opacity: fade }}>
          <Pressable style={{ flex: 1 }} onPress={close} accessibilityRole="button" accessibilityLabel="إغلاق الإشعارات" />
        </Animated.View>}
        <Animated.View ref={panel} tabIndex={-1} accessibilityViewIsModal accessibilityRole={"dialog" as never} accessibilityLabel="الإشعارات" testID="notices"
          style={{ position: "absolute", top: 0, bottom: 0, left, width: w, backgroundColor: theme.surface, outlineStyle: "none" as never, opacity: fade,
            ...(wide ? { borderTopRightRadius: theme.radius.lg, borderBottomRightRadius: theme.radius.lg, overflow: "hidden" } : {}) }}>
          <Centre {...{ returning, close, go, shop, signIn, settings }} />
        </Animated.View>
      </View>
    </Over>
  );
}

function Centre({ returning, close, go, shop, signIn, settings }: Pick<React.ComponentProps<typeof NoticeCentre>, "returning" | "close" | "go" | "shop" | "signIn" | "settings">) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const { phase, list, unread, problem, older, busy } = useNotices();
  const [read, setRead] = useState<ReadFilter>(returning ? kept.read : "all");
  const [kind, setKind] = useState<NoticeKind | null>(returning ? kept.kind : null);
  const want = useRef(returning ? kept.y : 0);
  const view = useRef<FlatList<Row>>(null);
  useEffect(() => { if (!returning) kept.y = 0; void refreshNotices(); }, [returning]);
  useEffect(() => { kept = { ...kept, read, kind }; }, [read, kind]);
  const all = useMemo(() => list ?? [], [list]);
  const byRead = useMemo(() => shownNotices(all, read, null), [all, read]);
  const shown = useMemo(() => shownNotices(byRead, "all", kind), [byRead, kind]);
  const rows = useMemo(() => noticeDays(shown).flatMap<Row>((day) => [{ type: "day", key: `day:${day.notices[0].id}`, label: day.label },
    ...day.notices.map((notice, i): Row => ({ type: "notice", key: notice.id, notice, first: i === 0, last: i === day.notices.length - 1 }))]), [shown]);
  const kinds = (Object.keys(NOTICE_KINDS) as NoticeKind[]).filter((k) => k === kind || all.some((n) => kindOfNotice(n) === k));
  const toTop = useCallback(() => { want.current = 0; kept.y = 0; view.current?.scrollToOffset({ offset: 0, animated: false }); }, []);
  const chooseRead = (value: ReadFilter) => { setRead(value); toTop(); };
  const chooseKind = (value: NoticeKind | null) => { setKind(value); toTop(); };
  const openNotice = useCallback((n: Notice) => {
    if (!n.read_at) readNotice(n.id);
    const to = noticeRoute(n);
    if (to) go(to);
  }, [go]);
  const renderItem = useCallback<ListRenderItem<Row>>(({ item }) => (item.type === "day"
    ? <T size={13} bold color={theme.inkSoft} accessibilityRole="header" style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>{item.label}</T>
    : <NoticeRow {...item} open={openNotice} />), [openNotice, theme.inkSoft]);
  const empty = noNotices(all.length, read, kind);
  const known = phase === "ready";
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={[rtlRow, { minHeight: 64, paddingHorizontal: 16, gap: 12, justifyContent: "space-between" }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={22} bold accessibilityRole="header" numberOfLines={1}>الإشعارات</T>
          {known && <T size={13} color={theme.inkSoft} accessibilityLiveRegion="polite" testID="notices-unread">{unreadText(unread)}</T>}
        </View>
        <IconButton label="إغلاق الإشعارات" onPress={close} testID="notices-close"><X size={22} color={theme.ink} /></IconButton>
      </View>
      {known && all.length > 0 && <View style={{ gap: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: theme.line }}>
        <View style={{ paddingHorizontal: 16 }}>
          <Segmented dense label="حالة القراءة" value={read} onChange={chooseRead} testID="notices-read" shape={segments} options={[
            { key: "all", label: "الكل", testID: "notices-read-all-kinds" },
            { key: "unread", label: "غير المقروء", testID: "notices-read-unread" },
            { key: "read", label: "المقروء", testID: "notices-read-read" }]} />
        </View>
        {kinds.length > 1 && <Rail selected={`notices-kind-${kind ?? "all"}`} label="نوع الإشعار">
          <View testID="notices-kind-all"><Chip label={`كل الأنواع ${arDigits(String(byRead.length))}`} selected={!kind} onPress={() => chooseKind(null)} /></View>
          {kinds.map((k) => <View key={k} testID={`notices-kind-${k}`}><Chip label={`${NOTICE_KINDS[k]} ${arDigits(String(shownNotices(byRead, "all", k).length))}`} selected={kind === k} onPress={() => chooseKind(k)} /></View>)}
        </Rail>}
        {/* It keeps its place when there is nothing left to read, so the list does not jump under her finger. */}
        <View style={[rtlRow, { minHeight: 44, paddingHorizontal: 16, justifyContent: "space-between", gap: 8 }]}>
          <T size={13} color={theme.inkSoft} accessibilityLiveRegion="polite" testID="notices-shown">{shown.length ? noticesText(shown.length) : " "}</T>
          {unread > 0 && <Press onPress={() => void readAllNotices()} disabled={busy} label="قراءة الجميع" hint={kind ? "يشمل كل الأنواع، لا هذا النوع وحده" : undefined} testID="notices-settle"
            style={{ paddingHorizontal: 12, backgroundColor: theme.brandSoft, ...leaf(14) }}>
            <View style={[rtlRow, { gap: 6 }]}><CheckCheck size={18} color={theme.brand} /><T size={14} bold color={theme.brand}>قراءة الجميع</T></View>
          </Press>}
        </View>
      </View>}
      {known && !!problem && <Pressable onPress={() => void refreshNotices()} accessibilityRole="button" testID="notices-problem"
        style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 8, backgroundColor: theme.goldSoft }}>
        <T size={13} color={theme.goldInk} accessibilityLiveRegion="polite">{problem} اضغط لإعادة المحاولة.</T>
      </Pressable>}
      {phase === "guest" ? <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom }}><View style={{paddingHorizontal:16}}><WatchList go={go} /></View><Middle><StatePanel testID="notices-guest" icon={<Mark />} title="ادخل لترى إشعاراتك"
          body="حين يخرج طلبك أو يتحدّد موعده أو يصلك رد من المعرض، تجده هنا أولاً." action={<PrimaryButton label="الدخول برقم الموبايل" onPress={signIn} testID="notices-sign-in" />} /></Middle></ScrollView>
        : phase === "loading" ? <Skeletons />
        : phase === "failed" ? <ScrollView contentContainerStyle={{ flexGrow: 1 }}><View style={{paddingHorizontal:16}}><WatchList go={go} /></View><Middle><StatePanel testID="notices-failed" tone="problem" icon={<StateGlyph meaning="problem" size={30} />} title="تعذّر فتح إشعاراتك" body={problem ?? ""}
            action={<PrimaryButton label="حاول مجدداً" onPress={() => void refreshNotices()} testID="notices-retry" />} /></Middle></ScrollView>
        : <Landing key={`${read}:${kind}`} ms={140} style={{ flex: 1 }}>
          <FlatList ref={view} data={rows} keyExtractor={(r) => r.key} renderItem={renderItem} testID="notices-list" initialNumToRender={14} windowSize={9}
            onScroll={(e) => { if (!want.current) kept.y = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={32}
            onContentSizeChange={(_, h) => { const to = want.current; if (to && h >= to) { want.current = 0; view.current?.scrollToOffset({ offset: to, animated: false }); } }}
            ListHeaderComponent={<View style={{ paddingHorizontal: 16, paddingTop: 12 }}><PushSettingsRow active invite />{read === "all" && !kind && <WatchList go={go} />}</View>}
            ListEmptyComponent={<Middle><StatePanel testID="notices-empty" icon={<Mark />} title={empty.title} body={empty.body}
              action={<PrimaryButton tone="soft" label={empty.action === "shop" ? "تصفّح المعرض" : "عرض الكل"} testID="notices-empty-action"
                onPress={() => { if (empty.action === "shop") shop(); else { setKind(null); chooseRead("all"); } }} />} /></Middle>}
            ListFooterComponent={<View style={{ padding: 16, gap: 12, paddingBottom: 24 + insets.bottom }}>
              {older === "failed" && <T size={13} center color={theme.danger} accessibilityLiveRegion="polite">تعذّر تحميل الإشعارات الأقدم. حاول مجدداً.</T>}
              {older !== "end" && all.length > 0 && <PrimaryButton tone="soft" label={older === "loading" ? "نحمّل الأقدم…" : "تحميل إشعارات أقدم"} disabled={older === "loading"} onPress={() => void olderNotices()} testID="notices-older" />}
              {!!settings && all.length > 0 && <Press onPress={settings} label="إعدادات الإشعارات" testID="notices-settings" style={{ alignItems: "center" }}><T size={14} bold color={theme.brand}>إعدادات الإشعارات</T></Press>}
            </View>} contentContainerStyle={{ flexGrow: 1 }} />
        </Landing>}
    </View>
  );
}

const Middle = ({ children }: { children: React.ReactNode }) => <View style={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 24 }}>{children}</View>;
/** The bell of an empty centre bows once as it shows. */
function Mark() {
  const theme = useUITheme();
  const [seq, setSeq] = useState(0);
  useEffect(() => { const timer = setTimeout(() => setSeq(1), IN); return () => clearTimeout(timer); }, []);
  return <NoticeBellMark motion="greet" seq={seq} color={theme.brand} size={34} />;
}

const NoticeRow = React.memo(function NoticeRow({ notice, first, last, open }: { notice: Notice; first: boolean; last: boolean; open: (n: Notice) => void }) {
  const theme = useUITheme();
  const words = noticeWords(notice), to = noticeRoute(notice), unread = !notice.read_at;
  const c = meaningColors(theme, words.tone), time = damascusTime(notice.created_at);
  const r = round.panel, small = 7;
  return (
    <Pressable onPress={() => open(notice)} disabled={!to && !unread} accessibilityRole="button" testID={`notice-${notice.id}`}
      accessibilityLabel={[unread ? "غير مقروء" : "", words.heading, words.detail, `الساعة ${time}`].filter(Boolean).join("، ")}
      style={({ pressed }) => [rtlRow, { marginHorizontal: 16, padding: 12, gap: 12, alignItems: "flex-start", minHeight: 72, borderColor: theme.line, borderLeftWidth: 1, borderRightWidth: 1,
        borderTopWidth: 1, borderBottomWidth: last ? 1 : 0, backgroundColor: pressed ? theme.surfaceAlt : theme.surface,
        borderTopLeftRadius: first ? r : 0, borderTopRightRadius: first ? r : 0, borderBottomRightRadius: last ? r : 0, borderBottomLeftRadius: last ? small : 0 }]}>
      <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: unread ? c.fill : theme.surfaceAlt, ...leaf(14) }}>
        <EventGlyph name={words.icon} size={20} color={unread ? c.ink : theme.inkSoft} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={15} bold={unread} style={{ lineHeight: 22 }}>{words.heading}</T>
        {!!words.detail && <T size={13} color={theme.inkSoft} numberOfLines={3} style={[{ lineHeight: 20 }, tabular]}>{words.detail}</T>}
      </View>
      <View style={{ alignItems: "center", gap: 8, paddingTop: 3 }}>
        <T size={12} color={theme.inkSoft} style={tabular}>{time}</T>
        {unread ? <View testID="notice-dot" style={{ width: 10, height: 10, borderRadius: 5, borderBottomLeftRadius: 2, backgroundColor: theme.gold }} />
          : to ? <ChevronLeft size={16} color={theme.inkSoft} /> : null}
      </View>
    </Pressable>
  );
});

function Skeletons() {
  return (
    <SkeletonRegion label="نحمّل إشعاراتك" style={{ paddingHorizontal: 16, paddingTop: 16, gap: 18 }} testID="notices-loading">
      {[0, 1, 2, 3, 4].map((i) => <View key={i} style={[rtlRow, { gap: 12, padding: 12 }]}>
        <SkeletonBlock width={44} height={44} radius={14} />
        <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}><SkeletonBlock height={15} width="62%" /><SkeletonBlock height={12} width="88%" /></View>
      </View>)}
    </SkeletonRegion>
  );
}
