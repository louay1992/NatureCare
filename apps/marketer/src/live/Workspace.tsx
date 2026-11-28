import React, { useEffect, useRef, useState } from "react";
import {
  AppState,
  BackHandler,
  View,
  ScrollView,
  FlatList,
  RefreshControl,
  Pressable,
  Text,
} from "react-native";
import { randomUUID } from "expo-crypto";
import { Products } from "./Catalog";
import { Action, Card, Input, Label, s, green } from "./ui";
import {
  checkoutCustomer,
  money,
  statuses,
  type Catalog,
  orderProfit,
  type Customer,
  type Item,
  type Order,
  type Place,
  type Product,
  type Profile,
  type Quote,
  type Submission,
} from "./model";
import { service, ServerError } from "./api";
import { vault } from "./vault";
const blank = (): Customer => ({ name: "", phone: "", address: "", note: "" });
function Choices({
  title,
  values,
  current,
  onChange,
}: {
  title: string;
  values: Place[];
  current: string;
  onChange: (id: string) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Label>{title}</Label>
      <View style={s.row}>
        {values.map((p) => (
          <Action
            key={p.id}
            title={p.name}
            sub={current !== p.id}
            onPress={() => onChange(p.id)}
          />
        ))}
      </View>
      {!values.length && <Label dim>لا تتوفر خيارات حالياً.</Label>}
    </View>
  );
}
export function Workspace({
  owner,
  profile,
  catalog,
  orders,
  reload,
  logout,
}: {
  owner: string;
  profile: Profile;
  catalog: Catalog;
  orders: Order[];
  reload: () => Promise<void>;
  logout: () => void;
}) {
  const [page, tab] = useState("المنتجات"),
    [product, select] = useState<Product | null>(null),
    [detail, open] = useState<string | null>(null);
  const [cart, setCart] = useState<Item[]>([]),
    [customer, setCustomer] = useState<Customer>(blank),
    [province, setProvince] = useState(""),
    [area, setArea] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null),
    [pending, setPending] = useState<Submission | null>(null),
    [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false),
    [message, msg] = useState(""),
    [done, success] = useState("");
  const locked = useRef(false),
    mounted = useRef(true),
    key = "send." + owner,
    draftKey = "draft." + owner;
  const saves = useRef(Promise.resolve());
  type Draft = {
    cart: Item[];
    customer: Customer;
    province: string;
    area: string;
  };
  useEffect(() => {
    if (!ready || pending) return;
    saves.current = saves.current
      .catch(() => {})
      .then(() => vault.set(draftKey, { cart, customer, province, area }))
      .catch(() => {
        if (mounted.current) msg("تعذر حفظ مسودة الطلب على الجهاز.");
      });
  }, [ready, pending, cart, customer, province, area, draftKey]);
  useEffect(() => {
    mounted.current = true;
    Promise.all([vault.get<Submission>(key), vault.get<Draft>(draftKey)])
      .then(([p, d]) => {
        if (!mounted.current) return;
        if (d) {
          setCart(d.cart);
          setCustomer(d.customer);
          setProvince(d.province);
          setArea(d.area);
        }
        if (p) {
          setPending(p);
          tab("السلة");
        }
        setReady(true);
      })
      .catch((e) => msg(e.message));
    return () => {
      mounted.current = false;
    };
  }, [key, draftKey]);
  function navigate(name: string) {
    tab(name);
    select(null);
    open(null);
    msg("");
  }
  useEffect(() => {
    const h = BackHandler.addEventListener("hardwareBackPress", () => {
      if (product) {
        select(null);
        return true;
      }
      if (detail) {
        open(null);
        return true;
      }
      if (page !== "المنتجات") {
        navigate("المنتجات");
        return true;
      }
      return false;
    });
    return () => h.remove();
  }, [page, product, detail]);
  useEffect(() => {
    if (page !== "طلباتي") return;
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void reload().catch(() => {});
    }, 20000);
    return () => clearInterval(timer);
  }, [page, reload]);
  async function run(task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    msg("");
    try {
      await task();
    } catch (e) {
      if (mounted.current) msg((e as Error).message || "تعذر إكمال العملية");
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function changeCart(next: Item[]) {
    setCart(next);
    setQuote(null);
  }
  async function review() {
    checkoutCustomer(customer);
    if (!area || !province || !cart.length)
      throw Error("اختاري المحافظة والمنطقة وأضيفي منتجاً.");
    setQuote(await service.quote(province, area, cart));
  }
  async function send() {
    let packet = pending;
    if (!packet) {
      if (!quote) throw Error("راجعي تفاصيل الطلب أولاً.");
      packet = {
        p_request: randomUUID(),
        p_revision: quote.revision,
        p_province: province,
        p_area: area,
        p_customer: checkoutCustomer(customer),
        p_items: cart,
      };
      await vault.set(key, packet);
      setPending(packet);
    }
    let id: string;
    try {
      id = await service.submit(packet);
    } catch (e) {
      if (e instanceof ServerError && e.definitive) {
        await vault.remove(key);
        setCart(packet.p_items);
        setCustomer(packet.p_customer);
        setArea(packet.p_area);
        setProvince(packet.p_province);
        setQuote(null);
        setPending(null);
      }
      throw e;
    }
    if (!id) throw Error("تعذر تأكيد الاستلام. أعيدي التحقق من نفس الإرسال.");
    await saves.current;
    await vault.remove(draftKey);
    await vault.remove(key);
    setPending(null);
    changeCart([]);
    setCustomer(blank());
    success("استلم النظام طلبك.");
    navigate("طلباتي");
    await reload();
    open(id);
  }
  const currentOrder = orders.find((o) => o.id === detail);
  const items = cart.map((i) => ({
    i,
    p: catalog.products.find((p) => p.id === i.product_id),
  }));
  const refresh = (
    <RefreshControl
      refreshing={busy}
      onRefresh={() => void run(reload)}
      tintColor={green}
    />
  );
  return (
    <View style={{ flex: 1, backgroundColor: "#f4f7f1" }}>
      <View
        style={{
          paddingHorizontal: 18,
          paddingTop: 8,
          paddingBottom: 8,
          backgroundColor: "#f4f7f1",
        }}
      >
        <View style={s.row}>
          <Text
            style={{ color: green, fontFamily: "ArabicBold", fontSize: 21 }}
          >
            NatureCare
          </Text>
          <Label dim> / {profile.team || "المسوّقات"}</Label>
        </View>
        <Label big>
          {product ? product.name : currentOrder ? "تفاصيل الطلب" : page}
        </Label>
      </View>
      {!!message && (
        <View
          accessibilityLiveRegion="polite"
          style={{ padding: 10, backgroundColor: "#ffeacf" }}
        >
          <Label>{message}</Label>
        </View>
      )}
      {page === "المنتجات" ? (
        <Products
          catalog={catalog}
          cart={cart}
          selected={product}
          select={select}
          save={(line) => {
            if (pending || !ready)
              throw Error("أكملي التحقق من الطلب السابق أولاً.");
            changeCart([
              ...cart.filter((i) => i.product_id !== line.product_id),
              line,
            ]);
            select(null);
            navigate("السلة");
          }}
        />
      ) : page === "طلباتي" && !currentOrder ? (
        <FlatList
          data={orders}
          keyExtractor={(o) => o.id}
          refreshControl={refresh}
          contentContainerStyle={s.section}
          ListHeaderComponent={done ? <Label>{done}</Label> : undefined}
          ListEmptyComponent={
            <Card>
              <Label>ما عندك طلبات مسجّلة بعد.</Label>
            </Card>
          }
          renderItem={({ item: o }) => (
            <Card>
              <Label big>
                طلب {o.order_no} · {o.customer_name}
              </Label>
              <Label>
                {statuses[o.status] || o.status} · {money(o.total)}
              </Label>
              <Action sub title="تفاصيل الطلب" onPress={() => open(o.id)} />
            </Card>
          )}
        />
      ) : (
        <ScrollView
          pointerEvents={busy ? "none" : "auto"}
          refreshControl={refresh}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.section}
        >
          {page === "طلباتي" && currentOrder ? (
            <Card>
              <Action sub title="كل الطلبات" onPress={() => open(null)} />
              <Label big>طلب {currentOrder.order_no}</Label>
              <Label>
                {statuses[currentOrder.status] || currentOrder.status}
              </Label>
              {!!currentOrder.assignment_reason &&
                currentOrder.status === "new" && (
                  <Label dim>{currentOrder.assignment_reason}</Label>
                )}
              <Label>
                {currentOrder.customer_name} · {currentOrder.customer_phone}
              </Label>
              <Label>{currentOrder.customer_address}</Label>
              <Label dim>
                {new Date(currentOrder.created_at).toLocaleString("ar-SY")}
              </Label>
              {currentOrder.items.map((i, n) => (
                <Label key={n}>
                  {i.name} × {i.qty} · {money(i.unit_price)}
                </Label>
              ))}
              <Label>أجرة التوصيل · {money(currentOrder.delivery_fee)}</Label>
              <Label big>الإجمالي · {money(currentOrder.total)}</Label>
              <Label>
                ربحك من الطلب · {money(orderProfit(currentOrder).profit)}
              </Label>
              {(currentOrder.adjustments ?? []).map((a, n) => (
                <Label key={n} dim>
                  خُصم {money(a.amount)} من ربحك في هذا الطلب · السبب: {a.reason}
                </Label>
              ))}
              {!!currentOrder.adjustments?.length && (
                <Label dim>
                  ربحك قبل الخصم · {money(orderProfit(currentOrder).before)}
                </Label>
              )}
              <Action
                sub
                title="تحديث الحالة"
                onPress={() => void run(reload)}
              />
            </Card>
          ) : page === "حسابي" ? (
            <>
              <View style={s.hero}>
                <Label big light>
                  {profile.name}
                </Label>
                <Label light>
                  {profile.team} · {profile.province}
                </Label>
              </View>
              <Card>
                <Label>العضوية مفعّلة</Label>
                <Label dim>
                  أسعار المنتجات وأجرة التوصيل بحسب إعدادات فريقك ومنطقتك.
                </Label>
                <Action
                  sub
                  title="تحديث بيانات الحساب والكتالوج"
                  onPress={() => void run(reload)}
                />
                <Action sub title="تسجيل الخروج" onPress={logout} />
              </Card>
            </>
          ) : pending ? (
            <Card>
              <Label big>تأكيد استلام الطلب</Label>
              <Label>
                {pending.p_customer.name} · {pending.p_customer.phone}
              </Label>
              <Label>
                تحقّقي من نفس الإرسال. يحتفظ النظام برقم واحد لهذا الطلب حتى عند
                انقطاع الإنترنت.
              </Label>
              <Action
                title={busy ? "جارٍ التحقق…" : "تأكيد الإرسال والتحقق"}
                disabled={busy}
                onPress={() => void run(send)}
              />
            </Card>
          ) : !cart.length ? (
            <Card>
              <Label big>سلّتك فارغة</Label>
              <Action
                title="اختيار منتجات"
                onPress={() => navigate("المنتجات")}
              />
            </Card>
          ) : quote ? (
            <Card>
              <Label big>مراجعة الطلب قبل الإرسال</Label>
              <Label>
                {customer.name} · {customer.phone}
              </Label>
              <Label>{customer.address}</Label>
              {quote.items.map((i, n) => (
                <Label key={n}>
                  {i.name} × {i.qty} · {money(i.unit_price)}
                </Label>
              ))}
              <Label>قيمة المنتجات · {money(quote.items_total)}</Label>
              <Label>أجرة التوصيل · {money(quote.delivery_fee)}</Label>
              <Label>
                ربحك المتوقع ·{" "}
                {money(quote.items.reduce((a, i) => a + i.profit * i.qty, 0))}
              </Label>
              <Label big>المطلوب من الزبون · {money(quote.total)}</Label>
              <Action
                title={busy ? "جارٍ الإرسال…" : "تأكيد وإرسال الطلب"}
                disabled={busy || !ready}
                onPress={() => void run(send)}
              />
              <Action
                sub
                title="تعديل"
                disabled={busy}
                onPress={() => setQuote(null)}
              />
            </Card>
          ) : (
            <>
              <Card>
                <Label big>منتجات الطلب</Label>
                {items.map(({ i, p }) => (
                  <View key={i.product_id} style={{ gap: 6 }}>
                    <Label>
                      {p?.name || "منتج خارج الكتالوج"} × {i.qty}{" "}
                      {p
                        ? "· " + money((Number(p.price) + i.profit) * i.qty)
                        : ""}
                    </Label>
                    <View style={s.row}>
                      {p && (
                        <Action
                          sub
                          title="تعديل"
                          onPress={() => {
                            navigate("المنتجات");
                            select(p);
                          }}
                        />
                      )}
                      <Action
                        sub
                        title="إزالة"
                        onPress={() =>
                          changeCart(
                            cart.filter((x) => x.product_id !== i.product_id),
                          )
                        }
                      />
                    </View>
                  </View>
                ))}
                <Action
                  sub
                  title="إضافة منتج آخر"
                  onPress={() => navigate("المنتجات")}
                />
              </Card>
              <Card>
                <Label big>بيانات التوصيل</Label>
                {(["name", "phone", "address", "note"] as const).map((k, n) => (
                  <Input
                    key={k}
                    title={
                      [
                        "اسم الزبون",
                        "رقم الموبايل",
                        "العنوان التفصيلي",
                        "ملاحظة للكابتن (اختياري)",
                      ][n]
                    }
                    value={customer[k]}
                    maxLength={[120, 24, 1000, 1000][n]}
                    multiline={k === "address" || k === "note"}
                    keyboardType={k === "phone" ? "phone-pad" : "default"}
                    onChangeText={(v) => setCustomer((c) => ({ ...c, [k]: v }))}
                  />
                ))}
                <Choices
                  title="المحافظة"
                  values={catalog.provinces}
                  current={province}
                  onChange={(id) => {
                    setProvince(id);
                    setArea("");
                  }}
                />
                {!!province && (
                  <Choices
                    title="المنطقة"
                    values={catalog.areas.filter(
                      (a) => a.province_id === province,
                    )}
                    current={area}
                    onChange={setArea}
                  />
                )}
                <Action
                  title="عرض السعر وأجرة التوصيل"
                  disabled={busy || !ready}
                  onPress={() => void run(review)}
                />
              </Card>
            </>
          )}
        </ScrollView>
      )}
      <View
        style={{
          flexDirection: "row-reverse",
          backgroundColor: "white",
          borderTopWidth: 1,
          borderColor: "#dbe5dc",
          padding: 5,
        }}
      >
        {["المنتجات", "السلة", "طلباتي", "حسابي"].map((n) => (
          <Pressable
            key={n}
            disabled={busy}
            accessibilityRole="tab"
            accessibilityState={{ selected: n === page }}
            onPress={() => navigate(n)}
            style={{
              flex: 1,
              minHeight: 46,
              justifyContent: "center",
              backgroundColor: n === page ? "#e4f0e6" : "white",
              borderRadius: 12,
            }}
          >
            <Text
              style={{
                fontFamily: "ArabicBold",
                color: green,
                textAlign: "center",
              }}
            >
              {n}
              {n === "السلة" && cart.length ? " (" + cart.length + ")" : ""}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
