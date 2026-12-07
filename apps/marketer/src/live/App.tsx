import { PersonalShop } from "./screens/PersonalShop";
import { personalOrders } from "./personalOrders";
import { personalShopOpen, personalUnavailable } from "./personalAccess";
import { DiagnosticBoundary } from "../diagnostics";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  BackHandler,
  Platform,
  View,
} from "react-native";
import { useFonts } from "expo-font";
import { installWebFontFallback } from "../design/webFontFallback";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { Chrome, ChromeTop } from "../design/Chrome";
import { ThemeProvider } from "../design/Theme";
import { KitBridge } from "../design/KitBridge";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { createClient, type Session } from "@supabase/supabase-js";
import { client, server, service, ServerError } from "./api";
import { type Catalog, type Profile, type Order } from "./model";
import { Banner, Button, Txt } from "../design/kit";
import { ChevronRight } from "lucide-react-native";
import { IconButton } from "./storefront/controls";
import { AdsEntry } from "./ads/Presentation";
import { AdsRoot } from "./ads/AdsRoot";
import { adsMetaHandoff } from "./ads/metaHandoff";
import { vault } from "./vault";
import { cachedWorkspaceUsable, finishPart, idleParts, startParts, type WorkspacePart, type WorkspaceParts } from "./workspaceLoad";
import { readStorefrontOptions, type InvestLayout, type StorefrontOptions } from "./storefront/preferences";
import { color, space } from "../design/tokens";
import { defaultAppearance, readAppearance, type AppearanceOptions } from "../design/appearance";
import { ShellTemplate } from "./storefront/LoadingTemplates";
import { BrandLoading } from "../design/BrandLoading";
import { Shell } from "./Shell";
import { plusPlaceKey } from "./plus/place";
import { forgetPlusPlace } from "./screens/Programme";
import { LeaderInvestEntry } from "./invest/Hub";
import { InvestRoot } from "./invest/InvestRoot";
import { forgetInvest } from "./invest/session";
import { forgetGoals, useResource } from "./goals/useResource";
import { loadChallengesPage } from "./goals/ChallengeParts";
import { LeaderHome } from "./goals/LeaderHome";
import { UpdateNotice, UpdateProvider } from "./updates/Updates";
import { tracking } from "./tracking";
import { push } from "./push";
import { AccessGate } from "./AccessGate";
import { ChangePasswordScreen, WaitingScreen } from "./AuthScreen";
import { reportInstallation, syncCampaigns } from "./programme";
import { AuthPages, SessionEntry } from "./AuthPages";
import { PreviewTools } from "./preview/PreviewTools";
import { clearUnlock, confirmOnDevice, disableBiometricLogin, enableBiometricLogin, hasBiometricLogin, noLocks, unlockBiometricLogin, webReviewLocks, type LocalLocks } from "./authProtection";
import { googleAvailable, googleError, GoogleCancelled, signInWithGoogle } from "./google";
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
type Snapshot = { profile: Profile; catalog: Catalog; orders: Order[] };
type CachedWorkspace = { at: number; snapshot: Snapshot };
const cacheKey = (owner: string) => "workspace." + owner;
const empty: Catalog = {
  categories: [],
  products: [],
  provinces: [],
  areas: [],
};
/** A part that could not load says so in its own region, with a retry there. */
function partProblem(part: WorkspacePart, problem: unknown) {
  const what = part === "catalog" ? "المنتجات" : "الطلبات";
  return problem instanceof ServerError && !problem.connection && problem.message
    ? problem.message : `تعذّر تحميل ${what}. تحققي من الاتصال ثم أعيدي المحاولة.`;
}
function loginError(message: string) {
  return /invalid login|invalid credential/i.test(message)
    ? "رقم الموبايل أو كلمة المرور غير صحيحة."
    : /fetch|network|timeout/i.test(message)
      ? "تعذر الاتصال بالنظام. تحققي من الإنترنت."
      : message;
}
function Home() {
  const [session, setSession] = useState<Session | null>(null),
    [authReady, setAuthReady] = useState(false),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const passwordLogin = useRef(false);
  const [cachedAt, setCachedAt] = useState<number>();
  const [savedLogin, setSavedLogin] = useState(false);
  const [googleSignupUser, setGoogleSignupUser] = useState<string | null>(null);
  const [biometricReady, setBiometricReady] = useState(false);
  const [preferPassword, setPreferPassword] = useState(false);
  const biometricOwner = useRef<string | undefined>(undefined);
  const [locks, setLocks] = useState<LocalLocks | null>(null);
  const [locked, setLocked] = useState(false);
  const [gateAppearance, setGateAppearance] = useState<AppearanceOptions>(defaultAppearance);
  const sessionRef = useRef<Session | null>(null);
  const lockRef = useRef(noLocks);
  const [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const owner = useRef(""),
    version = useRef(0),
    signing = useRef(false);
  // What is on screen for the account, per part (workspaceLoad.ts): a part shown is never sent back to its template, and
  // `kept` names the copy kept on the phone while the server has not confirmed it.
  const shown = useRef<{ owner: string; catalog: boolean; orders: boolean; kept?: number }>({ owner: "", catalog: false, orders: false });
  const [parts, setParts] = useState<WorkspaceParts>(idleParts);
  const reload = useCallback(async () => {
    const user = owner.current;
    if (!user) return;
    const seq = ++version.current;
    const current = () => seq === version.current && user === owner.current;
    const onScreen = () => (shown.current.owner === user ? shown.current : { owner: user, catalog: false, orders: false, kept: undefined });
    // Nothing on screen yet: the copy kept on the phone opens the workspace at once while the server is asked, with a
    // light refresh indicator; a part the server already answered is never replaced by the older copy.
    if (!onScreen().catalog && !onScreen().orders) {
      void vault.get<CachedWorkspace>(cacheKey(user)).then((kept) => {
        const now = onScreen();
        if (!kept || !current() || now.catalog || now.orders || !cachedWorkspaceUsable(kept, sessionRef.current?.expires_at, Date.now())) return;
        shown.current = { owner: user, catalog: true, orders: true, kept: kept.at };
        setSnapshot((s) => (s ? { ...s, catalog: kept.snapshot.catalog, orders: kept.snapshot.orders } : kept.snapshot));
        setParts(startParts({ catalog: true, orders: true }, true));
      }).catch(() => {});
    }
    let p: Profile | null;
    try {
      p = await service.profile();
      if (!p || !["marketer","supervisor","manager","deputy"].includes(p.role))
        throw new ServerError(
          "يتطلب حساب فريق مبيعات فعّالاً. راجعي نوع الحساب والاشتراك في اللوحة.",
          true,
        );
    } catch (e) {
      const localSession = sessionRef.current;
      const cache = e instanceof ServerError && e.connection && (localSession?.expires_at ?? 0) * 1000 > Date.now()
        ? await vault.get<CachedWorkspace>(cacheKey(user)).catch(() => null) : null;
      if (current()) {
        if (cache?.snapshot.profile.membership === "approved") {
          shown.current = { owner: user, catalog: true, orders: true, kept: cache.at };
          setSnapshot(cache.snapshot);
          setParts(idleParts);
          setCachedAt(cache.at);
          fail("");
        } else {
          shown.current = { owner: user, catalog: false, orders: false };
          setSnapshot(null);
          setParts(idleParts);
          setCachedAt(undefined);
          if (e instanceof ServerError && e.definitive) void vault.remove(cacheKey(user)).catch(() => {});
          fail((e as Error).message);
        }
      }
      throw e;
    }
    if (!current()) return;
    const profile = p;
    const keepLocal = profile.membership === "approved" && !profile.must_change_password;
    const save = (catalog: Catalog, orders: Order[]) => {
      setCachedAt(undefined);
      fail("");
      if (keepLocal) {
        void reportInstallation().catch(() => {});
        void syncCampaigns(user).catch(() => {});
        void vault.set(cacheKey(user), { at: Date.now(), snapshot: { profile, catalog, orders } }).catch(() => {});
      } else {
        tracking.clear();
        void vault.remove(cacheKey(user)).catch(() => {});
      }
    };
    if (profile.membership !== "approved") {
      shown.current = { owner: user, catalog: false, orders: false };
      setSnapshot({ profile, catalog: empty, orders: [] });
      setParts(idleParts);
      save(empty, []);
      return;
    }
    // A leader's shop waits for both parts as before; a marketer's shell opens with her profile and each region shows
    // its template until its own part lands.
    if (profile.role !== "marketer") {
      const [catalog, orders] = await Promise.all([service.catalog(), service.orders()]);
      if (!current()) return;
      shown.current = { owner: user, catalog: true, orders: true };
      setSnapshot({ profile, catalog, orders });
      setParts(idleParts);
      save(catalog, orders);
      return;
    }
    const before = onScreen();
    setSnapshot((s) => (s ? { ...s, profile } : { profile, catalog: empty, orders: [] }));
    setParts(startParts(before, before.kept !== undefined));
    const load = <K extends WorkspacePart>(part: K, fetch: () => Promise<Snapshot[K]>) => fetch().then((value) => {
      if (current()) {
        shown.current = { ...onScreen(), [part]: true };
        setSnapshot((s) => (s ? { ...s, [part]: value } : s));
        setParts((x) => finishPart(x, part));
      }
      return value;
    }, (problem: unknown) => {
      if (current()) setParts((x) => finishPart(x, part, partProblem(part, problem)));
      throw problem;
    });
    const [catalog, orders] = await Promise.allSettled([load("catalog", () => service.catalog()), load("orders", () => service.orders())]);
    if (!current()) return;
    if (catalog.status === "fulfilled" && orders.status === "fulfilled") {
      shown.current = { owner: user, catalog: true, orders: true };
      save(catalog.value, orders.value);
      return;
    }
    const problem = catalog.status === "rejected" ? catalog.reason : (orders as PromiseRejectedResult).reason;
    // Opened from the copy kept on the phone and the server is out of reach: the offline mode takes over (its banner,
    // its check every 15 seconds), as when the profile itself could not be read.
    const kept = onScreen().kept;
    if (kept !== undefined && problem instanceof ServerError && problem.connection) setCachedAt(kept);
    throw problem;
  }, []);
  useEffect(() => {
    let active = true;
    void Promise.all([hasBiometricLogin(server.sessionKey),vault.get("biometric-appearance")]).then(([enabled,appearance]) => { if (active) {setSavedLogin(enabled);if(enabled) setGateAppearance(readAppearance(appearance));} }).catch(() => {}).finally(() => { if (active) setBiometricReady(true); });
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      if (!active) return;
      const id = next?.user.id || "";
      if (owner.current !== id) {
        adsMetaHandoff.clear(owner.current);
        if (owner.current) tracking.clear();
        version.current++;
        owner.current = id;
        setGoogleSignupUser(null);
        shown.current = { owner: id, catalog: false, orders: false };
        setParts(idleParts);
        setSnapshot(null);
        setCachedAt(undefined);
        setLocks(null);
        setGateAppearance(defaultAppearance);
        setLocked(false);
        lockRef.current = noLocks;
        fail("");
      }
      if (id && passwordLogin.current) biometricOwner.current = id;
      sessionRef.current = next;
      setSession(next);
      setAuthReady(true);
    });
    client.auth
      .getSession()
      .then(({ error }) => {
        if (error && active) {
          fail(loginError(error.message));
          setAuthReady(true);
        }
      })
      .catch((e) => {
        if (active) {
          fail(e.message);
          setAuthReady(true);
        }
      });
    client.auth.startAutoRefresh();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") {
        client.auth.startAutoRefresh();
        if (owner.current) void reload().catch(() => {});
      } else {
        client.auth.stopAutoRefresh();
        if (st === "background" && lockRef.current.app) {
          adsMetaHandoff.suspend(owner.current);
          setLocked(true);
        }
      }
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
      sub.remove();
      client.auth.stopAutoRefresh();
    };
  }, [reload]);
  useEffect(() => {
    if (!session?.user.id) return;
    // Started from a callback: reload sets state, and an effect body must not set state synchronously.
    let active = true;
    const current = session.user.id;
    void Promise.all([
      Platform.OS === "web" ? Promise.resolve(webReviewLocks()) : vault.get<LocalLocks>("locks." + current),
      vault.get("appearance." + current),
    ]).then(([options, savedAppearance]) => {
        if (!active) return;
        const configured = { ...noLocks, ...options };
        setGateAppearance(readAppearance(savedAppearance));
        lockRef.current = configured;
        setLocks(configured);
        setLocked(configured.app && biometricOwner.current !== current);
        biometricOwner.current = undefined;
      }).catch(() => {
        if (active) fail("تعذّر قراءة حماية الحساب على هذا الجهاز.");
      });
    void Promise.resolve()
      .then(() => (active ? reload() : undefined))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.user.id, reload]);
  async function login(normalized: string, password: string) {
    if (signing.current) return null;
    passwordLogin.current = true;
    signing.current = true;
    setBusy(true);
    fail("");
    try {
      const credentials = { email: normalized + "@sales.naturecare.local", password };
      if (await hasBiometricLogin(server.sessionKey)) {
        const verifier = createClient(server.url, server.key, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "nc-marketer-verify" },
        });
        const { data, error } = await verifier.auth.signInWithPassword(credentials);
        if (error || !data.session) throw Error(loginError(error?.message || "تعذّر تسجيل الدخول."));
        await disableBiometricLogin(server.sessionKey);
        setSavedLogin(false);
        const restored = await client.auth.setSession(data.session);
        if (restored.error) throw Error(loginError(restored.error.message));
        return restored.data.session?.user.id ?? null;
      }
      const { data, error } = await client.auth.signInWithPassword(credentials);
      if (error) throw Error(loginError(error.message));
      return data.session?.user.id ?? null;
    } catch (e) {
      fail((e as Error).message);
      return null;
    } finally {
      signing.current = false;
      passwordLogin.current = false;
      setBusy(false);
    }
  }
  async function loginAfterRegistration(phone: string, password: string, withGoogle: boolean) {
    const user = await login(phone, password);
    if (withGoogle && user && owner.current === user) setGoogleSignupUser(user);
    return !!user;
  }
  // Google sign-in for an account the marketer already linked (google.ts). Hidden until the server offers Google.
  const [google, setGoogle] = useState(false);
  useEffect(() => {
    if (session) return;
    let active = true;
    void googleAvailable().then((on) => { if (active) setGoogle(on); });
    return () => { active = false; };
  }, [session]);
  async function loginWithGoogle() {
    if (signing.current) return;
    signing.current = true;
    setBusy(true);
    fail("");
    try {
      await signInWithGoogle();
    } catch (e) {
      if (!(e instanceof GoogleCancelled)) fail(googleError((e as Error).message || ""));
    } finally {
      signing.current = false;
      setBusy(false);
    }
  }
  async function logout() {
    const current = owner.current;
    try {
      // Stop notifications for this account on this phone before the session ends.
      await push.disable();
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      setSavedLogin(false);
      setPreferPassword(false);
      await vault.remove("biometric-appearance").catch(()=>{});
      if (current) await vault.remove(cacheKey(current)).catch(() => {});
      // NatureCare Plus remembers the last place per account; it leaves with the account.
      if (current) { forgetPlusPlace(current); forgetGoals(current); await vault.remove(plusPlaceKey(current)).catch(() => {}); }
      // Nothing of this account's investment wallet stays in memory for the next account on this phone.
      if (current) forgetInvest(current);
    } catch (e) {
      throw Error(loginError((e as Error).message));
    }
  }
  async function loginWithBiometric() {
    if (signing.current) return;
    signing.current = true;
    setBusy(true);
    fail("");
    try {
      const tokens = await unlockBiometricLogin(server.sessionKey);
      const result = await client.auth.setSession(tokens);
      if (result.error || !result.data.session) throw Error("تعذّرت استعادة الجلسة. تحققي من الاتصال أو ادخلي بكلمة المرور.");
      biometricOwner.current = result.data.session.user.id;
    } catch (problem) {
      clearUnlock();
      const message = (problem as Error).message;
      fail(/cancel/i.test(message) ? "أُلغيت المصادقة. يمكنكِ استخدام كلمة المرور." : message);
    } finally {
      signing.current = false;
      setBusy(false);
    }
  }
  async function rememberLogin(enabled: boolean) {
    const { data } = await client.auth.getSession();
    if (!data.session || data.session.user.id !== owner.current) throw Error("أعيدي تسجيل الدخول أولاً.");
    const body = JSON.stringify(data.session);
    if (enabled) { await enableBiometricLogin(server.sessionKey, body); await vault.set("biometric-appearance",gateAppearance); }
    else {
      if (!await confirmOnDevice("تأكيد إيقاف حفظ الدخول بالبصمة")) throw Error("أُلغي التحقق.");
      await disableBiometricLogin(server.sessionKey, body);
    }
    setSavedLogin(enabled);
  }
  async function changeLock(scope: keyof LocalLocks, enabled: boolean) {
    const key = owner.current;
    if (!key || !await confirmOnDevice("التحقق لتغيير إعدادات القفل")) throw Error("أُلغي التحقق أو رمز الجهاز غير متاح.");
    if (key !== owner.current) throw Error("تغيّر الحساب.");
    const updated = { ...lockRef.current, [scope]: enabled };
    await vault.set("locks." + key, updated);
    lockRef.current = updated;
    setLocks(updated);
  }
  const leaveGate = () => { void logout().catch((problem: Error) => fail(problem.message)); };
  if (!authReady || !biometricReady) return <BrandLoading />;
  if (session && snapshot?.profile.must_change_password)
    return <ChangePasswordScreen name={snapshot.profile.name} onDone={() => reload().catch(() => {})} onLogout={leaveGate} />;
  const membership = snapshot?.profile.membership;
  const finishingGoogleSignup = !!session && session.user.id === googleSignupUser
    && (membership === "pending" || membership === "approved");
  if (session && snapshot?.profile.role === "marketer" && (membership !== "approved" || finishingGoogleSignup)) {
    return (
      <WaitingScreen
        key={session.user.id}
        name={snapshot.profile.name}
        team={snapshot.profile.team ?? null}
        membership={membership ?? null}
        busy={false}
        error={error}
        onRefresh={() => void reload().catch(() => {})}
        onLogout={leaveGate}
        onGoogleContinue={finishingGoogleSignup ? () => setGoogleSignupUser(null) : undefined}
      />
    );
  }
  if (session && (snapshot?.profile.membership === "approved" || (snapshot && ["supervisor","manager","deputy"].includes(snapshot.profile.role))) && !locks) return (
    <View style={{ padding: space.lg }}>
      {error ? <><Banner tone="warning" message={error} /><Button title="تسجيل الخروج" onPress={leaveGate} /></> : <BrandLoading />}
    </View>
  );
  if (session && (snapshot?.profile.membership === "approved" || (snapshot && ["supervisor","manager","deputy"].includes(snapshot.profile.role))) && locked) return <AccessGate
    appearance={gateAppearance} name={snapshot.profile.name} busy={busy} error={error} logout={leaveGate} unlock={() => {
      if (signing.current) return;
      signing.current = true; setBusy(true); fail("");
      void confirmOnDevice("فتح تطبيق NatureCare").then((ok) => {
        if (ok) { fail(""); setLocked(false); }
        else fail("أُلغي التحقق. يمكنك المحاولة مجدداً.");
      }).catch(() => fail("تعذّر التحقق من حماية الجهاز. أعيدي المحاولة."))
        .finally(() => { signing.current = false; setBusy(false); });
    }} />;
  if (session && snapshot && ["supervisor","manager","deputy"].includes(snapshot.profile.role) && locks)
    return <ThemeProvider value={gateAppearance}><View style={{flex:1}}><LeaderShop key={session.user.id} owner={session.user.id} canRequestAds={snapshot.profile.role === "supervisor"} catalog={snapshot.catalog}
      onAdsChanged={() => { void reload().catch(() => undefined); }} walletLock={locks.wallet} requireVerification={locks.payout}
      preserveMetaOnBackground={locks.app || locks.wallet} logout={leaveGate} /></View></ThemeProvider>;
  if (session && (snapshot?.profile.membership === "approved" || (snapshot && ["supervisor","manager","deputy"].includes(snapshot.profile.role))) && locks)
    return (
      <View style={{ flex: 1 }}>
        {!!error && <Banner tone="danger" message={error} />}
        <SessionEntry><Shell
          key={session.user.id}
          owner={session.user.id}
          initialAppearance={gateAppearance}
          onAppearance={(value)=>{setGateAppearance(value);if(savedLogin) void vault.set("biometric-appearance",value).catch(()=>{});}}
          {...snapshot}
          reload={reload}
          logout={logout}
          cachedAt={cachedAt}
          parts={parts}
          protection={{ saved: savedLogin, remember: rememberLogin, locks, setLock: changeLock }}
        /></SessionEntry>
      </View>
    );
  if (session && !snapshot) return error ? (
    <View style={{ flex: 1, justifyContent: "center", padding: space.lg }}>
      <Banner tone="warning" message={error} />
      <Button title="إعادة تحميل الحساب" loading={busy} onPress={() => void reload().catch(() => {})} />
      <Button title="تسجيل الخروج" variant="ghost" onPress={leaveGate} />
    </View>
  ) : (
    // The app's frame waits in the shell's own place (the same View and SessionEntry), so the shell takes over without a
    // second entrance; in the colours she chose on this phone.
    <View style={{ flex: 1 }}>
      {false}
      <SessionEntry><ThemeProvider value={gateAppearance}><ShellTemplate appearance={gateAppearance} /></ThemeProvider></SessionEntry>
    </View>
  );
  if (session)
    return (
      <WaitingScreen
        name={snapshot?.profile.name || ""}
        team={snapshot?.profile.team ?? null}
        membership={membership ?? null}
        busy={!snapshot && !error}
        error={error}
        onRefresh={() => void reload().catch(() => {})}
        onLogout={leaveGate}
      />
    );
  if (savedLogin && !preferPassword) return <AccessGate saved appearance={gateAppearance} busy={busy} error={error}
    unlock={() => void loginWithBiometric()} password={() => { fail(""); setPreferPassword(true); }} />;
  return <View style={{flex:1}}>
    <UpdateNotice />
    <AuthPages busy={busy} error={error} environment={server.label}
      onLogin={(phone,password)=>void login(phone,password)} onRegistered={loginAfterRegistration}
      onGoogle={google ? () => void loginWithGoogle() : undefined} />
  </View>;
}
installWebFontFallback();
export default function App() {
  const [loaded, fontError] = useFonts({
    Arabic: require("../../assets/fonts/Arabic-Regular.ttf"),
    ArabicBold: require("../../assets/fonts/Arabic-Bold.ttf"),
    Wordmark: require("../../assets/fonts/PlayfairDisplay-Bold.ttf"),
  });
  // The splash (logo on forest green) stays until the fonts are ready, so the first frame is the real screen.
  useEffect(() => {
    if (loaded || fontError) void SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, fontError]);
  const [chrome, setChrome] = useState({ page: color.ivory as string, dark: false, appearance: defaultAppearance });
  const report = useCallback((page: string, dark: boolean, appearance = defaultAppearance) => setChrome((c) => (
    c.page === page && c.dark === dark && c.appearance.theme === appearance.theme && c.appearance.textSize === appearance.textSize && c.appearance.corners === appearance.corners && c.appearance.icons === appearance.icons
      ? c : { page, dark, appearance }
  )), []);
  // The status bar area takes the colour of a brand bar drawn right under it (the catalogue's entry), else the page's.
  const [top, setTop] = useState<string>();
  const reportTop = useCallback((value?: string) => setTop(value), []);
  return (
    // Gesture Handler's root (owner's decision, 7 December 2026: drags that follow the finger on the UI thread). A
    // gesture inside a React Native Modal needs a root of its own there too, because a Modal is a separate window.
    <DiagnosticBoundary><GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>
      <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: chrome.page, direction: "ltr" }}>
        <TopInset color={top ?? chrome.page} />
        <StatusBar style={chrome.dark || top ? "light" : "dark"} />
        {(loaded || fontError) && <ThemeProvider value={chrome.appearance}><PreviewTools /></ThemeProvider>}
        <ThemeProvider value={chrome.appearance}><KitBridge><Chrome.Provider value={report}><ChromeTop.Provider value={reportTop}>
          {loaded || fontError ? <UpdateProvider production={server.production}><Home /></UpdateProvider> : <BrandLoading />}
        </ChromeTop.Provider></Chrome.Provider></KitBridge></ThemeProvider>
      </SafeAreaView>
    </SafeAreaProvider></GestureHandlerRootView></DiagnosticBoundary>
  );
}

/** The status bar's area, painted on its own so a brand bar under it can colour it. */
function TopInset({ color }: { color: string }) {
  const { top } = useSafeAreaInsets();
  return <View style={{ height: top, backgroundColor: color }} />;
}

/** Leaders use this app for personal purchases from the balance (#91): offered while the administration enables
 *  them, or while a held purchase still needs follow-up. A supervisor for whom the administration opened team
 *  challenges gets a home around it (goals/LeaderHome): «تحدّي الفريق — أهدافي — مشترياتي». Everyone else sees the
 *  shop, or its notice. «استثماري» sits above either, once the server opens the section for her. */
function LeaderShop({ owner, canRequestAds, catalog, onAdsChanged, walletLock, requireVerification, preserveMetaOnBackground, logout }: {
  owner: string; canRequestAds: boolean; catalog: Catalog; onAdsChanged: () => void;
  walletLock: boolean; requireVerification: boolean; preserveMetaOnBackground: boolean; logout: () => void;
}) {
  const [access, setAccess] = useState<{ open?: boolean; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const challenges = useResource("challenges", owner, loadChallengesPage);
  // «استثماري» for a supervisor: its entry shows only once the server opens the section for her; the section then takes
  // the screen with its own header and Back, and the shop (and the sign-out button) return when she leaves it.
  const [investing, setInvesting] = useState(false);
  const leaveInvest = useCallback(() => setInvesting(false), []);
  const [advertising, setAdvertising] = useState(false);
  const adsBack = useRef<(() => boolean) | null>(null);
  const registerAdsBack = useCallback((handler: (() => boolean) | null) => { adsBack.current = handler; }, []);
  const goBackFromAds = useCallback(() => { if (!adsBack.current?.()) setAdvertising(false); }, []);
  useEffect(() => {
    if (!advertising) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { goBackFromAds(); return true; });
    return () => listener.remove();
  }, [advertising, goBackFromAds]);
  // The same rules as a marketer's shell: her «hide amounts» setting applies here too, the wallet lock hides the
  // figure on the entry, and under that lock the section closes when the app goes to the background.
  const [hideAmounts, setHideAmounts] = useState(false);
  // Her «طريقة عرض الاستثمار» is kept with the same preferences, so the section opens on the view she chose last.
  const [investLayout, setInvestLayout] = useState<InvestLayout | null>(null);
  useEffect(() => {
    let current = true;
    void vault.get<{ hideAmounts?: boolean; storefront?: Partial<StorefrontOptions> }>("prefs." + owner).then((prefs) => {
      if (!current) return;
      setHideAmounts(!!prefs?.hideAmounts);
      setInvestLayout(readStorefrontOptions(prefs?.storefront).investLayout);
    }).catch(() => { if (current) setInvestLayout("cards"); });
    return () => { current = false; };
  }, [owner]);
  // One write after the other (each reads, decrypts and encrypts her preferences): two quick changes never land in the
  // wrong order, so the view she chose last is the one kept.
  const layoutWrites = useRef<Promise<void>>(Promise.resolve());
  const saveInvestLayout = useCallback((next: InvestLayout) => {
    setInvestLayout(next);
    const key = "prefs." + owner;
    layoutWrites.current = layoutWrites.current
      .then(() => vault.get<{ storefront?: Partial<StorefrontOptions> } & Record<string, unknown>>(key))
      .then((saved) => vault.set(key, { ...saved, storefront: { ...saved?.storefront, investLayout: next } }))
      .catch(() => {});
  }, [owner]);
  useEffect(() => {
    if (!walletLock) return;
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "background") return;
      adsMetaHandoff.suspend(owner);
      setInvesting(false);
      setAdvertising(false);
    });
    return () => listener.remove();
  }, [owner, walletLock]);
  const openAds = () => {
    void (walletLock ? confirmOnDevice("فتح التمويل الإعلاني") : Promise.resolve(true)).then((ok) => { if (ok) setAdvertising(true); }).catch(() => {});
  };
  const openInvest = () => {
    void (walletLock ? confirmOnDevice("فتح محفظة استثماراتي") : Promise.resolve(true)).then((ok) => { if (ok) setInvesting(true); }).catch(() => {});
  };
  useEffect(() => {
    let current = true;
    void personalOrders.context().then((context) => { if (current) setAccess({ open: personalShopOpen(context) }); })
      .catch((problem: Error) => { if (current) setAccess({ open: false, error: problem.message }); });
    return () => { current = false; };
  }, [owner, attempt]);
  if (advertising && canRequestAds) return <View style={{ flex: 1 }}>
    <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
      <IconButton icon={ChevronRight} label="رجوع" onPress={goBackFromAds} />
      <Txt kind="title" accessibilityRole="header" testID="ads-section-title">إعلاناتي</Txt>
    </View>
    <AdsRoot owner={owner} catalog={catalog} hidden={hideAmounts} requireVerification={requireVerification}
      preserveMetaOnBackground={preserveMetaOnBackground}
      registerBack={registerAdsBack} onChanged={onAdsChanged} />
  </View>;
  if (investing) return <InvestRoot owner={owner} initial={{ k: "hub" }} hidden={hideAmounts} requireVerification={requireVerification} onExit={leaveInvest}
    layout={investLayout} onLayout={saveInvestLayout} />;
  const shop = access.open === undefined ? <BrandLoading />
    : access.open ? <PersonalShop owner={owner} walletLock={walletLock} requireVerification={requireVerification} />
      : (
        <View style={{ flex: 1, justifyContent: "center", padding: space.lg, gap: space.sm }}>
          <Banner tone="info" message={access.error || personalUnavailable} />
          <Button title="إعادة المحاولة" variant="ghost" onPress={() => { setAccess({}); setAttempt((n) => n + 1); }} />
        </View>
      );
  // The first answer about challenges decides which of the two she sees; a read that failed leaves her where she was.
  if (challenges.data === undefined && challenges.loading) return <BrandLoading />;
  const sponsor = challenges.data?.enabled && challenges.data.role === "sponsor";
  return (
    <>
      {canRequestAds && <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}><AdsEntry owner={owner} open={openAds} turn={attempt} /></View>}
      {(sponsor || access.open !== undefined) && <LeaderInvestEntry owner={owner} hidden={hideAmounts || walletLock} onOpen={openInvest} />}
      <View style={{ flex: 1 }}>
        {sponsor ? <LeaderHome owner={owner} resource={challenges} walletLock={walletLock} requireVerification={requireVerification} shop={shop} /> : shop}
      </View>
      <Button title="تسجيل الخروج" variant="ghost" onPress={logout} />
    </>
  );
}
