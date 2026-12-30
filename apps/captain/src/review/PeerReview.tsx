// Local review shell around the actual PeerTransfers screen. It has no alternate feature implementation.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import Constants from "expo-constants";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { defaults, themeIds, type Preferences } from "../domain/preferences";
import { Card, Icon, Text, UiContext, useSystemReducedMotion, useTheme } from "../ui/primitives";
import { fontFiles } from "../ui/fonts";
import { KitBridge } from "../ui/KitBridge";
import { peerReviewBlock } from "./review-guard";

type Side = "sender" | "receiver";
type Kind = "cash" | "stock";
const accounts: Record<Side, { name: string; email: string; captainId: string }> = {
  sender: { name: "سامر العلي — المرسل", email: "demo-sender@example.test", captainId: "00000000-0000-4000-8000-000000007001" },
  receiver: { name: "نور الخطيب — المستلم", email: "demo-receiver@example.test", captainId: "00000000-0000-4000-8000-000000007002" },
};
const themeNames: Record<Preferences["theme"], string> = { cedar: "أخضر NatureCare", sun: "الشمس", coast: "أزرق الساحل", night: "ليل عميق" };
const densityNames: Record<Preferences["cardDensity"], string> = { comfortable: "مريحة", compact: "مدمجة", dense: "كثيفة" };
const densities = ["comfortable", "compact", "dense"] as const;

export default function PeerReview() {
  const block = peerReviewBlock(Constants.expoConfig?.extra?.delivery);
  const [ready, fontError] = useFonts(fontFiles);
  useEffect(() => {
    if (ready || fontError) void SplashScreen.hideAsync().catch(() => {});
  }, [ready, fontError]);
  if (!ready && !fontError) return null;
  return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ReviewTheme block={block} fontWarning={!!fontError} /></SafeAreaProvider></GestureHandlerRootView>;
}

function ReviewTheme({ block, fontWarning }: { block: string | null; fontWarning: boolean }) {
  const [prefs, setPrefs] = useState<Preferences>({ ...defaults, haptics: false, autoDownload: false });
  const reduced = useSystemReducedMotion();
  return <UiContext.Provider value={{ prefs, motion: prefs.motion === "full" && !reduced, blurTarget: null }}>
    <KitBridge>{block ? <Blocked message={block} /> : <LocalReview prefs={prefs} setPrefs={setPrefs} fontWarning={fontWarning} />}</KitBridge>
  </UiContext.Provider>;
}

function Blocked({ message }: { message: string }) {
  const { colors, s } = useTheme();
  const insets = useSafeAreaInsets();
  return <View testID="peer-review-blocked" style={{ flex: 1, backgroundColor: colors.bg, justifyContent: "center", padding: 24, paddingTop: insets.top + 24 }}>
    <Card style={{ gap: 12 }}><Icon name="lock" size={32} /><Text style={s.heading}>المعاينة غير متاحة</Text>
      <Text accessibilityRole="alert">{message}</Text>
      <Text style={s.muted}>يتطلب هذا المدخل نسخة معاينة وعنوان اتصال محلياً معزولاً.</Text>
    </Card>
  </View>;
}

function ReviewControl({ label, onPress, testID, selected, icon, busy = false }: {
  label: string; onPress: () => void; testID: string; selected?: boolean; icon?: string; busy?: boolean;
}) {
  const { colors } = useTheme();
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ selected, disabled: busy }} disabled={busy} onPress={onPress}
    style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14,
      borderWidth: 1, borderColor: selected ? colors.primary : colors.field, backgroundColor: selected ? colors.soft : colors.card,
      flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, opacity: busy ? 0.5 : pressed ? 0.7 : 1 })}>
    {icon ? <Icon name={icon} size={18} /> : null}<Text style={{ fontSize: 13, fontWeight: selected ? "700" : "400" }}>{label}</Text>
  </Pressable>;
}

function LocalReview({ prefs, setPrefs, fontWarning }: {
  prefs: Preferences; setPrefs: React.Dispatch<React.SetStateAction<Preferences>>; fontWarning: boolean;
}) {
  // Requires stay below the guard: a forbidden configuration cannot instantiate the API client or its diagnostics.
  const [modules] = useState(() => ({
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- Do not instantiate the client before the local-only guard.
      client: (require("../services/api") as typeof import("../services/api")).client,
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- The actual screen imports the client, so it shares the guard.
      Feature: (require("../ui/PeerTransfers") as typeof import("../ui/PeerTransfers")).PeerTransfers,
  }));
  const { client, Feature } = modules;
  const { colors, s } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const compactHeader = height < 500;
  const [side, setSide] = useState<Side>("sender");
  const [authId, setAuthId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);
  const [controls, setControls] = useState(false);
  const [kind, setKind] = useState<Kind>("cash");
  const [open, setOpen] = useState(true);
  const [stamp, setStamp] = useState(0);
  const attempt = useRef(0), alive = useRef(true), flight = useRef(false);

  const login = useCallback(async (next: Side) => {
    if (flight.current) return;
    flight.current = true;
    const current = ++attempt.current;
    setBusy(true); setAuthId(""); setError("");
    try {
      await client.auth.signOut({ scope: "local" });
      const result = await client.auth.signInWithPassword({ email: accounts[next].email, password: "preview-fixture" });
      if (result.error) throw result.error;
      if (!result.data.user?.id) throw Error("لم يرجع خادم المعاينة هوية الحساب التجريبي.");
      if (alive.current && current === attempt.current) {
        setSide(next); setAuthId(result.data.user.id); setOpen(true);
      }
    } catch (e) {
      if (alive.current && current === attempt.current) setError(e instanceof Error ? e.message : "تعذّر الدخول إلى المعاينة المحلية.");
    } finally {
      flight.current = false;
      if (alive.current && current === attempt.current) setBusy(false);
    }
  }, [client]);
  useEffect(() => {
    alive.current = true;
    queueMicrotask(() => { if (alive.current) void login("sender"); });
    const webOnline = () => Platform.OS !== "web" || typeof navigator === "undefined" || navigator.onLine !== false;
    const refreshBrowser = () => setOnline(webOnline());
    const unsubscribe = NetInfo.addEventListener(state => setOnline(state.isConnected !== false && webOnline()));
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.addEventListener("online", refreshBrowser); window.addEventListener("offline", refreshBrowser);
    }
    return () => {
      alive.current = false; unsubscribe(); client.auth.stopAutoRefresh();
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.removeEventListener("online", refreshBrowser); window.removeEventListener("offline", refreshBrowser);
      }
    };
  }, [client, login]);

  return <View testID="peer-review-root" style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, borderBottomWidth: 1, borderColor: colors.border, gap: 6 }}>
      <View style={[s.row, { gap: 8 }]}><Icon name="leaf" size={20} /><Text style={{ flex: 1, fontWeight: "700", fontSize: compactHeader ? 12 : 16 }}>{compactHeader ? "معاينة محلية · بيانات تجريبية" : "معاينة NatureCare"}</Text>
        {compactHeader && <><ReviewControl label="المرسل A" onPress={() => void login("sender")} testID="review-login-sender" selected={side === "sender" && !!authId} icon="user" busy={busy} />
          <ReviewControl label="المستلم B" onPress={() => void login("receiver")} testID="review-login-receiver" selected={side === "receiver" && !!authId} icon="user" busy={busy} /></>}
        <ReviewControl label={controls ? "إخفاء الضبط" : "ضبط العرض"} onPress={() => setControls(value => !value)} testID="review-controls" selected={controls} icon="settings" busy={busy} />
      </View>
      {!compactHeader && <Text style={{ color: colors.warning, fontSize: 12 }} accessibilityLiveRegion="polite">بيانات تجريبية محلية · لا عمليات حقيقية</Text>}
      {!compactHeader && <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
        <ReviewControl label="المرسل A" onPress={() => void login("sender")} testID="review-login-sender" selected={side === "sender" && !!authId} icon="user" busy={busy} />
        <ReviewControl label="المستلم B" onPress={() => void login("receiver")} testID="review-login-receiver" selected={side === "receiver" && !!authId} icon="user" busy={busy} />
        <Text style={[s.muted, { flex: 1, minWidth: 90, fontSize: 12 }]}>{busy ? "جارٍ تبديل الحساب…" : !online ? "غير متصل · للقراءة" : accounts[side].name}</Text>
      </View>}
      {controls ? <ScrollView style={{ maxHeight: Math.min(220, height * 0.3) }} contentContainerStyle={{ paddingTop: 6, paddingBottom: 8, gap: 8 }}>
        <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
          {themeIds.map(theme => <ReviewControl key={theme} label={themeNames[theme]}
            onPress={() => setPrefs(value => ({ ...value, theme }))} testID={`review-theme-${theme}`} selected={prefs.theme === theme} busy={busy} />)}
        </View>
        <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
          {densities.map(cardDensity => <ReviewControl key={cardDensity} label={densityNames[cardDensity]} onPress={() => setPrefs(value => ({ ...value, cardDensity }))} testID={`review-density-${cardDensity}`} selected={prefs.cardDensity === cardDensity} busy={busy} />)}
          <ReviewControl label={prefs.motion === "reduced" ? "حركة مخفّضة" : "حركة كاملة"} onPress={() => setPrefs(value => ({ ...value, motion: value.motion === "full" ? "reduced" : "full" }))} testID="review-motion" selected={prefs.motion === "reduced"} icon="sparkle" busy={busy} />
          <ReviewControl label={prefs.hideBalance ? "المبالغ مخفية" : "المبالغ ظاهرة"} onPress={() => setPrefs(value => ({ ...value, hideBalance: !value.hideBalance }))} testID="review-hide-balance" selected={prefs.hideBalance} icon="eye" busy={busy} />
          <ReviewControl label={prefs.font === "large" ? "خط كبير" : "خط عادي"} onPress={() => setPrefs(value => ({ ...value, font: value.font === "normal" ? "large" : "normal" }))} testID="review-font" selected={prefs.font === "large"} busy={busy} />
        </View>
      </ScrollView> : null}
      {fontWarning ? <Text accessibilityRole="alert" style={{ color: colors.warning, fontSize: 12 }}>تعذر تحميل الخط المحلي؛ تظهر المعاينة بخط النظام.</Text> : null}
      {!!error && <View style={{ gap: 8 }}><Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>
        <ReviewControl label="إعادة الاتصال بالمعاينة" onPress={() => void login(side)} testID="review-login-retry" icon="refresh" busy={busy} /></View>}
    </View>
    {authId && !busy ? open ? <View style={{ flex: 1, paddingBottom: insets.bottom }}>
      <Feature key={authId + ":" + side + ":" + stamp} captainId={accounts[side].captainId} ownerId={authId} readonly={!online} hidden={prefs.hideBalance}
        initialKind={stamp ? kind : undefined} onBack={() => setOpen(false)} onChanged={() => {}} />
    </View> : <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <Text style={s.pageTitle}>رحلات المعاينة</Text><Text style={s.muted}>افتح رحلة على الحساب المحدد، ثم بدّل إلى الطرف الآخر لمراجعة الطلب وتأكيده.</Text>
      <ReviewControl label="تحويل مالي لكابتن" onPress={() => { setKind("cash"); setStamp(value => value + 1); setOpen(true); }} testID="review-open-cash" icon="cash" busy={busy} />
      <ReviewControl label="مناقلة بضاعة لكابتن" onPress={() => { setKind("stock"); setStamp(value => value + 1); setOpen(true); }} testID="review-open-stock" icon="box" busy={busy} />
    </ScrollView> : <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 24 }}>
      <Icon name={error ? "xc" : "swap"} size={32} /><Text accessibilityLiveRegion="polite" style={{ marginTop: 12 }}>{error ? "المعاينة بانتظار الاتصال المحلي" : "جارٍ فتح الحساب التجريبي…"}</Text>
    </View>}
  </View>;
}
