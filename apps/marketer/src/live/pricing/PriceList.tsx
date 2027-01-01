// «أسعاري»: the prices that need a look (not priced, pinned, higher than usual). It reads and pins; the amounts
// themselves change in «ساعدني» and «قوالبي» only.
import { ImageWindow } from "@naturecare/ui/src/ImageWindow";
import React, { useMemo, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { Pin, PinOff } from "lucide-react-native";
import { Segmented } from "@naturecare/ui";
import { formatMoney, keepTogether } from "../../design/format";
import { Banner, Button, Empty, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import { CardPhoto } from "../imageCache/CardPhoto";
import type { Catalog, Product } from "../model";
import { rtlRow } from "../storefront/controls";
import { cardImage } from "../storefront/productsHome";
import type { SellerDesk } from "./desk.ts";
import type { Notice } from "./PlanDesk";
import { priceGroups, type Group, type PricedRow } from "./priceGroups.ts";
import { PageHead } from "./Window";

const titles: Record<Exclude<Group, "priced">, string> = { waiting: "بحاجة لتسعير", pinned: "مثبّتة", high: "مرتفعة" };
const empty: Record<Exclude<Group, "priced">, [string, string]> = {
  waiting: ["كل منتجاتكِ مسعّرة", "المنتج الجديد يظهر هنا حتى تحدّدي سعره."],
  pinned: ["لا أسعار مثبّتة", "ثبّتي سعر منتج من صفحته ليبقى كما هو عند تطبيق أي نسب."],
  high: ["لا أسعار مرتفعة", "الأسعار الأعلى من المعتاد لزبائنكِ تظهر هنا."],
};

export function PriceList({ data, catalog, first, busy, busyId, notice, onPin, onOpen, onHelp, onBack }: {
  data: SellerDesk; catalog: Catalog; first: Exclude<Group, "priced">; busy: boolean; busyId?: string; notice?: Notice;
  onPin: (row: PricedRow, pinned: boolean) => void; onOpen: (product: Product) => void; onHelp: () => void; onBack: () => void;
}) {
  const [group, setGroup] = useState(first);
  const groups = useMemo(() => priceGroups(data, catalog), [data, catalog]);
  // A price she has just unpinned stays in its row with «تثبيت» until she leaves: the next one never slides under her finger.
  const [loosed, setLoosed] = useState<string[]>([]);
  const rows = useMemo(() => group !== "pinned" || !loosed.length ? groups[group]
    : [...new Set([...groups.priced, ...groups.waiting])].filter(row => row.pinned || loosed.includes(row.card.id)), [groups, group, loosed]);
  const pin = (row: PricedRow, on: boolean) => { if (!on) setLoosed(now => [...now, row.card.id]); onPin(row, on); };
  return (
    <View style={styles.fill} testID="pricing-list">
      <PageHead title="أسعاري" note={`${groups.priced.length} من ${groups.priced.length + groups.waiting.length} بسعر`} onBack={onBack} />
      <View style={styles.tabs}>
        <Segmented label="حالة الأسعار" testID="pricing-group" value={group} onChange={next => { setLoosed([]); setGroup(next); }}
          options={(["waiting", "pinned", "high"] as const).map(key => ({ key, label: `${titles[key]} ${groups[key].length}`, testID: "pricing-group-" + key }))} />
        {notice && <Banner tone={notice.tone} message={notice.message} action={notice.action} />}
      </View>
      <ImageWindow>{imageScroll => <FlatList onScroll={imageScroll} scrollEventThrottle={64} key={group} data={rows} keyExtractor={row => row.card.id} contentContainerStyle={styles.list} initialNumToRender={10} windowSize={7}
        ListEmptyComponent={<Empty title={empty[group][0]} body={empty[group][1]} />}
        renderItem={({ item }) => <Row row={item} group={group} busy={busy} waiting={busyId === item.card.id} onPin={pin} onOpen={onOpen} />} />}</ImageWindow>
      {group === "waiting" && rows.length > 0 && <View style={styles.foot}><Button title="ساعدني بالتسعير" testID="pricing-list-help" onPress={onHelp} /></View>}
    </View>
  );
}

const amount = (n: number) => keepTogether(formatMoney(n));
const range = (a: number, b: number) => a === b ? amount(a) : `${amount(a)} – ${amount(b)}`;

const Row = React.memo(function Row({ row, group, busy, waiting, onPin, onOpen }: {
  row: PricedRow; group: Exclude<Group, "priced">; busy: boolean; waiting: boolean; onPin: (row: PricedRow, pinned: boolean) => void; onOpen: (product: Product) => void;
}) {
  const c = usePalette();
  const { card, pinned, low, high } = row;
  const image = cardImage(card);
  return (
    <View testID={"pricing-row-" + card.id} style={[styles.row, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={[styles.photo, { backgroundColor: c.surfaceAlt }]} aria-hidden>
        {image && <CardPhoto product={card} uri={image} name="" visible={false} reduced style={styles.image} onError={() => {}} />}
      </View>
      <View style={styles.text}>
        <Txt kind="small" numberOfLines={2} style={styles.bold}>{card.name}</Txt>
        <Txt kind="caption" tone="soft" numeric>سعر القطعة {range(row.from, row.to)}</Txt>
        {low !== null && <Txt kind="caption" tone={group === "high" ? "warning" : "success"} numeric>ربحكِ {range(low, high!)}</Txt>}
      </View>
      {group === "waiting" ? <Button small variant="ghost" title="عرض" style={styles.act} hint={`يفتح ${card.name}`} onPress={() => onOpen(card)} />
        : <Button small variant="secondary" title={pinned ? "فكّ التثبيت" : "تثبيت"} icon={pinned ? PinOff : Pin} testID={"pricing-pin-" + card.id} hint={card.name} loading={waiting} disabled={busy} style={styles.act}
            onPress={() => onPin(row, !pinned)} />}
    </View>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bold: { fontFamily: font.bold },
  tabs: { paddingHorizontal: space.lg, gap: space.sm },
  list: { padding: space.lg, gap: space.sm },
  // On a narrow phone or with large text the button goes under the name, so the name and the amounts keep their width.
  row: { ...rtlRow, flexWrap: "wrap", columnGap: space.md, rowGap: space.xs, padding: space.sm, borderWidth: 1, borderRadius: radius.md, borderCurve: "continuous" },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 116, gap: 2 },
  act: { marginRight: "auto" },
  photo: { width: 60, height: 60, borderRadius: radius.sm, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  foot: { paddingHorizontal: space.lg, paddingVertical: space.md },
});
