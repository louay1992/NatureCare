import { useAnimatedValue } from "./animation";
import { router, usePathname } from "expo-router";
import React, {
  useEffect,
  useEffectEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  FlatList,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { BlurTargetView, BlurView } from "expo-blur";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import * as Updates from "expo-updates";
import * as Application from "expo-application";
import {
  Text,
  Button,
  Card,
  Icon,
  Empty,
  Sheet,
  Motion,
  UiContext,
  RtlStrip,
  useMotion,
  s,
  colors,
  type Anchor,
} from "./primitives";
import { Login } from "./Login";
import { OrderCard } from "./OrderCard";
import { OrderDetails, PriceForm, StatusForm, Confirm } from "./forms";
import {
  AccountScreen,
  StockScreen,
  LedgerScreen,
  PreferencesScreen,
} from "./screens";
import { NotificationsPanel } from "./Notifications";
import { useCaptain } from "../services/useCaptain";
import { api } from "../services/api";
import { push } from "../services/push";
import { checkApk, installApk, installerSettings } from "../services/updates";
import { config } from "../services/config";
import { defaults } from "../domain/preferences";
import {
  filterOrders,
  money,
  openStatuses,
  orderActionAllowed,
  statusFilters,
  statuses,
  subscriptionTitle,
} from "../domain/model";
import { pickingRows, pickingCount, markPrepared } from "../domain/picking";
import type { Order, Status } from "../domain/types";
import type { Release } from "../domain/updates";
type Screen =
  | "orders"
  | "account"
  | "more"
  | "stock"
  | "ledger"
  | "settings"
  | "preferences"
  | "diagnostics"
  | "updates";
type Overlay =
  | {
      kind: "details" | "status" | "price";
      order: Order;
      priceMode?: "request" | "direct";
    }
  | { kind: "notifications"; anchor?: Anchor }
  | { kind: "basket" };
interface Confirmation {
  title: string;
  message: string;
  label: string;
  danger?: boolean;
  work: () => Promise<void> | void;
}
function AppContent() {
  const model = useCaptain(),
    data = model.snapshot,
    prefs = model.prefs,
    insets = useSafeAreaInsets(),
    blurTarget = useRef<React.ElementRef<typeof View> | null>(null),
    bell = useRef<React.ElementRef<typeof View> | null>(null),
    list = useRef<FlatList<Order>>(null);
  const motion = useMotion(prefs.motion);
  const path = usePathname();
  const route = path.slice(1);
  const screen: Screen = (
    [
      "orders",
      "account",
      "more",
      "stock",
      "ledger",
      "settings",
      "preferences",
      "diagnostics",
      "updates",
    ] as string[]
  ).includes(route)
    ? (route as Screen)
    : "orders";
  const setScreen = useCallback(
    (to: Screen) => router.replace(to === "orders" ? "/" : `/${to}`),
    [],
  );
  const [filter, setFilter] = useState<Status>("assigned"),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(100),
    [overlay, setOverlay] = useState<Overlay | null>(null),
    [confirmation, setConfirmation] = useState<Confirmation | null>(null),
    [ledger, setLedger] = useState<"orders" | "pay" | "fees">("orders"),
    [toast, setToast] = useState<{ text: string; error: boolean } | null>(null),
    [diagnostic, setDiagnostic] = useState(""),
    [release, setRelease] = useState<Release | null>(null),
    [updateBusy, setUpdateBusy] = useState(false),
    [downloadProgress, setDownloadProgress] = useState(0),
    [checking, setChecking] = useState(false);
  const navPos = useAnimatedValue(0),
    [navWidth, setNavWidth] = useState(0),
    shake = useAnimatedValue(0),
    transition = useAnimatedValue(0);
  const active =
      screen === "orders"
        ? "orders"
        : ["account", "ledger", "stock"].includes(screen)
          ? "account"
          : "more",
    index = active === "orders" ? 2 : active === "account" ? 1 : 0;
  const currency = data?.settings.currency || "",
    business = data?.settings.business_name || "NatureCare",
    unread =
      data?.notifications.filter(
        (n) =>
          !(n.read_by || []).includes((data.captain.email || "").toLowerCase()),
      ).length || 0;
  const rows = useMemo(
      () => (data ? pickingRows(data.orders, model.prepared) : []),
      [data, model.prepared],
    ),
    remaining = pickingCount(rows, prefs.basketCount);
  const show = (text: string, error = false) => setToast({ text, error });
  const [preferencesBack, setPreferencesBack] = useState<Screen>("more");
  const navigate = (to: Screen) => {
    if (to === "preferences" && screen !== "preferences")
      setPreferencesBack(screen);
    if (prefs.haptics && Platform.OS !== "web") void Haptics.selectionAsync();
    setScreen(to);
  };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!motion) navPos.setValue((navWidth / 3) * index);
    else
      Animated.spring(navPos, {
        toValue: (navWidth / 3) * index,
        damping: 24,
        stiffness: 230,
        useNativeDriver: Platform.OS !== "web",
      }).start();
    transition.setValue(motion ? 1 : 0);
    Animated.timing(transition, {
      toValue: 0,
      duration: 260,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [screen, index, navWidth, motion, navPos, transition]);
  useEffect(() => {
    if (!unread || !motion) {
      shake.setValue(0);
      return;
    }
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(shake, {
          toValue: 1,
          duration: 80,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(shake, {
          toValue: -1,
          duration: 100,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(shake, {
          toValue: 0,
          duration: 100,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.delay(3500),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [unread, motion, shake]);
  const resetAccountUi = useEffectEvent(() => {
    setOverlay(null);
    setConfirmation(null);
    setQuery("");
    setLimit(100);
    setScreen(prefs.home);
    if (data)
      setFilter(
        statusFilters.find(
          (k) =>
            openStatuses.includes(k) && data.orders.some((o) => o.status === k),
        ) || "assigned",
      );
  });
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) resetAccountUi();
    });
    return () => {
      active = false;
    };
  }, [data?.owner]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (confirmation) {
        setConfirmation(null);
        return true;
      }
      if (overlay) {
        setOverlay(null);
        return true;
      }
      if (["stock", "ledger"].includes(screen)) {
        setScreen("account");
        return true;
      }
      if (screen === "preferences") {
        setScreen(preferencesBack);
        return true;
      }
      if (["diagnostics", "updates"].includes(screen)) {
        setScreen("settings");
        return true;
      }
      if (screen === "settings") {
        setScreen("more");
        return true;
      }
      if (screen !== "orders") {
        setScreen("orders");
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [screen, overlay, confirmation, setScreen, preferencesBack]);
  const openOrder = async (id: string) => {
    if (!data) return;
    try {
      const o =
        data.orders.find((o) => o.id === id) ||
        (!model.readonly ? await api.order(id, data.captain.id) : null);
      if (!o)
        throw Error("هذا الطلب غير متاح لحسابك الحالي أو غير محفوظ على الجهاز");
      setOverlay({ kind: "details", order: o });
    } catch (e) {
      show((e as Error).message, true);
    }
  };
  const pushOrder = useEffectEvent((id: string) => {
    void openOrder(id);
  });
  const pushRefresh = useEffectEvent(() => {
    void model.refresh();
  });
  const owner = data?.owner;
  useEffect(() => {
    if (!owner) return;
    return push.listen(
      (id) => pushOrder(id),
      () => pushRefresh(),
    );
  }, [owner]);
  useEffect(() => {
    if (!owner || model.readonly) return;
    void push.enable(false).catch(() => {});
    void checkApk().then((r) => {
      if (r) setRelease(r);
    });
  }, [owner, model.readonly]);
  useEffect(() => {
    if (!owner) return;
    const open = (url: string | null | undefined) => {
      if (!url) return;
      try {
        const u = new URL(url),
          id = u.searchParams.get("order");
        if (id && /^[a-f0-9-]{36}$/i.test(id)) pushOrder(id);
      } catch {}
    };
    void Linking.getInitialURL().then(open);
    const listener = Linking.addEventListener("url", (e) => open(e.url));
    return () => listener.remove();
  }, [owner]);
  async function run(
    work: () => Promise<unknown>,
    message: string,
    close = true,
  ) {
    try {
      await model.mutate(work);
      if (close) setOverlay(null);
      show(message);
    } catch (e) {
      show((e as Error).message, true);
      throw e;
    }
  }
  function changeStatus(o: Order, status: Status, note = "") {
    if (!orderActionAllowed(o, status)) {
      show(
        status === "assigned"
          ? "إعادة فتح هذا الطلب تحتاج مراجعة الإدارة."
          : "ابدأ التوصيل أولًا لتحديد مصدر المنتجات.",
        true,
      );
      return;
    }
    const doIt = () =>
      run(
        () => api.status(o.id, status, note),
        status === "delivered"
          ? "تم التسليم"
          : status === "in_delivery"
            ? "الطلب الآن قيد التوصيل"
            : "تم حفظ الحالة",
      );
    if (["delivered", "cancelled", "assigned"].includes(status))
      setConfirmation({
        title:
          status === "delivered"
            ? "تأكيد التسليم"
            : status === "cancelled"
              ? "إلغاء الطلب"
              : "استرجاع الطلب",
        message:
          status === "delivered"
            ? `هل سلّمت الطلب #${o.order_no} للزبون ${o.customer_name}؟\nالمبلغ المستلم: ${money(o.total, currency)}\nسيتم خصم المنتجات من جردك.`
            : status === "cancelled"
              ? "هل تريد إلغاء هذا الطلب؟"
              : "استرجاع هذا الطلب ليعود «جديدًا»؟",
        label:
          status === "delivered"
            ? "نعم، تم التسليم"
            : status === "cancelled"
              ? "نعم، إلغاء"
              : "نعم، استرجاع",
        danger: status === "cancelled",
        work: async () => {
          await doIt();
        },
      });
    else void doIt().catch(() => {});
  }
  const pick = async (key: string) => {
    const row = rows.find((r) => r.key === key);
    if (!row) return;
    try {
      const next = markPrepared(row, model.prepared, row.remaining > 0);
      await model.savePrepared(next);
      if (prefs.haptics && Platform.OS !== "web") void Haptics.selectionAsync();
      const after = pickingRows(data?.orders || [], next);
      if (
        rows.length &&
        remaining > 0 &&
        pickingCount(after, prefs.basketCount) === 0
      )
        show("جاهز للتوصيل ✅ تم تجهيز جميع منتجات طلباتك");
    } catch (e) {
      show((e as Error).message, true);
    }
  };
  const enablePush = async () => {
    try {
      await model.mutate(() => push.enable(true));
      show("الإشعارات مفعلة لهذا الحساب");
    } catch (e) {
      show((e as Error).message, true);
    }
  };
  const checkUpdates = async () => {
    setChecking(true);
    try {
      const r = await checkApk();
      setRelease(r);
      if (!r) show("لا يوجد تحديث APK أحدث متاح لهذه النسخة");
    } catch (e) {
      show((e as Error).message, true);
    } finally {
      setChecking(false);
    }
  };
  const openBell = () =>
    bell.current?.measureInWindow((x, y, w, h) =>
      setOverlay({
        kind: "notifications",
        anchor: { x, y: y - insets.top, width: w, height: h },
      }),
    );
  const menu = (label: string, icon: string, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[s.card, s.row, { minHeight: 80 }]}
    >
      <View
        style={{ backgroundColor: colors.soft, padding: 13, borderRadius: 14 }}
      >
        <Icon name={icon} size={26} />
      </View>
      <Text style={{ fontWeight: "700", flex: 1 }}>{label}</Text>
      <Text style={{ color: "#94a3b8" }}>‹</Text>
    </Pressable>
  );
  let page: React.ReactNode = null;
  if (data) {
    if (screen === "orders") {
      const filtered = filterOrders(data.orders, filter, query, prefs.sort);
      page = (
        <FlatList
          ref={list}
          data={filtered.slice(0, limit)}
          keyExtractor={(o) => o.id}
          extraData={prefs}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[
            s.content,
            { paddingBottom: filter === "in_delivery" ? 112 : 32 },
          ]}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 12 }}>
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Text style={s.heading}>طلبات التوصيل</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="تخصيص عرض الطلبات"
                  onPress={() => navigate("preferences")}
                  style={s.iconButton}
                >
                  <Icon name="sparkle" size={20} />
                </Pressable>
              </View>
              <RtlStrip contentContainerStyle={[s.row, { paddingVertical: 3 }]}>
                {statusFilters
                  .filter(
                    (k) =>
                      k !== "returned" ||
                      filter === k ||
                      data.orders.some((o) => o.status === k),
                  )
                  .map((k) => (
                    <Pressable
                      key={k}
                      accessibilityRole="button"
                      accessibilityLabel={"حالة " + statuses[k].label}
                      accessibilityState={{ selected: filter === k }}
                      onPress={() => {
                        setFilter(k);
                        setLimit(100);
                        list.current?.scrollToOffset({
                          offset: 0,
                          animated: false,
                        });
                      }}
                      style={[
                        s.chip,
                        {
                          backgroundColor: filter === k ? colors.navy : "#fff",
                          borderWidth: 1,
                          borderColor:
                            filter === k ? colors.navy : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontWeight: "700",
                          color: filter === k ? "#fff" : colors.text,
                          fontSize: 14,
                        }}
                      >
                        {statuses[k].label}
                      </Text>
                      <Text
                        style={{
                          backgroundColor:
                            filter === k ? "rgba(255,255,255,.25)" : "#eef2ed",
                          color: filter === k ? "#fff" : colors.text,
                          borderRadius: 10,
                          paddingHorizontal: 7,
                          fontSize: 13,
                        }}
                      >
                        {data.orders.filter((o) => o.status === k).length}
                      </Text>
                    </Pressable>
                  ))}
              </RtlStrip>
              <View
                style={[
                  s.row,
                  s.input,
                  { backgroundColor: "#fff", paddingVertical: 4 },
                ]}
              >
                <Icon name="search" color={colors.muted} />
                <TextInput
                  testID="orders-search"
                  accessibilityLabel="بحث في الطلبات"
                  placeholder="بحث بالاسم أو الموبايل أو الرقم"
                  value={query}
                  onChangeText={(v) => {
                    setQuery(v);
                    setLimit(100);
                  }}
                  style={{
                    flex: 1,
                    textAlign: "right",
                    minWidth: 0,
                    fontSize: 15,
                    color: colors.text,
                    minHeight: 44,
                  }}
                />
                {query && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="مسح البحث"
                    onPress={() => setQuery("")}
                    style={s.iconButton}
                  >
                    <Icon name="x" size={18} />
                  </Pressable>
                )}
              </View>
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Text style={s.muted}>
                  {query.trim()
                    ? "نتائج البحث في جميع الحالات"
                    : statuses[filter].label}
                </Text>
                <Text style={[s.muted, { fontWeight: "700" }]}>
                  {filtered.length} طلب
                </Text>
              </View>
              {release && (
                <Pressable onPress={() => navigate("updates")} style={s.notice}>
                  <Text style={{ fontWeight: "700" }}>
                    تحديث جديد متاح — الإصدار {release.versionName}
                  </Text>
                </Pressable>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <OrderCard
              key={item.id + prefs.cards}
              order={item}
              currency={currency}
              business={business}
              country={data.settings.phone_country || ""}
              captain={data.captain.name}
              requests={data.prices}
              onAction={(o, k) => changeStatus(o, k)}
              onDetail={(o) => setOverlay({ kind: "details", order: o })}
              onStatus={(o) => setOverlay({ kind: "status", order: o })}
              onError={(m) => show(m, true)}
            />
          )}
          ListEmptyComponent={
            <View style={{ gap: 12 }}>
              <Empty
                title={query.trim() ? "لا نتائج مطابقة" : "لا توجد طلبات"}
                detail={
                  query.trim()
                    ? "جرّب اسمًا آخر أو رقم الموبايل أو رقم الطلب."
                    : "ستظهر طلبات هذه الحالة هنا عند توفرها."
                }
              />
              {query.trim() && (
                <Button
                  label="مسح البحث"
                  outline
                  onPress={() => setQuery("")}
                />
              )}
            </View>
          }
          ListFooterComponent={
            filtered.length > limit ? (
              <Button
                label={`عرض المزيد (${filtered.length - limit})`}
                outline
                onPress={() => setLimit(limit + 100)}
              />
            ) : undefined
          }
          refreshing={checking}
          onRefresh={() => {
            setChecking(true);
            void model.refresh().finally(() => setChecking(false));
          }}
        />
      );
    } else if (screen === "account")
      page = (
        <AccountScreen
          data={data}
          hideBalance={prefs.hideBalance}
          onLedger={(key) => {
            setLedger(key);
            navigate("ledger");
          }}
          onStock={() => navigate("stock")}
        />
      );
    else if (screen === "stock")
      page = <StockScreen data={data} onBack={() => navigate("account")} />;
    else if (screen === "ledger")
      page = (
        <LedgerScreen
          data={data}
          section={ledger}
          readonly={model.readonly}
          onBack={() => navigate("account")}
          onOrder={(id) => void openOrder(id)}
        />
      );
    else if (screen === "preferences")
      page = (
        <PreferencesScreen
          value={prefs}
          onChange={(p) =>
            void model.savePreferences(p).catch((e) => show(e.message, true))
          }
          onBack={() => navigate(preferencesBack)}
          backLabel={
            preferencesBack === "orders"
              ? "رجوع إلى طلباتي"
              : preferencesBack === "settings"
                ? "رجوع إلى الإعدادات"
                : "رجوع إلى المزيد"
          }
          onReset={() =>
            setConfirmation({
              title: "إعادة التفضيلات",
              message:
                "إعادة تفضيلات الكابتن للقيم الافتراضية؟ ستبقى طلباتك وتجهيز المنتجات محفوظة.",
              label: "إعادة التفضيلات",
              work: () => model.savePreferences(defaults),
            })
          }
        />
      );
    else if (screen === "more")
      page = (
        <ScrollView contentContainerStyle={s.content}>
          <Text style={s.heading}>المزيد</Text>
          <Card style={s.row}>
            <Image
              source={require("../../assets/captain-192.png")}
              style={{ width: 64, height: 64, borderRadius: 18 }}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 20, fontWeight: "700" }}>
                {data.captain.name}
              </Text>
              <Text style={s.muted}>{business}</Text>
              <Text style={s.muted}>
                {data.captain.phone || data.captain.email}
              </Text>
            </View>
          </Card>
          {menu("جرد المستودع", "store", () => navigate("stock"))}
          {menu("حسابي وكشوفي", "wallet", () => navigate("account"))}
          {menu("تفضيلات الكابتن", "sparkle", () => navigate("preferences"))}
          {menu("الإعدادات", "lock", () => navigate("settings"))}
          <Text style={[s.muted, { textAlign: "center" }]}>
            NatureCare · {Application.nativeApplicationVersion || "2.0.1"}
            {config.preview ? " · معاينة" : ""}
          </Text>
        </ScrollView>
      );
    else if (screen === "settings")
      page = (
        <ScrollView contentContainerStyle={s.content}>
          <Button
            label="رجوع إلى المزيد"
            outline
            onPress={() => navigate("more")}
          />
          <Text style={s.heading}>الإعدادات</Text>
          {menu("تفضيلات الكابتن", "sparkle", () => navigate("preferences"))}
          {menu("الإشعارات وفحص الاتصال", "bell", () => {
            navigate("diagnostics");
            setDiagnostic("");
          })}
          {menu("تحديث التطبيق", "refresh", () => navigate("updates"))}
          {menu("تسجيل الخروج", "logout", () =>
            setConfirmation({
              title: "تسجيل الخروج",
              message: "هل تريد الخروج من حسابك؟",
              label: "نعم، خروج",
              danger: true,
              work: () => model.logout(),
            }),
          )}
        </ScrollView>
      );
    else if (screen === "diagnostics")
      page = (
        <ScrollView contentContainerStyle={s.content}>
          <Button
            label="رجوع إلى الإعدادات"
            outline
            onPress={() => navigate("settings")}
          />
          <Text style={s.heading}>الإشعارات وفحص الاتصال</Text>
          <Card style={{ gap: 12 }}>
            <Text>
              الإشعارات تربط بهذا الحساب والجهاز، وتفتح الطلب المرتبط بها.
            </Text>
            <Button
              label="تفعيل إشعارات الجهاز"
              icon="bell"
              disabled={model.busy || model.readonly}
              onPress={() => void enablePush()}
            />
            <Button
              label="فحص الحالة"
              outline
              onPress={() =>
                void push
                  .diagnostics()
                  .then((d) =>
                    setDiagnostic(
                      `إذن الإشعارات: ${d.permission}\nإعداد Firebase: ${d.configured ? "مضمن" : "غير مضمن في هذا البناء"}\nربط الحساب: ${d.bound ? "محفوظ" : "غير محفوظ"}\n${d.preview ? "نسخة معاينة بحزمة مستقلة" : ""}`,
                    ),
                  )
                  .catch((e) => setDiagnostic(e.message))
              }
            />
            <Button
              label="إرسال إشعار تجريبي للجهاز"
              outline
              disabled={model.busy || model.readonly}
              onPress={() =>
                void run(
                  () => push.test(),
                  "تم إرسال الاختبار لهذا الجهاز",
                  false,
                ).catch(() => {})
              }
            />
            {diagnostic && <Text selectable>{diagnostic}</Text>}
            <Button
              label="فتح إعدادات الجهاز"
              outline
              onPress={() => void Linking.openSettings()}
            />
          </Card>
        </ScrollView>
      );
    else if (screen === "updates")
      page = (
        <ScrollView contentContainerStyle={s.content}>
          <Button
            label="رجوع إلى الإعدادات"
            outline
            onPress={() => navigate("settings")}
          />
          <Text style={s.heading}>تحديث التطبيق</Text>
          <Card style={{ gap: 12 }}>
            <Text>
              الإصدار الحالي: {Application.nativeApplicationVersion || "2.0.1"}
            </Text>
            <Button
              label={checking ? "جارٍ البحث…" : "البحث عن تحديث"}
              disabled={checking || updateBusy || model.readonly}
              icon="refresh"
              onPress={() => void checkUpdates()}
            />
            {release && (
              <>
                <Text style={{ fontWeight: "700" }}>
                  الإصدار {release.versionName} ·{" "}
                  {(release.size / 1048576).toFixed(1)} MB
                </Text>
                <Text>{release.notes}</Text>
                {updateBusy && (
                  <Text>
                    {downloadProgress < 100
                      ? `جارٍ التنزيل والتحقق… ${downloadProgress}%`
                      : "تم التحقق؛ فتح مثبت Android…"}
                  </Text>
                )}
                <Button
                  label={updateBusy ? "جارٍ التحديث…" : "تنزيل وتثبيت التحديث"}
                  disabled={updateBusy || model.busy || model.readonly}
                  onPress={() => {
                    setUpdateBusy(true);
                    void installApk(release, setDownloadProgress)
                      .catch((e) => show(e.message, true))
                      .finally(() => setUpdateBusy(false));
                  }}
                />
                <Button
                  label="إذن تثبيت تحديثات التطبيق"
                  outline
                  onPress={() => void installerSettings()}
                />
              </>
            )}
          </Card>
          {Updates.isEnabled && (
            <Card style={{ gap: 12 }}>
              <Text style={{ fontWeight: "700" }}>تحديث الواجهات</Text>
              <Button
                label="التحقق من تحديث الواجهات"
                disabled={updateBusy || model.busy}
                onPress={() => {
                  setUpdateBusy(true);
                  void Updates.checkForUpdateAsync()
                    .then(async (r) => {
                      if (!r.isAvailable) {
                        show("الواجهات محدثة");
                        return;
                      }
                      await Updates.fetchUpdateAsync();
                      setConfirmation({
                        title: "تحديث الواجهات جاهز",
                        message: "حفظ التحديث. إعادة تشغيل التطبيق لتطبيقه؟",
                        label: "إعادة التشغيل",
                        work: async () => {
                          if (model.busy) throw Error("انتظر اكتمال العملية");
                          await Updates.reloadAsync();
                        },
                      });
                    })
                    .catch((e) => show(e.message, true))
                    .finally(() => setUpdateBusy(false));
                }}
              />
            </Card>
          )}
        </ScrollView>
      );
  }
  function renderOverlay() {
    if (!data || !overlay) return null;
    return (
      <Sheet
        title={
          overlay.kind === "notifications"
            ? "الإشعارات"
            : overlay.kind === "basket"
              ? "سلة المنتجات"
              : overlay.kind === "details"
                ? "تفاصيل الطلب"
                : overlay.kind === "status"
                  ? "تغيير حالة الطلب"
                  : overlay.priceMode === "direct"
                    ? "تعديل أسعار المنتجات"
                    : "طلب تعديل الإجمالي"
        }
        anchor={overlay.kind === "notifications" ? overlay.anchor : undefined}
        onClose={() => setOverlay(null)}
      >
        {overlay.kind === "notifications" ? (
          <NotificationsPanel
            data={data}
            busy={model.busy}
            readonly={model.readonly}
            onRead={(ids) => {
              if (ids.length)
                void run(
                  () => api.markRead(ids),
                  "تم تعليم الإشعارات كمقروءة",
                  false,
                ).catch(() => {});
            }}
            onOrder={(id) => void openOrder(id)}
            onEnable={() => void enablePush()}
          />
        ) : overlay.kind === "basket" ? (
          <View style={{ gap: 12 }}>
            <Text style={s.muted}>
              {data.orders.filter((o) => o.status === "in_delivery").length} طلب
              قيد التوصيل · {remaining}{" "}
              {prefs.basketCount === "kinds" ? "صنف متبقٍ" : "قطعة متبقية"}
            </Text>
            {rows.length ? (
              rows.map((row) => (
                <Pressable
                  key={row.key}
                  accessibilityRole="checkbox"
                  accessibilityState={{
                    checked: row.remaining === 0,
                    disabled: model.readonly,
                  }}
                  accessibilityLabel={row.name + " تم التجهيز"}
                  disabled={model.readonly}
                  onPress={() => void pick(row.key)}
                  style={[
                    s.card,
                    s.row,
                    {
                      backgroundColor: row.remaining === 0 ? "#f0fdf4" : "#fff",
                    },
                  ]}
                >
                  <Icon
                    name={row.remaining === 0 ? "checkc" : "box"}
                    color={row.remaining === 0 ? colors.green : colors.primary}
                    size={27}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "700" }}>{row.name}</Text>
                    <Text style={s.muted}>
                      {row.remaining === 0
                        ? "تم التجهيز"
                        : "المتبقي للتجهيز: " + row.remaining}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 25,
                      fontWeight: "700",
                      color:
                        row.remaining === 0 ? colors.green : colors.primary,
                    }}
                  >
                    ×{row.quantity}
                  </Text>
                </Pressable>
              ))
            ) : (
              <Empty title="لا توجد منتجات للتجهيز" />
            )}
            {rows.length > 0 && remaining === 0 && (
              <Card style={{ backgroundColor: "#f0fdf4" }}>
                <Text
                  style={{
                    color: colors.green,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  جاهز للتوصيل ✅
                </Text>
              </Card>
            )}
          </View>
        ) : overlay.kind === "details" ? (
          <OrderDetails
            key={overlay.order.id}
            order={overlay.order}
            snapshot={data}
            readonly={model.readonly}
            onStatus={() =>
              setOverlay({ kind: "status", order: overlay.order })
            }
            onPrice={(mode) =>
              setOverlay({
                kind: "price",
                order: overlay.order,
                priceMode: mode,
              })
            }
            onError={(m) => show(m, true)}
          />
        ) : overlay.kind === "status" ? (
          <StatusForm
            key={overlay.order.id}
            order={overlay.order}
            busy={model.busy || model.readonly}
            onSave={(status, note) => changeStatus(overlay.order, status, note)}
          />
        ) : (
          <PriceForm
            key={overlay.order.id + overlay.priceMode}
            order={overlay.order}
            mode={overlay.priceMode || "request"}
            busy={model.busy || model.readonly}
            currency={currency}
            onSave={async (p) => {
              await run(
                () =>
                  overlay.priceMode === "direct"
                    ? api.prices(overlay.order.id, p.prices, p.reason)
                    : api.requestPrice(overlay.order, p.total, p.reason),
                "تم حفظ الطلب",
              );
            }}
          />
        )}
      </Sheet>
    );
  }
  return (
    <UiContext.Provider value={{ prefs, blurTarget }}>
      <View
        style={{
          flex: 1,
          direction: "ltr",
          backgroundColor: colors.bg,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
      >
        <StatusBar style="light" />
        {model.loading && !data ? (
          <LinearGradient
            colors={[colors.navy, colors.primary]}
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 20,
            }}
          >
            <Image
              source={require("../../assets/captain-512.png")}
              style={{ width: 110, height: 110, borderRadius: 28 }}
            />
            <Text style={{ fontSize: 23, fontWeight: "700", color: "#fff" }}>
              كابتن التوصيل
            </Text>
            <ActivityIndicator color="#fff" />
          </LinearGradient>
        ) : model.stopped ? (
          <View style={[s.content, { flex: 1, justifyContent: "center" }]}>
            <Card style={{ gap: 15, alignItems: "center" }}>
              <Icon name="lock" size={48} />
              <Text style={s.heading}>
                {subscriptionTitle(model.stopped.reason)}
              </Text>
              <Text>
                تواصل مع إدارة الشركة أو أعد التحقق من اتصالك وصلاحية الاشتراك.
              </Text>
              {model.stopped.valid_until && (
                <Text>صالح لغاية {model.stopped.valid_until}</Text>
              )}
              <Button
                label="إعادة التحقق"
                onPress={() => void model.refresh()}
              />
              <Button
                label="تسجيل الخروج"
                outline
                onPress={() => void model.logout()}
              />
            </Card>
          </View>
        ) : !data ? (
          <Login
            busy={model.busy}
            error={model.error}
            onLogin={(id, pw) => void model.login(id, pw)}
          />
        ) : (
          <>
            <BlurTargetView ref={blurTarget} style={{ flex: 1 }}>
              <LinearGradient
                colors={[colors.navy, colors.navy]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{
                  paddingHorizontal: 14,
                  paddingTop: 12,
                  paddingBottom: 14,
                  borderBottomLeftRadius: 22,
                  borderBottomRightRadius: 22,
                }}
              >
                <View style={s.row}>
                  <Image
                    source={require("../../assets/captain-192.png")}
                    accessibilityLabel="NatureCare كابتن التوصيل"
                    style={{ width: 44, height: 44, borderRadius: 12 }}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      style={{ fontSize: 17, fontWeight: "700", color: "#fff" }}
                      numberOfLines={1}
                    >
                      {data.captain.name}
                    </Text>
                    <Text
                      style={{ fontSize: 12, color: "#dbeadf" }}
                      numberOfLines={1}
                    >
                      {business}
                    </Text>
                  </View>
                  <View ref={bell} collapsable={false}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="الإشعارات"
                      testID="notifications-button"
                      onPress={openBell}
                      style={[
                        s.iconButton,
                        { backgroundColor: "rgba(255,255,255,.16)" },
                      ]}
                    >
                      <Animated.View
                        style={{
                          transform: [
                            {
                              rotate: shake.interpolate({
                                inputRange: [-1, 1],
                                outputRange: ["-12deg", "12deg"],
                              }),
                            },
                          ],
                        }}
                      >
                        <Icon name="bell" color="#fff" />
                      </Animated.View>
                      {unread > 0 && (
                        <View
                          style={{
                            position: "absolute",
                            right: 1,
                            top: 0,
                            minWidth: 19,
                            minHeight: 22,
                            borderRadius: 10,
                            backgroundColor: "#fbbf24",
                            alignItems: "center",
                            justifyContent: "center",
                            paddingHorizontal: 4,
                          }}
                        >
                          <Text
                            style={{
                              color: colors.navy,
                              fontSize: 12,
                              lineHeight: 18,
                              fontWeight: "700",
                            }}
                          >
                            {unread > 99 ? "99+" : unread}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="تحديث البيانات"
                    onPress={() => void model.refresh()}
                    style={[
                      s.iconButton,
                      { backgroundColor: "rgba(255,255,255,.16)" },
                    ]}
                  >
                    {model.busy ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Icon name="refresh" color="#fff" />
                    )}
                  </Pressable>
                </View>
              </LinearGradient>
              {(model.readonly || model.error) && (
                <Pressable
                  onPress={() => void model.refresh()}
                  style={{
                    backgroundColor: model.readonly ? "#fff7e0" : "#fef2f2",
                    padding: 10,
                  }}
                >
                  <Text
                    style={{
                      textAlign: "center",
                      fontSize: 13,
                      color: model.readonly ? "#8a5a00" : "#991b1b",
                    }}
                  >
                    {model.error ||
                      "وضع القراءة دون اتصال — اضغط لإعادة الاتصال"}
                  </Text>
                </Pressable>
              )}
              <View
                style={{
                  flex: 1,
                  width: "100%",
                  maxWidth: 760,
                  alignSelf: "center",
                }}
              >
                <Motion identity={screen}>{page}</Motion>
              </View>
              <View
                onLayout={(e) =>
                  setNavWidth(Math.min(520, e.nativeEvent.layout.width - 16))
                }
                style={{
                  backgroundColor: "#fff",
                  borderTopWidth: 1,
                  borderColor: colors.border,
                  paddingVertical: 6,
                  paddingHorizontal: 8,
                  alignItems: "center",
                }}
              >
                <View
                  style={{
                    width: "100%",
                    maxWidth: 520,
                    flexDirection: "row-reverse",
                  }}
                >
                  <Animated.View
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: navWidth / 3,
                      borderRadius: 14,
                      backgroundColor: colors.soft,
                      transform: [{ translateX: navPos }],
                    }}
                  />
                  {(
                    [
                      ["orders", "طلباتي", "box"],
                      ["account", "حسابي", "wallet"],
                      ["more", "المزيد", "store"],
                    ] as const
                  ).map(([id, label, icon]) => (
                    <Pressable
                      key={id}
                      testID={"tab-" + id}
                      accessibilityRole="tab"
                      accessibilityLabel={label}
                      accessibilityState={{ selected: active === id }}
                      onPress={() => navigate(id)}
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        minHeight: 58,
                        gap: 3,
                      }}
                    >
                      <Icon
                        name={icon}
                        color={active === id ? colors.primary : colors.muted}
                        size={24}
                      />
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "700",
                          color: active === id ? colors.primary : colors.muted,
                        }}
                      >
                        {label}
                      </Text>
                      {id === "orders" &&
                        data.orders.filter((o) =>
                          openStatuses.includes(o.status),
                        ).length > 0 && (
                          <View
                            style={{
                              position: "absolute",
                              top: 0,
                              right: navWidth / 6 - 29,
                              backgroundColor: colors.red,
                              borderRadius: 9,
                              minWidth: 18,
                              paddingHorizontal: 4,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 12,
                                lineHeight: 17,
                                color: "#fff",
                                textAlign: "center",
                              }}
                            >
                              {
                                data.orders.filter((o) =>
                                  openStatuses.includes(o.status),
                                ).length
                              }
                            </Text>
                          </View>
                        )}
                    </Pressable>
                  ))}
                </View>
              </View>
            </BlurTargetView>
            {motion && (
              <Animated.View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 90,
                  bottom: 70,
                  opacity: transition,
                }}
              >
                <BlurView
                  blurTarget={blurTarget}
                  blurMethod="dimezisBlurViewSdk31Plus"
                  intensity={20}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            )}
            {screen === "orders" && filter === "in_delivery" && (
              <View
                style={{
                  position: "absolute",
                  bottom: insets.bottom + 86,
                  [prefs.basketSide]: 16,
                }}
              >
                <Button
                  testID="basket-button"
                  label={"سلة المنتجات  " + remaining}
                  icon="box"
                  color={
                    rows.length && remaining === 0
                      ? colors.green
                      : colors.primary
                  }
                  onPress={() => setOverlay({ kind: "basket" })}
                />
              </View>
            )}
            {renderOverlay()}
            {confirmation && (
              <Sheet
                title={confirmation.title}
                onClose={() => setConfirmation(null)}
              >
                <Confirm
                  message={confirmation.message}
                  label={model.busy ? "جارٍ التنفيذ…" : confirmation.label}
                  danger={confirmation.danger}
                  cancel={() => setConfirmation(null)}
                  confirm={() => {
                    if (model.busy) return;
                    void Promise.resolve()
                      .then(confirmation.work)
                      .then(() => setConfirmation(null))
                      .catch((e) => show(e.message, true));
                  }}
                />
              </Sheet>
            )}
          </>
        )}
        {toast && (
          <View
            pointerEvents="none"
            accessibilityLiveRegion="polite"
            style={{
              position: "absolute",
              bottom: insets.bottom + 90,
              left: 20,
              right: 20,
              maxWidth: 600,
              alignSelf: "center",
              backgroundColor: toast.error ? "#991b1b" : "#0f172a",
              padding: 14,
              borderRadius: 16,
              elevation: 30,
            }}
          >
            <Text style={{ color: "#fff", fontSize: 14, textAlign: "center" }}>
              {toast.text}
            </Text>
          </View>
        )}
      </View>
    </UiContext.Provider>
  );
}
export default function CaptainApp({
  children,
}: {
  children?: React.ReactNode;
}) {
  return (
    <SafeAreaProvider>
      {children}
      <AppContent />
    </SafeAreaProvider>
  );
}
