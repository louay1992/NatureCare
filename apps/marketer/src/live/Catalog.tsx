import React, { useState } from "react";
import { Image, View, ScrollView, FlatList } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { Action, Card, Input, Label, s } from "./ui";
import { lineFor, money, type Catalog, type Item, type Product } from "./model";
function Film({ url }: { url: string }) {
  const player = useVideoPlayer(url);
  return (
    <VideoView
      player={player}
      nativeControls
      style={{ height: 210, width: "100%" }}
    />
  );
}
const safe = (url: unknown): url is string =>
  typeof url === "string" && url.startsWith("https://");
function cover(p: Product) {
  return p.media.find((m) => m.kind === "image" && safe(m.url))?.url;
}
export function Products({
  catalog,
  cart,
  save,
  selected,
  select,
}: {
  catalog: Catalog;
  cart: Item[];
  save: (i: Item) => void;
  selected: Product | null;
  select: (p: Product | null) => void;
}) {
  const [query, setQuery] = useState(""),
    [category, choose] = useState("");
  if (selected)
    return (
      <ProductForm
        key={selected.id}
        product={selected}
        current={cart.find((i) => i.product_id === selected.id)}
        save={save}
        back={() => select(null)}
      />
    );
  const filtered = catalog.products.filter(
    (p) =>
      (!category || p.category_id === category) &&
      p.name.includes(query.trim()),
  );
  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      data={filtered}
      keyExtractor={(p) => p.id}
      contentContainerStyle={s.section}
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          <Input
            title="بحث في المنتجات"
            value={query}
            onChangeText={setQuery}
            placeholder="اسم المنتج"
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.row}
          >
            <Action title="الكل" sub={!!category} onPress={() => choose("")} />
            {catalog.categories.map((c) => (
              <Action
                key={c.id}
                title={c.name}
                sub={category !== c.id}
                onPress={() => choose(c.id)}
              />
            ))}
          </ScrollView>
        </View>
      }
      ListEmptyComponent={
        <Card>
          <Label>
            {query || category
              ? "ما في منتجات مطابقة للبحث."
              : "ما في منتجات منشورة لفريقك حالياً."}
          </Label>
        </Card>
      }
      renderItem={({ item: p }) => (
        <Card>
          {cover(p) && (
            <Image
              accessibilityLabel={p.name}
              source={{ uri: cover(p) }}
              resizeMode="contain"
              style={{ height: 140 }}
            />
          )}
          <Label big>{p.name}</Label>
          <Label>{money(p.price)}</Label>
          <Action
            title={
              cart.some((i) => i.product_id === p.id)
                ? "تعديل الكمية والربح"
                : "اختيار المنتج"
            }
            onPress={() => select(p)}
          />
        </Card>
      )}
    />
  );
}
function ProductForm({
  product: p,
  current,
  save,
  back,
}: {
  product: Product;
  current?: Item;
  save: (i: Item) => void;
  back: () => void;
}) {
  const [qty, setQty] = useState(String(current?.qty ?? 1)),
    [profit, setProfit] = useState(String(current?.profit ?? 0)),
    [error, fail] = useState("");
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={s.section}
    >
      <Action sub title="العودة للمنتجات" onPress={back} />
      <Card>
        <Label big>{p.name}</Label>
        {p.media.flatMap((m, i) =>
          m.kind === "video" && safe(m.url)
            ? [<Film key={i} url={m.url} />]
            : (m.kind === "spin360" ? (m.frames ?? []) : [m.url])
                .filter(safe)
                .slice(0, m.kind === "spin360" ? 1 : 4)
                .map((url, j) => (
                  <Image
                    accessibilityLabel={m.alt || p.name}
                    key={i + "-" + j}
                    source={{ uri: url }}
                    style={{ height: 185 }}
                    resizeMode="contain"
                  />
                )),
        )}
        {!!p.description && <Label>{p.description}</Label>}
        <Label>سعر القطعة قبل الربح · {money(p.price)}</Label>
        <Label dim>أعلى ربح للقطعة · {money(p.max_profit)}</Label>
        {p.max_order_qty != null && (
          <Label dim>الحد الأعلى للطلب · {p.max_order_qty} قطعة</Label>
        )}
        <Input
          title="الكمية"
          keyboardType="number-pad"
          value={qty}
          onChangeText={setQty}
        />
        <Input
          title="ربحك لكل قطعة (ل.س)"
          keyboardType="decimal-pad"
          value={profit}
          onChangeText={setProfit}
        />
        {!!error && <Label>{error}</Label>}
        <Action
          title="حفظ في السلة"
          onPress={() => {
            try {
              save(lineFor(p, qty, profit));
            } catch (e) {
              fail((e as Error).message);
            }
          }}
        />
      </Card>
    </ScrollView>
  );
}
