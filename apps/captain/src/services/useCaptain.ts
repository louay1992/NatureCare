import { staggeredPoll } from "../../../../packages/naturecare-ui/src/staggeredPoll";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { applyNotificationPrivacy, keepStartTheme, native } from "./native";
import { reportAppVersion } from "./deviceReport";
import { isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import { api, client, AccessError, NetworkError, clearCaptainReferences } from "./api";
import { vault, authStorage } from "./vault";
import { createFieldDrafts, fieldKey, fieldScope, type FieldArchive } from "../domain/field-drafts";
import { reviewPackingDraft, type PackingDraft } from "../domain/packing";
import { planDraftKey } from "../domain/plan-draft";
import { push } from "./push";
import {
  launchCopy,
  readableOffline,
  leaseClock,
  leaseAge,
  localSubscriptionExpired,
} from "../domain/model";
import { loginProblem, type EntryProblem } from "../domain/entry";
import type { Snapshot, Subscription } from "../domain/types";
import {
  defaults,
  normalizePreferences,
  type Preferences,
} from "../domain/preferences";
import { reconcilePrepared, type Prepared } from "../domain/picking";
import { createRefreshQueue } from "./refreshQueue";
import { liveScope, ownsRead, checkOrderBase, changedNotice, type LiveScope } from "./liveRead";
import { liveBus, withPaymentSignals } from "./liveBus";
import {
  createController,
  createTransport,
  ordersMerge,
  ordersPlan,
  type Controller,
  type Lane,
  type LaneContext,
  type LaneResult,
  type LiveState,
  type RealtimeClientLike,
  type SignalKind,
} from "../../../../captain-live.js";
type Gate = "checking" | "offline" | "unavailable" | "access" | "expired";
const privateKey = (owner: string, key: string) =>
  "private:" + owner + ":" + key;
const syncInterval = 20_000;
// The live controller (captain-live.js) covers the data while it is joining, live, polling its digest or paused; the
// 20 s full refresh then stays off and returns only on an older server (legacy) or before a captain is known.
const covered = (s: LiveState) => s === "live" || s === "fallback" || s === "joining" || s === "paused";
const closed = (status: string) => status === "delivered" || status === "returned" || status === "cancelled";
// A list patched with one row read by id: null removes it, a known id is replaced in place, a new one goes first.
function upsert<T extends { id: string }>(list: T[], id: string, row: T | null | undefined, limit?: number) {
  const at = list.findIndex((x) => x.id === id);
  if (!row) return at < 0 ? list : list.filter((x) => x.id !== id);
  const next = at < 0 ? [row, ...list] : list.map((x, i) => (i === at ? row : x));
  return limit && next.length > limit ? next.slice(0, limit) : next;
}
function mergeNewest<T extends { id: string; created_at: string }>(list: T[], rows: T[], limit: number) {
  const by = new Map(list.map((x) => [x.id, x]));
  for (const r of rows) by.set(r.id, r);
  return [...by.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)).slice(0, limit);
}
// A notice tied to something outside the order list (peer transfers, stock handoffs and invoices, exchanges, deposits,
// withdrawals and other account work) refreshes the small "extras" reads; an order notice is covered by its order.
const refersBeyondOrder = (n: { order_id?: string | null; kind?: string } & Record<string, unknown>) =>
  ["peer_transfer_id", "peer_stock_request_id", "stock_transfer_id", "inventory_invoice_id", "exchange_id", "invest_deposit_id"]
    .some((k) => n[k] != null) || !n.order_id;

type ResumePoint={owner:string;captain:string;at:number;screen:"home"|"orders"|"stock";order?:string};
// Use one queue for snapshots, preparation and drafts so sign-out can drain
// outstanding writes. Coalesce queued keystrokes while a write is in flight.
function createLocalWriter() {
  let pending = Promise.resolve();
  function enqueue(write: () => Promise<void>) {
    const next = pending.then(write);
    pending = next.catch(() => {});
    return next;
  }
  let latest = 0;
  const field = createFieldDrafts((owner, value) => {
    const sequence = ++latest;
    const key = fieldKey(owner);
    return enqueue(async () => {
      if (sequence !== latest && value) return;
      if (value) await vault.set(key, value);
      else await vault.remove(key);
    });
  });
  return {
    field,
    drain: () => pending,
    persist: (key:string, value:unknown) => enqueue(() => vault.set(key,value)),
  };
}

export function useCaptain() {
  const [resumePoint,setPoint]=useState<ResumePoint>();
  const [accountEpoch, setAccountEpoch] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [loading, setLoading] = useState(true),
    [readonly, setReadonly] = useState(false),
    // The phone's own copy is on screen while the first full load of this launch reads (launchCopy).
    [opening, setOpening] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    // Why the last sign-in did not work; the sign-in says it in its own words.
    [entry, setEntry] = useState<EntryProblem | null>(null),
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
    clock = useRef({ start: 0, savedAt: 0, elapsed: 0 }),
    live = useRef<Controller | null>(null),
    liveState = useRef<LiveState>("off"),
    extrasAt = useRef(0),
    again = useRef(false),
    renewing = useRef(false),
    // The phone's copy as it was saved, while it (and no full load) is what the screen shows: its own lease, not the one
    // of this launch, decides whether it may stay when the load fails.
    phoneCopy = useRef<Snapshot | null>(null),
    // A full load failed while the screen kept data the server had confirmed: read-only until the server answers again.
    unconfirmed = useRef(false);
  const guard = useCallback((value: Gate | null) => {
    gateRef.current = value;
    setGate(value);
  }, []);
  const [{field,drain,persist}] = useState(createLocalWriter);
  const fieldState = useSyncExternalStore(field.subscribe,field.snapshot,field.snapshot);
  const activateDrafts = useCallback(async (s: Snapshot, session: Session | null, valid: () => boolean) => {
    if (!session || session.user.id !== s.owner) return;
    const id = fieldScope(s, session.user.last_sign_in_at);
    if (field.matches(id)) return;
    const archive = await vault.get<FieldArchive>(fieldKey(s.owner)).catch(() => null);
    if (valid()) field.open(id,s,packing.current,archive);
  }, [field]);
  const assign = useCallback((s: Snapshot | null) => {
    if (
      s &&
      (current.current?.owner !== s.owner ||
        clock.current.savedAt !== s.savedAt)
    )
      clock.current = leaseClock(s.savedAt);
    if (s?.keptAt === undefined) phoneCopy.current = null;
    if (!s) field.clear();
    else if (current.current?.orders !== s.orders) field.reconcile(s,packing.current);
    current.current = s;
    setSnapshot(s);
  }, [field]);
  const scope=snapshot?.owner,profile=snapshot?.captain.id;
  useEffect(()=>{
    if(!scope||!profile)return;
    let active=true;
    const key=privateKey(scope,"return");
    void vault.get<ResumePoint>(key).then(p=>{
      if(!active||!p||p.owner!==scope||p.captain!==profile)return;
      const age=Date.now()-p.at;
      if(age>=0&&age<900000&&["home","orders","stock"].includes(p.screen))setPoint(p);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[scope,profile]);
  const rememberPlace=useCallback((point:ResumePoint|null)=>{
    if(!scope||locked.current||current.current?.owner!==scope)return;
    if(!point)setPoint(undefined);
    void persist(privateKey(scope,"return"),point).catch(()=>{});
  },[scope,persist]);
  const discardSnapshot = useCallback(async (owner: string) => {
    field.clear();
    await drain();
    await vault.remove(fieldKey(owner));
    await vault.remove(privateKey(owner, "snapshot"));
    await vault.remove(privateKey(owner,"return"));
  }, [field, drain]);
  const clear = useCallback(async () => {
    clearCaptainReferences();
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
    setOpening(false);
    lastRenewal.current = 0;
    if (owner) {
      await drain();
      await vault.clearAccount(owner);
    }
  }, [assign, drain]);
  const refresh = useCallback(async (): Promise<boolean> => {
    if (locked.current) return false;
    if (flight.current) return flight.current;
    const generation = epoch.current;
    const snapshotRevision = revision.current;
    // A live patch (or his own afterCommit) that lands while this load reads makes its result older than the screen,
    // so the result is dropped; patched remembers it so the load runs once more instead of being lost (a pull to
    // refresh, the access re-check after an "access" signal).
    let patched = false;
    const fresh = () => {
      const ok = generation === epoch.current && snapshotRevision === revision.current && !locked.current;
      if (!ok && generation === epoch.current && !locked.current) patched = true;
      return ok;
    };
    const started = Date.now();
    // The full load answered: a slow read of the phone's copy must not put it over the server's data.
    let landed = false;
    // A launch with a copy on the phone: once the server confirmed the session, the subscription and the captain, the copy
    // opens at once, read-only and named as a copy, while the full load below reads. Nothing is decided on it, nothing is
    // written from it, and the live channel waits for that load (keptAt).
    const openCopy = async (session: Session, captain: Snapshot["captain"], subscription: Subscription) => {
      const wanted = () => !landed && !current.current && !blocked.current && generation === epoch.current && !locked.current;
      if (!wanted()) return;
      const [saved, preferences, packed] = await Promise.all([
        vault.get<Snapshot>(privateKey(session.user.id, "snapshot")).catch(() => null),
        vault.get("preferences:" + session.user.id).catch(() => null),
        vault.get<Prepared>(privateKey(session.user.id, "prepared")).catch(() => null),
      ]);
      const copy = saved && launchCopy(saved, { owner: session.user.id, captain, subscription, tokenUntil: Number(session.expires_at || 0) * 1000 });
      if (!saved || !copy || !wanted()) return;
      packing.current = packed || {};
      await activateDrafts(copy, session, wanted);
      if (!wanted()) return;
      savedPreferences.current = normalizePreferences(preferences);
      setPrefs(savedPreferences.current);
      setPrepared(packing.current);
      setReadonly(true);
      setError("");
      setStopped(null);
      setOpening(true);
      assign(copy);
      phoneCopy.current = saved;
      guard(null);
    };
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
        void openCopy(session, captain, subscription).catch(() => {});
        const data = await api.load(session, captain, subscription);
        landed = true;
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
        await activateDrafts(data,latest.data.session,fresh);
        if (!fresh()) return false;
        blocked.current = false;
        setPrepared(packing.current);
        setStopped(null);
        unconfirmed.current = false;
        setReadonly(!online.current);
        setOpening(false);
        setError("");
        assign(data);
        guard(null);
        extrasAt.current = started;
        // The live channel compares its next digest with this load.
        live.current?.loaded(started);
        // Keep verified online data available if the offline cache is slow or full.
        void persist(privateKey(data.owner, "snapshot"), data).catch(() => {});
        if (changed)
          void persist(privateKey(data.owner, "prepared"), reconciled).catch(() => {});
        return true;
      } catch (e) {
        landed = true;
        if (!fresh()) return false;
        const err = e instanceof Error ? e : Error("تعذّر الاتصال");
        const networkError =
          err instanceof NetworkError ||
          isAuthRetryableFetchError(err) ||
          /network|fetch|timeout|اتصال/i.test(err.message);
        // The phone's copy is judged by its own lease, never by the one this launch renewed to show it.
        const memory = phoneCopy.current ?? current.current;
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
          await activateDrafts(cached,session,fresh);
          if (!fresh()) return false;
          const confirmed = cached === current.current && cached.keptAt === undefined;
          unconfirmed.current = confirmed;
          setReadonly(true);
          setError("تُعرض آخر نسخة محفوظة؛ العمليات تحتاج اتصالًا");
          assign(confirmed ? cached : { ...cached, keptAt: cached.keptAt ?? cached.savedAt });
          if (!confirmed) phoneCopy.current = cached;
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
        landed = true;
        if (generation === epoch.current) { setLoading(false); setOpening(false); }
      }
    })();
    flight.current = work;
    let result: boolean;
    try {
      result = await work;
    } finally {
      if (flight.current === work) flight.current = null;
    }
    if (!result && patched && !again.current && generation === epoch.current && !locked.current) {
      again.current = true;
      try {
        return await refreshRef.current();
      } finally {
        again.current = false;
      }
    }
    return result;
  }, [activateDrafts, assign, clear, discardSnapshot, guard, persist]);
  const refreshAfterChange = useCallback(() => {
    refreshQueue.current ??= createRefreshQueue();
    return refreshQueue.current(() => flight.current, refresh);
  }, [refresh]);
  // A live read patches the snapshot in place. A full load in flight is awaited first; the patch then moves the
  // revision so a slower full load that read before this change cannot overwrite it.
  const patch = useCallback(
    async (token: LiveScope, update: (s: Snapshot) => Snapshot) => {
      const s = current.current;
      if (!s || !ownsRead(token, s, epoch.current) || locked.current || blocked.current || gateRef.current) return;
      const owner = token.owner;
      const next = update(s);
      if (next === s) return;
      revision.current++;
      if (next.notifications !== s.notifications) {
        const previous = new Map(s.notifications.map(n => [n.id, n]));
        const changed = next.notifications.filter(n => changedNotice(previous.get(n.id), n));
        if (changed.some(n => n.inventory_invoice_id)) liveBus.emit("invoices", null);
        if (changed.some(n => n.stock_transfer_id || n.peer_stock_request_id)) liveBus.emit("transfers", null);
        if (changed.some(n => /payment|expense|custody/.test(n.kind))) liveBus.emit("payments", null);
      }
      if (next.stock !== s.stock) liveBus.emit("stock", null);
      if (next.balance !== s.balance && JSON.stringify(next.balance)!==JSON.stringify(s.balance)) liveBus.emit("money", null);
      if (next.payments !== s.payments) liveBus.emit("payments", null);
      if (next.orders !== s.orders) {
        const previous=new Map(s.orders.map(o=>[o.id,o]));
        // The incentive reader cares about delivery outcomes, not a private sale, shipping or a changed phone number.
        const participates=(o:Snapshot["orders"][number])=>o.order_source!=="captain_sale"&&o.fulfillment_type!=="shipping";
        const relevant=next.orders.filter(participates);
        if(relevant.length!==s.orders.filter(participates).length ||
          relevant.some(o=>o.status!==previous.get(o.id)?.status))liveBus.emit("deliveries",null);
        const sales=next.orders.filter(o=>o.order_source==="captain_sale");
        if(sales.length!==s.orders.filter(o=>o.order_source==="captain_sale").length || sales.some(o=>o!==previous.get(o.id)))
          liveBus.emit("sales", null);
      }
      const updatedPacking = next.orders===s.orders ? packing.current : reconcilePrepared(next.orders, packing.current);
      if (updatedPacking !== packing.current && JSON.stringify(updatedPacking) !== JSON.stringify(packing.current)) {
        packing.current = updatedPacking;
        setPrepared(updatedPacking);
        void persist(privateKey(owner, "prepared"), updatedPacking).catch(() => {});
      }
      assign(next);
      void persist(privateKey(owner, "snapshot"), next).catch(() => {});
    },
    [assign, persist],
  );
  const refreshRef = useRef(refresh);
  const patchRef = useRef(patch);
  // The account context of a live read, or null when there is nothing to patch (signed out, gated, a full load
  // running: that load carries the change).
  const canRead = (token: LiveScope) => ownsRead(token, current.current, epoch.current) &&
    !locked.current && !blocked.current && !gateRef.current;
  const liveContext = async () => {
    const start = current.current;
    if (!start) return null;
    const token = liveScope(start, epoch.current);
    if (flight.current) await flight.current;
    const s = current.current;
    if (!s || !canRead(token)) return null;
    return { owner: s.owner, captain: s.captain, token };
  };
  const readExtras = async (owner: string, captain: string) => {
    const start = current.current;
    if (!start || start.owner !== owner || start.captain.id !== captain) return;
    const token = liveScope(start, epoch.current);
    if (!canRead(token)) return;
    extrasAt.current = Date.now();
    const extras = await api.extrasLane(captain);
    await patchRef.current(token, (x) => ({ ...x, ...extras }));
  };
  // The order lane through the helpers the web app shares (captain-live.js, tests/captain-live-model.test.cjs): the
  // ids newer than the list, from the changed rows and the open orders alike, read by id; an open order that left
  // him dropped; closed history kept to 200 as the full load keeps it.
  const readOrders = async (owner: string, captain: string, from: string | null) => {
    const start = current.current;
    if (!start || start.owner !== owner || start.captain.id !== captain) return;
    const token = liveScope(start, epoch.current);
    const delta = await api.ordersSince(from);
    if (!canRead(token)) return;
    checkOrderBase(start.orders, current.current?.orders);
    const plan = ordersPlan(current.current?.orders || [], delta);
    if (plan.full) {
      const [orders, balance] = await Promise.all([api.workingOrders(captain), api.balance(captain)]);
      if (!canRead(token)) return;
      checkOrderBase(start.orders, current.current?.orders);
      return patchRef.current(token, (x) => ({ ...x, orders, balance: balance ?? x.balance }));
    }
    const [rows, balance] = await Promise.all([Promise.all(plan.stale.map((id) => api.order(id, captain))), api.balance(captain)]);
    if (!canRead(token)) return;
    checkOrderBase(start.orders, current.current?.orders);
    await patchRef.current(token, (x) => ({
      ...x,
      orders: ordersMerge(x.orders, plan.stale, rows as (Snapshot["orders"][number] | null)[], delta.open, { closed }),
      balance: balance ?? x.balance,
    }));
  };
  const liveSignal = async (kind: SignalKind, id: string) => {
    const at = await liveContext();
    if (!at || !canRead(at.token)) return;
    const { owner, captain, token } = at;
    if (kind === "order") {
      const before = current.current?.orders.find(o => o.id === id);
      const [row, balance] = await Promise.all([api.order(id, captain.id), api.balance(captain.id)]);
      if (!canRead(token)) return;
      checkOrderBase(before, current.current?.orders.find(o => o.id === id));
      await patchRef.current(token, (x) => ({ ...x, orders: ordersMerge(x.orders, [id], [row as Snapshot["orders"][number] | null], null, { closed }), balance: balance ?? x.balance }));
    } else if (kind === "payment") {
      const [row, balance] = await Promise.all([api.payment(id, captain.id), api.balance(captain.id)]);
      await patchRef.current(token, (x) => ({ ...x, payments: upsert(x.payments, id, row as Snapshot["payments"][number] | null), balance: balance ?? x.balance }));
    } else if (kind === "price") {
      const row = await api.priceRequest(id, captain.id);
      await patchRef.current(token, (x) => ({ ...x, prices: upsert(x.prices, id, row) }));
    } else if (kind === "notice") {
      const row = await api.notice(id, captain.id);
      if (!canRead(token)) return;
      const previous = current.current?.notifications.find(n => n.id === id);
      await patchRef.current(token, (x) => ({ ...x, notifications: upsert(x.notifications, id, row, 150) }));
      if (!canRead(token)) return;
      if (!row || !changedNotice(previous, row)) return;
      if (refersBeyondOrder(row as unknown as Record<string, unknown>)) await readExtras(owner, captain.id);
      if (!canRead(token)) return;
      if (row.stock_transfer_id || row.inventory_invoice_id) {
        const stock = await api.stockLane(captain);
        await patchRef.current(token, (x) => ({ ...x, stock }));
      }
    } else if (kind === "express") liveBus.emit("express", id);
  };
  // Each lane is read on its own: one that fails is named back to the controller, which reads it again within one
  // fallback period from the same cursor, and never stops the others.
  const liveLanes = async (list: Lane[], ctx: LaneContext): Promise<LaneResult | void> => {
    const at = await liveContext();
    if (!at || !canRead(at.token)) return;
    const { owner, captain, token } = at;
    const failed: Lane[] = [];
    for (const lane of list) {
      try {
        if (!canRead(token)) return { failed: list };
        await readLane(lane, owner, captain, ctx, token);
      } catch {
        failed.push(lane);
      }
    }
    return { failed };
  };
  const readLane = async (lane: Lane, owner: string, captain: Snapshot["captain"], ctx: LaneContext, token: LiveScope) => {
    if (lane === "orders") await readOrders(owner, captain.id, ctx.from.orders ?? null);
    else if (lane === "payments") {
      const [rows, balance] = await Promise.all([api.paymentsSince(captain.id, ctx.from.payments ?? null), api.balance(captain.id)]);
      if (!canRead(token)) return;
      let payments = mergeNewest(current.current?.payments || [], rows, Number.MAX_SAFE_INTEGER);
      // A count the delta cannot explain (a payment removed or edited before the cursor): read the history again.
      if (ctx.digest?.payments && payments.length !== ctx.digest.payments.n) payments = await api.payments(captain.id);
      await patchRef.current(token, (x) => ({ ...x, payments, balance: balance ?? x.balance }));
    } else if (lane === "prices") {
      const rows = await api.pricesSince(captain.id, ctx.from.prices ?? null);
      await patchRef.current(token, (x) => ({ ...x, prices: mergeNewest(x.prices, rows, 300) }));
    } else if (lane === "notices") {
      const rows = await api.noticesSince(captain.id, ctx.from.notices ?? null);
      if (!canRead(token)) return;
      let notifications = mergeNewest(current.current?.notifications || [], rows, 150);
      // A count the delta cannot explain (a notice removed): read the newest 150 again (below the list's cap only).
      const n = ctx.digest?.notices?.n;
      if (typeof n === "number" && n < 150 && notifications.length !== n) notifications = await api.noticesSince(captain.id, null);
      await patchRef.current(token, (x) => ({ ...x, notifications }));
      if (canRead(token)) await readExtras(owner, captain.id);
    } else if (lane === "stock") {
      const stock = await api.stockLane(captain);
      await patchRef.current(token, (x) => ({ ...x, stock }));
    } else if (lane === "express") liveBus.emit("express", null);
  };
  const liveRef = useRef({ signal: liveSignal, lanes: liveLanes, readExtras, canRead });
  // The latest callbacks for the live controller and the async reads, kept after each render (never during it).
  useLayoutEffect(() => {
    refreshRef.current = refresh;
    patchRef.current = patch;
    liveRef.current = { signal: liveSignal, lanes: liveLanes, readExtras, canRead };
  });
  // The access check that renews the offline lease (token and 4-hour limit) without reloading every list: the live
  // channel keeps the lists current. Anything unexpected falls back to the full refresh, which gates the app.
  const renewLease = useCallback(async () => {
    const s = current.current;
    if (!s || renewing.current || locked.current) return;
    const token = liveScope(s, epoch.current);
    renewing.current = true;
    try {
      const auth = await client.auth.getSession();
      if (!ownsRead(token, current.current, epoch.current)) return;
      const session = auth.data.session;
      if (auth.error || !session || session.user.id !== s.owner) return void refreshRef.current();
      const subscription = await api.access();
      if (!ownsRead(token, current.current, epoch.current)) return;
      if (!subscription.allowed) return void refreshRef.current();
      await patchRef.current(token, (x) => ({ ...x, subscription, savedAt: Date.now(), tokenUntil: Number(session.expires_at || 0) * 1000 }));
      if (ownsRead(token, current.current, epoch.current)) {
        setReadonly(!online.current);
        if (online.current && unconfirmed.current) { unconfirmed.current = false; setError(""); }
      }
    } catch {
      if (ownsRead(token, current.current, epoch.current)) void refreshRef.current();
    } finally {
      renewing.current = false;
    }
  }, []);
  const renewLeaseRef = useRef(renewLease);
  // One controller for the life of the hook, made once after the first render (before any effect reads it); it joins
  // the private topic captain:<id> once a captain is known.
  const makeLiveController = () =>
    createController({
      clock: { now: Date.now, setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>), random: Math.random },
      // The private channel captain:<id> (captain-live.js, shared with the web app): joins wait for the socket's close and
      // the topic's previous channel, and the socket closes once no channel is left (no 25 s heartbeat in the background).
      transport: withPaymentSignals(createTransport(client as unknown as RealtimeClientLike)),
      reads: {
        async digest() {
          const scope = current.current && liveScope(current.current, epoch.current);
          const digest = await api.liveDigest();
          // The owner's 15-minute safety check also covers the small reads that have no fingerprint in the digest.
          const s = current.current;
          // The server answers again after a full load failed: the access check ends the read-only state by itself, and
          // this digest brings what moved meanwhile.
          if (unconfirmed.current && online.current && s && scope && liveRef.current.canRead(scope)) void renewLeaseRef.current();
          if (s && scope && liveRef.current.canRead(scope) && Date.now() - extrasAt.current >= 15 * 60_000) void liveRef.current.readExtras(s.owner, s.captain.id).catch(() => {});
          return digest;
        },
      },
      apply: {
        signal: (kind, id) => liveRef.current.signal(kind, id),
        lanes: (list, ctx) => liveRef.current.lanes(list, ctx),
        full: () => refreshRef.current(),
        revision: (kind, id) => (kind === "order" ? current.current?.orders.find((o) => o.id === id)?.tracking_revision : undefined),
      },
      onState(state) {
        liveState.current = state;
        liveBus.setState(state);
      },
    });
  useLayoutEffect(() => {
    if (live.current == null) live.current = makeLiveController();
  }, []);
  // The native notification service masks amounts unless the captain turned that off (lock-screen privacy).
  useEffect(() => applyNotificationPrivacy(prefs.hideNotificationAmounts), [prefs.hideNotificationAmounts]);
  const startsDark = snapshot ? prefs.theme === "night" : null;
  useEffect(() => { if (startsDark !== null) keepStartTheme(startsDark); }, [startsDark]);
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
      if (online.current && covered(liveState.current) && !localSubscriptionExpired(data, Date.now(), elapsed)) {
        void renewLease();
        return;
      }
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
      if (canSync() && online.current && !covered(liveState.current)) void refresh();
    }, syncInterval);
    const auth = client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setAccountEpoch(++epoch.current);
        blocked.current = false;
        guard(null);
        setStopped(null);
        void clear();
        setLoading(false);
      } else if (event === "TOKEN_REFRESHED" && covered(liveState.current)) {
        // The channel keeps the lists current: a token refresh only renews the access check and the lease.
        queueMicrotask(() => void renewLease());
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        queueMicrotask(() => void refresh());
      }
    });
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        field.expire();
        client.auth.startAutoRefresh();
        reportAppVersion(current.current?.owner);
        void NetInfo.refresh().catch(() => {});
        revalidate();
        // Back in front: the live controller rejoins and catches up with its digest instead of a full reload.
        if (covered(liveState.current)) live.current?.foreground(true);
        else void refresh();
      } else {
        client.auth.stopAutoRefresh();
        // Background: the channel and every live timer stop (no heartbeat, no poll).
        live.current?.foreground(false);
      }
    });
    const net = NetInfo.addEventListener((state) => {
      const connected =
        state.isConnected !== false && state.isInternetReachable !== false;
      const restored = !online.current && connected;
      online.current = connected;
      live.current?.online(connected);
      if (!connected && current.current) {
        setReadonly(true);
        revalidate();
      } else if (restored && canSync()) {
        if (gateRef.current && current.current) guard("checking");
        // The controller catches up when its channel is back; a gated or legacy app reloads as before.
        if (gateRef.current || !covered(liveState.current)) void refresh();
        else {
          setReadonly(false);
          if (unconfirmed.current) { unconfirmed.current = false; setError(""); }
        }
      }
    });
    const expiry = setInterval(() => {
      field.expire();
      if (canSync()) revalidate();
    }, 1000);
    return () => {
      stopPoll();
      clearInterval(expiry);
      auth.data.subscription.unsubscribe();
      app.remove();
      net();
    };
  }, [refresh, clear, guard, renewLease, field]);
  // Not from the phone's own copy: the channel compares its digest with a full load, and without one it would take the
  // server's state of now as already read and leave the copy on screen as if it were current. Until that load lands the
  // 20 s refresh above keeps asking.
  const captainId = snapshot && snapshot.keptAt === undefined ? snapshot.captain.id : undefined;
  // The captain's private Broadcast topic captain:<id> (20261220090000). Old servers answer the digest with "not
  // found": the controller then goes "legacy" and the 20 s refresh above takes over again, as before this change.
  useEffect(() => {
    const controller = live.current;
    if (!controller || !captainId) return;
    controller.foreground(AppState.currentState === "active");
    controller.online(online.current);
    controller.start(captainId);
    // An Express shift started or ended here: the digest names the new acceptance window at once.
    const off = liveBus.on((kind) => {
      if (kind === "shift") void controller.check();
    });
    return () => {
      off();
      controller.stop();
    };
  }, [captainId]);
  const login = async (id: string, password: string) => {
    if (mutation.current || locked.current) return;
    mutation.current = true;
    setBusy(true);
    setError("");
    setEntry(null);
    try {
      setAccountEpoch(++epoch.current);
      locked.current = true;
      if (flight.current) await flight.current;
      const signedIn = await api.login(id, password);
      // A new sign-in must never inherit a previous session, including on legacy
      // profiles without last_sign_in_at.
      field.clear();
      await drain();
      if (signedIn.user) await vault.remove(fieldKey(signedIn.user.id));
      await vault.remove("logged-out");
      locked.current = false;
      await refresh();
    } catch (e) {
      setEntry(loginProblem(e, online.current));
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
    setEntry(null);
    setBusy(true);
    setAccountEpoch(++epoch.current);
    setPoint(undefined);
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
      await drain();
      await authStorage.clear();
      if (owner) await vault.clearAccount(owner);
      locked.current = false;
      setBusy(false);
    }
  };
  const mutate = async <T>(
    work: () => Promise<T>,
    afterCommit?: (s: Snapshot) => Snapshot,
    touched?: { kind: SignalKind; id: string } | "patched",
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
      throw Error(opening ? "يجري تحديث بياناتك الآن. أعد المحاولة بعد لحظات." : "هذه العملية تحتاج اتصالًا وجلسة صالحة");
    mutation.current = true;
    setBusy(true);
    const generation = epoch.current;
    // True when the live channel will bring this change: with the touched row it waits for that row's signal (read
    // anyway after 5 s, and the channel is distrusted until a signal comes); without it a digest compare reads only the
    // lanes that moved. "patched": afterCommit already holds the whole change (a notice marked read).
    const ownChange = (t?: { kind: SignalKind; id: string } | "patched") =>
      liveState.current === "live" && !!live.current && (t === "patched" || !t || live.current.expect(t.kind, t.id));
    // His own write while live: the small reads beside the lists (withdrawals, operations, workbench, holds, peer
    // transfers) have no fingerprint in the digest and send him no notice, so they are read once here; the lists follow
    // the write's signal (touched) or one digest compare.
    const followLive = async () => {
      if (touched === "patched") return;
      const now = current.current;
      if (now && now.owner === s.owner) await liveRef.current.readExtras(now.owner, now.captain.id).catch(() => {});
      if (!touched) await live.current?.check();
    };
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
        // Live: his own write's signal brings the touched row (or the digest catches the rest); no full reload.
        if (!ownChange(touched)) void refreshAfterChange();
        else void followLive();
      } else if (ownChange(touched)) {
        await followLive();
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
      if (current.current?.owner === data.owner) {
        field.reconcile(current.current,packing.current);
        setPrepared(packing.current);
      }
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
    packingDraft:fieldState.packing,
    draftError:fieldState.error,
    readNote:field.read,
    keepNote:(order: Snapshot["orders"][number],text:string) => {
      const active=current.current;
      if (!active||active.owner!==scope||active.captain.id!==profile||epoch.current!==accountEpoch||
          locked.current||blocked.current||gateRef.current)return;
      const latest=active.orders.find(o=>o.id===order.id&&o.captain_id===profile);
      if (latest&&planDraftKey(latest)===planDraftKey(order))field.note(latest,text);
    },
    setPackingDraft:(draft:PackingDraft) => {
      const active=current.current;
      if (!active||active.owner!==scope||active.captain.id!==profile||epoch.current!==accountEpoch||
          locked.current||blocked.current||gateRef.current)return;
      if (Object.keys(draft).length && (active.orders!==snapshot?.orders || field.snapshot().packing!==fieldState.packing))return;
      field.pack(draft,active.orders);
    },
    applyPackingDraft:(draft:PackingDraft) => savePrepared(saved=>{
      field.expire();
      const active=current.current;
      if (!active||active.owner!==scope||active.captain.id!==profile||epoch.current!==accountEpoch||
          locked.current||field.snapshot().packing!==draft)
        throw Error("انتهت المسودة أو تغيّر الطلب. راجع القطع من جديد.");
      return reviewPackingDraft(draft,active.orders,saved);
    }),
    resumePoint:resumePoint?.owner===scope&&resumePoint?.captain===profile?resumePoint:undefined,rememberPlace,
    accountEpoch,
    snapshot,
    loading,
    readonly,
    opening,
    busy,
    error,
    entry,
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
