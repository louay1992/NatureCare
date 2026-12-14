import { staggeredPoll } from "../../../../packages/naturecare-ui/src/staggeredPoll";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { applyNotificationPrivacy, native } from "./native";
import { reportAppVersion } from "./deviceReport";
import { isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import { api, client, AccessError, NetworkError } from "./api";
import { vault, authStorage } from "./vault";
import { push } from "./push";
import {
  readableOffline,
  leaseClock,
  leaseAge,
  localSubscriptionExpired,
} from "../domain/model";
import type { Snapshot, Subscription } from "../domain/types";
import {
  defaults,
  normalizePreferences,
  type Preferences,
} from "../domain/preferences";
import { reconcilePrepared, type Prepared } from "../domain/picking";
import { createRefreshQueue } from "./refreshQueue";
type Gate = "checking" | "offline" | "unavailable" | "access" | "expired";
const privateKey = (owner: string, key: string) =>
  "private:" + owner + ":" + key;
const syncInterval = 20_000;

export function useCaptain() {
  const [accountEpoch, setAccountEpoch] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [loading, setLoading] = useState(true),
    [readonly, setReadonly] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [stopped, setStopped] = useState<Subscription | null>(null),
    [gate, setGate] = useState<Gate | null>(null),
    [prefs, setPrefs] = useState(defaults),
    [prepared, setPrepared] = useState<Prepared>({});
  const current = useRef<Snapshot | null>(null),
    epoch = useRef(0),
    revision = useRef(0),
    locked = useRef(false),
    flight = useRef<Promise<boolean> | null>(null),
    refreshQueue = useRef<ReturnType<typeof createRefreshQueue> | null>(null),
    mutation = useRef(false),
    online = useRef(true),
    blocked = useRef(false),
    lastRenewal = useRef(0),
    gateRef = useRef<Gate | null>(null),
    savedPreferences = useRef(defaults),
    packing = useRef<Prepared>({}),
    writes = useRef(Promise.resolve()),
    clock = useRef({ start: 0, savedAt: 0, elapsed: 0 });
  const guard = useCallback((value: Gate | null) => {
    gateRef.current = value;
    setGate(value);
  }, []);
  const assign = useCallback((s: Snapshot | null) => {
    if (
      s &&
      (current.current?.owner !== s.owner ||
        clock.current.savedAt !== s.savedAt)
    )
      clock.current = leaseClock(s.savedAt);
    current.current = s;
    setSnapshot(s);
  }, []);
  const persist = useCallback((key: string, value: unknown) => {
    const next = writes.current.then(() => vault.set(key, value));
    writes.current = next.catch(() => {});
    return next;
  }, []);
  const discardSnapshot = useCallback(async (owner: string) => {
    await writes.current;
    await vault.remove(privateKey(owner, "snapshot"));
  }, []);
  const clear = useCallback(async () => {
    const owner = current.current?.owner;
    // Auth expiry / account replacement also invalidate posted Android taps.
    // Avoid Supabase calls from the auth callback. Native sync retries offline.
    if (owner) void native?.clearPushBinding().catch(() => {});
    assign(null);
    packing.current = {};
    savedPreferences.current = defaults;
    setPrepared({});
    setPrefs(defaults);
    setReadonly(false);
    lastRenewal.current = 0;
    if (owner) {
      await writes.current;
      await vault.clearAccount(owner);
    }
  }, [assign]);
  const refresh = useCallback(async () => {
    if (locked.current) return false;
    if (flight.current) return flight.current;
    const generation = epoch.current;
    const snapshotRevision = revision.current;
    const fresh = () =>
      generation === epoch.current &&
      snapshotRevision === revision.current &&
      !locked.current;
    const work = (async () => {
      let session: Session | null = null;
      try {
        if (await vault.get("logged-out")) return false;
        const auth = await client.auth.getSession();
        if (!fresh()) return false;
        if (auth.error) throw auth.error;
        session = auth.data.session;
        if (!session) {
          blocked.current = false;
          guard(null);
          setStopped(null);
          await clear();
          return false;
        }
        if (current.current && current.current.owner !== session.user.id) {
          guard("checking");
          await clear();
          if (!fresh()) return false;
        }
        let subscription = await api.access();
        if (!fresh()) return false;
        if (!subscription.allowed) {
          // A denied response invalidates cached access even across a restart.
          blocked.current = true;
          guard("checking");
          await discardSnapshot(session.user.id);
          if (!fresh()) return false;
          if (
            subscription.reason === "session_refresh" &&
            Date.now() - lastRenewal.current > 60_000
          ) {
            lastRenewal.current = Date.now();
            const renewed = await client.auth.refreshSession();
            if (!fresh()) return false;
            if (renewed.error) throw renewed.error;
            if (
              !renewed.data.session ||
              renewed.data.session.user.id !== session.user.id
            )
              throw new AccessError("يلزم التحقق من الحساب");
            session = renewed.data.session;
            subscription = await api.access();
          }
          if (!fresh()) return false;
          if (!subscription.allowed) {
            setStopped(subscription);
            guard(null);
            return false;
          }
        }
        const captain = await api.profile(session);
        if (!fresh()) return false;
        const data = await api.load(session, captain, subscription);
        if (!fresh()) return false;
        const latest = await client.auth.getSession();
        if (!fresh()) return false;
        if (latest.error) throw latest.error;
        if (latest.data.session?.user.id !== data.owner)
          throw new AccessError("تغير الحساب أثناء التحقق");
        data.tokenUntil = Number(latest.data.session.expires_at || 0) * 1000;
        const oldOwner = current.current?.owner;
        if (oldOwner !== data.owner) {
          const [preferences, saved] = await Promise.all([
            vault.get("preferences:" + data.owner).catch(() => null),
            vault.get<Prepared>(privateKey(data.owner, "prepared")).catch(() => null),
          ]);
          if (!fresh()) return false;
          savedPreferences.current = normalizePreferences(preferences);
          setPrefs(savedPreferences.current);
          packing.current = saved || {};
        }
        const reconciled = reconcilePrepared(data.orders, packing.current);
        const changed =
          JSON.stringify(reconciled) !== JSON.stringify(packing.current);
        packing.current = reconciled;
        if (!readableOffline(data, data.owner)) {
          guard(localSubscriptionExpired(data) ? "expired" : "unavailable");
          return false;
        }
        blocked.current = false;
        setPrepared(packing.current);
        setStopped(null);
        setReadonly(!online.current);
        setError("");
        assign(data);
        guard(null);
        // Keep verified online data available if the offline cache is slow or full.
        void persist(privateKey(data.owner, "snapshot"), data).catch(() => {});
        if (changed)
          void persist(privateKey(data.owner, "prepared"), reconciled).catch(() => {});
        return true;
      } catch (e) {
        if (!fresh()) return false;
        const err = e instanceof Error ? e : Error("تعذّر الاتصال");
        const networkError =
          err instanceof NetworkError ||
          isAuthRetryableFetchError(err) ||
          /network|fetch|timeout|اتصال/i.test(err.message);
        const memory = current.current;
        let cached: Snapshot | null = null;
        if (networkError && !blocked.current) {
          cached =
            memory && (!session || memory.owner === session.user.id)
              ? memory
              : session
                ? await vault
                    .get<Snapshot>(privateKey(session.user.id, "snapshot"))
                    .catch(() => null)
                : null;
        }
        if (!fresh()) return false;
        const elapsed =
          cached && clock.current.savedAt === cached.savedAt
            ? leaseAge(clock.current)
            : 0;
        if (
          cached &&
          readableOffline(
            cached,
            session?.user.id ?? memory?.owner ?? "",
            Date.now(),
            elapsed,
          )
        ) {
          if (memory?.owner !== cached.owner) {
            const [preferences, saved] = await Promise.all([
              vault.get("preferences:" + cached.owner).catch(() => null),
              vault
                .get<Prepared>(privateKey(cached.owner, "prepared"))
                .catch(() => null),
            ]);
            if (!fresh()) return false;
            savedPreferences.current = normalizePreferences(preferences);
            setPrefs(savedPreferences.current);
            packing.current = saved || {};
            setPrepared(packing.current);
          }
          setReadonly(true);
          setError("تُعرض آخر نسخة محفوظة؛ العمليات تحتاج اتصالًا");
          assign(cached);
          guard(null);
        } else {
          if (err instanceof AccessError) {
            blocked.current = true;
            guard("checking");
            const owner = session?.user.id ?? memory?.owner;
            if (owner) await discardSnapshot(owner).catch(() => {});
            if (!fresh()) return false;
            guard("access");
          } else if (
            cached &&
            localSubscriptionExpired(cached, Date.now(), elapsed)
          ) {
            guard("expired");
          } else {
            guard(networkError ? "offline" : "unavailable");
          }
          setReadonly(true);
          setError("");
        }
        return false;
      } finally {
        if (generation === epoch.current) setLoading(false);
      }
    })();
    flight.current = work;
    try {
      return await work;
    } finally {
      if (flight.current === work) flight.current = null;
    }
  }, [assign, clear, discardSnapshot, guard, persist]);
  const refreshAfterChange = useCallback(() => {
    refreshQueue.current ??= createRefreshQueue();
    return refreshQueue.current(() => flight.current, refresh);
  }, [refresh]);
  // The native notification service masks amounts unless the captain turned that off (lock-screen privacy).
  useEffect(() => applyNotificationPrivacy(prefs.hideNotificationAmounts), [prefs.hideNotificationAmounts]);
  // Management sees which build each captain runs (console → الكباتن → إصدارات التطبيق).
  const owner = snapshot?.owner;
  useEffect(() => { if (!readonly) reportAppVersion(owner); }, [owner, readonly]);
  useEffect(() => {
    void refresh();
    const canSync = () => AppState.currentState === "active";
    const revalidate = () => {
      const data = current.current;
      if (!data || blocked.current || locked.current || gateRef.current) return;
      const elapsed = leaseAge(clock.current);
      if (readableOffline(data, data.owner, Date.now(), elapsed)) return;
      setReadonly(true);
      if (online.current) {
        guard("checking");
        void refresh();
      } else {
        guard(
          localSubscriptionExpired(data, Date.now(), elapsed)
            ? "expired"
            : "offline",
        );
      }
    };
    const stopPoll = staggeredPoll(() => {
      if (canSync() && online.current) void refresh();
    }, syncInterval);
    const auth = client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setAccountEpoch(++epoch.current);
        blocked.current = false;
        guard(null);
        setStopped(null);
        void clear();
        setLoading(false);
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        queueMicrotask(() => void refresh());
      }
    });
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        client.auth.startAutoRefresh();
        reportAppVersion(current.current?.owner);
        void NetInfo.refresh().catch(() => {});
        revalidate();
        void refresh();
      } else client.auth.stopAutoRefresh();
    });
    const net = NetInfo.addEventListener((state) => {
      const connected =
        state.isConnected !== false && state.isInternetReachable !== false;
      const restored = !online.current && connected;
      online.current = connected;
      if (!connected && current.current) {
        setReadonly(true);
        revalidate();
      } else if (restored && canSync()) {
        if (gateRef.current && current.current) guard("checking");
        void refresh();
      }
    });
    const expiry = setInterval(() => {
      if (canSync()) revalidate();
    }, 1000);
    return () => {
      stopPoll();
      clearInterval(expiry);
      auth.data.subscription.unsubscribe();
      app.remove();
      net();
    };
  }, [refresh, clear, guard]);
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
          if (online.current && AppState.currentState === "active" && current.current?.captain.id === captainId)
            void refreshAfterChange();
        },
      );
    channel.subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [captainId, refreshAfterChange]);
  const login = async (id: string, password: string) => {
    if (mutation.current || locked.current) return;
    mutation.current = true;
    setBusy(true);
    setError("");
    try {
      setAccountEpoch(++epoch.current);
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
    setAccountEpoch(++epoch.current);
    const owner = current.current?.owner;
    assign(null);
    setPrepared({});
    setPrefs(defaults);
    setStopped(null);
    guard(null);
    blocked.current = false;
    packing.current = {};
    savedPreferences.current = defaults;
    setLoading(false);
    try {
      await vault.set("logged-out", true);
      await push.unbind().catch(() => {});
      await client.auth.signOut({ scope: "local" }).catch(() => {});
    } finally {
      if (flight.current) await flight.current;
      await writes.current;
      await authStorage.clear();
      if (owner) await vault.clearAccount(owner);
      locked.current = false;
      setBusy(false);
    }
  };
  const mutate = async <T>(
    work: () => Promise<T>,
    afterCommit?: (s: Snapshot) => Snapshot,
  ) => {
    if (mutation.current) throw Error("انتظر اكتمال العملية الحالية");
    const s = current.current;
    if (
      !s ||
      readonly ||
      blocked.current ||
      gateRef.current ||
      !online.current ||
      !readableOffline(s, s.owner, Date.now(), leaseAge(clock.current))
    )
      throw Error("هذه العملية تحتاج اتصالًا وجلسة صالحة");
    mutation.current = true;
    setBusy(true);
    const generation = epoch.current;
    try {
      const result = await work();
      if (generation !== epoch.current)
        throw Error("تغير الحساب أثناء العملية");
      if (afterCommit && current.current?.owner === s.owner) {
        revision.current++;
        const next = afterCommit(current.current);
        const updatedPacking = reconcilePrepared(next.orders, packing.current);
        if (
          JSON.stringify(updatedPacking) !== JSON.stringify(packing.current)
        ) {
          packing.current = updatedPacking;
          setPrepared(updatedPacking);
          void persist(privateKey(s.owner, "prepared"), updatedPacking).catch(
            () => {},
          );
        }
        assign(next);
        void refreshAfterChange();
      } else {
        if (flight.current) await flight.current;
        await refresh();
      }
      return result;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  const savePreferences = async (changes: Partial<Preferences>) => {
    const owner = current.current?.owner;
    if (!owner) return;
    const previous = savedPreferences.current;
    const normalized = normalizePreferences({ ...previous, ...changes });
    const preferenceKeys = Object.keys(normalized) as (keyof Preferences)[];
    if (preferenceKeys.every((key) => previous[key] === normalized[key])) return;
    savedPreferences.current = normalized;
    try {
      await persist("preferences:" + owner, normalized);
      // Publish the saved preferences only after persistence succeeds. A failed optimistic round-trip can make the
      // editor mistake its attempted draft for an unchanged one and discard it before showing the retry message.
      if (current.current?.owner === owner && savedPreferences.current === normalized) setPrefs(normalized);
    } catch (e) {
      if (
        current.current?.owner === owner &&
        savedPreferences.current === normalized
      ) {
        savedPreferences.current = previous;
        setPrefs(previous);
      }
      throw e;
    }
  };
  const savePrepared = async (update: (p: Prepared) => Prepared) => {
    const data = current.current;
    if (
      !data ||
      readonly ||
      blocked.current ||
      gateRef.current ||
      !online.current ||
      !readableOffline(data, data.owner, Date.now(), leaseAge(clock.current))
    )
      throw Error("تأكيد التجهيز يحتاج اتصالًا ببيانات الطلب الحالية");
    const previous = packing.current;
    const next = update(previous);
    packing.current = next;
    try {
      await persist(privateKey(data.owner, "prepared"), next);
      if (current.current?.owner === data.owner) setPrepared(packing.current);
    } catch (e) {
      if (packing.current === next) packing.current = previous;
      throw e;
    }
  };
  const validateAccount = useCallback(async (owner: string, captain: string, generation: number) => {
    if (epoch.current !== generation || await vault.get("logged-out")) return false;
    const result = await client.auth.getSession();
    return !result.error && result.data.session?.user.id === owner && epoch.current === generation &&
      current.current?.owner === owner && current.current.captain.id === captain &&
      !blocked.current && !gateRef.current;
  }, []);
  return {
    validateAccount,
    accountEpoch,
    snapshot,
    loading,
    readonly,
    busy,
    error,
    stopped,
    gate,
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
