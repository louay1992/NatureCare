import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { api, client, AccessError, NetworkError } from "./api";
import { vault, authStorage } from "./vault";
import { push } from "./push";
import { readableOffline } from "../domain/model";
import type { Snapshot, Subscription } from "../domain/types";
import {
  defaults,
  normalizePreferences,
  type Preferences,
} from "../domain/preferences";
import { reconcilePrepared, type Prepared } from "../domain/picking";
export function useCaptain() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [loading, setLoading] = useState(true),
    [readonly, setReadonly] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [stopped, setStopped] = useState<Subscription | null>(null),
    [prefs, setPrefs] = useState(defaults),
    [prepared, setPrepared] = useState<Prepared>({});
  const current = useRef<Snapshot | null>(null),
    epoch = useRef(0),
    locked = useRef(false),
    flight = useRef<Promise<void> | null>(null),
    mutation = useRef(false),
    online = useRef(true),
    clock = useRef({ start: 0, savedAt: 0 });
  const assign = (s: Snapshot | null) => {
    current.current = s;
    setSnapshot(s);
    if (s && clock.current.savedAt !== s.savedAt)
      clock.current = { start: performance.now(), savedAt: s.savedAt };
  };
  const privateKey = (owner: string, key: string) =>
    "private:" + owner + ":" + key;
  const clear = useCallback(async () => {
    const owner = current.current?.owner;
    assign(null);
    setPrepared({});
    setPrefs(defaults);
    if (owner) await vault.clearAccount(owner);
  }, []);
  const refresh = useCallback(async () => {
    if (locked.current) return;
    if (flight.current) return flight.current;
    const generation = epoch.current;
    const work = (async () => {
      try {
        if (await vault.get("logged-out")) return;
        const session = (await client.auth.getSession()).data.session;
        if (!session) {
          if (generation === epoch.current) assign(null);
          return;
        }
        const subscription = await api.access();
        if (generation !== epoch.current) return;
        if (!subscription.allowed) {
          setStopped(subscription);
          await clear();
          return;
        }
        const captain = await api.profile(session);
        const data = await api.load(session, captain, subscription);
        if (generation !== epoch.current || locked.current) return;
        const oldOwner = current.current?.owner;
        if (oldOwner && oldOwner !== data.owner) await clear();
        setStopped(null);
        setReadonly(false);
        setError("");
        await vault.set(privateKey(data.owner, "snapshot"), data);
        if (oldOwner !== data.owner) {
          const [preferences, packing] = await Promise.all([
            vault.get("preferences:" + data.owner),
            vault.get<Prepared>(privateKey(data.owner, "prepared")),
          ]);
          if (generation !== epoch.current) return;
          setPrefs(normalizePreferences(preferences));
          const reconciled = reconcilePrepared(data.orders, packing || {});
          await vault.set(privateKey(data.owner, "prepared"), reconciled);
          if (generation !== epoch.current || locked.current) return;
          setPrepared(reconciled);
        } else {
          const packing = await vault.get<Prepared>(
            privateKey(data.owner, "prepared"),
          );
          const reconciled = reconcilePrepared(data.orders, packing || {});
          await vault.set(privateKey(data.owner, "prepared"), reconciled);
          if (generation !== epoch.current || locked.current) return;
          setPrepared(reconciled);
        }
        if (generation === epoch.current && !locked.current) assign(data);
      } catch (e) {
        if (generation !== epoch.current || locked.current) return;
        const err = e instanceof Error ? e : Error("تعذّر الاتصال");
        if (err instanceof AccessError) {
          await clear();
          setError(err.message);
          return;
        }
        const session = (await client.auth.getSession()).data.session;
        const cached = session
          ? current.current ||
            (await vault.get<Snapshot>(privateKey(session.user.id, "snapshot")))
          : null;
        if (
          cached &&
          session &&
          readableOffline(
            cached,
            session.user.id,
            Date.now(),
            clock.current.savedAt === cached.savedAt
              ? performance.now() - clock.current.start
              : 0,
          ) &&
          (err instanceof NetworkError ||
            /network|fetch|timeout|اتصال/i.test(err.message))
        ) {
          const [p, k] = await Promise.all([
            vault.get("preferences:" + cached.owner),
            vault.get<Prepared>(privateKey(cached.owner, "prepared")),
          ]);
          if (generation === epoch.current && !locked.current) {
            setPrefs(normalizePreferences(p));
            setPrepared(k || {});
            setReadonly(true);
            setError("تُعرض آخر نسخة محفوظة؛ العمليات تحتاج اتصالًا");
            assign(cached);
          }
        } else {
          if (cached) await clear();
          setError(err.message);
        }
      } finally {
        if (generation === epoch.current) setLoading(false);
      }
    })();
    flight.current = work;
    try {
      await work;
    } finally {
      if (flight.current === work) flight.current = null;
    }
  }, [clear]);
  useEffect(() => {
    void refresh();
    const interval = setInterval(() => {
      if (AppState.currentState === "active") void refresh();
    }, 20000);
    const auth = client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        epoch.current++;
        void clear();
        setLoading(false);
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")
        queueMicrotask(() => void refresh());
    });
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        client.auth.startAutoRefresh();
        void refresh();
      } else client.auth.stopAutoRefresh();
    });
    const net = NetInfo.addEventListener((s) => {
      online.current =
        s.isConnected !== false && s.isInternetReachable !== false;
      if (!online.current && current.current) setReadonly(true);
      else if (online.current) void refresh();
    });
    const expiry = setInterval(() => {
      const s = current.current;
      if (
        s &&
        !readableOffline(
          s,
          s.owner,
          Date.now(),
          performance.now() - clock.current.start,
        )
      ) {
        setStopped({
          ...s.subscription,
          allowed: false,
          reason:
            s.subscription.expires_at &&
            Date.parse(s.subscription.expires_at) <= Date.now()
              ? "expired"
              : "session_refresh",
        });
        void clear();
      }
    }, 1000);
    return () => {
      clearInterval(interval);
      clearInterval(expiry);
      auth.data.subscription.unsubscribe();
      app.remove();
      net();
    };
  }, [refresh, clear]);
  const captainId = snapshot?.captain.id;
  useEffect(() => {
    if (!captainId) return;
    const channel = client.channel("captain-native-" + captainId);
    for (const table of [
      "orders",
      "captain_payments",
      "price_requests",
      "notifications",
    ])
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          void refresh();
        },
      );
    channel.subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [captainId, refresh]);
  const login = async (id: string, password: string) => {
    if (mutation.current || locked.current) return;
    mutation.current = true;
    setBusy(true);
    setError("");
    try {
      epoch.current++;
      locked.current = true;
      if (flight.current) await flight.current;
      await api.login(id, password);
      await vault.remove("logged-out");
      locked.current = false;
      await refresh();
    } catch {
      setError("فشل الدخول: تحقق من رقم الموبايل وكلمة المرور");
    } finally {
      mutation.current = false;
      locked.current = false;
      setBusy(false);
      setLoading(false);
    }
  };
  const logout = async () => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    epoch.current++;
    const owner = current.current?.owner;
    assign(null);
    setPrepared({});
    setPrefs(defaults);
    setStopped(null);
    setLoading(false);
    try {
      await vault.set("logged-out", true);
      await push.unbind().catch(() => {});
      await client.auth.signOut({ scope: "local" }).catch(() => {});
    } finally {
      if (flight.current) await flight.current;
      await authStorage.clear();
      if (owner) await vault.clearAccount(owner);
      locked.current = false;
      setBusy(false);
    }
  };
  const mutate = async <T>(work: () => Promise<T>) => {
    if (mutation.current) throw Error("انتظر اكتمال العملية الحالية");
    const s = current.current;
    if (
      !s ||
      readonly ||
      !online.current ||
      !readableOffline(
        s,
        s.owner,
        Date.now(),
        performance.now() - clock.current.start,
      )
    )
      throw Error("هذه العملية تحتاج اتصالًا وجلسة صالحة");
    mutation.current = true;
    setBusy(true);
    const generation = epoch.current;
    try {
      const result = await work();
      if (generation !== epoch.current)
        throw Error("تغير الحساب أثناء العملية");
      if (flight.current) await flight.current;
      await refresh();
      return result;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  const savePreferences = async (p: Preferences) => {
    const owner = current.current?.owner;
    if (!owner) return;
    const normalized = normalizePreferences(p);
    await vault.set("preferences:" + owner, normalized);
    if (current.current?.owner === owner) setPrefs(normalized);
  };
  const savePrepared = async (p: Prepared) => {
    const owner = current.current?.owner;
    if (!owner || readonly || !online.current)
      throw Error("تأكيد التجهيز يحتاج اتصالًا ببيانات الطلب الحالية");
    await vault.set(privateKey(owner, "prepared"), p);
    if (current.current?.owner === owner) setPrepared(p);
  };
  return {
    snapshot,
    loading,
    readonly,
    busy,
    error,
    stopped,
    prefs,
    prepared,
    refresh,
    login,
    logout,
    mutate,
    savePreferences,
    savePrepared,
  };
}
