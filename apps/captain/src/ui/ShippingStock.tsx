// «قطعك عند الشركات»: the pieces he handed over that no customer has received yet (captain_shipping_stock). They are not in his stock, and come
// back to it if the parcel comes back. A company narrows the list, a product opens the orders that hold its pieces, and an order opens its page.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { Chip, Ground, L, LeafButton, LeafIcon, Lit, Note, PageScroll, PageTool, PaperPage, SearchField, SkeletonBlock, SkeletonRegion, useLeaf } from "@naturecare/ui";
import { api } from "../services/api";
import { countAr, PIECES } from "../domain/arabic";
import { shippingStages } from "../domain/shipping";
import { DAYS, PARCELS, PARCELS_IN } from "../domain/shipping-desk";
import { stockPieces, type ShippingStock as Stock, type ShippingStockOrder } from "../domain/shipping-stock";
import { Covered, ProductRow, ShippingPage, useBig } from "./ShippingParts";
import { Collapsible } from "./ShippingSwitcher";
import { Empty } from "./primitives";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
const latin = (v: string) => v.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").toLowerCase().trim();
const since = (days: number) => (days <= 0 ? "منذ اليوم" : "منذ " + countAr(days, DAYS));
const short = (company: string) => company.trim().split(/\s+/)[0];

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

export function ShippingStock({ readonly, images, asleep, onClose, onOpenOrder }: { readonly: boolean; /** One of its orders stands over it. */ asleep: boolean; /** Product pictures by id. */ images: Record<string, string>; onClose: () => void; onOpenOrder: (id: string) => void }) {
  const c = useLeaf(), big = useBig();
  const [load, setLoad] = useState<{ status: "loading" | "ready" | "error"; stock: Stock | null; stale: boolean }>({ status: readonly ? "error" : "loading", stock: null, stale: false });
  const [refreshing, setRefreshing] = useState(false), [company, setCompany] = useState<string | null>(null), [query, setQuery] = useState(""), [searching, setSearching] = useState(false), [openId, setOpenId] = useState<string | null>(null);

  const read = useCallback(async (quiet: boolean) => {
    if (readonly) { setLoad((l) => ({ stock: l.stock, stale: true, status: l.stock ? "ready" : "error" })); return; }
    if (!quiet) setLoad((l) => ({ ...l, status: l.stock ? l.status : "loading" }));
    try { setLoad({ status: "ready", stock: await api.captainShippingStock(null), stale: false }); }
    catch { setLoad((l) => ({ status: l.stock ? "ready" : "error", stock: l.stock, stale: true })); }
  }, [readonly]);
  useEffect(() => { queueMicrotask(() => void read(false)); }, [read]);
  const refresh = useMemo(() => ({ refreshing, onRefresh: () => { setRefreshing(true); void read(true).finally(() => setRefreshing(false)); } }), [refreshing, read]);

  const stock = load.stock, current = stock?.companies.find((x) => x.id === company) ?? null;
  const lines = useMemo(() => (stock ? stockLines(stock, company, searching ? query : "") : []), [stock, company, query, searching]);
  const pieces = stock ? (current ? current.pieces : stockPieces(stock)) : 0, orders = stock ? (current ? current.orders : new Set(stock.orders.map((o) => o.order_id)).size) : 0;
  const empty = !!stock && stockPieces(stock) === 0 && stock.orders.length === 0, shown = load.status === "ready" && !!stock && !empty;

  return (
    <Covered value={asleep}><ShippingPage title="قطعك عند الشركات" onClose={onClose} testID="shipping-stock" back={() => { if (!searching) return false; setSearching(false); setQuery(""); return true; }}>
      <PaperPage title="قطعك عند الشركات" sub="سلّمتها ولم يستلمها الزبائن بعد" refresh={refresh}
        tools={shown ? <PageTool icon={searching ? "x" : "search"} label={searching ? "أغلق البحث" : "ابحث عن منتج"} expanded={searching} onPress={() => { setSearching(!searching); setQuery(""); }} /> : undefined}
        fixed={shown && searching ? <View style={{ paddingBottom: 10 }}><SearchField testID="stock-search" label="بحث عن منتج في الجرد" placeholder="اسم المنتج" value={query} onChange={setQuery} autoFocus /></View> : undefined}>
        <PageScroll keyboardDismissMode="on-drag">
          {load.status === "loading" ? (
            <SkeletonRegion label="جارٍ جلب القطع عند الشركات" testID="stock-loading">
              <View style={{ gap: 14 }}>
                <View style={[row, { gap: 8 }]}>{[62, 118, 134].map((w) => <SkeletonBlock key={w} width={w} height={46} radius={18} />)}</View>
                <SkeletonBlock width="86%" height={18} style={{ alignSelf: "flex-end" }} />
                <SkeletonBlock width="100%" height={330} radius={24} />
              </View>
            </SkeletonRegion>
          ) : load.status === "error" || !stock ? (
            <Empty testID="stock-error" icon="unavailable" title={readonly ? "الجرد يحتاج اتصالاً" : "تعذّر جلب الجرد"} detail={readonly ? "يُحسب على الخادم من كل طرودك." : "تحقق من الاتصال ثم أعد المحاولة."}>
              {!readonly && <LeafButton size="small" icon="refresh" label="أعد المحاولة" onPress={() => void read(false)} />}
            </Empty>
          ) : empty ? (
            <Empty testID="stock-empty" icon="boxes" title="لا قطع عند الشركات" detail="كل ما سلّمته وصل إلى زبائنه أو رجع إليك." />
          ) : (
            <View style={{ gap: 12 }}>
              {load.stale && <Note tone="warn" icon="refresh" alert>تعذّر تحديث الجرد. هذه آخر نسخة وصلت.</Note>}
              <View accessibilityRole="tablist" accessibilityLabel="الشركة" style={[row, { gap: 8, flexWrap: "wrap" }]}>
                {[{ id: null as string | null, name: "الكل", pieces: stockPieces(stock) }, ...stock.companies].map((x) => (
                  <Chip key={x.id ?? "all"} testID={"stock-company-" + (x.id ?? "all")} role="tab" label={x.name} name={`${x.name}: ${countAr(x.pieces, PIECES)}`} on={company === x.id} onPress={() => { setCompany(x.id); setOpenId(null); }} />
                ))}
              </View>
              <L testID="stock-totals"><L weight={700}>{countAr(pieces, PIECES)}</L>{` في ${countAr(orders, PARCELS_IN)}${current ? " عند " + current.name : ""}. ليست في مخزونك، وتعود إليه إن رجع الطرد.`}</L>
              {!lines.length ? (
                <Empty icon="search" title={query.trim() ? "لا منتج بهذا الاسم عند الشركات" : "لا قطع عند هذه الشركة"}>
                  {!!query.trim() && <LeafButton kind="second" size="small" label="امسح البحث" onPress={() => setQuery("")} />}
                </Empty>
              ) : (
                <Ground style={{ paddingVertical: 5 }}>
                  {lines.map((l) => {
                    const open = openId === l.id;
                    return (
                      <View key={l.id} testID={"stock-product-" + l.id}>
                        <ProductRow name={l.name} qty={l.qty} image={images[l.id]} note={l.companies.length ? l.companies.map((x) => `${short(x.name)} ${x.qty}`).join("، ") : "في " + countAr(l.orders, PARCELS)} expanded={open}
                          label={`${l.name}: ${countAr(l.qty, PIECES)} في ${countAr(l.orders, PARCELS_IN)}`} onPress={() => setOpenId(open ? null : l.id)} />
                        <Collapsible open={open}>
                          {(open ? ordersOfProduct(stock, l.id, company) : []).map((o) => {
                            const stage = shippingStages[o.stage]?.label ?? "";
                            return (
                              <Lit key={o.order_id} testID={"stock-order-" + o.order_id} past={-5} onPress={() => onOpenOrder(o.order_id)} accessibilityRole="button"
                                accessibilityLabel={`الطلب ${o.order_no}، ${o.customer_name}، ${stage}، ${since(o.days)}، ${countAr(o.qty, PIECES)}`} style={[row, { gap: 12, minHeight: 60, paddingVertical: 8, paddingHorizontal: 16 }]}>
                                {!big && <L weight={700}>{o.order_no}</L>}
                                <View style={{ flex: 1, minWidth: 0 }}>
                                  <L weight={700}>{big ? `${o.order_no} ` : ""}{o.customer_name}</L>
                                  <L size={13} color={c.muted}>{[stage, since(o.days)].filter(Boolean).join("، ")}{o.waybill_no ? <>، <L size={13} color={c.muted} style={{ writingDirection: "ltr" }}>{o.waybill_no}</L></> : null}</L>
                                </View>
                                <L style={{ writingDirection: "rtl" }}>{"×" + o.qty}</L>
                                <LeafIcon name="leftArrow" size={18} color={c.field} />
                              </Lit>
                            );
                          })}
                        </Collapsible>
                      </View>
                    );
                  })}
                </Ground>
              )}
            </View>
          )}
        </PageScroll>
      </PaperPage>
    </ShippingPage></Covered>
  );
}
