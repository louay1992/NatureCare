import {PointCampaign} from "./PointCampaign";
import React, { memo, useState } from "react";
import { NightDim } from "../../design/NightDim";
import { Image } from "expo-image";
import { Box, Check, Heart, ImageIcon, Layers3, Maximize, PackagePlus, Play, RotateCw } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import type { Place, Product } from "../model";
import { thumbOf } from "../parts";
import { categoryCover } from "./catalogue";
import { IconButton, rtlRow } from "./controls";
import { RtlRail } from "./RtlRail";
import { BrandIcon, useIconStyle } from "../../design/icons";
import { customerPriceRange, type PriceDisplay } from "./pricing";

export const mediaInfo = {
  image: { label: "صورة", icon: ImageIcon },
  video: { label: "فيديو", icon: Play },
  spin360: { label: "دوران 360°", icon: RotateCw },
  panorama: { label: "بانوراما", icon: Maximize },
} as const;

export function Categories({ places, selected, select, includeAll = true, lead }: {
  places: Place[];
  selected?: string;
  select: (id: string) => void;
  includeAll?: boolean;
  // Extra chips placed right after "all" (the catalogue puts its marketing collections there).
  lead?: React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
  const items = includeAll ? [{ id: "", name: "الكل" }, ...places] : places;
  if (!items.length) return null;
  return (
    <RtlRail fadingEdgeLength={20} contentContainerStyle={styles.categoryStrip}>
      {items.map((place, index) => {
        const uri = categoryCover(place);
        const active = selected === place.id;
        const chip = (
          <Pressable key={place.id} accessibilityRole="button" accessibilityState={{ selected: active }}
            accessibilityLabel={place.name} onPress={() => select(place.id)}
            style={({ pressed }) => [styles.category, active && styles.categoryActive, pressed && styles.pressed]}>
            {({ pressed }) => <>
              {uri ? <Image source={uri} recyclingKey={uri} cachePolicy="memory-disk" contentFit="cover" style={styles.categoryImage} />
                : !place.id ? <BrandIcon name="layers" classic={{ draw: () => <Layers3 size={16} color={color.brand} /> }} size={16} color={color.brand}
                  selected={active} pressed={pressed} /> : null}
              <Txt kind="small" tone={active ? "brand" : "ink"} style={active && styles.bold} numberOfLines={1}>{place.name}</Txt>
            </>}
          </Pressable>
        );
        return includeAll && index === 0 && lead ? <React.Fragment key="all">{chip}{lead}</React.Fragment> : chip;
      })}
    </RtlRail>
  );
}

function TileImage({ uri, name, compact, item, visit }: { uri?: string; name: string; compact: boolean; item: string; visit?: string }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotion();
  const [failure, fail] = useState(false);
  return (
    <View style={[styles.tileImage, compact && styles.tileImageSmall]}>
      {uri && !failure ? (
        <Image source={uri} accessibilityLabel={name} recyclingKey={uri}
          cachePolicy="memory-disk" contentFit="cover" allowDownscaling
          transition={reduced ? 0 : 120} onError={() => fail(true)} style={StyleSheet.absoluteFill} />
      ) : (
        <BrandIcon name="box" classic={{ draw: () => <Box size={26} strokeWidth={1.3} color={color.inkFaint} /> }} size={26} color={color.inkFaint}
          item={item} visit={visit} />
      )}
      <NightDim />
    </View>
  );
}

// Price and profit in two lines: the base amount (currency drawn smaller), then what she can add on top.
export function ProductPrice({ product, hideAmounts, remembered, compact, display }: {
  product: Product; hideAmounts: boolean; remembered?: number; compact: boolean; display: PriceDisplay;
}) {
  const styles = useStyles();
  const stale = remembered != null && (!Number.isFinite(remembered) || remembered < 0 || remembered > product.max_profit);
  if (display === "customer") {
    return (
      <View style={styles.price}>
        <Txt kind="small" tone="brand" style={styles.bold}>سعر الزبون {remembered != null && !stale ? formatMoney(product.price + remembered) : customerPriceRange(product)}</Txt>
        {remembered != null && <Txt kind="caption" tone={stale && !hideAmounts ? "warning" : "success"}>
          {hideAmounts ? "ربحك مخفي" : stale ? "راجعي الربح المحفوظ" : `ربحك المحفوظ ${formatMoney(remembered)}`}
        </Txt>}
      </View>
    );
  }
  return (
    <View style={styles.price}>
      <Txt kind={compact ? "body" : "heading"} tone="brand" numberOfLines={1} style={styles.bold}>
        {hideAmounts ? "السعر مخفي" : remembered != null && !stale ? `للزبون ${formatMoney(product.price + remembered)}` : `قبل ربحك ${formatMoney(product.price)}`}
      </Txt>
      <Txt kind="caption" tone={stale ? "warning" : "success"} numberOfLines={1}>
        {hideAmounts ? "+ ربح ••••" : stale ? "راجعي الربح المحفوظ" : remembered != null ? `+ ربحك ${formatMoney(remembered)}` : `+ ربح حتى ${formatMoney(product.max_profit)}`}
      </Txt>
    </View>
  );
}

export const ProductTile = memo(function ProductTile({ product, compact, favorite, inCart, hideAmounts, display, remembered, open, toggleFavorite, quickAdd, visit, here = true }: {
  product: Product;
  compact: boolean;
  favorite: boolean;
  inCart: boolean;
  hideAmounts: boolean;
  display: PriceDisplay;
  remembered?: number;
  open: (product: Product) => void;
  toggleFavorite: (id: string) => void;
  quickAdd: (product: Product) => void;
  /** The catalogue's visit and whether it is on screen («متحرّك وتفاعلي»: the placeholder enters, the add answers). */
  visit?: string;
  here?: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const uri = thumbOf(product);
  const media = new Set(product.media.map((entry) => entry.kind));
  const QuickIcon = inCart ? Check : PackagePlus;
  const quickLabel = `${inCart ? "تعديل السلة" : "إضافة سريعة"}: ${product.name}`;
  // «متحرّك وتفاعلي»: the button's words change with its drawn mark (an add made behind the sheet shows both together
  // when she is back); the accessible name above changes at once. «كلاسيكي» keeps its words on the cart, as before.
  // The mark is kept with its product: a list cell reused for another product shows that product's words at once.
  const animated = useIconStyle() === "animated";
  const [mark, setMark] = useState({ item: product.id, inCart });
  const shown = animated && mark.item === product.id ? mark.inCart : inCart;
  const onMark = (value: boolean) => setMark({ item: product.id, inCart: value });
  const favoriteButton = <IconButton icon={Heart} label={favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}
    selected={favorite} filled={favorite} onPress={() => toggleFavorite(product.id)}
    brand={{ name: "heart", size: 20, color: favorite ? color.brand : color.ink, on: favorite, item: product.id }} />;
  // `drawn`: the animated mark's size (its badge reads at 18 on the card); the classic icon keeps `size`.
  const quickIcon = (size: number, halo: string, pressed: boolean, drawn = size) => <BrandIcon name="boxAdd" classic={{ draw: () => <QuickIcon size={size} color={color.brand} aria-hidden={size === 16 || undefined} /> }}
    size={drawn} color={color.brand} halo={halo} item={product.id} inCart={inCart} here={here} pressed={pressed} onMark={onMark} />;
  if (compact) {
    // A dense row: about seven products per screen instead of two.
    return (
      <View style={[styles.tile, styles.row]}>
        <Pressable accessibilityRole="button" accessibilityLabel={product.name} onPress={() => open(product)}
          style={({ pressed }) => [styles.rowOpen, pressed && styles.pressed]}>
          <TileImage key={uri ?? product.id} uri={uri} name={product.name} compact item={product.id} visit={visit} />
          <View style={styles.rowCopy}>
            <Txt kind="small" numberOfLines={2} style={styles.bold}>{product.name}</Txt>
            <PointCampaign product={product} compact/><ProductPrice product={product} hideAmounts={hideAmounts} remembered={remembered} display={display} compact />
            {(product.media.length > 1 || media.has("video") || media.has("spin360") || media.has("panorama")) && <View accessible accessibilityLabel={`وسائط المنتج: ${Object.entries(mediaInfo).filter(([kind]) => media.has(kind)).map(([, info]) => info.label).join("، ")}`} style={styles.formats}>{Object.entries(mediaInfo).map(([key, { icon: Icon }]) => media.has(key) && <Icon key={key} size={13} color={color.inkSoft} />)}{product.media.length > 1 && <Txt kind="caption" tone="soft">{product.media.length}</Txt>}</View>}
          </View>
        </Pressable>
        <View style={styles.rowActions}>
          {favoriteButton}
          <Pressable accessibilityRole="button" accessibilityLabel={quickLabel} onPress={() => quickAdd(product)} style={[styles.rowQuick, { backgroundColor: color.brandSoft }]}>{({ pressed }) => <>{quickIcon(19, color.brandSoft, pressed)}<Txt kind="caption" tone="brand">{shown ? "تعديل" : "أضيفي"}</Txt></>}</Pressable>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.tile}>
      <Pressable accessibilityRole="button" accessibilityLabel={product.name} onPress={() => open(product)}
        style={({ pressed }) => [styles.tileOpen, pressed && styles.pressed]}>
        <TileImage key={uri ?? product.id} uri={uri} name={product.name} compact={false} item={product.id} visit={visit} />
        <View style={styles.tileCopy}>
          <Txt kind="body" numberOfLines={2} style={[styles.bold, styles.name]}>{product.name}</Txt>
          <PointCampaign product={product} compact/><ProductPrice product={product} hideAmounts={hideAmounts} remembered={remembered} display={display} compact={false} />
        </View>
      </Pressable>
      <View style={styles.tileFavorite}>{favoriteButton}</View>
      <View style={styles.tileFooter}>
        <Pressable accessibilityRole="button" accessibilityLabel={quickLabel} onPress={() => quickAdd(product)}
          style={({ pressed }) => [styles.quick, pressed && styles.pressed]}>
          {({ pressed }) => <>
            {quickIcon(16, color.surface, pressed, 18)}
            <Txt kind="caption" tone="brand" style={styles.bold}>{shown ? "تعديل السلة" : "إضافة سريعة"}</Txt>
          </>}
        </Pressable>
        {media.size > 0 && (
          <View style={styles.formats} accessible accessibilityLabel={Object.entries(mediaInfo).filter(([key]) => media.has(key)).map(([, info]) => info.label).join("، ")}>
            {Object.entries(mediaInfo).map(([key, { icon: Icon }]) => media.has(key) && <Icon key={key} size={13} color={color.inkSoft} />)}
          </View>
        )}
      </View>
    </View>
  );
});

const useStyles = themedStyles((color) => StyleSheet.create({
  bold: { fontFamily: font.bold },
  pressed: { opacity: 0.75 },
  rtlScroll: { direction: "rtl" },
  categoryStrip: { gap: space.sm, paddingHorizontal: space.lg },
  category: { minHeight: touch, maxWidth: 195, ...rtlRow, gap: space.sm, paddingHorizontal: space.md, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.pill },
  categoryActive: { backgroundColor: color.brandSoft, borderColor: color.brand },
  categoryImage: { width: 26, height: 26, borderRadius: 13 },
  tile: { flex: 1, borderWidth: 1, borderColor: color.line, borderRadius: radius.lg, backgroundColor: color.surface, overflow: "hidden" },
  tileOpen: { flex: 1, padding: space.sm, gap: space.sm },
  // Square photo, filled edge to edge: product photos are square, so nothing is letterboxed.
  tileImage: { width: "100%", aspectRatio: 1, borderRadius: radius.md, backgroundColor: color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  tileImageSmall: { width: 76, height: 76, aspectRatio: undefined, borderRadius: radius.sm },
  tileCopy: { paddingHorizontal: 3, gap: 2 },
  name: { minHeight: 43, lineHeight: 21 },
  price: { gap: 0 },
  tileFavorite: { position: "absolute", left: 9, top: 9 },
  row: { ...rtlRow, alignItems: "center", paddingLeft: space.xs },
  rowOpen: { ...rtlRow, flex: 1, alignItems: "center", gap: space.md, padding: space.sm },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowActions: { gap: 2 },
  rowQuick: { minWidth: touch, minHeight: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, paddingHorizontal: space.xs },
  tileFooter: { paddingHorizontal: space.sm, ...rtlRow, justifyContent: "space-between", borderTopWidth: 1, borderColor: color.line, gap: 2 },
  quick: { ...rtlRow, minHeight: touch, flexShrink: 1, gap: space.xs },
  formats: { flexDirection: "row", gap: 2, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: 36 },
}));
