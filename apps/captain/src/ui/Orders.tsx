// «الطلبات»: every order he has, one state at a time, area by area as he walks them. What arrives waits behind one line over the list and never
// moves it under his finger. Searching reads across every state and gives him back the place he left. The windows of the list (its states, its
// view and order) and his own order of it stand at the end.
import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { type Animated as Core, type FlatList, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { ViewportList } from "@naturecare/ui/src/ImageWindow";
import { Drawn } from "./Drawn";
import Animated, { FadeOut, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import Svg, { Rect } from "react-native-svg";
import { Glide, GlideList, GlideMark,
  AreaHead, Chip, FOLD_SEEN, FoldCell, Ground, L, LeafButton, LeafIcon, Lit, Note, PageList, PageScroll, PageTool, PaperPage, Pinch, Row, Rows, SearchField, Section, Segments, Squeeze, Strip, Stub, TitlePair,
  leaf, springOf, useFolding, useLeaf, useLetters, useGutter, type LeafSegment, type PageRefresh,
} from "@naturecare/ui";
import type { AreaGroup } from "../domain/operations34";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { alike } from "../domain/alike";
import { countAr, NEW_ORDERS, ORDERS } from "../domain/arabic";
import { orderLayout, sortChoices, withLayout, type Lens, type LensKey, type OrderLayout } from "../domain/lens";
import { openStatuses, type OrderFilter } from "../domain/model";
import { arrangeBlocks, emptyWords, isLive, listRows, outsideWords, placeAmong, STATES, stateOf, stripTabs, type Block, type ListRow, type Shape } from "../domain/order-list";
import type { Preferences } from "../domain/preferences";
import { HIDDEN, roundSum, rowTone, take } from "../domain/stand";
import type { Order } from "../domain/types";
import { rowPlace } from "../domain/where";
import { Empty, Sheet, useMotion } from "./primitives";
import { DenseHint, figures } from "./OrderTag";
import { Reorder } from "./Reorder";
import { useTick } from "./tick";
import type { Day } from "./useDay";

type Groups = AreaGroup<Order>[];
const areaName = (g: AreaGroup<Order>) => (g.showProvince && g.province ? `${g.area}، ${g.province}` : g.area);
const RESULTS = { one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة" };

/** What arrived while he works. It hangs from the head of the paper and takes no room in the list; what appears by itself cannot be pressed in its first moments. */
function News({ count, onPress, slim }: { count: number; onPress: () => void; slim: boolean }) {
  const c = useLeaf(), motion = useMotion(), letters = useLetters(), down = useSharedValue(motion ? -46 : 0), [live, setLive] = useState(!motion);
  useEffect(() => {
    if (!motion) return;
    down.set(withSpring(0, { ...springOf("sheetIn"), reduceMotion: ReduceMotion.Never }));
    const timer = setTimeout(() => setLive(true), 380);
    return () => clearTimeout(timer);
  }, [motion, down]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: down.get() }] }));
  const text = count === 1 ? "وصل طلب جديد، اعرضه" : `وصلت ${countAr(count, NEW_ORDERS)}، اعرضها`, short = slim || letters > 1.1;
  return (
    <Animated.View exiting={motion ? FadeOut.duration(140) : undefined} pointerEvents={live ? "box-none" : "none"} style={[{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", zIndex: 6 }, style]}>
      <Squeeze testID="fresh-orders" accessibilityRole="button" accessibilityLiveRegion="polite" accessibilityLabel={text} onPress={onPress} hitSlop={{ top: 8, bottom: 12, left: 12, right: 12 }}
        face={[{ flexDirection: "row-reverse", alignItems: "center", gap: 8, minHeight: short ? 38 : 44, paddingHorizontal: 18, paddingBottom: 2, backgroundColor: c.accent, boxShadow: "0px 14px 26px -14px rgba(60,40,0,0.7)" }, leaf("key"), { borderTopLeftRadius: 0, borderTopRightRadius: 0 }]}>
        {!short && <LeafIcon name="inbox" size={19} color={c.onAccent} />}
        <L size={15} weight={700} color={c.onAccent} numberOfLines={1}>{short ? (count === 1 ? "طلب جديد" : countAr(count, NEW_ORDERS)) : text}</L>
      </Squeeze>
    </Animated.View>
  );
}

/** One line of a block: the block is one surface though its lines are cells of a list. */
function InBlock({ block, children }: { block: Block; children: React.ReactNode }) {
  if (!block && block !== "") return <>{children}</>;
  const top = block === "first" || block === "only", foot = block === "last" || block === "only";
  return <Ground style={{ paddingHorizontal: 10, paddingTop: top ? 6 : 0, paddingBottom: foot ? 6 : 0, marginBottom: foot ? 10 : 0, borderTopLeftRadius: top ? 24 : 0, borderTopRightRadius: top ? 24 : 0, borderBottomLeftRadius: foot ? 24 : 0, borderBottomRightRadius: foot ? 24 : 0 }}>{children}</Ground>;
}

/** The order he was sent back to, or the one that just arrived: lit for a moment. */
function Lighted({ on, children }: { on: boolean; children: React.ReactNode }) {
  const c = useLeaf(), light = useSharedValue(0);
  useEffect(() => { light.set(withSpring(on ? 1 : 0, { ...springOf("fold"), reduceMotion: ReduceMotion.Never })); }, [on, light]);
  const style = useAnimatedStyle(() => ({ opacity: light.get() }));
  return <View><Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, bottom: 0, left: -8, right: -8, backgroundColor: c.tint }, leaf("small"), style]} />{children}</View>;
}

type LineOf = { folding: Core.Value | null; at: number; of: number; id: string; on: boolean; block?: Block; line: React.ReactElement<object> };
const lined = ({ line: a, ...was }: LineOf, { line: b, ...now }: LineOf) => alike(was, now, 1) && a.type === b.type && alike(a.props, b.props);
/** One order with all that it stands in. Where nothing of it changed it is left as it is: a page that opens over the list does not draw the list. */
const OrderLine = React.memo(function OrderLine({ folding, at, of, id, on, block, line }: LineOf) {
  const lit = <Lighted on={on}>{line}</Lighted>;
  return <FoldCell folding={folding} at={at} of={of} id={id}>{block === undefined ? lit : <InBlock block={block}>{lit}</InBlock>}</FoldCell>;
}, lined);

/** What lies under the search keeps the last thing it showed: no letter draws the whole list again, and closing the search does. */
class Under extends React.Component<{ still: boolean; children: React.ReactNode }> {
  shouldComponentUpdate(next: { still: boolean }) { return !(this.props.still && next.still); }
  render() { return this.props.children; }
}

export type ListHandle = { /** Brings an order of the list into view. */ to: (id: string) => void; top: () => void };
export function OrdersPage({ day, prefs, switcher, filter, counts, onFilter, query, onQuery, onKeep, find, recent, orders, groups, lens, replies, waiting, onWaiting, collapsed, onCollapsed, flash, handle, onTouching, onView, onStates, onAreas, onBags, sales, onSales, fresh, dense: denseHint, left, refresh }: {
  day: Day; prefs: Preferences; /** Delivery and shipping, when he has both. */ switcher?: { dot: boolean; onShipping: () => void };
  filter: OrderFilter; counts: Record<string, number>; onFilter: (key: OrderFilter) => void; /** null: he is not searching. */ query: string | null; onQuery: (query: string | null) => void; /** The words he leaves the page with. */ onKeep: (query: string | null) => void; find: (query: string) => Order[]; /** Opened last, the newest first. */ recent: Order[];
  orders: Order[]; /** The same orders by area, in his order of the areas. */ groups: Groups; lens: Lens; replies?: Record<string, OrderReply>; waiting: number; onWaiting: () => void;
  collapsed: string; onCollapsed: (keys: string) => Promise<unknown>; flash: string | null; handle: React.Ref<ListHandle>; onTouching: (touching: boolean) => void; onView: () => void; onStates: () => void; onAreas: () => void; onBags: () => void;
  /** His own sales that he has not handed over yet. */ sales: number; onSales: () => void; /** New orders he has not started. */ fresh: number; dense?: { onShow: () => void; onHide: () => void }; /** The order that has just left this list: its line still stands where it was. */ left?: string; refresh?: PageRefresh;
}) {
  // What he writes belongs to this page: a letter draws what it finds and nothing else of the app, which keeps the words for when he comes back.
  const [asked, ask] = useState(query), [given, setGiven] = useState(query), last = useRef({ asked, onKeep });
  if (given !== query) { setGiven(query); ask(query); }
  useEffect(() => { last.current = { asked, onKeep }; });
  useEffect(() => () => last.current.onKeep(last.current.asked), []);
  const c = useLeaf(), tick = useTick(), dense = prefs.cardDensity === "dense", shape: Shape = dense ? "dense" : orderLayout(lens), live = isLive(filter), hidden = prefs.hideBalance, list = useRef<FlatList<ListRow>>(null), rowsNow = useRef<ListRow[]>([]), first = useRef({ index: 0, order: "" }), letters = useLetters();
  // The first line in view: a fold from a name that stands over its passing orders starts from it, and another view of the list comes back to it.
  const onSeen = useCallback(({ viewableItems }: { viewableItems: { index?: number | null; item?: unknown }[] }) => {
    const order = viewableItems.find((v) => (v.item as ListRow | undefined)?.kind === "order")?.item as (ListRow & { kind: "order" }) | undefined;
    first.current = { index: viewableItems[0]?.index ?? 0, order: order?.order.id ?? "" };
  }, []);
  // An area he presses folds at once; the preference follows.
  const saved = new Set(collapsed.split(",").filter(Boolean)), [own, setOwn] = useState<Record<string, boolean>>({}), { now: folding, fold } = useFolding(), [from, setFrom] = useState(collapsed);
  if (from !== collapsed) { setFrom(collapsed); setOwn({}); }
  const folded = (key: string) => own[key] ?? saved.has(key);
  const keep = (next: (key: string) => boolean) => { const all = new Set(saved); for (const g of groups) { if (next(g.key)) all.add(g.key); else all.delete(g.key); } void onCollapsed([...all].join(",")).catch(() => setOwn({})); };
  // What is folded is written down once the lines have come to rest: writing it draws the whole app again.
  const wrote = useRef((_key: string, _shut: boolean) => {});
  useEffect(() => { wrote.current = (pressed, shut) => keep((key) => (key === pressed ? shut : folded(key))); });
  const press = (g: AreaGroup<Order>, open: boolean, index: number) => {
    // Closed from its name while its orders pass under it: the list first goes back to where the area begins.
    if (open && first.current.index > index) list.current?.scrollToIndex({ index, animated: false });
    setOwn((was) => ({ ...was, [g.key]: open }));
    fold(g.key, !open, () => wrote.current(g.key, open));
  };
  const rows = listRows({ groups: shape === "single" ? [{ key: "", area: "", province: null, showProvince: false, orders, pieces: 0 }] : groups, shape, folded: (key) => folded(key) && folding?.key !== key, why: (of) => (live ? outsideWords(of, replies) : "") });
  // The lines of the area that opens come into the list together, wherever it stands: the numbers set out to them at once.
  const opens = folding ? rows.findIndex((row) => row.kind === "head" && row.group.key === folding.key) : -1, reach = Math.max(9, opens < 0 ? 0 : opens + 2 + FOLD_SEEN);
  // How the orders stand, whatever is folded: a fold is not a change of place.
  const stand = (shape === "single" ? orders : groups.flatMap((g) => g.orders)).map((o) => o.id);
  useEffect(() => { rowsNow.current = rows; });
  const to = useCallback((id: string, animated: boolean) => { const index = rowsNow.current.findIndex((row) => row.kind === "order" && row.order.id === id); if (index >= 0) list.current?.scrollToIndex({ index, viewPosition: 0.2, animated }); }, []);
  useImperativeHandle(handle, () => ({
    to: (id) => to(id, true),
    top: () => list.current?.scrollToOffset({ offset: 0, animated: false }),
  }), [to]);
  // Another state starts from its first line; another view of the same state stays with the order he was looking at.
  const view = `${shape}|${lens.sort}`, was = useRef({ filter, view });
  useLayoutEffect(() => {
    const before = was.current; was.current = { filter, view };
    if (before.filter !== filter) list.current?.scrollToOffset({ offset: 0, animated: false });
    else if (before.view !== view && first.current.index > 1 && first.current.order) { const { order } = first.current, timer = setTimeout(() => to(order, false), 60); return () => clearTimeout(timer); }
  }, [filter, view, to]);
  const lead = day.route.lead, tabs: LeafSegment<OrderFilter>[] = stripTabs(filter).map((key) => ({ key, label: stateOf(key).label, count: counts[key] || undefined, name: `حالة ${stateOf(key).label}${counts[key] ? `، ${countAr(counts[key], ORDERS)}` : ""}`, testID: "filter-" + key }));
  const total = (g: AreaGroup<Order>) => (live ? roundSum(g.orders.filter((o) => openStatuses.includes(o.status)), replies).total : 0);
  const draw = (row: ListRow, index: number) => {
    if (row.kind === "head") {
      const { group: g } = row, sum = total(g), here = g.orders.filter((o) => o.id !== left), says = here.length ? countAr(here.length, ORDERS) : "انتهت", shut = folded(g.key) && !dense;
      return (
        <View style={{ backgroundColor: c.bg, marginTop: index && !dense ? 6 : 0 }}>
          <AreaHead testID={row.key} name={areaName(g)} note={says} open={!shut} folds={!dense} amount={sum > 0 ? (hidden ? HIDDEN : figures(sum)) : undefined}
            folding={folding?.key === g.key ? folding.value : null} fan={here.map((o) => ({ id: o.id, no: o.order_no, tone: o === lead ? "now" as const : rowTone(o, day.known(o)) }))} label={`${areaName(g)}، ${says}${sum > 0 && !hidden ? `، ${day.money(sum)}` : ""}`} onPress={() => press(g, !shut, index)} onLongPress={onAreas} onHeld={tick} />
        </View>
      );
    }
    const moves = row.kind === "why" ? row.group.key : row.area, value = folding && folding.key === moves ? folding.value : null;
    if (row.kind === "why") return (
      <FoldCell folding={value} at={row.at} of={row.of}>
        <Lit accessibilityRole="button" accessibilityHint="يفتح كيف حُسب المجموع" testID={"area-why-" + row.group.key} onPress={() => day.sum(row.group.orders, `مجموع ${areaName(row.group)}`)} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, minHeight: 44, paddingVertical: 4 }}>
          <LeafIcon name="info" size={18} color={c.muted} /><L size={14} color={c.muted} style={{ flex: 1 }}>{row.text}</L>
        </Lit>
      </FoldCell>
    );
    const o = row.order, gone = o.id === left, line = day.line(o, { now: o === lead && filter === "in_delivery", place: gone ? `صار في «${stateOf(o.status).label}»` : rowPlace(o, day.area(o), { short: !prefs.cardAddress, withArea: shape === "single" }), gone, look: shape === "joined" ? { ...day.look, items: false } : day.look });
    return (
      <OrderLine folding={value} at={row.at} of={row.of} id={o.id} on={flash === o.id} block={shape === "joined" || shape === "dense" ? row.block : undefined} line={line} />
    );
  };
  const empty = emptyWords(filter, fresh), searching = query !== null;
  return (
    <PaperPage testID="orders-page" beside="title" title={searching || switcher ? undefined : "الطلبات"} back={searching ? () => onQuery(null) : undefined} backLabel={searching ? "أغلق البحث" : undefined}
      middle={searching ? <SearchField testID="orders-search" label="ابحث في كل الحالات" placeholder="رقم أو اسم أو هاتف أو منطقة" value={asked ?? ""} onChange={ask} autoFocus /> : switcher ? <TitlePair label="نوع الطلبات" value="delivery" onChange={() => switcher.onShipping()} items={[{ key: "delivery", label: "توصيل", testID: "mode-delivery" }, { key: "shipping", label: "شحن", dot: switcher.dot, testID: "mode-shipping" }]} /> : undefined}
      tools={searching ? undefined : [
        <PageTool key="find" testID="orders-find" icon="search" label="ابحث في كل الحالات" onPress={() => onQuery("")} />,
        <PageTool key="bags" testID="orders-picking" icon="unpack" label={day.bags ? `تجهيز الأكياس، بقي ${day.bags}` : "تجهيز الأكياس، كلها جاهزة"} count={day.bags || undefined} onPress={onBags} />,
        <PageTool key="view" testID="orders-view" icon="sliders" label="العرض والترتيب" onPress={onView} />,
      ]}
      strip={searching ? undefined : <Strip onLeaf label="حالات الطلبات" items={tabs} value={filter} onChange={onFilter} end={<States onPress={onStates} />} />}>
      <View style={{ flex: 1 }}>
        <Pinch gathered={dense} dims onTurn={() => { if (!searching && orders.length) day.turnDense(); }} onTick={tick}><Under still={searching}><GlideList order={stand} scope={`${filter}|${view}`} atTop={() => first.current.index < 1}><PageList refresh={refresh}>
          <ViewportList
            ref={list} testID="orders-list" data={rows} keyExtractor={(row: ListRow) => row.key} extraData={[prefs, replies, folding, flash, own, day]} accessibilityElementsHidden={searching} importantForAccessibility={searching ? "no-hide-descendants" : "auto"}
            showsVerticalScrollIndicator={false} removeClippedSubviews={false} windowSize={9} initialNumToRender={reach} maxToRenderPerBatch={8} maintainVisibleContentPosition={folding ? undefined : { minIndexForVisible: 0 }}
            stickyHeaderIndices={rows.flatMap((row, n) => (row.kind === "head" ? [n + 1] : []))} onScrollBeginDrag={() => onTouching(true)} onMomentumScrollEnd={() => onTouching(false)} onScrollEndDrag={() => setTimeout(() => onTouching(false), 400)}
            onViewableItemsChanged={onSeen} viewabilityConfig={VIEW} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            onScrollToIndexFailed={(info: { averageItemLength: number; index: number }) => setTimeout(() => list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true }), 60)}
            contentContainerStyle={{ paddingTop: waiting && letters <= 1.1 && !dense ? 34 : 10 }}
            ListHeaderComponent={<Wide><>
              <GlideMark />
              {sales > 0 && <Rows><Row testID="orders-sales" icon="cart" title="مبيعاتك الخاصة" note={sales === 1 ? "واحد لم تسلّمه بعد" : `${sales} لم تسلّمها بعد`} onPress={onSales} chevron /></Rows>}
              {!!denseHint && orders.length > 9 && !dense && <DenseHint count={orders.length} onShow={denseHint.onShow} onHide={denseHint.onHide} />}
            </></Wide>}
            ListEmptyComponent={<Empty icon={empty.icon} title={empty.title} detail={empty.detail} testID="orders-empty">{empty.start && <LeafButton size="small" kind="second" label="اعرض الجديدة" onPress={() => onFilter("assigned")} />}</Empty>}
            CellRendererComponent={Cell} renderItem={({ item, index }: { item: ListRow; index: number }) => <Glide id={item.key}><Drawn draw={draw} item={item} index={index} /></Glide>}
          />
        </PageList></GlideList></Under></Pinch>
        {!searching && waiting > 0 && <News key="news" count={waiting} onPress={onWaiting} slim={dense} />}
        {searching && <Found query={asked ?? ""} find={find} recent={recent} onQuery={ask} day={day} />}
      </View>
    </PaperPage>
  );
}
const VIEW = { itemVisiblePercentThreshold: 40 };
/** The page's margins stand on each line, not on the list, so that a name that stays covers the whole width. */
function Wide({ children }: { children: React.ReactNode }) {
  const side = useGutter();
  return <View style={{ paddingHorizontal: side, width: "100%", maxWidth: 760, alignSelf: "center" }}>{children}</View>;
}
function Cell({ children, style, onLayout }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; onLayout?: (event: LayoutChangeEvent) => void }) {
  return <View onLayout={onLayout} style={style}><Wide>{children}</Wide></View>;
}

function States({ onPress }: { onPress: () => void }) {
  return <Squeeze testID="all-statuses" accessibilityRole="button" accessibilityLabel="كل الحالات" onPress={onPress} hitSlop={6} face={{ width: 44, height: 48, alignItems: "center", justifyContent: "center" }}><LeafIcon name="chev" size={21} color="#FFFFFF" /></Squeeze>;
}

/** An order that is found by the next letter too stays as it is. */
const FoundLine = React.memo(function FoundLine({ order: o, day }: { order: Order; day: Day }) {
  return day.line(o, { place: [o.status === "in_delivery" && day.known(o).postpone ? "مؤجل" : stateOf(o.status).label, rowPlace(o, day.area(o), { withArea: true })].filter(Boolean).join("، "), look: { ...day.look, density: "compact", items: false } });
});

/** The search lies over the list, which keeps its place under it. */
function Found({ query, find, recent, onQuery, day }: { query: string; find: (query: string) => Order[]; recent: Order[]; onQuery: (query: string) => void; day: Day }) {
  const c = useLeaf(), asked = query.trim(), hits = asked ? find(asked) : [], line = (o: Order) => <FoundLine key={o.id} order={o} day={day} />;
  return (
    <View testID="orders-found" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, zIndex: 7, backgroundColor: c.bg }}>
      <PageScroll keyboardDismissMode="on-drag">
        {!asked && <L color={c.muted} style={{ marginTop: 2 }}>يبحث في كل الحالات: الجديد والجاري والمؤجل والمنتهي.</L>}
        {!asked && recent.length > 0 && <><Section title="فتحتها أخيراً" />{recent.map(line)}</>}
        {!!asked && hits.length > 0 && <><L size={14} color={c.muted} style={{ paddingTop: 2, paddingBottom: 6 }}>{`${countAr(hits.length, RESULTS)} في كل الحالات`}</L>{hits.slice(0, 60).map(line)}{hits.length > 60 && <L size={14} color={c.muted} center style={{ paddingVertical: 14 }}>هذه أحدث 60. زد حرفاً أو رقماً ليضيق البحث.</L>}</>}
        {!!asked && !hits.length && <Empty icon="search" title="لا نتائج مطابقة" detail="جرّب اسماً آخر أو رقم الهاتف أو رقم الطلب."><LeafButton size="small" kind="second" label="امسح البحث" onPress={() => onQuery("")} /></Empty>}
      </PageScroll>
    </View>
  );
}

/** Every state with its count. The three that make «للمتابعة» stand under it when they hold something. */
export function StatesSheet({ filter, counts, onPick, onClose }: { filter: OrderFilter; counts: Record<string, number>; onPick: (key: OrderFilter) => void; onClose: () => void }) {
  const c = useLeaf(), parts = ["no_answer", "closed", "other"], shown = STATES.filter((s) => !parts.includes(s.key) || counts[s.key] || filter === s.key);
  return (
    <Sheet testID="filter-list" title="كل الحالات" onClose={onClose}>
      <Rows role="list" label="كل الحالات">
        {shown.map((s) => <Row key={s.key} testID={"state-" + s.key} icon={s.icon} tone={s.tone} title={s.label} note={parts.includes(s.key) ? "من «للمتابعة»" : undefined} titleColor={filter === s.key ? c.primary : undefined} label={`حالة ${s.label}، ${countAr(counts[s.key] || 0, ORDERS)}`}
          chevron={false} end={<View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>{filter === s.key && <LeafIcon name="check" size={19} color={c.green} />}<L size={15} weight={700} color={filter === s.key ? c.primary : undefined} style={{ minWidth: 22, fontVariant: ["tabular-nums"] }}>{counts[s.key] || 0}</L></View>} onPress={() => onPick(s.key)} />)}
      </Rows>
    </Sheet>
  );
}

const Mini = ({ shape }: { shape: OrderLayout }) => {
  const c = useLeaf(), line = { fill: "none", stroke: c.primary, strokeWidth: 1.6, rx: 3 };
  return (
    <Svg width={34} height={30} viewBox="0 0 34 30">
      {shape !== "single" && <Rect x={16} y={1} width={18} height={3} rx={1.5} fill={c.primary} />}
      {shape === "area" && <><Rect x={1} y={8} width={32} height={8} {...line} /><Rect x={1} y={20} width={32} height={8} {...line} /></>}
      {shape === "single" && <><Rect x={1} y={2} width={32} height={7} {...line} /><Rect x={1} y={12} width={32} height={7} {...line} /><Rect x={1} y={22} width={32} height={7} {...line} /></>}
      {shape === "joined" && <><Rect x={1} y={8} width={32} height={20} {...line} /><Rect x={1} y={17.4} width={32} height={1.4} fill={c.primary} /></>}
    </Svg>
  );
};
const LAYOUTS: { key: OrderLayout; label: string }[] = [{ key: "area", label: "بطاقات حسب المنطقة" }, { key: "single", label: "بطاقات فقط" }, { key: "joined", label: "عرض مجمّع" }];
const DENSITY = [{ key: "comfortable", label: "مريح", testID: "density-comfortable" }, { key: "compact", label: "متوازن", testID: "density-compact" }, { key: "dense", label: "كشف", testID: "density-dense" }] as const;
export function ViewSheet({ filter, lensKey, lens, density, folded, onLens, onDensity, onArrange, onAreas, onFold, onPrefs, onClose }: {
  filter: OrderFilter; lensKey: LensKey; lens: Lens; density: Preferences["cardDensity"]; /** Whether every area is folded; undefined when there is nothing to fold. */ folded?: boolean; onLens: (lens: Lens) => void; onDensity: (density: Preferences["cardDensity"]) => void;
  onArrange?: () => void; onAreas: () => void; onFold: (fold: boolean) => void; onPrefs: () => void; onClose: () => void;
}) {
  const c = useLeaf(), layout = orderLayout(lens), sorts = sortChoices[lensKey];
  return (
    <Sheet testID="orders-view-sheet" title="العرض والترتيب" detail={`لقائمة «${stateOf(filter).label}»`} onClose={onClose} footer={<LeafButton kind="second" label="تم" onPress={onClose} testID="orders-view-done" />}>
      {density === "dense" ? <Note icon="receipt" tone="info" title="كشف الجولة">سطر لكل طلب، مجموعة حسب المنطقة.</Note> : (
        <Rows ground role="radiogroup" label="شكل القائمة">
          {LAYOUTS.map(({ key, label }) => <Row key={key} testID={"layout-" + key} art={<View style={{ width: 48, alignItems: "center" }}><Mini shape={key} /></View>} title={label} mark="radio" on={layout === key} onPress={() => { if (layout !== key) onLens(withLayout(lens, key)); }} />)}
        </Rows>
      )}
      <View style={{ marginTop: 18, gap: 8 }}>
        <L weight={700}>كثافة البطاقات <L size={14} weight={400} color={c.muted}>لكل القوائم</L></L>
        <Segments label="كثافة البطاقات" role="radio" items={[...DENSITY]} value={density} onChange={onDensity} />
      </View>
      <View style={{ marginTop: 18, gap: 8 }}>
        <L weight={700}>الترتيب</L>
        <View accessibilityRole="radiogroup" accessibilityLabel="الترتيب" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
          {sorts.map((sort) => <Chip key={sort.key} testID={"sort-" + sort.key} role="radio" label={sort.label} name={`${sort.label}: ${sort.hint}`} on={lens.sort === sort.key} onPress={() => { if (lens.sort !== sort.key) onLens({ ...lens, sort: sort.key }); }} />)}
        </View>
        <L size={14} color={c.muted}>{sorts.find((sort) => sort.key === lens.sort)?.hint}</L>
      </View>
      <Rows style={{ marginTop: 10 }}>
        {!!onArrange && <Row testID="view-arrange" icon="sort" title="رتّب الطلبات بيدي" onPress={onArrange} chevron />}
        <Row testID="view-areas" icon="pin" title="رتّب المناطق" note="يحدد ترتيب الجولة أيضاً" onPress={onAreas} chevron />
        {folded !== undefined && <Row testID="view-fold" icon="chev" title={folded ? "افتح كل المناطق" : "اطوِ كل المناطق"} onPress={() => onFold(!folded)} />}
        <Row testID="view-prefs" icon="sliders" title="ما يظهر على البطاقة" note="الهاتف والمنتجات والملاحظة والسحب" onPress={onPrefs} chevron />
      </Rows>
    </Sheet>
  );
}

/** His own order of one list, area by area; kept at every touch, with the way back to what it was. */
export function ArrangePage({ filter, orders, groups, grouped, day, onSave, onAreas, onHow, arrows, replies, onClose }: {
  filter: OrderFilter; /** As they stand in the list now. */ orders: Order[]; groups: Groups; grouped: boolean; day: Day; onSave: (ids: string[] | null) => Promise<unknown>; onAreas: () => void; onHow: (how: "drag" | "arrows") => void; arrows: boolean; replies?: Record<string, OrderReply>; onClose: () => void;
}) {
  const c = useLeaf(), [error, setError] = useState(""), [first] = useState(() => orders.map((o) => o.id)), ids = orders.map((o) => o.id), changed = ids.join() !== first.filter((id) => ids.includes(id)).join();
  const round = filter === "in_delivery", pinned = round ? orders.find((o) => o.id === day.route.pinned) : undefined, free = (o: Order) => !round || (take(o, replies?.[o.id]).kind !== "stop" && o !== pinned);
  const { blocks, still } = arrangeBlocks(grouped ? groups : [{ key: "", area: "", province: null, showProvince: false, orders, pieces: 0 }], free), stopped = still.filter((o) => o !== pinned), many = blocks.some((b) => b.orders.length > 1);
  const save = async (next: string[] | null) => { setError(""); try { await onSave(next); } catch { setError("تعذّر حفظ الترتيب على هذا الهاتف. أعد المحاولة."); } };
  const at = (o: Order) => rowPlace(o, day.area(o), { withArea: !grouped });
  const rest = (list: Order[], note: (o: Order) => string) => (
    <Ground style={{ paddingVertical: 6, paddingHorizontal: 12 }}>
      {list.map((o) => { const name = day.names(o); return <View key={o.id} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingVertical: 8 }}><Stub dense no={o.order_no} tone={rowTone(o, day.known(o))} /><View style={{ flex: 1, minWidth: 0 }}><L weight={700}>{typeof name === "string" ? name : name.join("")}</L><L size={14} color={c.muted}>{note(o)}</L></View></View>; })}
    </Ground>
  );
  return (
    <Sheet edge="leaf" title="رتّب بيدي" testID="arrange-window" onClose={onClose}>
      <PaperPage testID="arrange-screen" title="رتّب بيدي" sub={`«${stateOf(filter).label}»، يُحفظ فوراً`} tools={many ? [<LeafButton key="how" kind="text" size="small" label={arrows ? "رتّب بالسحب" : "رتّب بالأسهم"} onPress={() => onHow(arrows ? "drag" : "arrows")} testID="arrange-how" />] : undefined}
        foot={<><LeafButton kind="second" label="تم" onPress={onClose} testID="arrange-close" />{changed && <LeafButton kind="text" icon="undo" label="أعد الترتيب السابق" onPress={() => void save(null)} testID="arrange-undo" />}</>}>
        <PageScroll>
          {!orders.length ? <Empty icon={stateOf(filter).icon} title={`لا طلبات في «${stateOf(filter).label}»`} detail="ما يصل إليها يظهر هنا لترتّبه." /> : <L color={c.muted}>{many ? `المسها بترتيب سيرك، ${arrows ? "أو حرّكها بالسهمين" : "أو اسحب المقبض"}.` : grouped ? "في كل منطقة طلب واحد. رتّب المناطق نفسها." : "طلب واحد، فلا شيء لترتيبه."}</L>}
          {!!error && <Note icon="info" tone="bad" alert>{error}</Note>}
          {!!pinned && <><Section title="طلبك التالي" end={<LeafButton kind="text" size="small" label="ألغِ تثبيته" onPress={() => day.route.toggle(pinned)} />} />{rest([pinned], at)}</>}
          {blocks.map((block) => (
            <View key={block.key}>
              {block.area ? <Section title={areaName(block)} end={block.orders.length > 1 ? countAr(block.orders.length, ORDERS) : undefined} /> : <View style={{ height: 14 }} />}
              <Reorder testID={"arrange-list-" + block.key} items={block.orders.map((o) => ({ id: o.id, no: o.order_no, title: o.customer_name, name: day.names(o), note: at(o) }))} onChange={(next) => void save(placeAmong(ids, next))} />
            </View>
          ))}
          {stopped.length > 0 && <><Section title="لا تُسلَّم الآن" />{rest(stopped, (o) => take(o, replies?.[o.id]).why)}</>}
          {grouped && groups.length > 1 && <Rows style={{ marginTop: 14 }}><Row icon="pin" title="رتّب المناطق" note={`تبدأ الجولة من ${groups[0].area}`} onPress={onAreas} chevron /></Rows>}
        </PageScroll>
      </PaperPage>
    </Sheet>
  );
}
