import { ImageSlot, ViewportList } from "@naturecare/ui/src/ImageWindow";
// «طلباتي» (docs/customer-app-plan.ar.md §5.1, phase 4): her orders as compact cards, one tab at a time (الكل،
// الجارية، المكتملة، الملغاة). A card tells the order number, where the order is (words and an icon, never colour
// alone), what is in it, its total, its window when there is one, a return's badge, and the one thing to do next. The
// tab rides in the address and the place in the list is kept, so Back and a reload land where she was. Opening the list
// and switching tabs are near-instant: the cards are simply there; only the tabs' pill slides.
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Platform, View, useWindowDimensions, type ListRenderItem, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CalendarCheck, CalendarClock, ChevronLeft, ClipboardList, Info, ShoppingBag, WifiOff } from "lucide-react-native";
import { MeaningBadge } from "@naturecare/ui/src/Badge";
import { Segmented } from "@naturecare/ui/src/Segmented";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { StateGlyph } from "@naturecare/ui/src/StateGlyph";
import { StatePanel } from "@naturecare/ui/src/StatePanel";
import { meaningColors, useUITheme } from "@naturecare/ui/src/theme";
import type { StoreLine } from "../account";
import { arDigits, damascusDate, money, piecesText } from "../format";
import { underBar } from "../barShape";
import { leaf, round, segments } from "../identity";
import { NoticeBell } from "../NoticeBell";
import { Photo } from "../Photo";
import { appointmentWords, cardAction, emptyWords, returnsBadge, stageLook, stageNote, stageStep, stageTag, summaryText, summaryLines, cardTiles, TAB_LABELS, type OrderCard } from "../orders";
import { PageHeader, StageTag, StepLine, tabular } from "../orderParts";
import { ORDER_TABS, type OrdersTab } from "../route";
import type { ListState } from "../useOrders";
import { Column, Press, PrimaryButton, T, rtlRow } from "../ui";
import { PushSettingsRow } from "../PushNotice";

/** Where she was in each tab this visit; kept for a reload too (the tab's session storage). */
const scrolls = new Map<OrdersTab, number>();
const SCROLL_KEY = "naturecare.customer.orders.scroll.";
const web = Platform.OS === "web" && typeof window !== "undefined";
const readScroll = (tab: OrdersTab) => {
  if (scrolls.has(tab)) return scrolls.get(tab)!;
  try { return web ? Number(window.sessionStorage.getItem(SCROLL_KEY + tab) ?? 0) || 0 : 0; } catch { return 0; }
};
const keepScroll = (tab: OrdersTab, y: number) => {
  scrolls.set(tab, y);
  try { if (web) window.sessionStorage.setItem(SCROLL_KEY + tab, String(Math.round(y))); } catch { /* private mode: this visit only */ }
};

const LIST_MAX = 760;

export type OrdersProps = {
  tab: OrdersTab; setTab: (tab: OrdersTab) => void; state: ListState; retry: () => void; loadMore: () => void;
  openOrder: (id: string) => void; /** Absent when the bottom bar is there. */ back?: () => void; signIn: () => void; store: StoreLine | null; shop: () => void;
  /** Back to the list, or a reload: return to where she was in this tab. */
  restoreScroll: boolean; name?: string;
  openCart?: () => void; cartCount?: number;
};

export function OrdersScreen({ tab, setTab, state, retry, loadMore, openOrder, back, signIn, store, shop, restoreScroll, name }: OrdersProps) {
  const theme = useUITheme();
  const under = underBar(useSafeAreaInsets().bottom);
  const list = useRef<FlatList<OrderCard>>(null);
  // Where to put the list once its cards are tall enough: where she was (Back, a reload), or a tab's own place.
  const [first] = useState(() => (restoreScroll ? readScroll(tab) || null : null));
  const want = useRef<number | null>(first);
  const shownTab = useRef(tab);
  useEffect(() => {
    if (shownTab.current !== tab) { shownTab.current = tab; want.current = scrolls.get(tab) ?? 0; }
    if (want.current === 0) { want.current = null; list.current?.scrollToOffset({ offset: 0, animated: false }); }
  }, [tab, state.phase]);
  const onContent = useCallback((_: number, h: number) => {
    const y = want.current;
    if (y == null || h < y) return;
    want.current = null;
    list.current?.scrollToOffset({ offset: y, animated: false });
  }, []);

  // Her notifications row once she is known to be signed in, kept through a tab's loading (it reads its own state).
  const [signedIn, setSignedIn] = useState(state.phase === "ready");
  if (state.phase === "ready" && !signedIn) setSignedIn(true);
  else if (state.phase === "signedOut" && signedIn) setSignedIn(false);

  // Her name and store arrive after the list may: their line is kept from the first frame, so nothing below it moves.
  const header = (
    <Column style={{ maxWidth: LIST_MAX, gap: 12, paddingTop: 4, paddingBottom: 12 }}>
      <PageHeader title="طلباتي" subtitle={[name, store?.display_name].filter(Boolean).join("، ") || "\u00a0"} back={back}
        backLabel={store ? `رجوع إلى ${store.display_name}` : "رجوع"} testID="orders"><NoticeBell /></PageHeader>
      {/* An invitation beside what it is about, gone once she said yes: the switch itself lives in «حسابي». */}
      <PushSettingsRow active={signedIn} invite />
      {/* Nothing to sort before she is known. */}
      {state.phase !== "signedOut" && <Segmented label="عرض الطلبات" value={tab} onChange={setTab} maxInTrack={4} testID="orders-tabs" shape={segments}
        options={ORDER_TABS.map((key) => ({ key, label: TAB_LABELS[key], testID: `orders-tab-${key}` }))} />}
      {state.phase === "ready" && state.stale && <StaleBanner at={state.stale} retry={retry} />}
    </Column>
  );

  const renderItem = useCallback<ListRenderItem<OrderCard>>(({ item }) => <OrderRow order={item} open={openOrder} />, [openOrder]);

  let body: React.ReactNode = null;
  if (state.phase === "loading") body = <ListSkeleton slow={state.slow} />;
  else if (state.phase === "signedOut") body = (
    <StatePanel testID="orders-signed-out" icon={<ClipboardList size={28} color={theme.brand} />} title="ادخل لترى طلباتك"
      body="طلباتك محفوظة في حسابك. ادخل برقم موبايلك، ونعيدك إلى هنا."
      action={<PrimaryButton label="الدخول برقم الموبايل" onPress={signIn} testID="orders-sign-in" />} />
  );
  else if (state.phase === "failed") body = (
    // Wifi-off says the connection, and only the connection: a refusal or a server fault is the kit's problem glyph.
    <StatePanel testID="orders-failed" tone="problem" icon={state.kind === "offline"
      ? <View testID="orders-failed-offline"><WifiOff size={28} color={theme.danger} /></View>
      : <View testID="orders-failed-problem"><StateGlyph meaning="problem" size={30} /></View>}
      title={state.kind === "offline" ? "لا اتصال بالإنترنت" : "تعذّر فتح طلباتك"} body={state.message}
      action={<PrimaryButton label="حاول مجدداً" onPress={retry} testID="orders-retry" />} />
  );

  if (state.phase !== "ready") {
    return (
      <FlatList data={[] as OrderCard[]} renderItem={() => null} ListHeaderComponent={header} testID="orders"
        ListEmptyComponent={<Column style={{ maxWidth: LIST_MAX }}>{body}</Column>} contentContainerStyle={{ paddingBottom: under }} />
    );
  }
  const empty = emptyWords(tab, store?.display_name ?? null);
  return (
    <ViewportList ref={list} data={state.orders} keyExtractor={(o) => o.id} renderItem={renderItem} testID="orders"
      ListHeaderComponent={header} initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7}
      onScroll={(e) => keepScroll(tab, e.nativeEvent.contentOffset.y)} scrollEventThrottle={32} onContentSizeChange={onContent}
      accessibilityLabel={`طلباتي، ${TAB_LABELS[tab]}`}
      contentContainerStyle={{ paddingBottom: under }}
      ItemSeparatorComponent={Gap}
      ListEmptyComponent={
        <Column style={{ maxWidth: LIST_MAX }}>
          <StatePanel testID={`orders-empty-${tab}`} icon={<ClipboardList size={28} color={theme.brand} />} title={empty.title} body={empty.body}
            action={<PrimaryButton tone="soft" label={empty.action} testID="orders-empty-action"
              onPress={() => (empty.to === "shop" ? shop() : setTab(empty.to))} />} />
        </Column>
      }
      ListFooterComponent={state.orders.length ? <Footer state={state} loadMore={loadMore} /> : undefined} />
  );
}

const Gap = () => <View style={{ height: 12 }} />;

function Footer({ state, loadMore }: { state: Extract<ListState, { phase: "ready" }>; loadMore: () => void }) {
  const theme = useUITheme();
  return (
    <Column style={{ maxWidth: LIST_MAX, paddingTop: 16, gap: 8 }}>
      {state.next ? <>
        {state.more === "failed" && <T size={13} center color={theme.danger} accessibilityLiveRegion="polite">تعذّر تحميل المزيد. تحقّق من الاتصال وأعد المحاولة.</T>}
        <PrimaryButton tone="soft" label={state.more === "loading" ? "نحمّل المزيد…" : "تحميل المزيد"} disabled={state.more === "loading"}
          onPress={loadMore} testID="orders-more" />
      </> : <T size={12} center color={theme.inkSoft} testID="orders-end">هذه كل طلباتك في هذا التبويب.</T>}
    </Column>
  );
}

const TILE = 56;
/** What is in the order, at a glance, in the same room for one product or thirty (cardTiles). */
function Pictures({ images, lines, room }: { images: string[]; lines: number; room: number }) {
  const theme = useUITheme();
  const tile: ViewStyle = { width: TILE, height: TILE, ...leaf(14), borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" };
  return (
    <View style={[rtlRow, { gap: 6 }]}>
      {cardTiles(images, lines, room).map(({ uri, more }, i) => (
        <View key={i} style={tile}>
          {uri ? <ImageSlot uri={uri} style={{ width: TILE, height: TILE }}><Photo uri={uri} style={{ width: TILE, height: TILE }} /></ImageSlot> : !more && <ShoppingBag size={24} color={theme.brand} />}
          {more > 0 && <View testID="card-more" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: uri ? "rgba(8,52,29,0.72)" : "transparent" }}>
            <T size={16} bold fixed color={uri ? theme.onBrand : theme.brand} style={tabular}>+{arDigits(String(more))}</T>
          </View>}
        </View>
      ))}
    </View>
  );
}

/** One order as a card: the whole card is the one target (its action is the card's own words). From the top: which order and
 *  its state as a tag; how far it has come; what is in it; what she should know (its window, the captain's miss); the money
 *  and the way in. */
const OrderRow = memo(function OrderRow({ order, open }: { order: OrderCard; open: (id: string) => void }) {
  const theme = useUITheme();
  // A narrow phone keeps a total in the millions on one line beside the way in.
  const narrow = useWindowDimensions().width < 360;
  const action = cardAction(order);
  const badge = returnsBadge(order);
  const slot = order.tab === "active" ? appointmentWords(order.appointment) : null;
  const no = arDigits(String(order.order_no));
  const summary = arDigits(summaryText(order.summary));
  const whole = order.returns === "none";
  const amount = money(whole ? order.total : order.net);
  const note = slot ? null : stageNote(order), step = stageStep(order);
  const [first, second] = summaryLines(order.summary);
  const look = meaningColors(theme, stageLook(order.stage).tone);
  const spoken = [`طلب رقم ${no}`, order.stage_label, summary, `${whole ? "الإجمالي" : "الصافي"} ${amount}`, slot?.short, badge, action.label]
    .filter(Boolean).join("، ");
  return (
    <Column style={{ maxWidth: LIST_MAX }}>
      <Press onPress={() => open(order.id)} label={spoken} hint={action.hint} testID={`order-card-${order.id}`}
        style={{ backgroundColor: theme.surface, ...leaf(round.panel), borderWidth: 1, borderColor: theme.line, overflow: "hidden" }}>
        <View style={{ padding: 14, gap: 14 }}>
          <View style={[rtlRow, { justifyContent: "space-between", alignItems: "flex-start", gap: 8 }]}>
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <T size={17} bold numberOfLines={1} style={tabular}>طلب رقم {no}</T>
              <T size={13} color={theme.inkSoft} style={tabular}>{damascusDate(order.created_at)}</T>
            </View>
            <StageTag stage={order.stage} label={stageTag(order)} testID={`card-stage-${order.id}`} />
          </View>
          {step != null && <StepLine step={step} testID={`card-steps-${order.id}`} />}
          <View style={[rtlRow, { gap: 12 }]}>
            <Pictures images={order.images ?? []} lines={order.summary.lines} room={narrow ? 2 : 3} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              {/* Always three lines' room, so an order of thirty products stands as tall as an order of one. */}
              <View style={{ minHeight: 42 }}>
                <T size={14} bold numberOfLines={second ? 1 : 2} style={{ lineHeight: 21 }}>{arDigits(first)}</T>
                {!!second && <T size={14} bold={order.summary.lines === 2} color={order.summary.lines === 2 ? theme.ink : theme.inkSoft} numberOfLines={1} style={{ lineHeight: 21 }}>{arDigits(second)}</T>}
              </View>
              <T size={13} color={theme.inkSoft} numberOfLines={1}>{piecesText(order.summary.pieces)}</T>
            </View>
          </View>
          {(slot || note) && <View style={[rtlRow, { gap: 8, alignItems: "flex-start", padding: 10, ...leaf(12),
            backgroundColor: slot ? (slot.confirmed ? theme.brandSoft : theme.warningSoft) : theme.surfaceAlt }]} testID={slot ? `card-window-${order.id}` : `card-note-${order.id}`}>
            {slot ? (slot.confirmed ? <CalendarCheck size={18} color={theme.brand} /> : <CalendarClock size={18} color={theme.warning} />)
              : <Info size={18} color={stageLook(order.stage).tone === "info" ? theme.brand : look.ink} />}
            <T size={13} bold={!!slot} color={slot ? (slot.confirmed ? theme.brand : theme.warning) : theme.ink} style={[{ flex: 1, lineHeight: 20 }, tabular]}>{slot ? slot.short : note}</T>
          </View>}
          {badge && <MeaningBadge label={badge} meaning="info" icon testID={`card-returns-${order.id}`} />}
        </View>
        <View style={[rtlRow, { justifyContent: "space-between", gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: theme.surfaceAlt }]}>
          <View style={{ flexShrink: 1 }}>
            <T size={12} color={theme.inkSoft}>{whole ? "الإجمالي" : "الصافي بعد الإرجاع"}</T>
            <T size={narrow ? 16 : 18} bold color={theme.brand} style={tabular} testID={`card-total-${order.id}`}>{amount}</T>
          </View>
          <View style={[rtlRow, { gap: 4, minHeight: 40, paddingHorizontal: narrow ? 10 : 14, ...leaf(round.button), backgroundColor: order.tab === "active" ? theme.brand : theme.surface,
            borderWidth: 1, borderColor: order.tab === "active" ? theme.brand : theme.line }]}>
            <T size={14} bold color={order.tab === "active" ? theme.onBrand : theme.brand}>{action.label}</T>
            <ChevronLeft size={16} color={order.tab === "active" ? theme.onBrand : theme.brand} />
          </View>
        </View>
      </Press>
    </Column>
  );
});

function StaleBanner({ at, retry }: { at: string; retry: () => void }) {
  const theme = useUITheme();
  return (
    <Press onPress={retry} label="دون اتصال، نعرض آخر ما حفظناه. اضغط لإعادة المحاولة" testID="orders-stale"
      style={{ backgroundColor: theme.goldSoft, borderRadius: theme.radius.md, paddingHorizontal: 12, paddingVertical: 8 }}>
      <View style={[rtlRow, { gap: 8 }]}>
        <WifiOff size={16} color={theme.goldInk} />
        <T size={13} color={theme.goldInk} style={{ flex: 1 }}>دون اتصال. هذه آخر قائمة حفظناها ({damascusDate(at)}). اضغط لإعادة المحاولة.</T>
      </View>
    </Press>
  );
}

/** The cards' shape while the first page comes: number and date, the stage, the summary, the total and its action. */
function ListSkeleton({ slow }: { slow: boolean }) {
  const theme = useUITheme();
  return (
    <SkeletonRegion label="نحمّل طلباتك" style={{ gap: 12 }} testID="orders-loading">
      {slow && <T size={14} center color={theme.inkSoft} testID="orders-slow">الاتصال بطيء. ما زلنا نحمّل طلباتك…</T>}
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ backgroundColor: theme.surface, ...leaf(round.panel), borderWidth: 1, borderColor: theme.line, padding: 14, gap: 16 }}>
          <View style={[rtlRow, { justifyContent: "space-between" }]}><SkeletonBlock height={18} width="38%" /><SkeletonBlock height={32} width={104} radius={12} /></View>
          <View style={[rtlRow, { gap: 12 }]}><SkeletonBlock height={56} width={56} radius={14} /><View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}><SkeletonBlock height={14} width="85%" /><SkeletonBlock height={12} width="35%" /></View></View>
          <View style={[rtlRow, { justifyContent: "space-between" }]}><SkeletonBlock height={22} width="32%" /><SkeletonBlock height={40} width={116} radius={14} /></View>
        </View>
      ))}
    </SkeletonRegion>
  );
}
