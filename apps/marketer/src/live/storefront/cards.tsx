import React, { memo, useState } from "react";
import { Image } from "expo-image";
import { Box, Heart, ImageIcon, Layers3, Maximize, PackagePlus, Play, RotateCw } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import type { Place, Product } from "../model";
import { coverOf } from "../parts";
import { categoryCover } from "./catalogue";
import { IconButton, rtlRow } from "./controls";

export const mediaInfo = {
  image: { label: "صورة", icon: ImageIcon },
  video: { label: "فيديو", icon: Play },
  spin360: { label: "دوران 360°", icon: RotateCw },
  panorama: { label: "بانوراما", icon: Maximize },
} as const;

export function Categories({ places, selected, select, includeAll = true }: {
  places: Place[];
  selected?: string;
  select: (id: string) => void;
  includeAll?: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const items = includeAll ? [{ id: "", name: "الكل" }, ...places] : places;
  if (!items.length) return null;
  return (
    <ScrollView horizontal style={styles.rtlScroll} contentContainerStyle={styles.categoryStrip} showsHorizontalScrollIndicator={false}>
      {items.map((place) => {
        const uri = categoryCover(place);
        const active = selected === place.id;
        return (
          <Pressable key={place.id} accessibilityRole="button" accessibilityState={{ selected: active }}
            accessibilityLabel={place.name} onPress={() => select(place.id)}
            style={({ pressed }) => [styles.category, active && styles.categoryActive, pressed && styles.pressed]}>
            {uri ? <Image source={uri} recyclingKey={uri} cachePolicy="memory-disk" contentFit="cover" style={styles.categoryImage} />
              : !place.id ? <Layers3 size={16} color={color.brand} /> : null}
            <Txt kind="small" tone={active ? "brand" : "ink"} style={active && styles.bold} numberOfLines={1}>{place.name}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function TileImage({ uri, name, compact }: { uri?: string; name: string; compact: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const [failure, fail] = useState(false);
  return (
    <View style={[styles.tileImage, compact && styles.tileImageSmall]}>
      {uri && !failure ? (
        <Image source={uri} accessibilityLabel={name} recyclingKey={uri}
          cachePolicy="memory-disk" contentFit="contain" allowDownscaling
          transition={120} onError={() => fail(true)} style={StyleSheet.absoluteFill} />
      ) : (
        <Box size={26} strokeWidth={1.3} color={color.inkFaint} />
      )}
    </View>
  );
}

export const ProductTile = memo(function ProductTile({ product, compact, favorite, inCart, hideAmounts, remembered, open, toggleFavorite, quickAdd }: {
  product: Product;
  compact: boolean;
  favorite: boolean;
  inCart: boolean;
  hideAmounts: boolean;
  remembered?: number;
  open: (product: Product) => void;
  toggleFavorite: (id: string) => void;
  quickAdd: (product: Product) => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const uri = coverOf(product);
  const media = new Set(product.media.map((entry) => entry.kind));
  return (
    <View style={[styles.tile, compact && styles.tileCompact]}>
      <Pressable accessibilityRole="button" accessibilityLabel={product.name} onPress={() => open(product)}
        style={({ pressed }) => [styles.tileOpen, compact && styles.tileOpenCompact, pressed && styles.pressed]}>
        <TileImage key={uri ?? product.id} uri={uri} name={product.name} compact={compact} />
        <View style={[styles.tileCopy, compact && styles.tileCopyCompact]}>
          <Txt kind="body" numberOfLines={2} style={[styles.bold, !compact && styles.name]}>{product.name}</Txt>
          <Txt kind="small" tone="soft" numberOfLines={1}>سعر الأساس</Txt>
          <Txt kind="heading" tone="brand" numberOfLines={1}>{formatMoney(product.price)}</Txt>
          <Txt kind="caption" tone="success" numberOfLines={1}>ربح حتى {hideAmounts ? "••••" : formatMoney(product.max_profit)}</Txt>
          <Txt kind="caption" tone={remembered == null ? "soft" : remembered > product.max_profit ? "warning" : "success"} numberOfLines={1}>
            {remembered == null ? "الربح غير محدد" : remembered > product.max_profit ? "راجعي الربح المحفوظ" : "ربح محفوظ"}
          </Txt>
        </View>
      </Pressable>
      <View style={[styles.tileFavorite, compact && styles.tileFavoriteCompact]}>
        <IconButton icon={Heart} label={favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}
          selected={favorite} filled={favorite} onPress={() => toggleFavorite(product.id)} />
      </View>
      <View style={styles.tileFooter}>
        <Pressable accessibilityRole="button" accessibilityLabel={`إضافة سريعة: ${product.name}`} onPress={() => quickAdd(product)}
          style={({ pressed }) => [styles.quick, pressed && styles.pressed]}>
          <PackagePlus size={16} color={color.brand} />
          <Txt kind="caption" tone="brand" style={styles.bold}>{inCart ? "تعديل السلة" : "إضافة سريعة"}</Txt>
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
  tileCompact: { minHeight: 148 },
  tileOpen: { flex: 1, padding: space.sm, gap: space.sm },
  tileOpenCompact: { ...rtlRow, alignItems: "flex-start", paddingHorizontal: space.md, gap: space.md },
  tileImage: { width: "100%", aspectRatio: 1.2, borderRadius: radius.md, backgroundColor: color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  tileImageSmall: { width: 80, height: 85, aspectRatio: undefined },
  tileCopy: { paddingHorizontal: 3 },
  tileCopyCompact: { flex: 1, paddingLeft: touch + space.xs },
  name: { minHeight: 43, lineHeight: 21 },
  tileFavorite: { position: "absolute", left: 9, top: 9 },
  tileFavoriteCompact: { left: space.sm, top: space.sm },
  tileFooter: { paddingHorizontal: space.sm, ...rtlRow, justifyContent: "space-between", borderTopWidth: 1, borderColor: color.line, gap: 2 },
  quick: { ...rtlRow, minHeight: touch, flexShrink: 1, gap: space.xs },
  formats: { flexDirection: "row", gap: 2, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: 36 },
}));
