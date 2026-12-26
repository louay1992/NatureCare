import React, { useState } from "react";
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react-native";
import { Landing, OptionPicker } from "@naturecare/ui";
import { themedStyles, useTextScale } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { productStackedAction } from "../../design/webLayout";
import { Gallery } from "../storefront/Gallery";
import { RankingTags } from "../storefront/cards";
import { rankingTags } from "../storefront/catalogue";
import { rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import { familyOptions, initialOption, optionDoc, optionSwatch } from "../storefront/options";
import { productDeckHeight, stackedProductAction } from "../storefront/productLayout";
import { nameKind } from "../storefront/productName";
import { Line } from "./parts";
import { pricingId } from "./pricingGalleryModel";
import type { PinChange, PricingBook, PricingRow } from "./pricing";
import { productPricing } from "./pricingProductModel";

type Props = {
  book: PricingBook; row: PricingRow; hidden: boolean; busy: boolean;
  onPin: (change: PinChange) => void;
};

// A family has one price under its root id. The gallery card can have a different id when only some
// options are published. Options change the photo, never the price. The price is read here and set in «ساعدني» and
// «قوالبي»; the one thing managed in its place is its pin.
export function PricingProduct({ book, row, hidden, busy, onPin }: Props) {
  const styles = useStyles();
  const { width, height, fontScale } = useWindowDimensions();
  const scale = useTextScale();
  const stacked = stackedProductAction(width, fontScale * scale) || productStackedAction(width, fontScale, Platform.OS);
  const card = book.catalog.products.find(p => pricingId(p) === row.id);
  const options = card ? familyOptions(card) : [];
  const [picked, setPicked] = useState<string>();
  const chosen = options.find(o => o.id === picked) ?? (card && initialOption(card));
  const selected = card && chosen ? optionDoc(card, chosen) : card;
  const product = selected && hidden ? {
    ...selected, name: maskAmounts(selected.name, true),
    media: selected.media.map(m => m.alt ? { ...m, alt: maskAmounts(m.alt, true) } : m),
  } : selected;
  const name = maskAmounts(card?.name || row.name, hidden);
  const { categoryLocked, locked, lockNote, pinned, profit, rate, problem } = productPricing(book, row, hidden);
  return (
    <View style={styles.page} testID="prices-product-detail">
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {product && <Landing key={product.id} ms={220} play={!!picked}>
          <Gallery product={product} height={productDeckHeight(width, height, stacked)} />
        </Landing>}
        <View style={styles.title}>
          <View style={styles.categoryRow}>
            <Txt kind="small" tone="brand" style={{ flex: 1 }}>{maskAmounts(row.category, hidden)}</Txt>
            <Button small variant="ghost" title={row.locked ? "فكّ التثبيت" : "تثبيت السعر"} icon={row.locked ? LockKeyholeOpen : LockKeyhole}
              disabled={busy || (!row.locked && row.before == null)} testID="prices-product-lock"
              hint={row.locked ? categoryLocked ? "سيعود إلى تثبيت التصنيف" : "ليشمله التسعير من جديد"
                : "يبقى ربحه كما هو عند تطبيق أي نسب"}
              onPress={() => onPin({ kind: "product", id: row.id, locked: !row.locked })} />
          </View>
          {product && <RankingTags tags={rankingTags(product)} size="regular" style={styles.tags} />}
          <Txt kind={nameKind(name)} accessibilityRole="header" testID="product-name" selectable>{name}</Txt>
          {!hidden && !!product?.summary && <Txt kind="small" tone="soft">{product.summary}</Txt>}
        </View>
        {card?.family && options.length > 1 && <OptionPicker testID="product-options" name={maskAmounts(card.family.option_name, hidden)}
          value={chosen?.id} onChange={setPicked} note="السعر نفسه لكل الخيارات."
          options={options.map(o => ({ id: o.id, label: maskAmounts(o.option_value, hidden), swatch: optionSwatch(o) }))} />}
        {row.family && options.length < 2 && <Txt kind="small" tone="soft">يسري السعر على كل خيارات المنتج.</Txt>}
        {hidden ? <Banner tone="info" message="المبالغ مخفيّة. أظهريها من حسابكِ لرؤية السعر." /> : <View testID="prices-product-effect"><Card style={{ gap: space.sm }}>
          <Line label="سعر الإدارة" value={formatMoney(row.base)} />
          <Line label={rate == null ? "ربحكِ" : `ربحكِ · ${rate}%`} value={profit == null ? "غير متاح" : formatMoney(profit)} tone={profit == null ? undefined : "success"} />
          <View style={styles.total}><Line label="سعر المسوّقة للقطعة" value={row.before == null ? "السعر موقوف" : formatMoney(row.before)} strong /></View>
          {pinned != null && row.before == null && <Line label="ربح مثبّت" value={formatMoney(pinned)} />}
        </Card></View>}
        {!!problem && <Banner tone="warning" message={problem} />}
        {locked && <Banner tone="info" message={lockNote} />}
        {categoryLocked && <Button variant="secondary" title="فكّ تثبيت التصنيف" icon={LockKeyholeOpen} testID="prices-product-unlock-category"
          disabled={busy} onPress={() => onPin({ kind: "category", id: row.category_id, locked: false })} />}
        {!hidden && <Txt kind="small" tone="soft">يتغيّر السعر من «ساعدني» أو «قوالبي». ربح الإشراف هنا قبل حصة النائبة.</Txt>}
      </ScrollView>
    </View>
  );
}

const useStyles = themedStyles(color => StyleSheet.create({
  page: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" },
  content: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.md },
  title: { gap: 2 },
  categoryRow: { ...rtlRow, alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  tags: { ...rtlRow, flexWrap: "wrap", gap: 6, marginVertical: 2 },
  total: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line, paddingTop: space.sm },
}));
