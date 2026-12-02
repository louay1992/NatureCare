import React, { useEffect, useState } from "react";
import { ThemeStudio } from "./ThemeStudio";
import { NavEditor } from "./NavEditor";
import { Pull, type Refresh } from "./motion";
import {
  ScrollView,
  View,
  Pressable,
} from "react-native";
import { Text, Button, Card, Hero, Icon, Empty, BackBar, FlexSwitch, RtlStrip, fitFont, useTheme } from "./primitives";
import { defaultLenses, lensKeys, lensLabels, parseLenses, serializeLenses, sortChoices, type Lens, type LensKey } from "../domain/lens";
import { cashPaid, date, money, walletFee } from "../domain/model";
import type { Order, Snapshot, Statement } from "../domain/types";
import { OrderCard } from "./OrderCard";
import type { Preferences } from "../domain/preferences";
import { api } from "../services/api";
import { vault } from "../services/vault";
import { ListLoading } from "./Loading";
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
      {/* The balance above includes cash moved between captains; show it so the totals reconcile. */}
      {!!Number(b?.peer_net) && (
        <Card style={{ gap: 4 }}>
          <View style={[s.row, { gap: 10 }]}>
            <Icon name="swap" color={colors.primary} />
            <Text style={{ flex: 1, fontSize: 14, color: colors.muted }}>صافي تحويلات العهدة بين الكباتن</Text>
            <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>
              {hideBalance ? "••••" : (Number(b?.peer_net) > 0 ? "+" : "−") + money(Math.abs(Number(b?.peer_net)), currency)}
            </Text>
          </View>
          <Text style={{ fontSize: 13, color: colors.muted }}>داخل في «المتبقي عليّ تسليمه للإدارة» أعلاه.</Text>
        </Card>
      )}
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

export { StockScreen } from "./StockScreen";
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
      {loading && <ListLoading label="جارٍ تحميل كشف الحساب الكامل" count={records.length ? 1 : 3} />}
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
/** 3.7: one row per order state: grouped by area or not, and the sort that state opens with. */
function LensPreferences({ value, onChange }: { value: Preferences; onChange: (p: Partial<Preferences>) => void }) {
  const { colors, s } = useTheme();
  const lenses = parseLenses(value.lenses);
  const set = (key: LensKey, lens: Lens) => onChange({ lenses: serializeLenses({ ...lenses, [key]: lens }) });
  return (
    <View style={{ gap: 14 }} testID="lens-preferences">
      <Text style={{ fontWeight: "700" }}>ترتيب كل حالة</Text>
      {lensKeys.map((key) => (
        <View key={key} style={{ gap: 8, paddingBottom: 12, borderBottomWidth: 1, borderColor: colors.border }}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Text style={{ fontWeight: "700", flex: 1 }}>{lensLabels[key]}</Text>
            <Text style={[s.muted, { fontSize: 13 }]}>حسب المنطقة</Text>
            <FlexSwitch label={"حسب المنطقة في " + lensLabels[key]} value={lenses[key].group} onChange={(v) => set(key, { ...lenses[key], group: v })} />
          </View>
          <RtlStrip fade={colors.card} contentContainerStyle={[s.row, { gap: 8 }]}>
            {sortChoices[key].map((c) => {
              const on = lenses[key].sort === c.key;
              return (
                <Pressable key={c.key} accessibilityRole="radio" accessibilityLabel={`${lensLabels[key]}: ${c.label}`} accessibilityState={{ checked: on }}
                  onPress={() => set(key, { ...lenses[key], sort: c.key })}
                  style={[s.chip, { minHeight: 44, borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.soft : colors.card }]}>
                  {on && <Icon name="check" size={14} />}
                  <Text style={{ fontSize: 14, fontWeight: on ? "700" : "400" }}>{c.label}</Text>
                </Pressable>
              );
            })}
          </RtlStrip>
        </View>
      ))}
    </View>
  );
}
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
  const toggle = (key: "haptics" | "hideBalance" | "hideNotificationAmounts" | "privateProfit" | "cardAddress" | "cardNote" | "cardContacts" | "cardItems" | "askPlan", label: string, hint?: string) => (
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
        <LensPreferences value={value} onChange={onChange} />
        {choice("reorder", "طريقة الترتيب اليدوي", [
          ["drag", "السحب والإفلات"],
          ["arrows", "الأسهم"],
        ], "يبدأ الترتيب اليدوي بالضغط المطوّل ثانيتين على زر الترتيب في الطلبات.")}
        {toggle("askPlan", "اسألني عن ملاحظتي ووقتي عند بدء التوصيل", "تظهر على بطاقة الطلب مثل «المزة · ٤:١٥ م» ويمكنك ترتيب «قيد التوصيل» بها.")}
        <Button
          label="إرجاع ترتيب الطلبات للوضع الافتراضي"
          outline
          icon="undo"
          onPress={() => onChange({ lenses: serializeLenses(defaultLenses), manualOrders: "", areaOrder: "", statusOrder: "" })}
        />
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
        {toggle("hideNotificationAmounts", "إخفاء المبالغ في الإشعارات", "تظهر المبالغ في الإشعارات «••••» فلا تُقرأ على شاشة القفل، وتراها كاملة داخل التطبيق.")}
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
