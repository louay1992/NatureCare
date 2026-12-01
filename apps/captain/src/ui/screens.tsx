import React, { useEffect, useMemo, useRef, useState } from "react";
import { ThemeStudio } from "./ThemeStudio";
import { NavEditor } from "./NavEditor";
import { Pull, Stagger, type Refresh } from "./motion";
import {
  Image,
  ScrollView,
  View,
  Pressable,
  TextInput,
} from "react-native";
import { Text, Button, Card, Hero, Icon, Empty, BackBar, FlexSwitch, fitFont, useTheme } from "./primitives";
import { cashPaid, date, money, walletFee } from "../domain/model";
import type { Order, Snapshot, Statement, Stock } from "../domain/types";
import { OrderCard } from "./OrderCard";
import type { Preferences } from "../domain/preferences";
import { api } from "../services/api";
import { vault } from "../services/vault";
export function AccountScreen({
  data,
  hideBalance = false,
  onToggleBalance,
  refresh,
  onLedger,
  onStock,
  footer,
}: {
  data: Snapshot;
  hideBalance?: boolean;
  onToggleBalance: () => void;
  refresh?: Refresh;
  onLedger: (key: "orders" | "pay" | "fees") => void;
  onStock: () => void;
  footer?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  const b = data.balance,
    currency = data.settings.currency || "";
  return (
    <Pull refresh={refresh}>
    <ScrollView contentContainerStyle={s.content} testID="account-screen">
      <View style={s.row}>
        <Text accessibilityRole="header" style={[s.pageTitle, { flex: 1 }]}>
          حسابي
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hideBalance ? "إظهار الرصيد" : "إخفاء الرصيد"}
          onPress={onToggleBalance}
          style={s.iconButton}
        >
          <Icon name={hideBalance ? "eye" : "lock"} size={20} />
        </Pressable>
      </View>
      <Hero
        label="المتبقي عليّ تسليمه للإدارة"
        value={hideBalance ? "••••" : money(b?.balance, currency)}
        detail={(b?.delivered_count || 0) + " طلب مُسلَّم"}
      />
      <Text accessibilityRole="header" style={s.heading}>
        الكشوف المالية
      </Text>
      <Card style={{ padding: 0 }}>
        {(
          [
            {
              key: "orders",
              label: "مجموع الطلبات المسلّمة",
              value: b?.delivered_total,
              icon: "box",
              color: colors.primary,
            },
            {
              key: "pay",
              label: "مجموع الدفعات المسددة",
              value: b ? cashPaid(b, data.payments) : undefined,
              icon: "cash",
              color: colors.green,
            },
            {
              key: "fees",
              label: "مجموع أجور التوصيل",
              value: b?.fees_total,
              icon: "truck",
              color: colors.warning,
            },
          ] as const
        ).map((r) => (
          <Pressable
            key={r.key}
            accessibilityRole="button"
            accessibilityLabel={r.label}
            onPress={() => onLedger(r.key)}
            style={[
              s.row,
              { padding: 15, borderBottomWidth: 1, borderColor: colors.border },
            ]}
          >
            <View
              style={{
                backgroundColor: colors.soft,
                padding: 10,
                borderRadius: 13,
              }}
            >
              <Icon name={r.icon} color={r.color} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text
                style={{ fontSize: 14, lineHeight: 20, color: colors.muted }}
              >
                {r.label}
              </Text>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontWeight: "700", fontSize: fitFont(money(r.value, currency), 20), fontVariant: ["tabular-nums"] }}>
                {money(r.value, currency)}
              </Text>
            </View>
            <Icon name="chev" size={16} color={colors.muted} />
          </Pressable>
        ))}
      </Card>
      <WeekBars orders={data.orders} />
      <Card>
        <Text style={{ fontWeight: "700", marginBottom: 10 }}>
          الدفعات المسددة
        </Text>
        {data.payments.length ? (
          data.payments.slice(0, 5).map((p) => (
            <View
              key={p.id}
              style={[
                s.row,
                {
                  paddingVertical: 10,
                  borderBottomWidth: 1,
                  borderColor: colors.border,
                },
              ]}
            >
              <Icon name="checkc" color={colors.green} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: "700", fontSize: 14 }}>
                  {date(p.created_at)}
                </Text>
                {p.note && <Text style={s.muted}>{p.note}</Text>}
              </View>
              <Text style={{ fontWeight: "700" }}>
                {money(p.amount, currency)}
              </Text>
            </View>
          ))
        ) : (
          <Empty title="لا توجد دفعات بعد" />
        )}
      </Card>
      {footer}
    </ScrollView>
    </Pull>
  );
}
/** Deliveries per day this week (Code & Chill sales board): today in gold, every value also as text. */
export function WeekBars({ orders }: { orders: Snapshot["orders"] }) {
  const { colors, s } = useTheme();
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus" }).format(d);
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getTime() - (6 - i) * 86400000);
    return {
      key: day(d),
      label: i === 6 ? "اليوم" : new Intl.DateTimeFormat("ar-SY-u-nu-latn", { day: "numeric", timeZone: "Asia/Damascus" }).format(d),
      name: new Intl.DateTimeFormat("ar-SY-u-nu-latn", { weekday: "long", day: "numeric", timeZone: "Asia/Damascus" }).format(d),
    };
  });
  const counts = Object.fromEntries(days.map((d) => [d.key, 0]));
  for (const o of orders) if (o.status === "delivered" && o.delivered_at) {
    const k = day(new Date(o.delivered_at));
    if (k in counts) counts[k] += 1;
  }
  const top = Math.max(1, ...Object.values(counts));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <Card style={{ gap: 12 }}>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Text style={{ fontWeight: "700" }}>تسليماتك هذا الأسبوع</Text>
        <Text style={s.muted}>{total} طلب</Text>
      </View>
      <View style={{ flexDirection: "row-reverse", alignItems: "flex-end", gap: 8, height: 120 }} accessibilityLabel={days.map((d) => `${d.name}: ${counts[d.key]}`).join("، ")}>
        {days.map((d, i) => {
          // Right to left in time, as Arabic reads: the oldest day on the right, today on the left.
          const isToday = i === days.length - 1;
          return (
            <View key={d.key} style={{ flex: 1, alignItems: "center", gap: 4 }}>
              <Text style={{ fontSize: 12, lineHeight: 18, color: colors.muted }}>{counts[d.key]}</Text>
              <View style={{ width: "100%", maxWidth: 28, height: Math.max(4, (counts[d.key] / top) * 72), borderRadius: 8, backgroundColor: isToday ? colors.accent : colors.soft }} />
              <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 18, color: isToday ? colors.text : colors.muted, fontWeight: isToday ? "700" : "400" }}>{d.label}</Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const STOCK_PAGE = 60;
const NO_CATEGORY = "بدون تصنيف";
export function StockScreen({
  data,
  header,
  refresh,
  initialFilter = "all",
}: {
  data: Snapshot;
  header?: React.ReactNode;
  refresh?: Refresh;
  /** Where the screen opens; the home stock alert opens it on what ran out or ran low. */
  initialFilter?: "all" | "out" | "low";
}) {
  const { colors, s } = useTheme();
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState<string>(initialFilter),
    [category, setCategory] = useState<string | null>(null),
    [grouped, setGrouped] = useState(false),
    [open, setOpen] = useState<string | null>(null),
    [shown, setShown] = useState(STOCK_PAGE),
    catScroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    low = Number(data.settings.low_stock || 3);
  // On hand, reserved for orders in delivery, and what is free to sell (design reference v1.7, section 6).
  // The numbers belong to each product: no store-wide totals, which add unlike products together.
  const reserved = (i: Stock) => Math.max(0, Number(i.reserved || 0)),
    free = (i: Stock) => Math.max(0, Number(i.qty) - reserved(i)),
    state = (i: Stock) => (free(i) <= 0 ? "out" : free(i) <= low ? "low" : "ok"),
    levels = data.stock.some((i) => i.reserved !== undefined),
    cat = (i: Stock) => i.category || NO_CATEGORY;
  const rank = { out: 0, low: 1, ok: 2 } as const;
  const categories = useMemo(() => {
    const names = [...new Set(data.stock.map(cat))].sort((a, b) => (a === NO_CATEGORY ? 1 : b === NO_CATEGORY ? -1 : a.localeCompare(b, "ar")));
    // One category only, or none sent by the server: nothing to choose from.
    return names.length > 1 || (names.length === 1 && names[0] !== NO_CATEGORY) ? names : [];
  }, [data.stock]);
  const needle = q.trim();
  const inCategory = data.stock.filter((i) => !category || cat(i) === category);
  const count = (k: string) => inCategory.filter((i) => k === "all" || state(i) === k).length;
  const list = inCategory
    .filter((i) => (filter === "all" || state(i) === filter) && i.products.name.includes(needle))
    .sort((a, b) => (grouped ? cat(a).localeCompare(cat(b), "ar") : 0) || rank[state(a)] - rank[state(b)] || a.products.name.localeCompare(b.products.name, "ar"));
  const visible = list.slice(0, shown);
  const pick = (f: () => void) => {
    f();
    setShown(STOCK_PAGE);
    setOpen(null);
  };
  const chip = (on: boolean) => [s.chip, { minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: on ? colors.action : colors.card }];
  const rows: React.ReactNode[] = [];
  let lastGroup = "";
  visible.forEach((i, n) => {
    if (grouped && cat(i) !== lastGroup) {
      lastGroup = cat(i);
      const inGroup = list.filter((x) => cat(x) === lastGroup);
      const attention = inGroup.filter((x) => state(x) !== "ok").length;
      rows.push(
        <View key={"g:" + lastGroup} style={[s.row, { justifyContent: "space-between", paddingTop: 8 }]} accessibilityRole="header">
          <Text style={{ fontWeight: "700" }}>{lastGroup}</Text>
          <Text style={[s.muted, { fontSize: 13 }]}>
            {inGroup.length} منتج{attention ? ` · ${attention} يحتاج انتباه` : ""}
          </Text>
        </View>,
      );
    }
    const k = state(i),
      c = k === "out" ? colors.red : k === "low" ? colors.warning : colors.green,
      held = reserved(i),
      id = i.product_id || String(n),
      expanded = open === id;
    rows.push(
      <Stagger key={id} index={n} group="stock">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${i.products.name}، متاح ${free(i)}`}
          accessibilityState={{ expanded }}
          onPress={() => setOpen(expanded ? null : id)}
        >
          <Card style={{ padding: 10, gap: 8 }}>
            <View style={[s.row, { gap: 10 }]}>
              <View style={{ width: 44, height: 44, borderRadius: 12, overflow: "hidden", backgroundColor: c + "18", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                {i.image ? (
                  <Image source={{ uri: i.image }} style={{ width: 44, height: 44 }} resizeMode="cover" accessibilityIgnoresInvertColors />
                ) : (
                  <Text style={{ color: c, fontWeight: "700", fontSize: 18 }}>{i.products.name.charAt(0)}</Text>
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text numberOfLines={1} style={{ fontWeight: "700" }}>{i.products.name}</Text>
                {levels && held > 0 ? <Text style={[s.muted, { fontSize: 13 }]}>محجوز {held}</Text> : null}
              </View>
              <View style={{ alignItems: "center", minWidth: 52, flexShrink: 0 }}>
                <Text style={{ color: c, fontSize: 22, lineHeight: 26, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{free(i)}</Text>
                <Text style={{ color: c, fontSize: 12 }}>{k === "out" ? "نفد" : k === "low" ? "منخفض" : levels ? "متاح" : "متوفر"}</Text>
              </View>
            </View>
            {expanded ? (
              <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 2 }}>
                {levels ? (
                  <Text style={s.muted}>
                    الموجود {i.qty} = المتاح {free(i)} + المحجوز {held}
                  </Text>
                ) : (
                  <Text style={s.muted}>الموجود {i.qty}</Text>
                )}
                {i.category ? <Text style={[s.muted, { fontSize: 13 }]}>التصنيف: {i.category}</Text> : null}
              </View>
            ) : null}
          </Card>
        </Pressable>
      </Stagger>,
    );
  });
  return (
    <Pull refresh={refresh}>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {header}
      <TextInput
        accessibilityLabel="بحث في الجرد"
        value={q}
        onChangeText={(v) => pick(() => setQ(v))}
        placeholderTextColor={colors.muted}
        placeholder="ابحث عن منتج…"
        style={s.input}
      />
      <View style={s.row} accessibilityRole="radiogroup">
        {[
          ["all", "الكل"],
          ["low", "منخفض"],
          ["out", "نفد"],
        ].map(([k, label]) => (
          <Pressable
            key={k}
            accessibilityRole="radio"
            accessibilityState={{ checked: filter === k }}
            style={[...chip(filter === k), { flex: 1, justifyContent: "center" }]}
            onPress={() => pick(() => setFilter(k))}
          >
            <Text style={{ color: filter === k ? "#fff" : colors.text, fontSize: 14 }}>
              {label} {count(k)}
            </Text>
          </Pressable>
        ))}
      </View>
      {categories.length ? (
        // One line that scrolls sideways, so the product list stays on the first screen however many categories exist.
        // The layout is mirrored by hand (row-reverse), so the scroll starts at the right edge, where Arabic starts.
        <ScrollView
          ref={catScroll}
          horizontal
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={() => catScroll.current?.scrollToEnd({ animated: false })}
          testID="stock-categories"
          contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}
        >
          {!category ? (
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel="عرض المنتجات حسب التصنيف"
              accessibilityState={{ checked: grouped }}
              style={[...chip(grouped), { borderColor: colors.action }]}
              onPress={() => pick(() => setGrouped(!grouped))}
            >
              <Text style={{ color: grouped ? "#fff" : colors.action, fontSize: 14, fontWeight: "700" }}>حسب التصنيف</Text>
            </Pressable>
          ) : null}
          {[null, ...categories].map((c) => (
            <Pressable
              key={c || "all"}
              accessibilityRole="radio"
              accessibilityState={{ checked: category === c }}
              style={chip(category === c)}
              onPress={() => pick(() => setCategory(c))}
            >
              <Text style={{ color: category === c ? "#fff" : colors.text, fontSize: 14 }}>{c || "كل التصنيفات"}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {list.length ? (
        <>
          {rows}
          {list.length > visible.length ? (
            <Button label={`عرض المزيد (${list.length - visible.length})`} outline onPress={() => setShown(shown + STOCK_PAGE)} />
          ) : null}
        </>
      ) : (
        <Empty title={data.stock.length ? "لا نتائج مطابقة" : "لا يوجد جرد مسجّل"} />
      )}
    </ScrollView>
    </Pull>
  );
}
export function LedgerScreen({
  data,
  section,
  readonly,
  onBack,
  onOrder,
}: {
  data: Snapshot;
  section: "orders" | "pay" | "fees";
  readonly: boolean;
  onBack: () => void;
  onOrder: (id: string) => void;
}) {
  const { colors, s } = useTheme();
  const [statement, setStatement] = useState<Statement | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [limit, setLimit] = useState(50),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => {
      if (alive) {
        setLoading(true);
        setError("");
      }
    });
    const key = "private:" + data.owner + ":statement";
    void (async () => {
      try {
        if (readonly) {
          const cached = await vault.get<Statement>(key);
          if (alive) {
            setStatement(cached);
            setError("آخر بيانات محفوظة على الجهاز");
          }
          return;
        }
        const result = await api.statement(data.captain.id);
        if (alive) {
          setStatement(result);
          await vault.set(key, result);
        }
      } catch (e) {
        if (alive)
          setError(e instanceof Error ? e.message : "تعذّر تحميل الكشف الكامل");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [data.owner, data.captain.id, section, readonly, retry]);
  const pay = section === "pay",
    fees = section === "fees",
    title = pay
      ? "الدفعات المسددة"
      : fees
        ? "أجور التوصيل"
        : "الطلبات المسلّمة",
    records: any[] = pay
      ? statement?.payments || data.payments
      : statement?.orders ||
        data.orders.filter((o) => o.status === "delivered");
  const timestamp = (r: any) =>
      pay ? r.created_at : r.delivered_at || r.status_at || r.created_at,
    amount = (r: any) =>
      Number(
        pay
          ? r.amount
          : fees
            ? r.delivery_fee
            : (r.owed_amount ?? r.items_total),
      ) || 0,
    // A wallet order's fee settles the company due without cash (#91): listed apart, never in a cash total.
    fee = (r: any) => pay && walletFee(r);
  const ordered = records
      .slice()
      .sort((a, b) => Date.parse(timestamp(b)) - Date.parse(timestamp(a))),
    groups = new Map<string, { title: string; rows: any[]; sum: number }>();
  for (const r of ordered.slice(0, limit)) {
    const d = new Date(timestamp(r)),
      key = d.toLocaleDateString("ar-SY-u-nu-latn"),
      g = groups.get(key) || {
        title: d.toLocaleDateString("ar-SY-u-nu-latn", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
        rows: [],
        sum: 0,
      };
    g.rows.push(r);
    if (!fee(r)) g.sum += amount(r);
    groups.set(key, g);
  }
  const b = statement?.balance || data.balance,
    total = pay ? (b ? cashPaid(b, records) : undefined) : b?.[fees ? "fees_total" : "delivered_total"],
    currency = data.settings.currency || "";
  return (
    <ScrollView contentContainerStyle={s.content}>
      <BackBar label="رجوع إلى حسابي" onPress={onBack} />
      <Hero
        label={"مجموع " + title}
        value={money(total, currency)}
        icon={pay ? "cash" : fees ? "truck" : "box"}
      />
      {loading && <Text style={s.muted}>جارٍ تحميل كشف الحساب الكامل…</Text>}
      {error && (
        <View style={s.notice}>
          <Text>{error}</Text>
          {!readonly && (
            <Button
              label="إعادة المحاولة"
              outline
              onPress={() => setRetry(retry + 1)}
            />
          )}
        </View>
      )}
      {!statement && (
        <Text style={s.muted}>
          تظهر أحدث التفاصيل المتاحة إلى حين تحميل الكشف الكامل.
        </Text>
      )}
      {[...groups].map(([key, g]) => (
        <View key={key} style={{ gap: 7 }}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={{ fontWeight: "700", fontSize: 14 }}>{g.title}</Text>
            <Text style={s.muted}>{money(g.sum, currency)}</Text>
          </View>
          <Card>
            {g.rows.map((r) => (
              <Pressable
                key={r.id}
                accessibilityRole={pay ? "text" : "button"}
                onPress={() => {
                  if (!pay) onOrder(r.id);
                }}
                style={[
                  s.row,
                  {
                    paddingVertical: 12,
                    borderBottomWidth: 1,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Icon
                  name={fee(r) ? "truck" : pay ? "checkc" : fees ? "truck" : "box"}
                  color={fee(r) ? colors.primary : pay ? colors.green : colors.primary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700" }}>
                    {fee(r) ? "أجرة طلب مدفوع من الرصيد" : pay ? "دفعة مسددة" : `#${r.order_no} — ${r.customer_name}`}
                  </Text>
                  <Text style={s.muted}>
                    {date(timestamp(r))}
                    {r.note ? " · " + r.note : ""}
                  </Text>
                </View>
                <Text style={{ fontWeight: "700", fontSize: 14 }}>
                  {money(amount(r), currency)}
                </Text>
              </Pressable>
            ))}
          </Card>
        </View>
      ))}
      {ordered.length > limit && (
        <Button
          label="عرض المزيد"
          outline
          onPress={() => setLimit(limit + 50)}
        />
      )}{" "}
      {!loading && !records.length && <Empty />}
    </ScrollView>
  );
}
// Sample order for the card preview in preferences (no real customer).
const sampleOrder = {
  id: "preview",
  order_no: 128,
  captain_id: "",
  status: "in_delivery",
  customer_name: "سارة أحمد",
  customer_phone: "0944000000",
  customer_address: "دمشق، المزة، شارع الجلاء، بناء 4",
  total: 65000,
  items_total: 60000,
  delivery_fee: 5000,
  created_at: new Date().toISOString(),
  status_at: new Date().toISOString(),
  note: "يرجى الاتصال قبل الوصول",
  order_items: [
    { id: "p1", product_id: "p1", qty: 2, unit_price: 25000, list_price: 25000, products: { name: "مجموعة العناية اليومية" } },
    { id: "p2", product_id: "p2", qty: 1, unit_price: 10000, list_price: 10000, products: { name: "زيت الأرغان" } },
  ],
} as unknown as Order;
export function PreferencesScreen({
  value,
  onChange,
  onBack,
  onReset,
  backLabel = "رجوع إلى حسابي",
  extra,
}: {
  value: Preferences;
  onChange: (p: Partial<Preferences>) => void;
  onBack: () => void;
  onReset: () => void;
  backLabel?: string;
  /** 3.4: follow-up and WhatsApp preferences kept on the server for the captain's account. */
  extra?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  // One choice is a row of radio chips; the chosen chip carries the check, the others no icon (roadmap ع6).
  const choice = (key: keyof Preferences, title: string, options: [string, string][], hint?: string) => (
    <View key={key} style={{ gap: 8 }}>
      <Text style={{ fontWeight: "700" }}>{title}</Text>
      <View accessibilityRole="radiogroup" style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
        {options.map(([k, label]) => {
          const on = value[key] === k;
          return (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ checked: on }}
              onPress={() => onChange({ [key]: k })}
              style={[s.chip, { borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.soft : colors.card }]}
            >
              {on && <Icon name="check" size={16} />}
              <Text style={{ fontSize: 14, fontWeight: on ? "700" : "400" }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {!!hint && <Text style={[s.muted, { fontSize: 13 }]}>{hint}</Text>}
    </View>
  );
  const toggle = (key: "haptics" | "hideBalance" | "privateProfit" | "cardAddress" | "cardNote" | "cardContacts" | "cardItems", label: string, hint?: string) => (
    <View key={key} style={{ gap: 4 }}>
      <View style={[s.row, { justifyContent: "space-between", minHeight: 48 }]}>
        <Text style={{ flex: 1, fontWeight: "700" }}>{label}</Text>
        <FlexSwitch testID={key === "privateProfit" ? "pref-private-profit" : undefined} label={label} value={value[key]} onChange={(v) => onChange({ [key]: v })} />
      </View>
      {!!hint && <Text style={[s.muted, { fontSize: 13 }]}>{hint}</Text>}
    </View>
  );
  const section = (title: string, icon: string, children: React.ReactNode) => (
    <Card style={{ gap: 16 }}>
      <View style={[s.row, { gap: 10 }]}>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
          <Icon name={icon} size={18} />
        </View>
        <Text accessibilityRole="header" style={[s.heading, { flex: 1 }]}>
          {title}
        </Text>
      </View>
      {children}
    </Card>
  );
  return (
    <ScrollView contentContainerStyle={s.content}>
      <BackBar label={backLabel} onPress={onBack} title="تفضيلات الكابتن" />
      {section("المظهر", "sparkle", <ThemeStudio value={{ theme: value.theme, font: value.font, navStyle: value.navStyle }} onApply={(look) => onChange(look)} />)}
      {section("القائمة السفلية", "home", <NavEditor navTabs={value.navTabs} navPlus={value.navPlus} privateProfit={value.privateProfit} onApply={(next) => onChange(next)} />)}
      {section("بطاقات الطلبات", "receipt", <>
        {/* A real card with sample data, drawn with the captain's current choices. */}
        <View testID="card-preview" pointerEvents="none" accessibilityLabel="معاينة بطاقة الطلب" style={{ backgroundColor: colors.bg, borderRadius: 18, padding: 8 }}>
          <OrderCard
            key={value.cardDensity + value.cards}
            order={sampleOrder}
            currency="ل.س"
            business=""
            country=""
            captain=""
            requests={[]}
            changing={false}
            actionsDisabled={false}
            onAction={() => {}}
            onDetail={() => {}}
            onStatus={() => {}}
            onError={() => {}}
          />
        </View>
        {choice("cardDensity", "الكثافة", [
          ["comfortable", "مريحة (طلبان)"],
          ["compact", "متوسطة (3 طلبات)"],
          ["dense", "مكثّفة (4 طلبات)"],
        ], "عدد الطلبات الظاهرة في الشاشة على هاتف عادي.")}
        <Text style={{ fontWeight: "700" }}>ما تعرضه البطاقة</Text>
        {toggle("cardAddress", "العنوان")}
        {toggle("cardNote", "ملاحظة الطلب")}
        {toggle("cardContacts", "أزرار الاتصال وواتساب والخريطة", value.cardDensity === "dense" ? "في المكثّفة يظهر الاتصال، والبقية في «⋯»." : undefined)}
        {toggle("cardItems", "أسماء المنتجات وكمياتها")}
      </>)}
      {section("الطلبات", "box", <>
        {choice("home", "الشاشة الأولى", [
          ["home", "اليوم"],
          ["orders", "الطلبات"],
          ["account", "حسابي"],
        ])}
        {choice("cards", "منتجات الطلب على البطاقة", [
          ["compact", "مطوية"],
          ["detailed", "مفتوحة"],
        ])}
        {choice("sort", "الترتيب", [
          ["newest", "الأحدث أولاً"],
          ["oldest", "الأقدم أولاً"],
          ["area", "حسب العنوان"],
        ])}
      </>)}
      {section("التسليم والتجهيز", "truck", <>
        {choice("deliveryHold", "تأكيد التسليم", [
          ["2", "ثانيتان"],
          ["3", "3 ثوانٍ"],
          ["5", "5 ثوانٍ"],
          ["tap", "زر تأكيد"],
        ], "الضغط المطوّل يمنع التسليم بالخطأ. «زر تأكيد» يناسب قارئ الشاشة.")}
        {choice("basketView", "شكل سلة التجهيز", [
          ["list", "قائمة"],
          ["tiles", "بطاقات"],
          ["progress", "حسب الجاهزية"],
        ])}
        {choice("basketCount", "عدّاد السلة", [
          ["kinds", "الأصناف المتبقية"],
          ["units", "القطع المتبقية"],
        ])}
        {choice("basketSide", "مكان زر السلة", [
          ["left", "يسار"],
          ["right", "يمين"],
        ])}
      </>)}
      {section("الحركة والاهتزاز", "refresh", <>
        {choice("motion", "الحركة", [
          ["full", "كاملة"],
          ["reduced", "مخففة"],
        ], "تتبع الحركة المخففة إعداد الجهاز أيضاً.")}
        {toggle("haptics", "الاهتزاز عند التفاعل")}
      </>)}
      {section("المال", "wallet", <>
        {toggle("hideBalance", "إخفاء الرصيد على الشاشة")}
        {toggle(
          "privateProfit",
          "إضافة ربحي على طلبات البيع الخاصة",
          value.privateProfit
            ? "تكتب ربحك لكل منتج ضمن سقفه عند البيع من زر «+»، ويحفظه التطبيق في «أرباحي الخاصة»."
            : "طلبات البيع الخاصة بسعر الإدارة دون إضافة ربح.",
        )}
      </>)}
      {extra}
      <Button label="إعادة التفضيلات للقيم الافتراضية" outline icon="undo" onPress={onReset} />
    </ScrollView>
  );
}
