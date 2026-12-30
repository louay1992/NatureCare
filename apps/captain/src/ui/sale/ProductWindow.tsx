// One product before he sells it: how many he holds, what the customer pays, its offer, and what is his in it.
import React from "react";
import { View, useWindowDimensions } from "react-native";
import { Facts, L, LeafButton, Note, PANEL, Row, Rows, freePerOrderLabel, freeRemainingHint, freeTerms, perOrderLabel, remainingHint, useLeaf, useLetters } from "@naturecare/ui";
import { money } from "../../domain/model";
import { privateQtyMax, productOffer, saleFree, saleLine } from "../../domain/offers";
import { cartTotals } from "../../domain/operations";
import { offerWords } from "../../domain/sales";
import { suggestion } from "../../domain/salePreset";
import type { CatalogProduct } from "../../domain/types";
import { UiContext } from "../primitives";
import { Pill, Unit, Window, pictureOf } from "./parts";

export function ProductWindow({ p, count, category, currency, withProfit, starred, canStar, offline, onStar, onMoves, onAdd, onChange, onCart, onClose }: {
  p: CatalogProduct; count: number; category?: string; currency: string; withProfit: boolean; starred: boolean; canStar: boolean; offline: boolean;
  onStar: () => void; /** Opens the product's own page in his stock, when there is a way to it. */ onMoves?: () => void; onAdd: () => void; onChange: (count: number) => void; onCart: () => void; onClose: () => void;
}) {
  const c = useLeaf(), { prefs } = React.useContext(UiContext), { width } = useWindowDimensions(), letters = useLetters();
  const max = privateQtyMax(p), words = offerWords(p), free = saleFree(p), deal = productOffer(p)?.offer, gone = !(Number(p.available) > 0), left = Math.max(0, Number(p.available) - count);
  const profit = withProfit ? suggestion(p, prefs) : 0, line = saleLine(p, Math.max(1, count), profit), price = count ? cartTotals([{ product: p, qty: 1, profit }], withProfit).total : line.unit + profit;
  const limits = [free?.max_per_order != null ? freePerOrderLabel(free.max_per_order) : "", freeRemainingHint(free?.remaining) ?? "", deal?.max_per_order != null ? perOrderLabel(deal.max_per_order) : "", remainingHint(deal?.remaining) ?? ""].filter(Boolean);
  const terms = [free ? freeTerms(free) : "", ...limits].filter(Boolean).join(". "), under = letters >= 1.3 || width <= 339;
  return (
    <Window title={p.name} detail={category} onClose={onClose} testID="sale-product-window"
      footer={gone ? undefined : count ? <LeafButton testID="sale-window-cart" icon="cart" label="اعرض السلة" onPress={onCart} />
        : <LeafButton testID="sale-window-add" icon="plus" label="أضفه إلى السلة" disabled={offline || max < 1} onPress={onAdd} />}>
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: under ? "column" : "row-reverse", alignItems: under ? "flex-end" : "center", gap: 16 }}>
          <Unit large image={pictureOf(p.image, p.name, category)} figure={left} note="متاح" tone={gone ? "gone" : undefined} />
          <View style={under ? { width: "100%" } : { flex: 1, minWidth: 0 }}>
            <L size={14} color={c.muted}>للزبون</L>
            <L size={20} weight={700}>{money(price, currency)}</L>
            {!!words.was && <L size={13} color={c.muted}>بدل <L size={13} color={c.muted} style={{ textDecorationLine: "line-through" }}>{money(words.was + profit, "")}</L></L>}
            {!!words.gold && <L weight={700} color={c.warn}>{words.gold}</L>}
          </View>
        </View>
        {!!terms && <Note icon="gift" tone="warn">{terms + "."}</Note>}
        {!!words.quiet && <Note icon="info">{words.quiet}</Note>}
        {gone && <Note icon="info" tone="bad">نفد من مخزونك.</Note>}
        <View style={{ backgroundColor: c.wash, borderRadius: PANEL, paddingHorizontal: 18, paddingVertical: 9 }}>
          <Facts items={[{ label: "سعر الإدارة", value: money(line.unit, currency) }, withProfit && { label: "ربحك في القطعة", value: money(profit, currency) }]} />
        </View>
        {count > 0 && (
          <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 56 }}>
            <L weight={600} style={{ flex: 1 }}>كم قطعة في السلة؟</L>
            <Pill name={p.name} value={count} max={max} onAdd={onAdd} onChange={onChange} disabled={offline} />
          </View>
        )}
        <Rows><Row icon="star" tone={starred ? "warn" : undefined} label={"تفضيل " + p.name} title={starred ? "في مفضّلتك، المس لإزالته" : "أضفه إلى المفضّلة"} disabled={!canStar} onPress={onStar} />
          {!!onMoves && <Row testID="sale-moves" icon="boxes" title="رصيده وحركاته" onPress={onMoves} />}</Rows>
      </View>
    </Window>
  );
}
