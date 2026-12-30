import React, { useEffect, useState } from "react";
import { Pull, type Refresh } from "./motion";
import {
  ScrollView,
  View,
  Pressable,
  useWindowDimensions,
} from "react-native";
import { Text, Button, Card, Hero, Icon, Empty, BackBar, useFit, useTheme } from "./primitives";
import { cashPaid, date, money, walletFee } from "../domain/model";
import type { Snapshot, Statement } from "../domain/types";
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
  const fit = useFit(), { width } = useWindowDimensions();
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
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontWeight: "700", fontSize: fit(money(r.value, currency), Math.min(width, 760) - 140, 20), fontVariant: ["tabular-nums"] }}>
                {hideBalance ? "••••" : money(r.value, currency)}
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
                {hideBalance ? "••••" : money(p.amount, currency)}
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
      : (fees ? statement?.wage_rows : undefined) || statement?.orders ||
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
                accessibilityRole={pay || r.kind === "reward_delivery_fee" || r.kind === "exchange_fee" || r.kind === "exchange_cash" ? "text" : "button"}
                onPress={() => {
                  if (!pay && r.kind !== "reward_delivery_fee" && r.kind !== "exchange_fee" && r.kind !== "exchange_cash") onOrder(r.order_id || r.id);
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
                    {r.kind === "exchange_fee" ? `أجرة التبديل #${r.exchange_no}` : r.kind === "exchange_cash" ? `فرق التبديل #${r.exchange_no}`
                      : r.kind === "reward_delivery_fee" ? `أجرة توصيل جائزة #${r.reward_no} — ${r.customer_name}` : fee(r) || r.kind === "wallet_delivery_fee" ? "أجرة طلب مدفوع من الرصيد" : pay ? "دفعة مسددة" : `#${r.order_no} — ${r.customer_name}`}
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
