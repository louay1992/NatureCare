// «طلبات الشحن»: the shipping officer's own screen (docs/design/captain-shipping-ui.ar.md, plan v2 wave C).
// Journey: arrive (cards in the owner's sections, the urgent ones open) -> search / pull to refresh (orders and the server's
// due dates) -> open or fold a section -> act on a card, or from a section: «ذكّر الزبائن» steps through the customers one
// by one (WhatsApp opens with the editable message, nothing is ever sent by itself) and «تابع الشركة» lists the parcels
// whose return is due. «جرد الشحن» opens the inventory at the companies. Loading, empty, no-results, error and offline
// have their own designed states. Motion: staggered first entrance, sections open and close by height, counters roll,
// the chevron turns; reduced motion shows every final state at once.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, BackHandler, Linking, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { ease } from "@naturecare/ui";
import { Pull, Stagger, type Refresh } from "./motion";
import { Button, Icon, RollingNumber, Sheet, Text, toneColors, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { Collapsible, DirectionalSwap } from "./ShippingSwitcher";
import { ListLoading } from "./Loading";
import { NatureLogoLoader, ShippingGlyph } from "./ShippingMotion";
import { ShippingStock } from "./ShippingStock";
import { api } from "../services/api";
import {
  companyStages, dueMapOf, groupShippingOrders, isShipping, renderTemplate, defaultPickupReminderTemplate, sectionOfStage, trackingLink, whatsappNoticeLink,
  type GroupedShippingSection, type ShippingCompany, type ShippingDue, type ShippingDueMap, type ShippingSectionKey,
} from "../domain/shipping";
import { shippingSearchMatches } from "../domain/shipping-match";
import { applySectionFilter, sectionAreaGroups, sectionFilterOptions, type FilterContext, type FilterOption, type SectionFilter } from "../domain/shipping-filters";
import type { AreaName } from "../domain/operations34";
import type { Order } from "../domain/types";
import { buzz } from "./ShippingKit";

const native = Platform.OS !== "web";
const FINISHED: ShippingSectionKey[] = ["delivered", "returned", "reassigned"];
const PAGE = 30;
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");

// ---- data hooks (CaptainApp owns them: the switcher, the cards and the shipping sheet all read them) ----

export type ShippingDueState = { map: ShippingDueMap; state: "idle" | "loading" | "ready" | "error"; error: string; refresh: () => Promise<void> };
/** The server's due dates (captain_shipping_due) as a map by order id. Loads when `enabled` and again when `key` changes (any
 *  order moved stage); `refresh()` is for pull-to-refresh. A failure keeps the last good map and sets `state: "error"`. */
export function useShippingDue(enabled: boolean, key: string): ShippingDueState {
  const [data, setData] = useState<{ map: ShippingDueMap; state: ShippingDueState["state"]; error: string }>({ map: {}, state: "idle", error: "" });
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!enabled) return;
    const id = ++seq.current;
    setData((d) => (d.state === "ready" ? d : { ...d, state: "loading" }));
    try {
      const rows = await api.captainShippingDue();
      if (id === seq.current) setData({ map: dueMapOf(rows), state: "ready", error: "" });
    } catch (e) {
      if (id === seq.current) setData((d) => ({ ...d, state: "error", error: message(e) }));
    }
  }, [enabled]);
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load, key]);
  return { ...data, refresh: load };
}

/** The shipping companies of the officer (names and tracking links), by id. Quiet on failure: cards just omit them. */
export function useShippingCompanies(enabled: boolean): Record<string, ShippingCompany> {
  const [rows, setRows] = useState<Record<string, ShippingCompany>>({});
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    api.shippingCompanies().then((list) => { if (live) setRows(Object.fromEntries((list || []).map((c) => [c.id, c]))); }).catch(() => {});
    return () => { live = false; };
  }, [enabled]);
  return rows;
}

/** How many shipping orders need the officer now: due for pickup, due for return, or a failed attempt. */
export function shippingUrgent(orders: Order[], due: ShippingDueMap): number {
  const g = groupShippingOrders(orders.filter(isShipping), due);
  return g.counts.return_due + g.counts.pickup_due + g.counts.failed;
}

/** What the screen hands to every card (the same OrderCard as the delivery list, with the shipping props). */
export type ShippingCardExtra = {
  shippingDue: ShippingDue | null;
  shippingCompany: { name: string; tracking_url_template: string | null } | null;
  shippingVisible: boolean;
  shippingMatch: boolean;
  shippingReminded: boolean;
  onReassign: (o: Order) => void;
  onRemind?: (o: Order) => void;
};

// ---- small parts ----

function Chevron({ open }: { open: boolean }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(open ? 1 : 0);
  useEffect(() => {
    if (motion) Animated.timing(v, { toValue: open ? 1 : 0, duration: 200, easing: ease.out, useNativeDriver: native }).start();
    else v.setValue(open ? 1 : 0);
  }, [open, motion, v]);
  return (
    <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["90deg", "-90deg"] }) }] }}>
      <Icon name="chev" size={14} color={colors.muted} />
    </Animated.View>
  );
}

function Notice({ tone, icon, text, action, onAction, testID }: { tone: "warning" | "danger" | "info"; icon: string; text: string; action?: string; onAction?: () => void; testID?: string }) {
  const { colors, s } = useTheme();
  const t = toneColors(colors, tone);
  return (
    <View testID={testID} accessibilityRole="alert" style={[s.row, { gap: 10, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: t.fill }]}>
      <Icon name={icon} size={18} color={t.ink} />
      <Text style={{ flex: 1, fontSize: 13, lineHeight: 21, color: t.ink }}>{text}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={onAction} hitSlop={8} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 6 }}>
          <Text style={{ fontWeight: "700", fontSize: 13, color: t.ink }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The strip under a section's header: the section's own action. */
function ActionStrip({ icon, label, hint, tone, onPress, testID }: { icon: string; label: string; hint?: string; tone: "warning" | "danger"; onPress: () => void; testID: string }) {
  const { colors, s } = useTheme();
  const t = toneColors(colors, tone);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label + (hint ? "، " + hint : "")} onPress={onPress}
      style={({ pressed }) => [s.row, { gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: pressed ? t.fill : colors.card, borderWidth: 1.5, borderColor: t.ink }]}>
      <Icon name={icon} size={18} color={t.ink} />
      <Text style={{ flex: 1, fontWeight: "700", color: t.ink }}>{label}</Text>
      {hint ? <Text style={{ fontSize: 12, lineHeight: 20, color: colors.muted }}>{hint}</Text> : null}
      <Icon name="chev" size={14} color={t.ink} />
    </Pressable>
  );
}

/** One row of choices inside a section (a state's own filters, its areas, its companies): «الكل» then each choice with its count.
 *  The chosen chip fills; a long row wraps. Shown only when it offers two choices or more. */
function FilterRow({ label, options, value, onChange, testID }: { label: string; options: FilterOption[]; value?: string; onChange: (v?: string) => void; testID: string }) {
  const { colors, s } = useTheme();
  if (!options.length) return null;
  const chip = (key: string | undefined, text: string, count?: number) => {
    const on = value === key || (!key && !value);
    return (
      <Pressable key={key ?? "all"} testID={testID + "-" + (key ?? "all")} accessibilityRole="button" accessibilityState={{ selected: on }}
        accessibilityLabel={count == null ? `${label}: الكل` : `${label}: ${text}، ${count}`} hitSlop={{ top: 6, bottom: 6 }}
        onPress={() => { if (!on) buzz("select"); onChange(on ? undefined : key); }}
        style={({ pressed }) => [s.row, { gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: on ? 2 : 1,
          borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.soft : pressed ? colors.soft : colors.card }]}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: on ? colors.primary : colors.text }} numberOfLines={1}>{text}</Text>
        {count != null ? <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, fontVariant: ["tabular-nums"] }}>{count}</Text> : null}
      </Pressable>
    );
  };
  return (
    // Wrapped, not scrolled sideways: every choice and «الكل» stay in view in a right-to-left row.
    <View testID={testID} accessibilityLabel={label} style={[s.row, { gap: 6, flexWrap: "wrap", paddingVertical: 2 }]}>
      {chip(undefined, "الكل")}
      {options.map((o) => chip(o.key, o.label, o.count))}
    </View>
  );
}

/** The heading of one area inside a section (province · area and how many). Always shown, also for a single area or a
 *  filtered view: a province can mix delivery and shipping areas, so the officer always sees where each parcel goes. */
function AreaHeading({ label, count }: { label: string; count: number }) {
  const { colors, s } = useTheme();
  return (
    <View accessibilityRole="header" style={[s.row, { gap: 6, paddingTop: 6, paddingHorizontal: 4 }]}>
      <Icon name="pin" size={14} color={colors.muted} />
      <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.muted }} numberOfLines={1}>{label}</Text>
      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, fontVariant: ["tabular-nums"] }}>{count}</Text>
    </View>
  );
}

function SectionHeader({ sec, open, onToggle, strong }: { sec: GroupedShippingSection; open: boolean; onToggle: () => void; strong: boolean }) {
  const { colors, s } = useTheme();
  const t = toneColors(colors, sec.tone);
  return (
    <Pressable
      testID={"section-" + sec.key}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${sec.title}: ${sec.count} طلب، ${sec.hint}`}
      accessibilityHint={open ? "اضغط للطي" : "اضغط للفتح"}
      onPress={onToggle}
      style={({ pressed }) => [s.row, { minHeight: 52, paddingHorizontal: 12, borderRadius: 16, gap: 10, overflow: "hidden",
        backgroundColor: pressed ? colors.soft : strong ? t.fill : colors.card, borderWidth: 1, borderColor: strong ? t.ink : colors.border }]}
    >
      <View style={{ width: 4, alignSelf: "stretch", marginVertical: 9, borderRadius: 2, backgroundColor: t.ink }} />
      <View style={{ flex: 1, paddingVertical: 7 }}>
        <Text numberOfLines={2} style={{ fontWeight: "700", fontSize: 15, lineHeight: 23, color: strong ? t.ink : colors.text }}>{sec.title}</Text>
        {sec.hint ? <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 18, color: colors.muted }}>{sec.hint}</Text> : null}
      </View>
      <View style={{ minWidth: 30, borderRadius: 15, paddingHorizontal: 8, backgroundColor: strong ? t.ink : t.fill }}>
        <RollingNumber value={sec.count} format={(n) => String(n)} style={{ fontWeight: "700", fontSize: 14, lineHeight: 28, textAlign: "center", color: strong ? "#fff" : t.ink }} />
      </View>
      <Chevron open={open} />
    </Pressable>
  );
}

// ---- «ذكّر الزبائن»: one customer at a time ----

function RemindFlow({ queue, reminded, textFor, linkFor, daysFor, companyFor, onMark, onClose, onError }: {
  queue: Order[]; reminded: Set<string>; textFor: (o: Order) => string; linkFor: (o: Order) => string | null; daysFor: (o: Order) => number | null;
  companyFor: (o: Order) => string; onMark: (o: Order) => void; onClose: () => void; onError: (m: string) => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [index, setIndex] = useState(() => Math.max(0, queue.findIndex((o) => !reminded.has(o.id))));
  const [sent, setSent] = useState<string[]>([]);
  const finished = index >= queue.length;
  const o = queue[index];
  const progress = useAnimatedValue(0);
  const ratio = queue.length ? Math.min(1, index / queue.length) : 1;
  useEffect(() => {
    if (motion) Animated.timing(progress, { toValue: ratio, duration: 300, easing: ease.out, useNativeDriver: false }).start();
    else progress.setValue(ratio);
  }, [ratio, motion, progress]);
  const next = () => setIndex((i) => Math.min(queue.length, i + 1));
  const open = () => {
    const url = o && linkFor(o);
    if (!o || !url) { onError("لا رقم واتساب صالح لهذا الزبون"); return; }
    void Linking.openURL(url).then(() => { onMark(o); setSent((l) => [...l, o.id]); next(); }).catch(() => onError("تعذّر فتح واتساب"));
  };
  const days = o ? daysFor(o) : null;
  return (
    <Sheet title="ذكّر الزبائن بالاستلام" onClose={onClose}>
      <View style={{ gap: 14 }} testID="remind-flow">
        <View accessible accessibilityRole="progressbar" accessibilityLabel={finished ? "انتهت التذكيرات" : `الزبون ${index + 1} من ${queue.length}`} style={{ gap: 6 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.soft, overflow: "hidden", flexDirection: "row-reverse" }}>
            <Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: colors.accent, width: progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }} />
          </View>
          <Text style={[s.muted, { fontSize: 12 }]}>{finished ? "انتهت القائمة" : `الزبون ${index + 1} من ${queue.length}`}</Text>
        </View>
        {finished || !o ? (
          <DirectionalSwap index={queue.length}>
            <View style={{ alignItems: "center", gap: 12, paddingVertical: 18 }}>
              <NatureLogoLoader variant="done" size={72} label="تم" />
              <Text style={{ fontWeight: "700", fontSize: 18 }}>{sent.length ? `فُتح واتساب لـ ${sent.length} من الزبائن` : "لم يُرسَل أي تذكير"}</Text>
              <Text style={[s.muted, { textAlign: "center" }]}>كل رسالة خرجت بضغطتك أنت؛ التطبيق لا يرسل شيئاً وحده. تظهر «ذُكّر اليوم» على بطاقة كل زبون.</Text>
              <View style={{ alignSelf: "stretch" }}><Button label="تم" onPress={onClose} /></View>
            </View>
          </DirectionalSwap>
        ) : (
          <DirectionalSwap index={index}>
            <View key={o.id} style={{ gap: 12 }}>
              <View style={{ gap: 2 }}>
                <Text style={{ fontWeight: "700", fontSize: 20, lineHeight: 30 }}>{o.customer_name}</Text>
                <Text style={[s.muted, { fontVariant: ["tabular-nums"], writingDirection: "ltr", textAlign: "right" }]}>{o.customer_phone || "لا رقم للزبون"}</Text>
                <Text style={s.muted}>
                  #{o.order_no} · {companyFor(o) || "شركة الشحن"}{o.waybill_no ? " · بوليصة " + o.waybill_no : ""}{days != null ? ` · منذ ${days} يوماً` : ""}
                </Text>
              </View>
              <View style={{ gap: 4, padding: 12, borderRadius: 14, backgroundColor: colors.soft }}>
                <Text style={[s.muted, { fontSize: 12 }]}>الرسالة التي ستفتح في واتساب</Text>
                <Text testID="remind-preview" style={{ fontSize: 15, lineHeight: 25 }}>{textFor(o)}</Text>
              </View>
              {reminded.has(o.id) || sent.includes(o.id) ? <Text style={{ color: colors.green, fontWeight: "700", fontSize: 13 }}>ذُكّر هذا الزبون اليوم</Text> : null}
              <Button testID="remind-open" label="افتح واتساب" icon="wa" disabled={!o.customer_phone} onPress={open} />
              <View style={[s.row, { gap: 8 }]}>
                <View style={{ flex: 1 }}><Button label="تخطّي" outline onPress={next} /></View>
                <View style={{ flex: 1 }}><Button label="إغلاق" outline onPress={onClose} /></View>
              </View>
            </View>
          </DirectionalSwap>
        )}
      </View>
    </Sheet>
  );
}

// ---- «تابع الشركة»: parcels whose return is due ----

function FollowCompany({ rows, companyFor, trackFor, daysFor, onOpen, onClose, onError }: {
  rows: Order[]; companyFor: (o: Order) => string; trackFor: (o: Order) => string | null; daysFor: (o: Order) => number | null;
  onOpen: (o: Order) => void; onClose: () => void; onError: (m: string) => void;
}) {
  const { colors, s } = useTheme();
  return (
    <Sheet title="تابع الشركة" onClose={onClose}>
      <View style={{ gap: 12 }} testID="follow-company">
        <Text style={s.muted}>هذه الشحنات حان موعد استردادها. تابع الشركة ببوليصتها حتى تعيدها، وعندما تصلك سجّل «رجعت الشحنة إليّ».</Text>
        {rows.length === 0 ? <Text style={{ fontWeight: "700" }}>لا شحنات حان موعد استردادها.</Text> : rows.map((o) => {
          const url = trackFor(o), days = daysFor(o);
          return (
            <View key={o.id} style={{ gap: 8, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
              <View style={[s.row, { gap: 8 }]}>
                <Text style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>#{o.order_no} · {o.customer_name}</Text>
                {days != null ? <Text style={{ color: colors.red, fontWeight: "700", fontSize: 13 }}>{days} يوماً</Text> : null}
              </View>
              <Text style={s.muted} numberOfLines={2}>{companyFor(o) || "شركة الشحن"}{o.waybill_no ? " · بوليصة " + o.waybill_no : ""}</Text>
              <View style={[s.row, { gap: 8 }]}>
                <View style={{ flex: 1 }}>
                  <Button label="تتبّع الشحنة" icon="pin" outline disabled={!url} onPress={() => { if (url) void Linking.openURL(url).catch(() => onError("تعذّر فتح رابط التتبّع")); }} />
                </View>
                <View style={{ flex: 1 }}><Button label="رجعت إليّ" icon="undo" onPress={() => onOpen(o)} /></View>
              </View>
              {!url ? <Text style={[s.muted, { fontSize: 12 }]}>لا رابط تتبّع لهذه الشركة أو لا بوليصة؛ اتصل بالشركة مباشرة.</Text> : null}
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

// ---- the screen ----

export type ShippingListMemory = {
  owner: string | undefined;
  query: string;
  toggled: Partial<Record<ShippingSectionKey, boolean>>;
  limits: Partial<Record<ShippingSectionKey, number>>;
  filters: Partial<Record<ShippingSectionKey, SectionFilter>>;
  offset: number;
};

export function ShippingSection({
  orders, due, companies, country, template, reminded, matches, readonly, refresh, renderCard, onRemind, onReassign, onOpenShipping, onOpenOrder, onError,
  currency, areas = [], provinces = [], initialList, onRememberList,
}: {
  orders: Order[];
  initialList: ShippingListMemory;
  onRememberList: (patch: Partial<Omit<ShippingListMemory, "owner">>) => void;
  /** Area and province names (captain_operations), for the area headings and the area filter inside each state. */
  areas?: AreaName[];
  provinces?: { id: string; name: string }[];
  due: ShippingDueState;
  companies: Record<string, ShippingCompany>;
  country: string;
  /** The officer's pickup-reminder template from his preferences ("" = the default text). */
  template: string;
  /** Ids already reminded today. */
  reminded: Set<string>;
  matches: ReadonlySet<string>;
  readonly: boolean;
  refresh: Refresh;
  currency: string;
  renderCard: (o: Order, extra: ShippingCardExtra) => React.ReactNode;
  /** Called after WhatsApp was opened for an order (the caller marks it reminded for today). */
  onRemind: (o: Order) => void;
  onReassign: (o: Order) => void;
  /** Opens the shipping sheet of an order (e.g. «رجعت إليّ»). */
  onOpenShipping: (o: Order) => void;
  /** Opens the order details by id (from the inventory's drill-down). */
  onOpenOrder: (id: string) => void;
  onError: (m: string) => void;
}) {
  const { colors, s } = useTheme();
  const [initialOffset] = useState(() => ({ x: 0, y: initialList.offset }));
  const [query, setQuery] = useState(initialList.query);
  const [toggled, setToggled] = useState(initialList.toggled);
  const [limits, setLimits] = useState(initialList.limits);
  const [view, setView] = useState<"list" | "stock">("list");
  const [sheet, setSheet] = useState<null | { kind: "remind"; queue: Order[] } | { kind: "follow" }>(null);
  const [filters, setFilters] = useState(initialList.filters);
  React.useLayoutEffect(() => {
    onRememberList({ query, toggled, limits, filters });
  }, [onRememberList, query, toggled, limits, filters]);
  // «اليوم» and «آخر 7 أيام» count from when the screen opened (a lazy initializer, so render stays pure).
  const [now] = useState(Date.now);
  const q = query.trim();
  const mine = useMemo(() => orders.filter(isShipping), [orders]);
  const nameOf = useCallback((o: Order) => (o.shipping_company_id ? companies[o.shipping_company_id]?.name ?? "" : ""), [companies]);
  const trackOf = useCallback((o: Order) => trackingLink(o.shipping_company_id ? companies[o.shipping_company_id]?.tracking_url ?? null : null, o.waybill_no), [companies]);
  const visible = useMemo(() => (q ? mine.filter((o) => shippingSearchMatches(o, q, nameOf(o))) : mine), [mine, q, nameOf]);
  const grouped = useMemo(() => groupShippingOrders(visible, due.map), [visible, due.map]);
  const sections = grouped.sections.filter((x) => x.count > 0);
  const hasCompany = mine.some((o) => o.shipping_stage && companyStages.includes(o.shipping_stage));
  const waitingDue = !readonly && hasCompany && (due.state === "idle" || due.state === "loading") && Object.keys(due.map).length === 0;
  const urgent = useMemo(() => {
    const all = groupShippingOrders(mine, due.map).counts;
    return all.return_due + all.pickup_due + all.failed;
  }, [mine, due.map]);
  const active = mine.filter((o) => o.shipping_stage && !FINISHED.includes(sectionKeyOf(o))).length;

  const daysOf = useCallback((o: Order) => due.map[o.id]?.days ?? null, [due.map]);
  const textFor = useCallback((o: Order) => renderTemplate(template.trim() ? template : defaultPickupReminderTemplate, { name: o.customer_name, company: nameOf(o), waybill: o.waybill_no, days: daysOf(o) ?? "" }), [template, nameOf, daysOf]);
  const linkFor = useCallback((o: Order) => whatsappNoticeLink(o, null, {
    company: nameOf(o) || null, trackingTemplate: o.shipping_company_id ? companies[o.shipping_company_id]?.tracking_url ?? null : null,
    country: country || undefined, purpose: "pickup_reminder", template, days: daysOf(o) ?? undefined,
  }), [nameOf, companies, country, template, daysOf]);
  const remindOne = useCallback((o: Order) => {
    const url = linkFor(o);
    if (!url) { onError("لا رقم واتساب صالح لهذا الزبون"); return; }
    void Linking.openURL(url).then(() => onRemind(o)).catch(() => onError("تعذّر فتح واتساب"));
  }, [linkFor, onRemind, onError]);

  // The Android back button leaves the inventory first.
  useEffect(() => {
    if (view !== "stock") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setView("list"); return true; });
    return () => sub.remove();
  }, [view]);

  const pullRefresh = useMemo<Refresh>(() => ({ refreshing: refresh.refreshing, onRefresh: () => { refresh.onRefresh(); void due.refresh(); } }), [refresh, due]);
  const filterCtx = useMemo<FilterContext>(() => ({
    due: due.map, reminded, matches, areas, provinces, now,
    companies: Object.fromEntries(Object.entries(companies).map(([id, c]) => [id, c.name])),
  }), [due.map, reminded, matches, areas, provinces, companies, now]);
  const setFilter = (key: ShippingSectionKey, patch: SectionFilter) => setFilters((f) => ({ ...f, [key]: { ...f[key], ...patch } }));
  const isOpen = (sec: GroupedShippingSection) => (q ? true : toggled[sec.key] ?? !FINISHED.includes(sec.key));
  let cardIndex = 0;

  const pickupQueue = grouped.sections.find((x) => x.key === "pickup_due")?.orders ?? [];
  const returnRows = grouped.sections.find((x) => x.key === "return_due")?.orders ?? [];
  const todo = pickupQueue.filter((o) => !reminded.has(o.id) && o.customer_phone).length;

  const body = (
    <ScrollView
      testID="shipping-list"
      contentOffset={initialOffset}
      scrollEventThrottle={64}
      onScroll={(event) => onRememberList({ offset: event.nativeEvent.contentOffset.y })}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={[s.content, { gap: 0 }]}
    >
      <View style={{ gap: 12, marginBottom: 10 }}>
        <View style={[s.row, { justifyContent: "space-between", gap: 10 }]}>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17, lineHeight: 26 }}>
              {mine.length ? `${active} شحنة نشطة` : "طلبات الشحن"}
            </Text>
            {mine.length ? (
              <Text style={[s.muted, { fontSize: 13 }, urgent > 0 && {color:colors.warning, fontWeight:"700"}]} accessibilityLiveRegion="polite">
                {urgent ? `${urgent} تحتاج متابعة الآن` : "لا شيء يحتاج متابعة عاجلة"}
              </Text>
            ) : null}
          </View>
          <Pressable
            testID="open-shipping-stock"
            accessibilityRole="button"
            accessibilityLabel="جرد الشحن: القطع عند شركات الشحن"
            onPress={() => setView("stock")}
            style={({ pressed }) => [s.chip, { backgroundColor: pressed ? colors.soft : colors.card, minHeight: 48, paddingHorizontal: 16, gap: 8 }]}
          >
            <Icon name="box" size={18} color={colors.primary} />
            <Text style={{ fontWeight: "700", fontSize: 14, color: colors.primary }}>جرد الشحن</Text>
          </Pressable>
        </View>
        {mine.length > 0 && (
          <View style={[s.row, s.input, { backgroundColor: colors.card, paddingVertical: 4, minHeight: 52 }]}>
            <Icon name="search" color={colors.muted} />
            <TextInput
              testID="shipping-search"
              accessibilityLabel="بحث في طلبات الشحن"
              placeholder="اسم، هاتف، رقم طلب أو بوليصة"
              placeholderTextColor={colors.muted}
              value={query}
              onChangeText={setQuery}
              style={{ flex: 1, textAlign: "right", minWidth: 0, fontSize: 15, color: colors.text, minHeight: 44 }}
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" onPress={() => setQuery("")} style={s.iconButton}>
                <Icon name="x" size={18} />
              </Pressable>
            ) : null}
          </View>
        )}
        {readonly ? <Notice tone="info" icon="lock" text="وضع القراءة دون اتصال: تُعرض آخر بيانات محفوظة، ومواعيد الاستلام والجرد تحتاج اتصالاً." testID="shipping-offline" /> : null}
        {!readonly && due.state === "error" ? (
          <Notice tone="warning" icon="hourglass" text={"تعذّر جلب مواعيد الاستلام؛ تُعرض الشحنات بمراحلها فقط. " + due.error} action="إعادة المحاولة" onAction={() => void due.refresh()} testID="shipping-due-error" />
        ) : null}
      </View>

      {mine.length === 0 ? (
        <View testID="shipping-empty" style={[s.card, { alignItems: "center", gap: 12, paddingVertical: 34 }]}>
          <View style={{ backgroundColor: colors.soft, padding: 18, borderRadius: 44 }}><ShippingGlyph name="parcel" size={40} color={colors.primary} /></View>
          <Text style={{ fontWeight: "700", fontSize: 17 }}>لا طلبات شحن بعد</Text>
          <Text style={[s.muted, { textAlign: "center" }]}>عندما تُسند إليك طلبات تُشحن عبر شركة، تظهر هنا بأقسامها: التأكيد مع الزبون، التسليم للشركة، موعد الاستلام والاسترداد.</Text>
          <Pressable accessibilityRole="button" onPress={() => setView("stock")} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: colors.primary, fontWeight: "700" }}>افتح جرد الشحن</Text>
          </Pressable>
        </View>
      ) : waitingDue ? (
        <View style={{ gap: 10 }}>
          <View style={[s.row, { gap: 8 }]}>
            <NatureLogoLoader variant="fetch" size={22} label="جارٍ جلب مواعيد الاستلام" />
            <Text style={s.muted}>جارٍ ترتيب الشحنات حسب مواعيدها…</Text>
          </View>
          <ListLoading label="جارٍ تحميل طلبات الشحن" count={3} lines={2} testID="shipping-loading" />
        </View>
      ) : sections.length === 0 ? (
        <View testID="shipping-no-results" style={[s.card, { alignItems: "center", gap: 10, paddingVertical: 30 }]}>
          <Icon name="search" size={32} color={colors.muted} />
          <Text style={{ fontWeight: "700" }}>لا نتائج مطابقة</Text>
          <Text style={[s.muted, { textAlign: "center" }]}>جرّب اسماً آخر أو رقم الموبايل أو رقم الطلب أو البوليصة.</Text>
          <Button label="مسح البحث" outline onPress={() => setQuery("")} />
        </View>
      ) : (
        sections.map((sec, si) => {
          const open = isOpen(sec);
          const limit = limits[sec.key] ?? PAGE;
          // Inside each state: its own filters, then the orders under one heading per area (province, then area).
          const choice = filters[sec.key] ?? {};
          const options = sectionFilterOptions(sec.key, sec.orders, filterCtx);
          const filtered = applySectionFilter(sec.key, sec.orders, choice, filterCtx);
          const shown = filtered.slice(0, limit);
          const areaGroups = sectionAreaGroups(shown, filterCtx);
          const strong = sec.count > 0 && (sec.key === "return_due" || sec.key === "pickup_due" || sec.key === "failed");
          const start = cardIndex;
          if (open) cardIndex += shown.length;
          return (
            <View key={sec.key} style={{ marginTop: si ? 12 : 0, gap: 8 }}>
              <SectionHeader sec={sec} open={open} strong={strong} onToggle={() => setToggled((t) => ({ ...t, [sec.key]: !open }))} />
              <Collapsible open={open}>
                <View style={{ gap: 8 }}>
                  {!q && sec.key === "pickup_due" ? (
                    <ActionStrip testID="remind-customers" tone="warning" icon="wa" label="ذكّر الزبائن"
                      hint={todo ? `${todo} من ${pickupQueue.length} ينتظرون` : "تمت تذكيرات اليوم"}
                      onPress={() => (readonly ? onError("التذكير يحتاج اتصالاً") : setSheet({ kind: "remind", queue: pickupQueue.filter((o) => o.customer_phone) }))} />
                  ) : null}
                  {!q && sec.key === "return_due" ? (
                    <ActionStrip testID="follow-company-action" tone="danger" icon="pin" label="تابع الشركة" hint="تتبّع واستلام المرتجع"
                      onPress={() => setSheet({ kind: "follow" })} />
                  ) : null}
                  <FilterRow testID={"filter-" + sec.key + "-chip"} label="تصفية حسب الحالة" options={options.chips} value={choice.chip} onChange={(chip) => setFilter(sec.key, { chip })} />
                  <FilterRow testID={"filter-" + sec.key + "-area"} label="تصفية حسب المنطقة" options={options.areas} value={choice.area} onChange={(area) => setFilter(sec.key, { area })} />
                  <FilterRow testID={"filter-" + sec.key + "-company"} label="تصفية حسب الشركة" options={options.companies} value={choice.company} onChange={(company) => setFilter(sec.key, { company })} />
                  {filtered.length === 0 ? (
                    <View style={[s.row, { gap: 8, paddingVertical: 10, paddingHorizontal: 4 }]}>
                      <Text style={[s.muted, { flex: 1 }]}>لا طلبات بهذا الاختيار.</Text>
                      <Button label="عرض الكل" outline onPress={() => setFilters((f) => ({ ...f, [sec.key]: {} }))} />
                    </View>
                  ) : null}
                  {areaGroups.map((g) => (
                    <React.Fragment key={g.key}>
                      <AreaHeading label={g.label} count={g.orders.length} />
                      {g.orders.map((o) => {
                        const i = shown.indexOf(o);
                        return (
                          <Stagger key={o.id} index={start + i} group="shipping-list">
                            {renderCard(o, {
                              shippingDue: due.map[o.id] ?? null,
                              shippingCompany: o.shipping_company_id && companies[o.shipping_company_id]
                                ? { name: companies[o.shipping_company_id].name, tracking_url_template: companies[o.shipping_company_id].tracking_url } : null,
                              shippingVisible: open && start + i < 6,
                              // The match chip only where it changes a decision: the new confirmed order, or a parcel at risk of a return.
                              shippingMatch: matches.has(o.id) && (o.shipping_stage === "awaiting_handoff" || o.shipping_stage === "delivery_failed"
                                || due.map[o.id]?.state === "return"),
                              shippingReminded: reminded.has(o.id),
                              onReassign,
                              onRemind: sec.key === "pickup_due" && o.customer_phone ? remindOne : undefined,
                            })}
                          </Stagger>
                        );
                      })}
                    </React.Fragment>
                  ))}
                  {filtered.length > limit ? (
                    <Button label={`عرض المزيد (${filtered.length - limit})`} outline onPress={() => setLimits((l) => ({ ...l, [sec.key]: limit + PAGE }))} />
                  ) : null}
                </View>
              </Collapsible>
            </View>
          );
        })
      )}
    </ScrollView>
  );

  // The list and the inventory swap in one stage, so going in enters from the left and coming back from the right.
  if (view === "stock") {
    return (
      <DirectionalSwap index={1} flex>
        <ShippingStock currency={currency} readonly={readonly} onBack={() => setView("list")} onOpenOrder={onOpenOrder} />
      </DirectionalSwap>
    );
  }
  return (
    <DirectionalSwap index={0} flex>
    <View style={{ flex: 1 }}>
      <Pull refresh={pullRefresh}>{body}</Pull>
      {sheet?.kind === "remind" ? (
        <RemindFlow queue={sheet.queue} reminded={reminded} textFor={textFor} linkFor={linkFor} daysFor={daysOf} companyFor={nameOf}
          onMark={onRemind} onClose={() => setSheet(null)} onError={onError} />
      ) : null}
      {sheet?.kind === "follow" ? (
        <FollowCompany rows={returnRows} companyFor={nameOf} trackFor={trackOf} daysFor={daysOf}
          onOpen={(o) => { setSheet(null); onOpenShipping(o); }} onClose={() => setSheet(null)} onError={onError} />
      ) : null}
    </View>
    </DirectionalSwap>
  );
}

/** A shipping order's resting section by stage (the finished groups). */
function sectionKeyOf(o: Order): ShippingSectionKey {
  return o.shipping_stage ? sectionOfStage(o.shipping_stage) : "confirm";
}
