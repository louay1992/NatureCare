import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  View,
} from "react-native";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { Chrome } from "../design/Chrome";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { type Session } from "@supabase/supabase-js";
import { client, server, service, ServerError } from "./api";
import { type Catalog, type Profile, type Order } from "./model";
import { Banner } from "../design/kit";
import { color } from "../design/tokens";
import { Shell } from "./Shell";
import { UpdateNotice, UpdateProvider } from "./updates/Updates";
import { push } from "./push";
import { AuthScreen, ChangePasswordScreen, WaitingScreen } from "./AuthScreen";
import { RegisterScreen } from "./RegisterScreen";
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
type Snapshot = { profile: Profile; catalog: Catalog; orders: Order[] };
const empty: Catalog = {
  categories: [],
  products: [],
  provinces: [],
  areas: [],
};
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
  const [registering, setRegistering] = useState(false);
  const [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const owner = useRef(""),
    version = useRef(0),
    signing = useRef(false);
  const reload = useCallback(async () => {
    const user = owner.current;
    if (!user) return;
    const seq = ++version.current;
    try {
      const p = await service.profile();
      if (!p || p.role !== "marketer")
        throw new ServerError(
          "هذا التطبيق لحساب مسوّقة فعّال. راجعي نوع الحساب والاشتراك في اللوحة.",
          true,
        );
      const [catalog, orders] =
        p.membership === "approved"
          ? await Promise.all([service.catalog(), service.orders()])
          : [empty, []];
      if (seq === version.current && user === owner.current) {
        setSnapshot({ profile: p, catalog, orders });
        fail("");
      }
    } catch (e) {
      if (seq === version.current && user === owner.current) {
        if (e instanceof ServerError && e.definitive) setSnapshot(null);
        fail((e as Error).message);
      }
      throw e;
    }
  }, []);
  useEffect(() => {
    let active = true;
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      if (!active) return;
      const id = next?.user.id || "";
      if (owner.current !== id) {
        version.current++;
        owner.current = id;
        setSnapshot(null);
        fail("");
      }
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
      } else client.auth.stopAutoRefresh();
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
    void Promise.resolve()
      .then(() => (active ? reload() : undefined))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.user.id, reload]);
  async function login(normalized: string, password: string) {
    if (signing.current) return;
    signing.current = true;
    setBusy(true);
    fail("");
    try {
      const { error } = await client.auth.signInWithPassword({
        email: normalized + "@sales.naturecare.local",
        password,
      });
      if (error) throw Error(loginError(error.message));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      signing.current = false;
      setBusy(false);
    }
  }
  async function logout() {
    try {
      // Stop notifications for this account on this phone before the session ends.
      await push.disable();
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch (e) {
      throw Error(loginError((e as Error).message));
    }
  }
  const leaveGate = () => { void logout().catch((problem: Error) => fail(problem.message)); };
  if (!authReady) return <ActivityIndicator color={color.brand} />;
  if (session && snapshot?.profile.must_change_password)
    return <ChangePasswordScreen name={snapshot.profile.name} onDone={() => reload().catch(() => {})} onLogout={leaveGate} />;
  if (session && snapshot?.profile.membership === "approved")
    return (
      <View style={{ flex: 1 }}>
        {!!error && <Banner tone="danger" message={error} />}
        <Shell
          key={session.user.id}
          owner={session.user.id}
          {...snapshot}
          reload={reload}
          logout={logout}
        />
      </View>
    );
  const gate = session && snapshot;
  if (session)
    return (
      <WaitingScreen
        name={snapshot?.profile.name || ""}
        team={snapshot?.profile.team ?? null}
        membership={gate ? snapshot.profile.membership : null}
        busy={!snapshot && !error}
        error={error}
        onRefresh={() => void reload().catch(() => {})}
        onLogout={leaveGate}
      />
    );
  if (registering)
    return (
      <RegisterScreen
        onBack={() => setRegistering(false)}
        onRegistered={async (p, pw) => {
          setRegistering(false);
          await login(p, pw);
        }}
      />
    );
  return (
    <View style={{ flex: 1 }}>
      <UpdateNotice />
      <AuthScreen
        onRegister={() => setRegistering(true)}
        busy={busy}
        error={error}
        environment={server.label}
        onLogin={(p, pw) => void login(p, pw)}
      />
    </View>
  );
}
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
  const [chrome, setChrome] = useState({ page: color.ivory as string, dark: false });
  const report = useCallback((page: string, dark: boolean) => setChrome((c) => (c.page === page && c.dark === dark ? c : { page, dark })), []);
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: chrome.page, direction: "ltr" }}>
        <StatusBar style={chrome.dark ? "light" : "dark"} />
        <Chrome.Provider value={report}>
          {loaded || fontError ? <UpdateProvider production={server.production}><Home /></UpdateProvider> : <ActivityIndicator color={color.brand} />}
        </Chrome.Provider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
