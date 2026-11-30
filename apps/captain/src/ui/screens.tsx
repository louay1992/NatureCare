import React, { useEffect, useState } from "react";
import {
  ScrollView,
  View,
  Pressable,
  TextInput,
  type ScrollViewProps,
} from "react-native";
import { Text, Button, Card, Hero, Icon, Empty, BackBar, FlexSwitch, fitFont, useTheme } from "./primitives";
import { date, money } from "../domain/model";
import type { Snapshot, Statement } from "../domain/types";
import { themeIds, type Preferences } from "../domain/preferences";
import { palettes } from "./palettes";
import { api } from "../services/api";
import { vault } from "../services/vault";
export function AccountScreen({
  data,
  hideBalance = false,
  onToggleBalance,
  refreshControl,
  onLedger,
  onStock,
  footer,
}: {
  data: Snapshot;
  hideBalance?: boolean;
  onToggleBalance: () => void;
  refreshControl?: ScrollViewProps["refreshControl"];
  onLedger: (key: "orders" | "pay" | "fees") => void;
  onStock: () => void;
  footer?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  const b = data.balance,
    currency = data.settings.currency || "";
  return (
    <ScrollView
      refreshControl={refreshControl}
      contentContainerStyle={s.content}
      testID="account-screen"
    >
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
              value: b?.paid_total,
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
      label: i === 6 ? "اليوم" : new Intl.DateTimeFormat("ar-SY", { day: "numeric", timeZone: "Asia/Damascus" }).format(d),
      name: new Intl.DateTimeFormat("ar-SY", { weekday: "long", day: "numeric", timeZone: "Asia/Damascus" }).format(d),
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

export function StockScreen({
  data,
  header,
}: {
  data: Snapshot;
  header?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("all"),
    low = Number(data.settings.low_stock || 3),
    state = (qty: number) => (qty <= 0 ? "out" : qty <= low ? "low" : "ok");
  const list = data.stock
    .filter(
      (i) =>
        (filter === "all" || state(Number(i.qty)) === filter) &&
        i.products.name.includes(q.trim()),
    )
    .slice()
    .sort(
      (a, b) =>
        ({ out: 0, low: 1, ok: 2 })[state(a.qty)] -
          { out: 0, low: 1, ok: 2 }[state(b.qty)] ||
        a.products.name.localeCompare(b.products.name, "ar"),
    );
  return (
    <ScrollView contentContainerStyle={s.content}>
      {header}
      <Hero
        label="إجمالي القطع معي"
        value={String(
          data.stock.reduce((n, i) => n + Math.max(0, Number(i.qty)), 0),
        )}
        icon="store"
      />
      <View style={s.row}>
        {[
          ["all", "الكل"],
          ["low", "منخفض"],
          ["out", "نفد"],
        ].map(([k, label]) => (
          <Pressable
            key={k}
            style={[
              s.chip,
              {
                backgroundColor: filter === k ? colors.action : colors.card,
                flex: 1,
                justifyContent: "center",
              },
            ]}
            onPress={() => setFilter(k)}
          >
            <Text
              style={{
                color: filter === k ? "#fff" : colors.text,
                fontSize: 14,
              }}
            >
              {label}{" "}
              {
                data.stock.filter((i) => k === "all" || state(i.qty) === k)
                  .length
              }
            </Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        accessibilityLabel="بحث في الجرد"
        value={q}
        onChangeText={setQ}
        placeholderTextColor={colors.muted}
        placeholder="ابحث عن منتج…"
        style={s.input}
      />
      {list.length ? (
        list.map((i, n) => {
          const k = state(i.qty),
            c =
              k === "out"
                ? colors.red
                : k === "low"
                  ? colors.warning
                  : colors.green;
          return (
            <Card key={i.product_id || n} style={s.row}>
              <View
                style={{
                  backgroundColor: c + "18",
                  borderRadius: 14,
                  padding: 15,
                }}
              >
                <Text style={{ color: c, fontWeight: "700", fontSize: 22 }}>
                  {i.products.name.charAt(0)}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: "700" }}>{i.products.name}</Text>
                <View
                  style={{
                    height: 5,
                    backgroundColor: colors.soft,
                    marginTop: 10,
                    borderRadius: 4,
                  }}
                >
                  <View
                    style={{
                      height: 5,
                      width:
                        Math.min(
                          100,
                          (Math.max(0, i.qty) / Math.max(10, low * 3)) * 100,
                        ) + "%",
                      backgroundColor: c,
                      borderRadius: 4,
                    }}
                  />
                </View>
              </View>
              <View>
                <Text style={{ color: c, fontSize: 25, fontWeight: "700" }}>
                  {i.qty}
                </Text>
                <Text style={{ color: c, fontSize: 12 }}>
                  {k === "out" ? "نفد" : k === "low" ? "منخفض" : "متوفر"}
                </Text>
              </View>
            </Card>
          );
        })
      ) : (
        <Empty
          title={data.stock.length ? "لا نتائج مطابقة" : "لا يوجد جرد مسجّل"}
        />
      )}
    </ScrollView>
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
      ) || 0;
  const ordered = records
      .slice()
      .sort((a, b) => Date.parse(timestamp(b)) - Date.parse(timestamp(a))),
    groups = new Map<string, { title: string; rows: any[]; sum: number }>();
  for (const r of ordered.slice(0, limit)) {
    const d = new Date(timestamp(r)),
      key = d.toLocaleDateString("ar-SY"),
      g = groups.get(key) || {
        title: d.toLocaleDateString("ar-SY", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
        rows: [],
        sum: 0,
      };
    g.rows.push(r);
    g.sum += amount(r);
    groups.set(key, g);
  }
  const b = statement?.balance || data.balance,
    total = b?.[pay ? "paid_total" : fees ? "fees_total" : "delivered_total"],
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
                  name={pay ? "checkc" : fees ? "truck" : "box"}
                  color={pay ? colors.green : colors.primary}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700" }}>
                    {pay ? "دفعة مسددة" : `#${r.order_no} — ${r.customer_name}`}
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
export function PreferencesScreen({
  value,
  onChange,
  onBack,
  onReset,
  backLabel = "رجوع إلى حسابي",
}: {
  value: Preferences;
  onChange: (p: Partial<Preferences>) => void;
  onBack: () => void;
  onReset: () => void;
  backLabel?: string;
}) {
  const { colors, s } = useTheme();
  const choice = (
    key: keyof Preferences,
    title: string,
    options: [string, string][],
  ) => (
    <Card key={key}>
      <Text style={{ fontWeight: "700", marginBottom: 10 }}>{title}</Text>
      <View style={[s.row, { flexWrap: "wrap" }]}>
        {options.map(([k, label]) => (
          <Pressable
            key={k}
            accessibilityRole="radio"
            accessibilityState={{ checked: value[key] === k }}
            onPress={() => onChange({ [key]: k })}
            style={[
              s.chip,
              {
                borderWidth: 1,
                borderColor: value[key] === k ? colors.primary : colors.border,
                backgroundColor: value[key] === k ? colors.soft : colors.card,
              },
            ]}
          >
            <Icon name={value[key] === k ? "checkc" : "box"} size={17} />
            <Text style={{ fontSize: 14 }}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
  return (
    <ScrollView contentContainerStyle={s.content}>
      <BackBar label={backLabel} onPress={onBack} title="تفضيلات الكابتن" />
      <Card style={{ gap: 10 }}>
        <Text accessibilityRole="header" style={s.heading}>
          مظهر التطبيق
        </Text>
        {themeIds.map((id) => {
          const palette = palettes[id];
          const selected = value.theme === id;
          return (
            <Pressable
              key={id}
              testID={"theme-" + id}
              accessibilityRole="radio"
              accessibilityLabel={palette.name}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange({ theme: id })}
              style={[
                s.row,
                {
                  minHeight: 52,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  backgroundColor: selected ? colors.soft : colors.card,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.border,
                  borderRadius: 12,
                },
              ]}
            >
              <Icon name={selected ? "checkc" : "eye"} size={18} />
              <Text style={{ flex: 1, fontWeight: "700" }}>{palette.name}</Text>
              <View
                style={{
                  width: 72,
                  height: 20,
                  borderRadius: 6,
                  overflow: "hidden",
                  flexDirection: "row",
                  flexShrink: 0,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <View style={{ flex: 6, backgroundColor: palette.bg }} />
                <View style={{ flex: 3, backgroundColor: palette.navy }} />
                <View style={{ flex: 1, backgroundColor: palette.accent }} />
              </View>
            </Pressable>
          );
        })}
        <Text style={s.muted}>٦٠٪ للخلفيات، ٣٠٪ للون الداعم، ١٠٪ للإبراز.</Text>
      </Card>
      {choice("deliveryHold", "تأكيد التسليم", [
        ["2", "ثانيتان"],
        ["3", "٣ ثوانٍ"],
        ["5", "٥ ثوانٍ"],
        ["tap", "زر تأكيد"],
      ])}
      {choice("basketView", "شكل سلة المنتجات", [
        ["list", "قائمة"],
        ["tiles", "بطاقات"],
        ["progress", "حسب الجاهزية"],
      ])}
      {choice("basketCount", "طريقة عرض عدّاد سلة المنتجات", [
        ["kinds", "عدد الأصناف المتبقية"],
        ["units", "إجمالي القطع المتبقية"],
      ])}
      {choice("cards", "عرض بطاقات الطلبات", [
        ["compact", "مختصرة وواضحة"],
        ["detailed", "مفصلة"],
      ])}
      {choice("sort", "ترتيب الطلبات", [
        ["newest", "الأحدث أولًا"],
        ["oldest", "الأقدم أولًا"],
        ["area", "حسب العنوان"],
      ])}
      {choice("motion", "الأنيميشن", [
        ["full", "كامل"],
        ["reduced", "حركة مخففة"],
      ])}
      {choice("font", "حجم النص", [
        ["normal", "عادي"],
        ["large", "كبير"],
      ])}
      {choice("home", "الشاشة الأولى", [
        ["home", "لوحة اليوم"],
        ["orders", "طلباتي"],
        ["account", "حسابي"],
      ])}
      {choice("basketSide", "مكان زر سلة المنتجات", [
        ["left", "يسار"],
        ["right", "يمين"],
      ])}
      <Card>
        {(["haptics", "hideBalance"] as const).map((key) => (
          <View
            key={key}
            style={[
              s.row,
              { justifyContent: "space-between", paddingVertical: 9 },
            ]}
          >
            <Text style={{ flex: 1 }}>
              {key === "haptics"
                ? "الاهتزاز عند التفاعل"
                : "إخفاء الرصيد على الشاشة"}
            </Text>
            <FlexSwitch
              value={value[key]}
              onChange={(v) => onChange({ [key]: v })}
              label={key === "haptics" ? "الاهتزاز عند التفاعل" : "إخفاء الرصيد على الشاشة"}
            />
          </View>
        ))}
      </Card>
      <Card style={{ gap: 6 }}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={{ flex: 1, fontWeight: "700" }}>إضافة ربحي على طلبات البيع الخاصة</Text>
          <FlexSwitch
            testID="pref-private-profit"
            label="إضافة ربحي على طلبات البيع الخاصة"
            value={value.privateProfit}
            onChange={(v) => onChange({ privateProfit: v })}
          />
        </View>
        <Text style={s.muted}>
          {value.privateProfit
            ? "تكتب ربحك لكل منتج ضمن سقفه عند البيع من زر «+»، ويحفظه التطبيق في «أرباحي الخاصة»."
            : "طلبات البيع الخاصة بسعر الإدارة دون إضافة ربح."}
        </Text>
      </Card>
      <Button
        label="إعادة التفضيلات للقيم الافتراضية"
        outline
        icon="undo"
        onPress={onReset}
      />
    </ScrollView>
  );
}
