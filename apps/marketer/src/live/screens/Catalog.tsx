import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { FlashList } from "@shopify/flash-list";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { Banner, Card, Chip, Empty, Field, Txt } from "../../design/kit";
import { color, radius, space } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { collectionProducts, digits, type Catalog, type Item, type Product } from "../model";
import { Photo, thumbOf } from "../parts";

type Sort = "default" | "low" | "high" | "name";
const sorts: [Sort, string][] = [["default", "الافتراضي"], ["low", "الأقل سعراً"], ["high", "الأعلى سعراً"], ["name", "الاسم"]];
// Arabic search ignores diacritics, tatweel and the common alef/ya/ta-marbuta spellings.
export const fold = (s: string) =>
  digits(s).toLowerCase().replace(/[ً-ٰٟـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").trim();

function ProductCard({ p, inCart, favorite, grid, onOpen, onFavorite }: { p: Product; inCart: boolean; favorite: boolean; grid: boolean; onOpen: () => void; onFavorite: () => void }) {
  return (
    <View style={{ padding: space.xs }}>
      <Card style={{ padding: space.sm, gap: space.xs }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${p.name}، ${formatMoney(p.price)}`} onPress={onOpen} style={{ gap: space.xs, flexDirection: grid ? "column" : "row-reverse", alignItems: grid ? "stretch" : "center" }}>
          <View style={grid ? undefined : { width: 96 }}>
            <Photo uri={thumbOf(p)} label={p.name} height={grid ? 130 : 96} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt kind="heading" numberOfLines={2}>{p.name}</Txt>
            <Txt tone="brand" style={{ fontFamily: "ArabicBold" }}>{formatMoney(p.price)}</Txt>
            <Txt kind="caption" tone="faint">أعلى ربح للقطعة {formatMoney(p.max_profit)}</Txt>
            {inCart && <Txt kind="caption" tone="gold">في السلة</Txt>}
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: favorite }} accessibilityLabel={favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"} onPress={onFavorite}
          style={{ position: "absolute", top: space.sm, left: space.sm, width: 48, height: 48, borderRadius: radius.pill, backgroundColor: color.ivory, alignItems: "center", justifyContent: "center" }}>
          <Txt tone={favorite ? "gold" : "faint"} kind="title" style={{ textAlign: "center", lineHeight: 28 }}>{favorite ? "★" : "☆"}</Txt>
        </Pressable>
      </Card>
    </View>
  );
}

export function CatalogScreen({ catalog, cart, favorites, toggleFavorite, open, offline, onRetry }: { catalog: Catalog; cart: Item[]; favorites: string[]; toggleFavorite: (id: string) => void; open: (p: Product) => void; offline: boolean; onRetry: () => void }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<Sort>("default");
  const [grid, setGrid] = useState(true);
  const [onlyFav, setOnlyFav] = useState(false);
  const [collection, setCollection] = useState("");
  const collections = catalog.collections ?? [];
  const list = useMemo(() => {
    const q = fold(query);
    const source = collection ? collectionProducts(catalog, collection) : catalog.products;
    const out = source.filter((p) => (!category || p.category_id === category) && (!onlyFav || favorites.includes(p.id)) && (!q || [p.name, p.description, p.summary, ...(p.tags ?? [])].some((t) => fold(t || "").includes(q))));
    if (sort === "low") out.sort((a, b) => a.price - b.price);
    else if (sort === "high") out.sort((a, b) => b.price - a.price);
    else if (sort === "name") out.sort((a, b) => a.name.localeCompare(b.name, "ar"));
    return out;
  }, [catalog, collection, category, query, sort, onlyFav, favorites]);
  const inCart = useMemo(() => new Set(cart.map((i) => i.product_id)), [cart]);
  const filtering = !!query || !!category || onlyFav || !!collection;
  const chosen = collections.find((c) => c.id === collection);
  return (
    <FlashList
      key={grid ? "grid" : "list"}
      data={list}
      numColumns={grid ? 2 : 1}
      keyExtractor={(p) => p.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.md }}
      ListHeaderComponent={
        <View style={{ gap: space.md, paddingBottom: space.sm }}>
          {offline && <Banner tone="warning" message="تعذّر تحديث الكتالوج. تظهر آخر نسخة محمّلة." action={{ title: "إعادة المحاولة", onPress: onRetry }} />}
          <Field label="بحث" value={query} onChangeText={setQuery} placeholder="اسم المنتج أو وصفه أو وسمه" returnKeyType="search" />
          {collections.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="المجموعات" contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm }}>
              {collections.map((c) => <Chip key={c.id} title={(c.kind === "campaign" ? "حملة: " : "") + c.name} active={collection === c.id} onPress={() => setCollection(collection === c.id ? "" : c.id)} />)}
            </ScrollView>
          )}
          {chosen && !!chosen.description && <Txt kind="small" tone="soft">{chosen.description}</Txt>}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm }}>
            <Chip title="الكل" active={!category} onPress={() => setCategory("")} />
            {catalog.categories.map((c) => <Chip key={c.id} title={c.name} active={category === c.id} onPress={() => setCategory(category === c.id ? "" : c.id)} />)}
          </ScrollView>
          <View style={{ flexDirection: "row-reverse", gap: space.sm, alignItems: "center" }}>
            <Chip title={"الترتيب: " + sorts.find((x) => x[0] === sort)![1]} active={sort !== "default"} onPress={() => setSort(sorts[(sorts.findIndex((x) => x[0] === sort) + 1) % sorts.length][0])} />
            <Chip title="★ المفضلة" active={onlyFav} onPress={() => setOnlyFav((v) => !v)} />
            <Chip title={grid ? "قائمة" : "شبكة"} active={false} onPress={() => setGrid((v) => !v)} />
          </View>
          <Txt kind="small" tone="faint">{list.length} منتج</Txt>
        </View>
      }
      ListEmptyComponent={
        <Empty
          title={filtering ? "لا توجد منتجات مطابقة" : "لا توجد منتجات منشورة لفريقك حالياً"}
          body={filtering ? "جرّبي كلمة أخرى أو أزيلي الفلتر." : "تظهر المنتجات هنا عندما تنشرها الإدارة لفريقك."}
          action={filtering ? { title: "مسح الفلاتر", onPress: () => { setQuery(""); setCategory(""); setOnlyFav(false); setCollection(""); } } : undefined}
        />
      }
      renderItem={({ item, index }) => (
        <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 30).duration(200).reduceMotion(ReduceMotion.System)}>
          <ProductCard p={item} grid={grid} inCart={inCart.has(item.id)} favorite={favorites.includes(item.id)} onOpen={() => open(item)} onFavorite={() => toggleFavorite(item.id)} />
        </Animated.View>
      )}
    />
  );
}
