// «جرد الشحن»: the pieces that sit at the shipping companies and were not delivered yet (captain_shipping_stock).
// Journey: arrive (totals and content-shaped loading) -> pick a company chip or «الكل» -> search a product -> a product
// row shows its pieces per company -> tap it and the orders behind it open under it (customer, stage, days at the company,
// waybill) -> tap an order for its details -> back. Designed loading, error, offline and empty states. Totals and counts roll;
// rows enter staggered once; reduced motion shows everything at once.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { Pull, Stagger, type Refresh } from "./motion";
import { BackBar, Button, Card, Icon, RollingNumber, RtlStrip, Text, toneColors, useTheme } from "./primitives";
import { Collapsible } from "./ShippingSwitcher";
import { ListLoading, SummaryLoading } from "./Loading";
import { NatureLogoLoader, ShippingGlyph } from "./ShippingMotion";
import { api } from "../services/api";
import { shippingStages } from "../domain/shipping";
import { stockPieces, type ShippingStock as Stock, type ShippingStockOrder } from "../domain/shipping-stock";

const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");
const latin = (v: string) => v.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).toLowerCase().trim();
const daysText = (d: number) => (d <= 0 ? "اليوم" : d === 1 ? "منذ يوم" : `منذ ${d} أيام`);

/** One product line in the inventory (a company's product, or a product across all companies). */
type Line = { id: string; name: string; qty: number; orders: number; companies: { id: string; name: string; qty: number }[] };

/** The lines to show: all companies by product, or one company's products; filtered by the search and biggest first. */
export function stockLines(stock: Stock, company: string | null, query: string): Line[] {
  const q = latin(query);
  const lines: Line[] = company
    ? (stock.companies.find((c) => c.id === company)?.products ?? []).map((p) => ({ id: p.product_id, name: p.name, qty: p.qty, orders: p.orders, companies: [] }))
    : stock.by_product.map((p) => ({
        id: p.product_id, name: p.name, qty: p.qty, companies: p.companies,
        orders: p.orders ?? stock.orders.filter((o) => o.items.some((i) => i.product_id === p.product_id)).length,
      }));
  return lines.filter((l) => !q || latin(l.name).includes(q)).sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, "ar"));
}

/** The orders behind a product (optionally inside one company), longest at the company first. */
export function ordersOfProduct(stock: Stock, product: string, company: string | null): (ShippingStockOrder & { qty: number })[] {
  return stock.orders
    .filter((o) => (!company || o.company_id === company) && o.items.some((i) => i.product_id === product))
    .map((o) => ({ ...o, qty: o.items.filter((i) => i.product_id === product).reduce((n, i) => n + i.qty, 0) }))
    .sort((a, b) => b.days - a.days || a.order_no - b.order_no);
}

function OrderRow({ o, onOpen }: { o: ShippingStockOrder & { qty: number }; onOpen: (id: string) => void }) {
  const { colors, s } = useTheme();
  const st = shippingStages[o.stage];
  const t = toneColors(colors, st?.tone ?? "neutral");
  return (
    <Pressable
      testID={"stock-order-" + o.order_id}
      accessibilityRole="button"
      accessibilityLabel={`الطلب ${o.order_no}، ${o.customer_name}، ${st?.label ?? ""}، ${daysText(o.days)}، ${o.qty} قطعة`}
      onPress={() => onOpen(o.order_id)}
      style={({ pressed }) => [{ gap: 4, minHeight: 56, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: pressed ? colors.soft : colors.card, borderWidth: 1, borderColor: colors.border }]}
    >
      <View style={[s.row, { gap: 8 }]}>
        <Text numberOfLines={1} style={{ flex: 1, fontWeight: "700" }}>{o.customer_name}</Text>
        <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{o.qty} قطعة</Text>
      </View>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        <View style={{ borderRadius: 10, paddingHorizontal: 8, backgroundColor: t.fill }}>
          <Text style={{ fontSize: 12, lineHeight: 22, fontWeight: "700", color: t.ink }}>{st?.label ?? o.stage}</Text>
        </View>
        <Text style={[s.muted, { fontSize: 12 }]}>#{o.order_no} · {daysText(o.days)}{o.waybill_no ? " · " + o.waybill_no : ""}</Text>
      </View>
    </Pressable>
  );
}

export function ShippingStock({ currency: _currency, readonly, onBack, onOpenOrder }: { currency: string; readonly: boolean; onBack: () => void; onOpenOrder: (id: string) => void }) {
  const { colors, s } = useTheme();
  const [load, setLoad] = useState<{ status: "loading" | "ready" | "error"; stock: Stock | null; error: string }>({ status: readonly ? "error" : "loading", stock: null, error: readonly ? "الجرد يحتاج اتصالاً بالخادم" : "" });
  const [refreshing, setRefreshing] = useState(false);
  const [company, setCompany] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const fetchStock = useCallback(async (quiet: boolean) => {
    if (readonly) { setLoad((l) => ({ ...l, status: l.stock ? "ready" : "error", error: "الجرد يحتاج اتصالاً بالخادم" })); return; }
    if (!quiet) setLoad((l) => ({ ...l, status: l.stock ? l.status : "loading" }));
    try {
      const stock = await api.captainShippingStock(null);
      setLoad({ status: "ready", stock, error: "" });
    } catch (e) {
      setLoad((l) => ({ status: l.stock ? "ready" : "error", stock: l.stock, error: message(e) }));
    }
  }, [readonly]);
  useEffect(() => { queueMicrotask(() => void fetchStock(false)); }, [fetchStock]);
  const refresh = useMemo<Refresh>(() => ({ refreshing, onRefresh: () => { setRefreshing(true); void fetchStock(true).finally(() => setRefreshing(false)); } }), [refreshing, fetchStock]);

  const stock = load.stock;
  const lines = useMemo(() => (stock ? stockLines(stock, company, query) : []), [stock, company, query]);
  const current = stock?.companies.find((c) => c.id === company) ?? null;
  const pieces = stock ? (current ? current.pieces : stockPieces(stock)) : 0;
  const orderCount = stock ? (current ? current.orders : new Set(stock.orders.map((o) => o.order_id)).size) : 0;
  const empty = !!stock && stockPieces(stock) === 0 && stock.orders.length === 0;

  const body = (
    <ScrollView testID="shipping-stock" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[s.content, { gap: 12 }]}>
      <BackBar label="رجوع إلى طلبات الشحن" onPress={onBack} title="جرد الشحن" />
      {load.status === "loading" ? (
        <View testID="stock-loading" style={{ gap: 12 }}>
          <View style={[s.row, { gap: 8 }]}>
            <NatureLogoLoader variant="fetch" size={22} label="جارٍ جلب الجرد" />
            <Text style={s.muted}>جارٍ جلب القطع عند الشركات…</Text>
          </View>
          <SummaryLoading label="جارٍ جلب الجرد" />
          <ListLoading label="جارٍ جلب منتجات الجرد" count={3} lines={2} amount />
        </View>
      ) : load.status === "error" || !stock ? (
        <Card testID="stock-error" style={{ alignItems: "center", gap: 12, paddingVertical: 28 }}>
          <View style={{ backgroundColor: colors.dangerFill, padding: 16, borderRadius: 40 }}><Icon name={readonly ? "lock" : "refresh"} size={30} color={colors.red} /></View>
          <Text accessibilityRole="alert" style={{ fontWeight: "700" }}>{readonly ? "الجرد غير متاح دون اتصال" : "تعذّر جلب الجرد"}</Text>
          <Text style={[s.muted, { textAlign: "center" }]}>{load.error || "تحقق من الاتصال ثم أعد المحاولة."}</Text>
          {!readonly ? <Button label="إعادة المحاولة" icon="refresh" onPress={() => void fetchStock(false)} /> : null}
        </Card>
      ) : empty ? (
        <Card testID="stock-empty" style={{ alignItems: "center", gap: 12, paddingVertical: 32 }}>
          <View style={{ backgroundColor: colors.soft, padding: 18, borderRadius: 44 }}><ShippingGlyph name="parcel" size={40} color={colors.primary} /></View>
          <Text style={{ fontWeight: "700", fontSize: 17 }}>لا قطع عند شركات الشحن</Text>
          <Text style={[s.muted, { textAlign: "center" }]}>كل ما سلّمته للشركات وصل إلى زبائنه أو رجع إليك. ستظهر هنا القطع التي تسلّمها لشركة ولم تُسلَّم بعد.</Text>
        </Card>
      ) : (
        <>
          <Card testID="stock-totals" style={{ gap: 4 }}>
            <View accessible accessibilityLabel={`${pieces} قطعة في ${orderCount} طلب${current ? " عند " + current.name : " عند شركات الشحن"}`} style={[s.row, { gap: 14 }]}>
              <View style={{ flex: 1 }}>
                <RollingNumber value={pieces} format={(n) => String(n)} style={{ fontSize: 34, lineHeight: 46, fontWeight: "700", color: colors.primary, textAlign: "right", fontVariant: ["tabular-nums"] }} />
                <Text style={s.muted}>قطعة {current ? "عند " + current.name : "عند شركات الشحن"} ولم تُسلَّم</Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 2 }}>
                <Text style={{ fontWeight: "700" }}>{orderCount} طلب</Text>
                <Text style={s.muted}>{stock.by_product.length} منتج · {stock.companies.length} شركة</Text>
              </View>
            </View>
          </Card>
          <RtlStrip fade={colors.bg} contentContainerStyle={[s.row, { paddingVertical: 3 }]}>
            {[{ id: null as string | null, name: "الكل", pieces: stockPieces(stock) }, ...stock.companies.map((c) => ({ id: c.id as string | null, name: c.name, pieces: c.pieces }))].map((c) => {
              const on = company === c.id;
              return (
                <Pressable key={c.id ?? "all"} testID={"stock-company-" + (c.id ?? "all")} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${c.name}: ${c.pieces} قطعة`}
                  onPress={() => { setCompany(c.id); setOpenId(null); }}
                  style={[s.chip, { backgroundColor: on ? colors.action : colors.card, borderColor: on ? colors.action : colors.border }]}>
                  <Text style={{ fontWeight: "700", fontSize: 14, color: on ? "#fff" : colors.text }}>{c.name}</Text>
                  <Text style={{ fontSize: 13, color: on ? "#fff" : colors.text, backgroundColor: on ? "rgba(255,255,255,.25)" : colors.soft, borderRadius: 10, paddingHorizontal: 7 }}>{c.pieces}</Text>
                </Pressable>
              );
            })}
          </RtlStrip>
          <View style={[s.row, s.input, { backgroundColor: colors.bg, paddingVertical: 4, minHeight: 52 }]}>
            <Icon name="search" color={colors.muted} />
            <TextInput testID="stock-search" accessibilityLabel="بحث عن منتج في الجرد" placeholder="ابحث عن منتج" placeholderTextColor={colors.muted}
              value={query} onChangeText={setQuery} style={{ flex: 1, textAlign: "right", minWidth: 0, fontSize: 15, color: colors.text, minHeight: 44 }} />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" onPress={() => setQuery("")} style={s.iconButton}><Icon name="x" size={18} /></Pressable>
            ) : null}
          </View>
          {load.error ? <Text accessibilityRole="alert" style={{ color: colors.warning, fontSize: 13 }}>تعذّر تحديث الجرد؛ تُعرض آخر بيانات وصلت. اسحب للتحديث.</Text> : null}
          {lines.length === 0 ? (
            <Card style={{ alignItems: "center", gap: 8, paddingVertical: 24 }}>
              <Text style={{ fontWeight: "700" }}>{query.trim() ? "لا منتج بهذا الاسم" : "لا منتجات عند هذه الشركة"}</Text>
              {query.trim() ? <Button label="مسح البحث" outline onPress={() => setQuery("")} /> : null}
            </Card>
          ) : (
            lines.map((l, i) => {
              const open = openId === l.id;
              const rows = open ? ordersOfProduct(stock, l.id, company) : [];
              return (
                <Stagger key={l.id} index={i} group="shipping-stock">
                  <View testID={"stock-product-" + l.id} style={[s.card, { padding: 0, overflow: "hidden" }]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      accessibilityLabel={`${l.name}: ${l.qty} قطعة في ${l.orders} طلب`}
                      accessibilityHint="اعرض الطلبات التي تحمل هذا المنتج"
                      onPress={() => setOpenId(open ? null : l.id)}
                      style={({ pressed }) => [{ gap: 8, padding: 14, minHeight: 64, backgroundColor: pressed ? colors.soft : "transparent" }]}
                    >
                      <View style={[s.row, { gap: 10 }]}>
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={2} style={{ fontWeight: "700", fontSize: 16 }}>{l.name}</Text>
                          <Text style={s.muted}>{l.orders} طلب</Text>
                        </View>
                        <View style={{ alignItems: "center" }}>
                          <RollingNumber value={l.qty} format={(n) => String(n)} style={{ fontSize: 24, lineHeight: 32, fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }} />
                          <Text style={[s.muted, { fontSize: 11, lineHeight: 17 }]}>قطعة</Text>
                        </View>
                        <View style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}><Icon name="chev" size={14} color={colors.muted} /></View>
                      </View>
                      {l.companies.length > 0 ? (
                        <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                          {l.companies.map((c) => (
                            <View key={c.id} style={{ flexDirection: "row-reverse", gap: 6, borderRadius: 12, paddingHorizontal: 10, backgroundColor: colors.soft }}>
                              <Text style={{ fontSize: 12, lineHeight: 24 }}>{c.name}</Text>
                              <Text style={{ fontSize: 12, lineHeight: 24, fontWeight: "700", color: colors.primary }}>{c.qty}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </Pressable>
                    <Collapsible open={open}>
                      <View style={{ gap: 6, paddingHorizontal: 12, paddingBottom: 12 }}>
                        {rows.map((o) => <OrderRow key={o.order_id} o={o} onOpen={onOpenOrder} />)}
                      </View>
                    </Collapsible>
                  </View>
                </Stagger>
              );
            })
          )}
        </>
      )}
    </ScrollView>
  );
  return <Pull refresh={refresh}>{body}</Pull>;
}
