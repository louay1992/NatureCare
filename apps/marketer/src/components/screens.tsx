import TrainingAccess from "./TrainingAccess";
import {
  shapeRadius,
  type Palette,
  type Preferences,
} from "../theme/preferences";
import { useAppearance } from "../theme/AppearanceProvider";
import React, { useMemo, useRef, useState } from "react";
import {
  View,
  Pressable,
  ScrollView,
  TextInput,
  Image,
  Animated,
  StyleSheet,
  Modal,
  Platform,
  Switch,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  T,
  Icon,
  Row,
  Card,
  Button,
  Section,
  Shell,
  Tag,
  Field,
  Empty,
  ProductArt,
} from "./ui";
import { Reveal, Tactile, Float, useReducedMotion } from "./motion";
import { Gallery } from "./Gallery";
import { products, provinces, regions } from "../data/demo";
import { covers, productMedia } from "../data/media";
import {
  amount,
  money,
  snapshot,
  totals,
  validateCustomer,
  statusText,
  type Customer,
  type Product,
  type Order,
} from "../domain/orders";
import { useStore } from "../state/store";
const categoryData = [
  {
    id: "العناية بالبشرة",
    short: "البشرة",
    caption: "إشراقة تستحق العناية",
    tone: "#f1dce1",
    product: products[0],
    icon: "sun",
  },
  {
    id: "العناية بالشعر",
    short: "الشعر",
    caption: "روتينك يبدأ من هنا",
    tone: "#dce8d9",
    product: products[1],
    icon: "leaf",
  },
  {
    id: "العناية بالجسم",
    short: "الجسم",
    caption: "تفاصيل صغيرة، عناية أكبر",
    tone: "#efe4d1",
    product: products[4],
    icon: "drop",
  },
];
const tap = () => {
  void Haptics.selectionAsync().catch(() => {});
};
export function Welcome() {
  const [training,setTraining]=useState(false);
  const { colors: C } = useAppearance();

  const store = useStore(),
    router = useRouter();
  if(training)return <TrainingAccess onExit={()=>setTraining(false)} />;
  return (
    <Shell tabsVisible={false}>
      <View style={{ paddingTop: 18 }}>
        <Reveal>
          <Tag label="بداية جديدة مع NatureCare" />
          <T bold style={{ fontSize: 38, lineHeight: 58, marginTop: 20 }}>
            شغفك بالجمال،{"\n"}فرصتك للنمو.
          </T>
          <T style={{ color: C.muted, marginTop: 12 }}>
            كل ما تحتاجينه للبيع بثقة، في تجربة واحدة صُممت لكِ.
          </T>
        </Reveal>
        <Reveal index={1}>
          <View
            style={{ marginVertical: 26, borderRadius: 32, overflow: "hidden" }}
          >
            <LinearGradient
              colors={["#e6eee2", "#f6e6e8"]}
              style={{ height: 270, justifyContent: "center" }}
            >
              <Float>
                <ProductArt product={products[0]} large />
              </Float>
            </LinearGradient>
          </View>
        </Reveal>
        <View style={{ gap: 12 }}>
          <Button
            label="استكشفي النسخة التجريبية"
            icon="leaf"
            onPress={() => {
              store.enter();
              router.replace("/");
            }}
            testID="enter-demo"
          />
          <Button
            label="دخول حساب التدريب والتحقق"
            secondary
            onPress={() => setTraining(true)}
          />
          <Button
            label="كيف أنضم إلى الفريق؟"
            secondary
            onPress={() => router.push("/join")}
          />
          <T style={{ textAlign: "center", fontSize: 12, color: C.muted }}>
            الصور والأسعار والطلبات هنا للتوضيح فقط
          </T>
        </View>
      </View>
    </Shell>
  );
}
function Hero({ category }: { category: string }) {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  const { width } = useWindowDimensions();
  const narrow = width < 400 || preferences.textSize === "larger";
  const p = categoryData.find((c) => c.id === category)?.product || products[0];
  return (
    <Reveal>
      <LinearGradient
        colors={
          category === "العناية بالشعر"
            ? ["#143c31", "#366c48"]
            : ["#143c31", "#235e48"]
        }
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={s.hero}
      >
        <View style={s.heroRing} />
        <View
          style={{
            position: "absolute",
            left: -23,
            top: 4,
            width: 220,
            opacity: narrow ? 0.22 : 0.96,
          }}
        >
          <Float>
            <Image
              source={covers[p.id]}
              resizeMode="contain"
              style={{
                width: 220,
                height: 240,
                transform: [{ rotate: "-13deg" }],
                borderRadius: 140,
              }}
            />
          </Float>
        </View>
        <View style={{ width: narrow ? "100%" : "61%", alignSelf: "flex-end" }}>
          <Row style={{ gap: 5 }}>
            <View
              style={{ width: 18, height: 1, backgroundColor: "#dfcf9a" }}
            />
            <T style={{ fontSize: 10, letterSpacing: 1.5, color: "#dcd3b0" }}>
              THE NATURE EDIT
            </T>
          </Row>
          <T
            bold
            style={{
              fontSize: narrow ? 26 : 28,
              lineHeight: 43,
              color: "white",
              marginTop: 12,
            }}
          >
            {category === "الكل"
              ? "جمال من الطبيعة.\nفرص تصنعينها."
              : category === "العناية بالشعر"
                ? "عناية تنمو\nمع كل يوم."
                : "تفاصيل طبيعية.\nاختيارات مميزة."}
          </T>
          <T
            style={{
              fontSize: 12,
              color: "#d8e7da",
              lineHeight: 23,
              marginTop: 10,
              maxWidth: narrow ? 240 : 175,
            }}
          >
            منتجات تختارينها بثقة، وربح تحددينه بوضوح.
          </T>
          <T
            style={{
              fontSize: 10,
              color: "#b9cfb9",
              marginTop: 14,
              letterSpacing: 1,
            }}
          >
            NATURECARE COLLECTION
          </T>
        </View>
      </LinearGradient>
    </Reveal>
  );
}
function CategoryCard({
  item,
  index,
  onPress,
}: {
  item: (typeof categoryData)[number];
  index: number;
  onPress: () => void;
}) {
  const { preferences } = useAppearance();

  return (
    <Reveal index={index} style={{ width: 142 }}>
      <Tactile label={item.id} onPress={onPress}>
        <View
          style={{
            height: 178,
            backgroundColor: item.tone,
            borderRadius: shapeRadius(preferences),
            overflow: "hidden",
            padding: 15,
          }}
        >
          <View
            style={{
              position: "absolute",
              left: -23,
              top: 20,
              width: 136,
              transform: [{ rotate: "-16deg" }],
            }}
          >
            <Image
              source={covers[item.product.id]}
              style={{ width: 136, height: 136, borderRadius: 80 }}
            />
          </View>
          <Row style={{ justifyContent: "space-between" }}>
            <Icon name={item.icon} size={17} color="#31583e" />
            <T style={{ fontSize: 10, lineHeight: 18, color: "#526256" }}>
              0{index + 1}
            </T>
          </Row>
          <View style={{ marginTop: "auto" }}>
            <T bold style={{ fontSize: 17, color: "#203a31" }}>
              {item.short}
            </T>
            <T style={{ fontSize: 10, lineHeight: 20, color: "#56675b" }}>
              {products.filter((p) => p.category === item.id).length} منتجات
            </T>
          </View>
        </View>
      </Tactile>
    </Reveal>
  );
}
function ProductCard({
  product,
  index,
  list = false,
}: {
  product: Product;
  index: number;
  list?: boolean;
}) {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  const { width } = useWindowDimensions();
  list = list || width < 360 || preferences.textSize === "larger";
  const router = useRouter();
  const store = useStore();
  const favorite = store.favorites.includes(product.id);
  return (
    <Reveal index={index} style={{ width: list ? "100%" : "47.5%" }}>
      <Tactile
        label={`عرض ${product.name}`}
        testID={`product-${product.id}`}
        onPress={() => {
          tap();
          router.push({
            pathname: "/product/[id]",
            params: { id: product.id },
          });
        }}
      >
        <View
          style={[s.product, list && { flexDirection: "row-reverse", gap: 14 }]}
        >
          <View style={{ position: "relative", width: list ? 120 : "100%" }}>
            <ProductArt product={product} />
            {product.tag && !list && (
              <View style={{ position: "absolute", top: 10, right: 8 }}>
                <Tag
                  label={product.tag}
                  color={product.available ? C.green : C.muted}
                />
              </View>
            )}
            {product.id === "rose" && (
              <View
                style={{
                  position: "absolute",
                  bottom: 10,
                  right: 8,
                  backgroundColor: C.glass,
                  borderRadius: 8,
                  paddingHorizontal: 7,
                }}
              >
                <T style={{ fontSize: 10, lineHeight: 22 }}>
                  صور · فيديو · 360°
                </T>
              </View>
            )}
          </View>
          <View
            style={{
              padding: 12,
              paddingTop: 10,
              flex: list ? 1 : undefined,
              gap: 2,
            }}
          >
            <T style={{ fontSize: 10, lineHeight: 22, color: C.muted }}>
              {product.category}
            </T>
            <T bold numberOfLines={2} style={{ fontSize: 14, minHeight: 50 }}>
              {product.name}
            </T>
            <Row style={{ justifyContent: "space-between", marginTop: 9 }}>
              <View style={{ flex: 1 }}>
                <T style={{ fontSize: 10, lineHeight: 19, color: C.muted }}>
                  سعرك قبل إضافة الربح
                </T>
                <T bold style={{ fontSize: 14, color: C.green }}>
                  {money(product.base)}
                </T>
              </View>
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 12,
                  backgroundColor: product.available ? C.primary : C.line,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon
                  name={product.available ? "plus" : "clock"}
                  color={product.available ? "white" : C.muted}
                  size={17}
                />
              </View>
            </Row>
          </View>
        </View>
      </Tactile>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${favorite ? "إزالة من المفضلة" : "إضافة للمفضلة"} ${product.name}`}
        accessibilityState={{ selected: favorite }}
        aria-selected={favorite}
        onPress={() => {
          tap();
          store.toggleFavorite(product.id);
        }}
        style={{
          position: "absolute",
          top: 10,
          left: list ? undefined : 10,
          right: list ? 10 : undefined,
          width: 44,
          height: 44,
          borderRadius: 16,
          backgroundColor: C.glass,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon
          name="heart"
          color={favorite ? C.red : C.muted}
          filled={favorite}
          size={20}
        />
      </Pressable>
    </Reveal>
  );
}
export function Catalog() {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  const router = useRouter(),
    params = useLocalSearchParams<{ category?: string; favorites?: string }>(),
    store = useStore();
  const [category, setCategory] = useState(params.category || "الكل"),
    [query, setQuery] = useState(""),
    [sort, setSort] = useState("recommended"),
    [list, setList] = useState(false),
    [filters, setFilters] = useState(false),
    [available, setAvailable] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(params.favorites === "1");
  const filtered = useMemo(() => {
    let items = products.filter(
      (p) =>
        (category === "الكل" || p.category === category) &&
        p.name.includes(query) &&
        (!available || p.available) &&
        (!featuredOnly || p.tag) &&
        (!favoritesOnly || store.favorites.includes(p.id)),
    );
    if (sort === "low") items = items.toSorted((a, b) => a.base - b.base);
    if (sort === "high") items = items.toSorted((a, b) => b.base - a.base);
    return items;
  }, [
    category,
    query,
    available,
    sort,
    featuredOnly,
    favoritesOnly,
    store.favorites,
  ]);
  const total = totals(store.cart);
  return (
    <Shell
      title=""
      footer={
        store.cart.length ? (
          <Reveal>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="عرض السلة"
              onPress={() => router.push("/cart")}
              style={s.cartDock}
            >
              <Row>
                <View style={s.cartNumber}>
                  <T bold style={{ color: "white" }}>
                    {total.pieces}
                  </T>
                </View>
                <View>
                  <T bold style={{ color: "white", fontSize: 14 }}>
                    سلة منتجاتك
                  </T>
                  <T style={{ fontSize: 11, color: "#d0e4d6", lineHeight: 20 }}>
                    جاهزة للمراجعة والمتابعة
                  </T>
                </View>
              </Row>
              <T bold style={{ color: "white" }}>
                {money(total.total)}
              </T>
            </Pressable>
          </Reveal>
        ) : undefined
      }
    >
      <Reveal>
        <Row
          style={{ justifyContent: "space-between", alignItems: "flex-start" }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={{ color: C.muted, fontSize: 13 }}>
              اختياراتك اليوم، فرصك غدًا
            </T>
            <T bold style={{ fontSize: 30, lineHeight: 48 }}>
              اكتشفي ما يلهمك.
            </T>
          </View>
          <View
            style={{
              width: 43,
              height: 43,
              borderRadius: 17,
              backgroundColor: C.mint,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="leaf" size={24} />
          </View>
        </Row>
        <Row style={s.search}>
          <Icon name="search" color={C.muted} size={20} />
          <TextInput
            accessibilityLabel="ابحثي عن منتج"
            placeholder="ابحثي عن منتجك القادم…"
            placeholderTextColor="#95a198"
            value={query}
            onChangeText={setQuery}
            style={{
              flex: 1,
              fontFamily: "Arabic",
              fontSize: 14,
              textAlign: "right",
              minHeight: 45,
              minWidth: 0,
              color: C.text,
            }}
          />
          {query && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="مسح البحث"
              onPress={() => setQuery("")}
            >
              <Icon name="close" size={18} />
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="تصفية وترتيب المنتجات"
            onPress={() => setFilters(true)}
            style={{
              borderRightWidth: 1,
              borderColor: C.line,
              paddingRight: 12,
            }}
          >
            <Icon name="filter" size={21} />
          </Pressable>
        </Row>
      </Reveal>
      {!query && (
        <View key={category} style={{ marginTop: 18 }}>
          <Hero category={category} />
        </View>
      )}
      {!query && category === "الكل" && (
        <>
          <Section
            title="لكل عناية، عالمها"
            action="كل الأصناف"
            onPress={() => router.push("/categories")}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, flexDirection: "row-reverse" }}
          >
            {categoryData.map((item, i) => (
              <CategoryCard
                key={item.id}
                item={item}
                index={i}
                onPress={() => {
                  tap();
                  setCategory(item.id);
                }}
              />
            ))}
          </ScrollView>
        </>
      )}
      <Section
        title={
          query
            ? "نتائج البحث"
            : category === "الكل"
              ? "اختيارات تستحق الاكتشاف"
              : category
        }
        action={`${filtered.length} منتجات`}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          flexDirection: "row-reverse",
          gap: 8,
          paddingBottom: 14,
        }}
      >
        {["الكل", ...categoryData.map((c) => c.id)].map((c) => (
          <Tactile
            key={c}
            label={`تصفية ${c}`}
            onPress={() => {
              tap();
              setCategory(c);
            }}
          >
            <View
              style={{
                paddingHorizontal: 17,
                paddingVertical: 7,
                borderRadius: 25,
                backgroundColor: category === c ? C.primary : C.white,
                borderWidth: 1,
                borderColor: category === c ? C.green : C.line,
              }}
            >
              <T
                bold={category === c}
                style={{
                  fontSize: 12,
                  color: category === c ? "white" : C.muted,
                }}
              >
                {c === "الكل" ? "كل المنتجات" : c.replace("العناية ب", "")}
              </T>
            </View>
          </Tactile>
        ))}
      </ScrollView>
      <Row style={{ justifyContent: "space-between", marginBottom: 15 }}>
        <T style={{ fontSize: 12, color: C.muted }}>
          {available ? "المتاح حاليًا" : "تشكيلة الطبيعة، أقرب إليكِ"}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={list ? "عرض شبكي" : "عرض قائمة"}
          onPress={() => setList(!list)}
        >
          <Icon name={list ? "grid" : "list"} size={20} />
        </Pressable>
      </Row>
      <View
        key={`${category}-${query}-${sort}-${list}-${available}-${featuredOnly}-${favoritesOnly}`}
        style={{
          flexDirection: "row-reverse",
          flexWrap: "wrap",
          gap: 12,
          justifyContent: "space-between",
        }}
      >
        {filtered.map((p, i) => (
          <ProductCard key={p.id} product={p} index={i} list={list} />
        ))}
      </View>
      {!filtered.length && (
        <Empty
          title="لم نجد منتجًا مطابقًا"
          body="جرّبي كلمة أخرى أو غيّري التصفية."
          action="عرض كل المنتجات"
          onPress={() => {
            setCategory("الكل");
            setQuery("");
            setAvailable(false);
            setFeaturedOnly(false);
            setFavoritesOnly(false);
          }}
        />
      )}
      <T
        style={{
          fontSize: 11,
          lineHeight: 22,
          color: C.muted,
          textAlign: "center",
          marginTop: 20,
        }}
      >
        عبوات وأسعار توضيحية لتجربة الواجهة
      </T>
      <Modal
        visible={filters}
        transparent
        animationType="slide"
        onRequestClose={() => setFilters(false)}
      >
        <View style={s.modalBackdrop}>
          <Pressable
            accessibilityLabel="إغلاق التصفية"
            onPress={() => setFilters(false)}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.sheet}>
            <View style={s.handle} />
            <Section title="اختيارات على ذوقك" />
            <T bold>ترتيب المنتجات</T>
            <View style={{ gap: 8, marginVertical: 15 }}>
              {[
                { id: "recommended", name: "الترتيب المقترح" },
                { id: "low", name: "السعر: من الأقل للأعلى" },
                { id: "high", name: "السعر: من الأعلى للأقل" },
              ].map((x) => (
                <Pressable
                  key={x.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: sort === x.id }}
                  aria-checked={sort === x.id}
                  onPress={() => {
                    tap();
                    setSort(x.id);
                  }}
                  style={[
                    s.option,
                    sort === x.id && {
                      backgroundColor: C.mint,
                      borderColor: C.green,
                    },
                  ]}
                >
                  <T>{x.name}</T>
                  {sort === x.id && <Icon name="check" size={18} />}
                </Pressable>
              ))}
            </View>
            <Row
              style={{ justifyContent: "space-between", paddingVertical: 10 }}
            >
              <T>المنتجات المتاحة فقط</T>
              <Switch
                value={available}
                onValueChange={setAvailable}
                trackColor={{ true: C.green }}
              />
            </Row>
            <Row
              style={{ justifyContent: "space-between", paddingVertical: 10 }}
            >
              <T>اختيارات مميزة فقط</T>
              <Switch
                value={featuredOnly}
                onValueChange={setFeaturedOnly}
                trackColor={{ true: C.green }}
              />
            </Row>
            <Row
              style={{ justifyContent: "space-between", paddingVertical: 10 }}
            >
              <T>المفضلة فقط</T>
              <Switch
                accessibilityLabel="المفضلة فقط"
                value={favoritesOnly}
                onValueChange={setFavoritesOnly}
                trackColor={{ true: C.green }}
              />
            </Row>
            <Button
              label={`عرض ${filtered.length} منتجات`}
              onPress={() => setFilters(false)}
            />
          </View>
        </View>
      </Modal>
    </Shell>
  );
}
export function Categories() {
  const { colors: C } = useAppearance();

  const router = useRouter();
  return (
    <Shell title="الأصناف" back>
      <Reveal>
        <T style={{ fontSize: 12, letterSpacing: 2, color: C.gold }}>
          EXPLORE YOUR NATURE
        </T>
        <T bold style={{ fontSize: 32, lineHeight: 52, marginTop: 8 }}>
          لكل روتين،{"\n"}عالم من العناية.
        </T>
        <T style={{ color: C.muted, marginTop: 10 }}>
          اختاري ما يناسب زبوناتك، واكتشفي المنتجات داخل كل مجموعة.
        </T>
      </Reveal>
      <View style={{ gap: 16, marginTop: 25 }}>
        {categoryData.map((c, i) => (
          <Reveal key={c.id} index={i}>
            <Tactile
              label={`استكشاف ${c.id}`}
              onPress={() => {
                tap();
                router.push({
                  pathname: "/catalog",
                  params: { category: c.id },
                });
              }}
            >
              <View
                style={{
                  height: 210,
                  backgroundColor: c.tone,
                  borderRadius: 30,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    position: "absolute",
                    left: -8,
                    top: -10,
                    width: 220,
                    transform: [{ rotate: "-14deg" }],
                  }}
                >
                  <Image
                    source={covers[c.product.id]}
                    style={{ width: 230, height: 230, borderRadius: 130 }}
                  />
                </View>
                <View
                  style={{
                    padding: 24,
                    alignItems: "flex-end",
                    width: "65%",
                    alignSelf: "flex-end",
                    height: "100%",
                  }}
                >
                  <Icon name={c.icon} size={25} />
                  <T
                    bold
                    style={{
                      fontSize: 24,
                      color: "#203a31",
                      lineHeight: 40,
                      marginTop: 12,
                    }}
                  >
                    {c.id}
                  </T>
                  <T style={{ fontSize: 12, color: "#5c6c60" }}>{c.caption}</T>
                  <View style={{ marginTop: "auto" }}>
                    <Tag
                      label={`${products.filter((p) => p.category === c.id).length} منتجات · استكشفي المجموعة`}
                    />
                  </View>
                </View>
              </View>
            </Tactile>
          </Reveal>
        ))}
      </View>
    </Shell>
  );
}
export function ProductScreen() {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  const { id } = useLocalSearchParams<{ id: string }>(),
    store = useStore(),
    router = useRouter(),
    p = products.find((p) => p.id === id);
  const existing = store.cart.find((l) => l.productId === id),
    [profit, setProfit] = useState(
      String(existing?.profit ?? p?.suggestedProfit ?? 0),
    ),
    [quantity, setQuantity] = useState(existing?.quantity ?? 1),
    [error, setError] = useState(""),
    [added, setAdded] = useState(false),
    [info, setInfo] = useState("about");
  const reduce = useReducedMotion(),
    pulse = useState(() => new Animated.Value(1))[0];
  if (!p)
    return (
      <Shell back title="المنتج">
        <Empty
          title="هذا المنتج غير موجود"
          body="عودي إلى الكتالوج لاختيار منتج آخر."
        />
      </Shell>
    );
  let n = 0;
  try {
    n = amount(profit);
  } catch {}
  const max = (p.base * p.maxPercent) / 100;
  const valid = /^[0-9٠-٩۰-۹]+$/.test(profit.trim()) && n <= max;
  const add = () => {
    try {
      const line = snapshot(p, quantity, amount(profit));
      store.putLine(line);
      tap();
      setAdded(true);
      setError("");
      if (!reduce)
        Animated.sequence([
          Animated.spring(pulse, {
            toValue: 1.035,
            useNativeDriver: Platform.OS !== "web",
          }),
          Animated.spring(pulse, {
            toValue: 1,
            useNativeDriver: Platform.OS !== "web",
          }),
        ]).start();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Shell
      title="تفاصيل المنتج"
      back
      tabsVisible={false}
      footer={
        <Animated.View style={{ transform: [{ scale: pulse }] }}>
          {added ? (
            <Row style={{ gap: 9 }}>
              <View style={{ flex: 1 }}>
                <Button
                  label="متابعة التسوق"
                  secondary
                  onPress={() => router.replace("/catalog")}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label="عرض السلة"
                  icon="check"
                  onPress={() => router.push("/cart")}
                />
              </View>
            </Row>
          ) : (
            <Button
              label={
                p.available
                  ? existing
                    ? "تحديث السلة"
                    : "أضيفي إلى السلة"
                  : "غير متاح حاليًا"
              }
              icon="bag"
              disabled={!p.available || !valid}
              onPress={add}
              testID="add-cart"
            />
          )}
        </Animated.View>
      }
    >
      <Reveal>
        <Gallery items={productMedia(p.id)} />
      </Reveal>
      <Reveal index={1}>
        <Row style={{ justifyContent: "space-between", marginTop: 22 }}>
          <Tag label={p.category} />
          <Tag
            label={p.available ? "متاح للطلب" : "غير متاح"}
            color={p.available ? C.green : C.muted}
          />
        </Row>
        <T bold style={{ fontSize: 28, lineHeight: 48, marginTop: 8 }}>
          {p.name}
        </T>
        <T style={{ color: C.muted, fontSize: 13 }}>{p.subtitle}</T>
        <T style={{ fontSize: 11, color: C.muted }}>
          صور وفيديو ووسائط 360° توضيحية للمعاينة
        </T>
      </Reveal>
      <Reveal index={2}>
        <Card style={{ marginTop: 22 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <T style={{ color: C.muted }}>سعرك قبل الربح</T>
            <T bold style={{ fontSize: 20 }}>
              {money(p.base)}
            </T>
          </Row>
          <View
            style={{ height: 1, backgroundColor: C.line, marginVertical: 6 }}
          />
          <Field
            label="أضيفي ربحك لكل قطعة · ل.س"
            accessibilityLabel="مبلغ ربحك لكل قطعة"
            value={profit}
            keyboardType="numeric"
            onChangeText={(v) => {
              setProfit(v);
              setAdded(false);
            }}
            error={!valid ? "أدخلي مبلغًا من صفر إلى " + money(max) : undefined}
          />
          <Row style={{ justifyContent: "space-between", marginTop: -8 }}>
            <T style={{ fontSize: 11, color: C.muted }}>
              أعلى مبلغ مسموح: {money(max)}
            </T>
            <Tag label="مبلغ نقدي" />
          </Row>
          <Row style={{ justifyContent: "space-between", marginTop: 10 }}>
            <T bold>الكمية</T>
            <Row>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="زيادة الكمية"
                disabled={quantity >= 99}
                onPress={() => {
                  setQuantity(quantity + 1);
                  setAdded(false);
                }}
                style={s.counter}
              >
                <Icon name="plus" size={18} />
              </Pressable>
              <T bold style={{ width: 32, textAlign: "center" }}>
                {quantity}
              </T>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="تقليل الكمية"
                disabled={quantity <= 1}
                onPress={() => {
                  setQuantity(quantity - 1);
                  setAdded(false);
                }}
                style={s.counter}
              >
                <Icon name="minus" size={18} />
              </Pressable>
            </Row>
          </Row>
        </Card>
      </Reveal>
      <Card
        style={{
          backgroundColor: C.mint,
          marginTop: 14,
          borderColor: "#d2e4d6",
        }}
      >
        <Row style={{ justifyContent: "space-between" }}>
          <T>سعر القطعة للزبون</T>
          <T bold style={{ fontSize: 19, color: C.green }}>
            {valid ? money(p.base + n) : "—"}
          </T>
        </Row>
        <Row style={{ justifyContent: "space-between" }}>
          <T style={{ fontSize: 13 }}>ربحك المتوقع من {quantity} قطع</T>
          <T bold style={{ color: C.green }}>
            {valid ? money(n * quantity) : "—"}
          </T>
        </Row>
      </Card>
      {error && <T style={{ color: C.red, padding: 12 }}>{error}</T>}
      {added && (
        <Reveal>
          <Row style={{ padding: 14, justifyContent: "center" }}>
            <Icon name="check" />
            <T bold style={{ color: C.green }}>
              أُضيف المنتج إلى سلتك
            </T>
          </Row>
        </Reveal>
      )}
      <Row style={{ marginTop: 25, borderBottomWidth: 1, borderColor: C.line }}>
        {[
          { id: "about", label: "عن المنتج" },
          { id: "media", label: "الصور والوسائط" },
        ].map((x) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: info === x.id }}
            aria-selected={info === x.id}
            key={x.id}
            onPress={() => setInfo(x.id)}
            style={{
              flex: 1,
              padding: 10,
              borderBottomWidth: info === x.id ? 2 : 0,
              borderColor: C.green,
            }}
          >
            <T
              bold
              style={{
                textAlign: "center",
                color: info === x.id ? C.green : C.muted,
              }}
            >
              {x.label}
            </T>
          </Pressable>
        ))}
      </Row>
      <T style={{ color: C.muted, marginTop: 14, fontSize: 13 }}>
        {info === "about"
          ? "هذا منتج توضيحي لاختبار تجربة العرض واختيار الكمية والربح. وصف المنتج ومكوناته وطريقة استخدامه تؤخذ لاحقًا من بيانات الكتالوج المعتمدة."
          : "يدعم المعرض عدة صور وفيديو، وتدوير المنتج بمجموعة صور متتابعة، وصورة بانوراما كروية 360°. اضغطي على الصورة لتكبيرها، واختاري نوع الوسائط من المصغرات."}
      </T>
    </Shell>
  );
}
export function Cart() {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  const store = useStore(),
    router = useRouter(),
    total = totals(store.cart);
  return (
    <Shell
      title="سلة منتجاتك"
      back
      tabsVisible={false}
      footer={
        store.cart.length ? (
          <Button
            label="متابعة إلى بيانات الزبون"
            onPress={() => router.push("/checkout")}
            testID="checkout-start"
          />
        ) : undefined
      }
    >
      {!store.cart.length ? (
        <Empty
          title="سلتك تنتظر اختياراتك"
          body="استكشفي المنتجات وأضيفي ما يناسب زبوناتك."
          action="اكتشفي المنتجات"
          onPress={() => router.replace("/catalog")}
        />
      ) : (
        <>
          <T style={{ color: C.muted, marginBottom: 18 }}>
            راجعي الكميات وربحك قبل متابعة الطلب.
          </T>
          <View style={{ gap: 12 }}>
            {store.cart.map((line) => (
              <Card key={line.productId}>
                <Row>
                  <Image
                    source={covers[line.productId]}
                    style={{ width: 78, height: 86, borderRadius: 15 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`تعديل ${line.name}`}
                      onPress={() =>
                        router.push({
                          pathname: "/product/[id]",
                          params: { id: line.productId },
                        })
                      }
                    >
                      <T bold>{line.name}</T>
                      <T style={{ fontSize: 13 }}>
                        {money(line.base + line.profit)} / قطعة
                      </T>
                      <T style={{ fontSize: 11, color: C.green }}>
                        ربح القطعة {money(line.profit)}
                      </T>
                    </Pressable>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`حذف ${line.name}`}
                    onPress={() => store.remove(line.productId)}
                  >
                    <Icon name="close" color={C.muted} size={18} />
                  </Pressable>
                </Row>
                <Row style={{ justifyContent: "space-between" }}>
                  <Row>
                    <Pressable
                      accessibilityLabel={`زيادة ${line.name}`}
                      accessibilityRole="button"
                      disabled={line.quantity >= 99}
                      onPress={() =>
                        store.quantity(line.productId, line.quantity + 1)
                      }
                      style={s.counter}
                    >
                      <Icon name="plus" size={17} />
                    </Pressable>
                    <T bold>{line.quantity}</T>
                    <Pressable
                      accessibilityLabel={`تقليل ${line.name}`}
                      accessibilityRole="button"
                      disabled={line.quantity <= 1}
                      onPress={() =>
                        store.quantity(line.productId, line.quantity - 1)
                      }
                      style={s.counter}
                    >
                      <Icon name="minus" size={17} />
                    </Pressable>
                  </Row>
                  <T bold>{money((line.base + line.profit) * line.quantity)}</T>
                </Row>
              </Card>
            ))}
          </View>
          <Section title="كل شيء واضح" />
          <Card>
            <Summary label="إجمالي المنتجات" value={money(total.products)} />
            <Summary label="أجرة التوصيل" value="تُحدد حسب المنطقة" />
            <Summary label="ربحك المتوقع" value={money(total.profit)} green />
          </Card>
        </>
      )}
    </Shell>
  );
}
function Summary({
  label,
  value,
  green = false,
}: {
  label: string;
  value: string;
  green?: boolean;
}) {
  const { colors: C } = useAppearance();

  return (
    <Row style={{ justifyContent: "space-between", paddingVertical: 4 }}>
      <T style={{ fontSize: 14, color: green ? C.green : C.muted }}>{label}</T>
      <T bold style={{ fontSize: 14, color: green ? C.green : C.text }}>
        {value}
      </T>
    </Row>
  );
}
const blank: Customer = {
  name: "",
  phone: "",
  provinceId: "",
  regionId: "",
  address: "",
  note: "",
};
export function Checkout() {
  const { colors: C } = useAppearance();

  const store = useStore(),
    router = useRouter(),
    [customer, setCustomer] = useState<Customer>(blank),
    [stage, setStage] = useState<"details" | "review">("details"),
    [error, setError] = useState(""),
    [sending, setSending] = useState(false),
    locked = useRef(false),
    request = useState(
      () => `demo-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    )[0];
  const region = regions.find((r) => r.id === customer.regionId),
    total = totals(store.cart, region?.fee || 0);
  const change = (key: keyof Customer, v: string) =>
    setCustomer((c) => ({
      ...c,
      [key]: v,
      ...(key === "provinceId" ? { regionId: "" } : {}),
    }));
  const review = () => {
    try {
      validateCustomer(customer, regions);
      setStage("review");
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const submit = async () => {
    if (locked.current) return;
    locked.current = true;
    setSending(true);
    try {
      const order = await store.submit(customer, request);
      router.replace({
        pathname: "/order",
        params: { id: order.id, success: "1" },
      });
    } catch (e) {
      setError((e as Error).message || "تعذر حفظ الطلب التجريبي");
      locked.current = false;
    } finally {
      setSending(false);
    }
  };
  return (
    <Shell
      back
      title={stage === "details" ? "بيانات الزبون" : "مراجعة الطلب"}
      tabsVisible={false}
      footer={
        store.cart.length ? (
          <Button
            label={
              sending
                ? "جارٍ حفظ التجربة…"
                : stage === "details"
                  ? "راجعي الطلب"
                  : "تأكيد طلب تجريبي"
            }
            disabled={sending}
            onPress={
              stage === "details"
                ? review
                : () => {
                    void submit();
                  }
            }
            testID="checkout-confirm"
          />
        ) : undefined
      }
    >
      {!store.cart.length ? (
        <Empty title="السلة فارغة" body="أضيفي منتجات قبل إنشاء الطلب." />
      ) : (
        <>
          <Row style={{ marginBottom: 22 }}>
            <Tag label="1 · بيانات الزبون" />
            <Tag
              label="2 · المراجعة"
              color={stage === "review" ? C.green : C.muted}
            />
          </Row>
          <T style={{ fontSize: 12, color: C.muted, marginBottom: 18 }}>
            استخدمي بيانات وهمية أثناء تجربة هذه النسخة.
          </T>
          {stage === "details" ? (
            <>
              <Field
                label="اسم الزبون"
                value={customer.name}
                onChangeText={(v) => change("name", v)}
                maxLength={100}
              />
              <Field
                label="رقم الموبايل"
                placeholder="09xxxxxxxx"
                keyboardType="phone-pad"
                value={customer.phone}
                onChangeText={(v) => change("phone", v)}
                maxLength={10}
              />
              <T bold style={{ marginBottom: 10 }}>
                المحافظة
              </T>
              <Row style={{ marginBottom: 18 }}>
                {provinces.map((p) => (
                  <Button
                    key={p.id}
                    label={p.name}
                    secondary={customer.provinceId !== p.id}
                    onPress={() => change("provinceId", p.id)}
                  />
                ))}
              </Row>
              {customer.provinceId && (
                <>
                  <T bold style={{ marginBottom: 10 }}>
                    المنطقة
                  </T>
                  <View
                    style={{
                      flexDirection: "row-reverse",
                      flexWrap: "wrap",
                      gap: 8,
                      marginBottom: 18,
                    }}
                  >
                    {regions
                      .filter((r) => r.provinceId === customer.provinceId)
                      .map((r) => (
                        <Button
                          key={r.id}
                          label={r.name}
                          secondary={customer.regionId !== r.id}
                          onPress={() => change("regionId", r.id)}
                        />
                      ))}
                  </View>
                </>
              )}
              <Field
                label="العنوان بالتفصيل"
                multiline
                value={customer.address}
                onChangeText={(v) => change("address", v)}
                maxLength={500}
              />
              <Field
                label="ملاحظة للتوصيل · اختياري"
                multiline
                value={customer.note}
                onChangeText={(v) => change("note", v)}
                maxLength={500}
              />
              {region && (
                <Card>
                  <Summary
                    label="أجرة التوصيل التجريبية"
                    value={money(region.fee)}
                  />
                  <T style={{ fontSize: 12, color: C.muted }}>
                    {region.driver
                      ? "سيُسند الطلب تلقائيًا لكابتن المنطقة في التجربة."
                      : "ستظهر حالة «بانتظار الإسناد» لأن المنطقة غير مرتبطة بكابتن في التجربة."}
                  </T>
                </Card>
              )}
            </>
          ) : (
            <>
              <Card>
                <T bold>{customer.name}</T>
                <T>{customer.phone}</T>
                <T>
                  {provinces.find((p) => p.id === customer.provinceId)?.name} ·{" "}
                  {region?.name}
                </T>
                <T>{customer.address}</T>
                <Button
                  label="تعديل بيانات الزبون"
                  secondary
                  onPress={() => setStage("details")}
                />
              </Card>
              <Section title="تفاصيل المبلغ" />
              <Card>
                {store.cart.map((l) => (
                  <Summary
                    key={l.productId}
                    label={`${l.name} × ${l.quantity}`}
                    value={money((l.base + l.profit) * l.quantity)}
                  />
                ))}
                <View style={{ height: 1, backgroundColor: C.line }} />
                <Summary
                  label="أجرة التوصيل"
                  value={money(total.total - total.products)}
                />
                <Summary label="المطلوب من الزبون" value={money(total.total)} />
                <Summary
                  label="ربحك المتوقع"
                  value={money(total.profit)}
                  green
                />
              </Card>
              <T style={{ fontSize: 12, color: C.muted, marginTop: 16 }}>
                يُحفظ هذا الطلب على جهازك للتجربة فقط، ولا يصل إلى مستودع أو
                كابتن فعلي.
              </T>
            </>
          )}
          {error && (
            <T
              accessibilityRole="alert"
              style={{ color: C.red, paddingVertical: 12 }}
            >
              {error}
            </T>
          )}
        </>
      )}
    </Shell>
  );
}
function OrderCard({ order }: { order: Order }) {
  const { colors: C } = useAppearance();

  const router = useRouter();
  return (
    <Tactile
      label={`تفاصيل الطلب ${order.id}`}
      onPress={() =>
        router.push({ pathname: "/order", params: { id: order.id } })
      }
    >
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <Tag label={statusText[order.status]} />
          <T style={{ fontSize: 11, color: C.muted }}>{order.id}</T>
        </Row>
        <T bold>{order.customer.name}</T>
        <Summary
          label={
            regions.find((r) => r.id === order.customer.regionId)?.name || "—"
          }
          value={money(totals(order.lines, order.fee).total)}
        />
        <T style={{ fontSize: 11, color: C.muted }}>
          طلب تجريبي · {new Date(order.createdAt).toLocaleDateString("ar-SY")}
        </T>
      </Card>
    </Tactile>
  );
}
export function Orders() {
  const { colors: C } = useAppearance();

  const store = useStore(),
    [filter, setFilter] = useState("all");
  const filtered = store.orders.filter(
    (o) => filter === "all" || o.status === filter,
  );
  return (
    <Shell title="طلباتي">
      <T bold style={{ fontSize: 28, lineHeight: 48 }}>
        كل طلب، خطوة نمو.
      </T>
      <Row style={{ marginTop: 15, marginBottom: 20 }}>
        {[
          { id: "all", label: "الكل" },
          { id: "delivering", label: "قيد التوصيل" },
          { id: "awaiting_assignment", label: "بانتظار الإسناد" },
        ].map((f) => (
          <Pressable
            key={f.id}
            onPress={() => setFilter(f.id)}
            accessibilityRole="button"
          >
            <Tag label={f.label} color={filter === f.id ? C.green : C.muted} />
          </Pressable>
        ))}
      </Row>
      <View style={{ gap: 12 }}>
        {filtered.map((o) => (
          <OrderCard key={o.id} order={o} />
        ))}
      </View>
      {!filtered.length && (
        <Empty
          title="لا توجد طلبات هنا"
          body="ستظهر الطلبات المطابقة للحالة عند توفرها."
        />
      )}
    </Shell>
  );
}
export function OrderScreen() {
  const { colors: C } = useAppearance();

  const { id, success } = useLocalSearchParams<{
      id: string;
      success?: string;
    }>(),
    store = useStore(),
    order = store.orders.find((o) => o.id === id);
  return (
    <Shell back title="تفاصيل الطلب">
      {!order ? (
        <Empty title="الطلب غير موجود" body="افتحي طلبًا من قائمتك." />
      ) : (
        <>
          {success && (
            <Reveal>
              <Card style={{ backgroundColor: C.mint, marginBottom: 18 }}>
                <Row>
                  <Icon name="check" />
                  <T bold>تم حفظ طلبك التجريبي</T>
                </Row>
                <T style={{ fontSize: 13 }}>يمكنك مراجعته الآن في طلباتي.</T>
              </Card>
            </Reveal>
          )}
          <OrderCard order={order} />
          <Section title="بيانات التوصيل" />
          <Card>
            <T bold>{order.customer.name}</T>
            <T>{order.customer.address}</T>
            <T>{order.customer.phone}</T>
            {!!order.customer.note && <T>{order.customer.note}</T>}
            <Summary
              label="الكابتن"
              value={order.driver || "بانتظار الإسناد"}
            />
          </Card>
          <Section title="المنتجات والمبالغ" />
          <Card>
            {order.lines.map((l) => (
              <Summary
                key={l.productId}
                label={`${l.name} × ${l.quantity}`}
                value={money((l.base + l.profit) * l.quantity)}
              />
            ))}
            <Summary label="أجرة التوصيل المحفوظة" value={money(order.fee)} />
            <Summary
              label="إجمالي الطلب"
              value={money(totals(order.lines, order.fee).total)}
            />
            <Summary
              label="الربح المتوقع"
              value={money(totals(order.lines).profit)}
              green
            />
          </Card>
          <T style={{ fontSize: 12, color: C.muted, marginTop: 16 }}>
            الربح المتوقع مستقل عن الرصيد المستحق والمتاح. الاستحقاق والصرف لم
            يُفعّلا في هذه النسخة.
          </T>
        </>
      )}
    </Shell>
  );
}
export function Earnings() {
  const { colors: C } = useAppearance();

  const store = useStore();
  const expected = store.orders.reduce((n, o) => n + totals(o.lines).profit, 0);
  return (
    <Shell title="أرباحي">
      <T bold style={{ fontSize: 28, lineHeight: 48 }}>
        أرقام واضحة، رؤية أوسع.
      </T>
      <LinearGradient
        colors={["#123f31", "#2e7050"]}
        style={{ padding: 25, borderRadius: 28, marginTop: 18 }}
      >
        <T style={{ color: "#d0dfd2" }}>الربح المتوقع · بيانات التجربة</T>
        <T bold style={{ color: "white", fontSize: 32, lineHeight: 60 }}>
          {money(expected)}
        </T>
        <T style={{ color: "#d0dfd2", fontSize: 12 }}>
          من {store.orders.length} طلبات تجريبية
        </T>
      </LinearGradient>
      <Section title="حالة الرصيد" />
      <Card>
        <Summary label="الربح المستحق" value="لم يُربط بعد" />
        <Summary label="المتاح للصرف" value="لم يُفعّل بعد" />
        <T style={{ color: C.muted, fontSize: 12 }}>
          لا تُعامل الأرباح المتوقعة كرصيد متاح. ستُربط قواعد الاستحقاق والحركات
          بالخادم بعد اعتمادها.
        </T>
      </Card>
      <Section title="تفصيل الربح حسب الطلب" />
      <Card>
        {store.orders.map((o) => (
          <Summary
            key={o.id}
            label={o.id}
            value={money(totals(o.lines).profit)}
            green
          />
        ))}
      </Card>
    </Shell>
  );
}
export function Notifications() {
  const { colors: C } = useAppearance();

  const store = useStore();
  React.useEffect(() => {
    if (!store.readNotifications) store.read();
  }, [store]);
  return (
    <Shell title="الإشعارات" back>
      <Card>
        <Row>
          <Icon name="bell" />
          <T bold>أهلًا بكِ في التجربة الجديدة</T>
        </Row>
        <T style={{ color: C.muted }}>
          استكشفي الأصناف، جرّبي معرض المنتج، وحدّدي ربحك ثم أنشئي طلبًا تجريبيًا.
        </T>
        <Tag label="إشعار توضيحي محلي" />
      </Card>
    </Shell>
  );
}
export function Join() {
  const { colors: C } = useAppearance();

  const router = useRouter();
  return (
    <Shell title="الانضمام للفريق" back tabsVisible={false}>
      <T bold style={{ fontSize: 28, lineHeight: 48 }}>
        بدايتك مع الفريق.
      </T>
      <Card style={{ marginTop: 20 }}>
        <T>1. تنشئين حسابك وتدخلين كود الفريق الذي تمنحك إياه المشرفة.</T>
        <T>2. ينتظر طلبك موافقة المشرفة.</T>
        <T>3. بعد التفعيل تبدأين التصفّح وإنشاء الطلبات.</T>
      </Card>
      <T style={{ color: C.muted, marginTop: 20, marginBottom: 20 }}>
        التسجيل الفعلي والتحقق من الهاتف لم يُربطا بالخادم في هذه النسخة. يمكنك
        تجربة الواجهات دون إدخال كلمة مرور.
      </T>
      <Button label="العودة" secondary onPress={() => router.back()} />
    </Shell>
  );
}
export function More() {
  const { colors: C } = useAppearance();

  const store = useStore(),
    router = useRouter();
  return (
    <Shell title="المزيد">
      <Card>
        <Row>
          <View
            style={{ backgroundColor: C.mint, padding: 15, borderRadius: 18 }}
          >
            <Icon name="user" size={29} />
          </View>
          <View>
            <T bold style={{ fontSize: 20 }}>
              مسوّقة NatureCare
            </T>
            <T style={{ color: C.muted, fontSize: 12 }}>
              حساب المعاينة · بيانات تجريبية
            </T>
          </View>
        </Row>
      </Card>
      <View style={{ gap: 12, marginTop: 20 }}>
        {[
          { label: "الأهداف", icon: "target", path: "/goals" },
          { label: "النقاط", icon: "star", path: "/points" },
          { label: "الاستثمار", icon: "invest", path: "/investments" },
          { label: "المظهر والتفضيلات", icon: "palette", path: "/appearance" },
        ].map((item) => (
          <Button
            key={item.path}
            label={item.label}
            icon={item.icon}
            secondary
            onPress={() => router.push(item.path as "/")}
          />
        ))}

        <Button
          label="استكشاف الأصناف"
          secondary
          icon="grid"
          onPress={() => router.push("/categories")}
        />
        <Button
          label="آلية الانضمام للفريق"
          secondary
          icon="user"
          onPress={() => router.push("/join")}
        />
        <Button
          label="مركز الإشعارات"
          secondary
          icon="bell"
          onPress={() => router.push("/notifications")}
        />
      </View>
      <Card style={{ marginTop: 25 }}>
        <Row>
          <Icon name="shield" />
          <T bold>تجربة مستقلة على جهازك</T>
        </Row>
        <T style={{ fontSize: 13, color: C.muted }}>
          هذه النسخة لا تتصل ببيانات الشركة، ولا تسجل طلبات أو حركات مالية
          فعلية.
        </T>
        <T style={{ fontSize: 12, color: C.muted }}>
          الإصدار 0.2.0 · React Native + Expo
        </T>
      </Card>
      <View style={{ marginTop: 25 }}>
        <Button
          label="الخروج من التجربة"
          secondary
          icon="logout"
          onPress={() => {
            store.leave();
            router.replace("/");
          }}
        />
      </View>
    </Shell>
  );
}
const stylesFor = (C: Palette, preferences: Preferences) =>
  StyleSheet.create({
    hero: { minHeight: 248, borderRadius: 28, padding: 22, overflow: "hidden" },
    heroRing: {
      position: "absolute",
      width: 230,
      height: 230,
      borderRadius: 120,
      borderWidth: 1,
      borderColor: "#a0bd8733",
      left: -45,
      top: 15,
    },
    search: {
      backgroundColor: C.white,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: 18,
      paddingHorizontal: 14,
      marginTop: 15,
      gap: 10,
    },
    product: {
      backgroundColor: C.white,
      borderRadius: shapeRadius(preferences),
      overflow: "hidden",
      borderWidth: 1,
      borderColor: "#e8ede6",
    },
    cartDock: {
      backgroundColor: C.primary,
      borderRadius: shapeRadius(preferences),
      padding: 13,
      flexDirection: "row-reverse",
      alignItems: "center",
      justifyContent: "space-between",
    },
    cartNumber: {
      width: 40,
      height: 40,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#ffffff20",
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: "#0a211c88",
      justifyContent: "flex-end",
      alignItems: "center",
    },
    sheet: {
      width: "100%",
      maxWidth: 520,
      backgroundColor: C.bg,
      borderTopLeftRadius: 32,
      borderTopRightRadius: 32,
      padding: 24,
      paddingBottom: 35,
    },
    handle: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: "#b8c7bb",
      alignSelf: "center",
    },
    option: {
      flexDirection: "row-reverse",
      alignItems: "center",
      justifyContent: "space-between",
      borderRadius: 15,
      borderWidth: 1,
      borderColor: C.line,
      padding: 13,
      backgroundColor: C.white,
    },
    counter: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: C.mint,
      alignItems: "center",
      justifyContent: "center",
    },
  });
