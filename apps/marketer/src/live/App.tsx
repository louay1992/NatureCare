import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  ScrollView,
  View,
  Text,
} from "react-native";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { type Session } from "@supabase/supabase-js";
import { client, server, service, ServerError } from "./api";
import { localPhone, type Catalog, type Profile, type Order } from "./model";
import { Action, Card, Input, Label, s, green } from "./ui";
import { Workspace } from "./Workspace";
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
  const [phone, setPhone] = useState(""),
    [password, setPassword] = useState(""),
    [error, fail] = useState(""),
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
        setPassword("");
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
  async function login() {
    if (signing.current) return;
    signing.current = true;
    setBusy(true);
    fail("");
    try {
      const normalized = localPhone(phone);
      if (!/^09\d{8}$/.test(normalized) || !password)
        throw Error(
          "أدخلي رقم الموبايل وكلمة المرور المسجّلين في لوحة NatureCare.",
        );
      const { error } = await client.auth.signInWithPassword({
        email: normalized + "@sales.naturecare.local",
        password,
      });
      if (error) throw Error(loginError(error.message));
      setPassword("");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      signing.current = false;
      setBusy(false);
    }
  }
  async function logout() {
    try {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch (e) {
      fail(loginError((e as Error).message));
    }
  }
  if (!authReady) return <ActivityIndicator color={green} />;
  if (session && snapshot?.profile.membership === "approved")
    return (
      <View style={{ flex: 1 }}>
        {!!error && <Label>{error}</Label>}
        <Workspace
          key={session.user.id}
          owner={session.user.id}
          {...snapshot}
          reload={reload}
          logout={() => void logout()}
        />
      </View>
    );
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          s.section,
          { flexGrow: 1, justifyContent: "center" },
        ]}
      >
        <View style={s.hero}>
          <Text
            style={{
              textAlign: "right",
              color: "#e8c99a",
              fontSize: 22,
              fontFamily: "ArabicBold",
            }}
          >
            NatureCare
          </Text>
          <Label big light>
            تطبيق المسوّقة
          </Label>
          <Label light>
            {session
              ? snapshot?.profile.name || "حساب المبيعات"
              : "دخول المسوّقات"}
          </Label>
          {server.label ? <Label light>{server.label}</Label> : null}
        </View>
        <Card>
          {!session ? (
            <>
              <Input
                title="رقم الموبايل"
                autoComplete="username"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                placeholder="09••••••••"
              />
              <Input
                title="كلمة المرور"
                secureTextEntry
                autoComplete="current-password"
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={() => void login()}
              />
              <Action
                disabled={busy}
                title={busy ? "جارٍ الدخول…" : "تسجيل الدخول"}
                onPress={() => void login()}
              />
            </>
          ) : (
            <>
              {snapshot ? (
                <>
                  <Label big>
                    {snapshot.profile.team || "بانتظار تحديد الفريق"}
                  </Label>
                  <Label>
                    {(
                      {
                        pending:
                          "عضويتك بانتظار الموافقة. بعد اعتمادها تظهر المنتجات والطلبات.",
                        rejected: "لم تتم الموافقة على العضوية. راجعي المشرفة.",
                        suspended: "العضوية موقوفة. راجعي الإدارة.",
                      } as Record<string, string>
                    )[snapshot.profile.membership || ""] ||
                      "اطلبي من الإدارة ربط حسابك بفريق المبيعات."}
                  </Label>
                </>
              ) : (
                !error && <ActivityIndicator color={green} />
              )}
              <Action
                sub
                title="تحديث حالة الحساب"
                onPress={() => void reload().catch(() => {})}
              />
              <Action sub title="تسجيل الخروج" onPress={() => void logout()} />
            </>
          )}
          {!!error && <Label>{error}</Label>}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
export default function App() {
  const [loaded, fontError] = useFonts({
    Arabic: require("../../assets/fonts/Arabic-Regular.ttf"),
    ArabicBold: require("../../assets/fonts/Arabic-Bold.ttf"),
  });
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f4f7f1" }}>
        <StatusBar style="dark" />
        {loaded || fontError ? <Home /> : <ActivityIndicator color={green} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
