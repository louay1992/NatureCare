// Cash withdrawal requests assigned to the captain: the full amount, what he pays, his fee, and whether his custody
// covers the full amount. Delivery is a deliberate hold; the receipt shows custody before and after.
import { Pull, type Refresh } from "./motion";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Linking, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { ease, landRun } from "@naturecare/ui";
import { Button, Card, Empty, Icon, RtlStrip, Sheet, StatusBadge, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { CustodyFab } from "./Odometer";
import { outstandingPickups, rememberPickup } from "../services/pickupAttempts";
import { pickupAttempt, sameAttempt, type PickupAttempt } from "../domain/pickupReceipt";
import { api } from "../services/api";
import { pickupStates, type PickupPage, type PickupRow, type PickupState } from "../domain/operations34";
import { HoldToConfirm } from "./DeliveryConfirm";
import { date, money } from "../domain/model";
import { withdrawalCheck, withdrawalStages } from "../domain/operations";
import type { Preferences } from "../domain/preferences";
import type { Withdrawal, WithdrawalBook, WithdrawalReceipt } from "../domain/types";
import { ListLoading } from "./Loading";
import { PeerRecipientMark } from "./PeerMotion";

type Peer = { id: string; name: string };

type Stage = keyof typeof withdrawalStages;

export function WithdrawalsScreen({
  scope,
  book,
  currency,
  prefs,
  readonly,
  busy,
  refresh,
  onStage,
  onCancel,
  onAssign,
  onDeliver,
  hideBalance,
  onOpenAccount,
}: {
  scope: string;
  book: WithdrawalBook | undefined;
  currency: string;
  prefs: Preferences;
  readonly: boolean;
  busy: boolean;
  refresh?: Refresh;
  onStage: (w: Withdrawal, stage: Stage, note: string) => Promise<void>;
  onCancel: (w: Withdrawal, reason: string) => Promise<void>;
  onAssign: (w: Withdrawal, peer: Peer, note: string) => Promise<void>;
  onDeliver: (w: Withdrawal) => Promise<WithdrawalReceipt | void>;
  hideBalance: boolean;
  onOpenAccount?: () => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [filter, setFilter] = useState<PickupState>(()=>book?.open.find(w=>!w.stage)?"new":book?.open[0]?.stage||"new"),
    [page, setPage] = useState<PickupPage | null | undefined>(undefined),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [receipt, setReceipt] = useState<{ posted: WithdrawalReceipt; attempt: PickupAttempt } | null>(null),
    [attempts, setAttempts] = useState<PickupAttempt[] | null>(null),
    [recoveryError, setRecoveryError] = useState(""),
    [leaving, setLeaving] = useState<string | null>(null),
    [shown, setShown] = useState<number | null>(null),
    [drop, setDrop] = useState<{ id: number; amount: number } | null>(null),
    [flyer, setFlyer] = useState<{ amount: number; from: { x: number; y: number } } | null>(null);
  const [fab, setFab] = useState<{ x: number; y: number } | null>(null);
  const fly = useAnimatedValue(0);
  const read = useRef(0);
  // Every state in one screen (3.4): the server pages by state with counts; an older server falls back to the book.
  const load = useCallback(async (state: PickupState) => {
    const n = ++read.current;
    setLoading(true);
    setError("");
    try {
      const p = await api.pickups(state);
      if (n === read.current) setPage(p ?? null);
    } catch (e) {
      if (n === read.current) setError((e as Error).message);
    } finally {
      if (n === read.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (readonly) return;
    queueMicrotask(() => void load(filter));
  }, [filter, load, readonly, book]);
  // Check again when a refresh or reconnect gives us a new book. A killed process
  // leaves only an encrypted receipt lookup. No effect ever submits a payment.
  useEffect(() => {
    if (busy || leaving || receipt) return;
    let active = true;
    async function recover() {
      const pending = await outstandingPickups(scope);
      if (!active) return;
      setAttempts(pending);
      setRecoveryError("");
      if (readonly) return;
      for (const attempt of pending) {
        const posted = await api.pickupReceipt(attempt).catch(() => null);
        if (!active) return;
        if (posted) {
          setReceipt({ posted, attempt });
          return;
        }
      }
    }
    void recover().catch(() => {
      if (active) {
        setAttempts(null);
        setRecoveryError("تعذّرت قراءة المحاولات السابقة. لا تدفع مجدداً وراجع الإدارة.");
      }
    });
    return () => { active = false; };
  }, [scope, readonly, book, busy, leaving, receipt]);
  const dismiss = async () => {
    if (!receipt) return;
    try {
      await rememberPickup(scope, receipt.attempt, true);
      setAttempts(old => old?.filter(w => w.id !== receipt.attempt.id) ?? null);
    } catch {
      setRecoveryError("تعذّر حفظ إغلاق الإيصال. المبلغ مسجّل، لا تدفع مجدداً.");
    }
    setReceipt(null);
  };
  const fallback = useMemo<PickupPage | null>(() => {
    if (!book) return null;
    const open = book.open.map((w) => ({ ...w, state: (w.stage || "new") as PickupState }));
    const done = book.done.map((d) => ({ ...d, state: "delivered" as PickupState, requested_at: d.delivered_at, decided_at: d.delivered_at, stage: null } as unknown as PickupRow));
    const all = [...open, ...done] as PickupRow[];
    const counts: Partial<Record<PickupState, number>> = {};
    for (const r of all) counts[r.state] = (counts[r.state] || 0) + 1;
    const rows = all.filter((r) => r.state === filter);
    return { custody: book.custody, currency, counts, total: rows.length, rows };
  }, [book, filter, currency]);
  const view = page || fallback;
  const custody = shown ?? Number(view?.custody ?? book?.custody ?? 0);
  const deliver = async (w: Withdrawal, from?: { x: number; y: number }) => {
    const attempt = pickupAttempt(w);
    const previous = attempts?.find(a => a.id === w.id);
    if (!attempts || (previous && !sameAttempt(previous, attempt))) return;
    if (!previous) setAttempts([...attempts, attempt]);
    const r = await onDeliver(w);
    if (!r) return;
    // The card closes and jumps to the counter; the counter rolls down by the full amount; then the receipt.
    setShown(Number(r.custody_before));
    setLeaving(w.id);
    if (motion && from && fab) {
      setFlyer({ amount: Number(w.amount), from });
      fly.setValue(0);
      // His custody and the receipt wait for the flight, so they come even if the phone never reports its end.
      landRun(Animated.timing(fly, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== "web" }), () => {
        setFlyer(null);
        setShown(Number(r.custody_after));
        setDrop({ id: Date.now(), amount: Number(w.amount) });
        setTimeout(() => { setReceipt({ posted: r, attempt }); setLeaving(null); setShown(null); void load(filter); }, motion ? 1300 : 0);
      }, 650);
    } else {
      setShown(Number(r.custody_after));
      setDrop({ id: Date.now(), amount: Number(w.amount) });
      setTimeout(() => { setReceipt({ posted: r, attempt }); setLeaving(null); setShown(null); void load(filter); }, motion ? 900 : 0);
    }
  };
  if (!book && page === null)
    return (
      <Pull refresh={refresh}><ScrollView contentContainerStyle={s.content}>
        <Text accessibilityRole="header" style={s.pageTitle}>طلبات القبض</Text>
        <Empty title="طلبات القبض غير متاحة بعد" detail="تظهر هنا عندما تفعّلها الإدارة على الخادم." />
      </ScrollView></Pull>
    );
  const counts = view?.counts || {};
  const anyVisible = Object.values(counts).some(c => Number(c)>0);
  return (
    <View style={{ flex: 1 }}>
    <Pull refresh={refresh ? { ...refresh, onRefresh: () => { refresh.onRefresh(); void load(filter); } } : undefined}>
    <ScrollView contentContainerStyle={[s.content, { paddingBottom: 16 }]} keyboardShouldPersistTaps="handled">
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Text accessibilityRole="header" style={s.pageTitle}>طلبات القبض</Text>
        {loading && <Text style={[s.muted, { fontSize: 13 }]}>جارٍ التحديث…</Text>}
      </View>
      {/* Every state in one place; the chosen one fills, each with its count. */}
      <RtlStrip fade={colors.bg} contentContainerStyle={[s.row, { paddingVertical: 3 }]}>
        {pickupStates.filter((entry):entry is [PickupState,string] => entry[0]!=="all")
          .filter(([k]) => k === filter || Number(counts[k] || 0) > 0 || ["new", "in_progress", "no_answer", "delivered"].includes(k)).map(([k, label]) => {
          const n = Number(counts[k] || 0), on = filter === k;
          return (
            <Pressable key={k} testID={"pickup-filter-" + k} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label} ${n}`}
              onPress={() => {if(on)return;read.current++;setPage(undefined);setError("");setLoading(!readonly);setFilter(k);}}
              style={[s.chip, { minHeight:48,backgroundColor: on ? colors.action : colors.card, borderWidth: 1, borderColor: on ? colors.navy : colors.border }]}>
              <Text style={{ fontWeight: "700", fontSize: 14, color: on ? "#fff" : colors.text }}>{label}</Text>
              <Text style={{ backgroundColor: on ? "rgba(255,255,255,.25)" : colors.soft, color: on ? "#fff" : colors.text, borderRadius: 10, paddingHorizontal: 7, fontSize: 13 }}>{n}</Text>
            </Pressable>
          );
        })}
      </RtlStrip>
      {!!recoveryError && <Text accessibilityRole="alert" style={{ color: colors.red }}>{recoveryError}</Text>}
      {!!attempts?.length && !busy && !leaving && !receipt && (
        <Text accessibilityRole="alert" testID="pickup-review" style={{ color: colors.red }}>
          لديك محاولة صرف سابقة للطلب {attempts.map(w => "#" + w.request_no).join("، ")}. لا تدفع مجدداً. حدّث السجل وراجع الإدارة إن لم يظهر الإيصال.
        </Text>
      )}
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
      {!view || (loading && !view.rows.length && page === undefined) ? (
        <ListLoading label="جارٍ تحميل طلبات القبض" count={2} lines={3} />
      ) : !view.rows.length ? (
        <Empty title={anyVisible?"لا طلبات في هذه الحالة":"لا طلبات قبض معك الآن"} detail={anyVisible?"اختر حالة أخرى من الشريط أعلاه.":"تظهر طلبات منطقتك هنا عند إسنادها إليك."} />
      ) : (
        view.rows.map((w) => ["delivered", "cancelled"].includes(w.state) ? (
          <Card key={w.id} style={{ gap: 4 }} testID={"pickup-done-" + w.request_no}>
            <View style={s.row}>
              <Icon name={w.state === "delivered" ? "checkc" : "xc"} size={20} color={w.state === "delivered" ? colors.green : colors.red} />
              <Text style={{ fontWeight: "700", flex: 1 }}>#{w.request_no} · {w.name}</Text>
              <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"], color: w.state === "delivered" ? colors.green : colors.muted }}>{money(w.net, currency)}</Text>
            </View>
            <Text style={s.muted}>
              {w.state === "delivered" ? `سُلّم ${date(w.decided_at || w.requested_at)} · أجرتك ${money(w.fee, currency)}` : `ملغى ${date(w.decided_at || w.requested_at)}`}
              {w.state === "delivered" && w.custody_after != null ? ` · العهدة ${money(Number(w.custody_before), currency)} ← ${money(Number(w.custody_after), currency)}` : ""}
            </Text>
            {w.state === "cancelled" && !!w.stage_note && <Text style={{ fontSize: 14 }}>السبب: «{w.stage_note}»</Text>}
          </Card>
        ) : (
          <Leaving key={w.id} on={leaving === w.id}>
            <WithdrawalCard
              key={w.id + ":" + w.revision}
              attempt={attempts?.find(a => a.id === w.id)}
              w={w as unknown as Withdrawal}
              custody={Number(view.custody)}
              currency={currency}
              prefs={prefs}
              readonly={readonly}
              busy={busy || !!leaving || !attempts || !!receipt}
              onStage={async (x, st, note) => { await onStage(x, st, note); void load(filter); }}
              onCancel={async (x, reason) => { await onCancel(x, reason); void load(filter); }}
              onAssign={async (x, peer, note) => { await onAssign(x, peer, note); void load(filter); }}
              onDeliver={deliver}
            />
          </Leaving>
        ))
      )}
    </ScrollView>
    </Pull>
    {flyer && fab && !hideBalance && (
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, zIndex: 9, transform: [
        { translateX: fly.interpolate({ inputRange: [0, 1], outputRange: [flyer.from.x, fab.x + 20] }) },
        { translateY: fly.interpolate({ inputRange: [0, 0.45, 1], outputRange: [flyer.from.y, flyer.from.y - 60, fab.y] }) },
        { scale: fly.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.08, 0.55] }) }] }}>
        <View style={[s.row, { gap: 6, backgroundColor: colors.accent, borderRadius: 18, paddingHorizontal: 12, minHeight: 36 }]}>
          <Icon name="cash" size={16} color={colors.onAccent} />
          <Text style={{ color: colors.onAccent, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(flyer.amount, currency)}</Text>
        </View>
      </Animated.View>
    )}
    {view && (
      <CustodyFab docked value={custody} currency={currency} hidden={hideBalance} drop={drop} onPress={() => onOpenAccount?.()}
        onLayoutWindow={setFab} />
    )}
    {receipt && (
      <Sheet title="وصل الاستلام" onClose={() => void dismiss()}>
        <WithdrawalTicket r={receipt.posted} currency={currency} />
        <Button label="تم" outline onPress={() => void dismiss()} />
      </Sheet>
    )}
    </View>
  );
}

/** The delivered card closes: a slight shrink and fade, then it leaves the list. */
function Leaving({ on, children }: { on: boolean; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  useEffect(() => {
    if (!on) { v.setValue(1); return; }
    if (motion) Animated.timing(v, { toValue: 0, duration: 380, easing: ease.out, useNativeDriver: Platform.OS !== "web" }).start();
    else v.setValue(0);
  }, [on, motion, v]);
  return <Animated.View style={{ opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }}>{children}</Animated.View>;
}

function WithdrawalCard({
  attempt,
  w,
  custody,
  currency,
  prefs,
  readonly,
  busy,
  onStage,
  onCancel,
  onAssign,
  onDeliver,
}: {
  attempt?: PickupAttempt;
  w: Withdrawal;
  custody: number;
  currency: string;
  prefs: Preferences;
  readonly: boolean;
  busy: boolean;
  onStage: (w: Withdrawal, stage: Stage, note: string) => Promise<void>;
  onCancel: (w: Withdrawal, reason: string) => Promise<void>;
  onAssign: (w: Withdrawal, peer: Peer, note: string) => Promise<void>;
  onDeliver: (w: Withdrawal, from?: { x: number; y: number }) => Promise<void>;
}) {
  const { colors, s } = useTheme();
  const cardRef = useRef<React.ElementRef<typeof View>>(null);
  const [mode, setMode] = useState<"none" | "stage" | "cancel" | "assign" | "deliver">("none"),
    [note, setNote] = useState(""),
    [pending, setPending] = useState(false),
    [peers, setPeers] = useState<Peer[] | null | undefined>(undefined),
    [peer, setPeer] = useState<Peer | null>(null),
    [peersError, setPeersError] = useState("");
  const close = () => { setMode("none"); setNote(""); setPeer(null); };
  // The colleagues are read when the hand-over opens, so the list is never stale.
  const openAssign = () => {
    setMode("assign");
    setNote("");
    setPeer(null);
    setPeers(undefined);
    setPeersError("");
    api.withdrawalPeers().then(setPeers, (e: Error) => { setPeers(null); setPeersError(e.message || "تعذّر تحميل الكباتن"); });
  };
  const check = withdrawalCheck(w, custody);
  const changed = !!attempt && !sameAttempt(attempt, w);
  const act = (work: () => Promise<unknown>) => {
    setPending(true);
    void work()
      .then(close)
      .catch(() => {})
      .finally(() => setPending(false));
  };
  return (
    <View ref={cardRef} collapsable={false}>
    <Card style={{ gap: 10 }} testID={"withdrawal-" + w.request_no}>
      <View style={s.row}>
        <Icon name="cash" size={22} />
        <Text style={{ fontWeight: "700", flex: 1 }}>طلب قبض #{w.request_no}</Text>
        <StatusBadge
          label={w.stage ? withdrawalStages[w.stage] : "جديد"}
          color={w.stage === "no_answer" || w.stage === "closed" ? colors.accent : colors.primary}
          icon={w.stage === "in_progress" ? "truck" : w.stage ? "phoneoff" : "inbox"}
        />
      </View>
      <Text style={{ fontWeight: "700", fontSize: 18 }}>{w.name}</Text>
      {!!w.area && <Text style={s.muted}>{w.area}</Text>}
      <View style={[s.row, { alignItems: "flex-start" }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.muted}>المبلغ الكامل</Text>
          <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(w.amount, currency)}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.muted}>المستحق للدفع</Text>
          <Text style={{ fontWeight: "700", fontSize: 20, color: colors.green, fontVariant: ["tabular-nums"] }}>
            {money(w.net, currency)}
          </Text>
        </View>
      </View>
      <Text style={s.muted}>أجرتك {money(w.fee, currency)} · طُلب {date(w.requested_at)}</Text>
      {!!w.handoff_from && (
        <View testID={"withdrawal-handoff-" + w.request_no} style={[s.notice, { borderColor: colors.primary, gap: 2 }]}>
          <View style={[s.row, { gap: 6 }]}>
            <Icon name="truck" size={16} color={colors.primary} />
            <Text style={{ fontWeight: "700", color: colors.primary, flex: 1 }}>أسنده إليك {w.handoff_from}</Text>
          </View>
          {!!w.handoff_note && <Text>«{w.handoff_note}»</Text>}
        </View>
      )}
      {!!w.stage_note && <Text>«{w.stage_note}»</Text>}
      {!check.allowed && (
        <View style={[s.notice, { borderColor: colors.red }]} accessibilityRole="alert">
          <Text style={{ fontWeight: "700", color: colors.red }}>لا يمكن التسليم الآن</Text>
          <Text>
            عهدتك {money(custody, currency)} أقل من المبلغ الكامل {money(w.amount, currency)}. ينقصك {money(check.missing, currency)}.
            سلّم الطلب بعد تحصيل المزيد، أو أسنده لكابتن آخر من محافظتك.
          </Text>
        </View>
      )}
      {!!w.phone && (
        <View style={s.row}>
          <Button style={{ flex: 1 }} label="اتصال" icon="phone" outline onPress={() => void Linking.openURL("tel:" + w.phone).catch(() => {})} />
          <Button
            style={{ flex: 1 }}
            label="واتساب"
            icon="wa"
            outline
            onPress={() => void Linking.openURL("https://wa.me/" + String(w.phone).replace(/\D/g, "").replace(/^0/, "963")).catch(() => {})}
          />
        </View>
      )}
      {mode === "stage" ? (
        <View style={{ gap: 8 }}>
          <View style={[s.row, { flexWrap: "wrap" }]}>
            {(Object.keys(withdrawalStages) as Stage[]).map((k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={withdrawalStages[k]}
                disabled={pending || (k === "other" && !note.trim())}
                onPress={() => act(() => onStage(w, k, note))}
                style={[s.chip, { minHeight: 44, opacity: k === "other" && !note.trim() ? 0.5 : 1 }]}
              >
                <Text style={{ fontWeight: "700" }}>{withdrawalStages[k]}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={note} onChangeText={setNote} maxLength={300} placeholder="ملاحظة (مطلوبة لـ«ملاحظة»)" placeholderTextColor={colors.muted} style={s.input} accessibilityLabel="ملاحظة الحالة" />
          <Button label="رجوع" outline onPress={() => setMode("none")} />
        </View>
      ) : mode === "cancel" ? (
        <View style={{ gap: 8 }} testID={"withdrawal-cancel-form-" + w.request_no}>
          <Text style={{ fontWeight: "700" }}>إلغاء طلب القبض</Text>
          <Text style={s.muted}>يعود المبلغ إلى رصيد {w.name}، وتصل الإدارة رسالة بالسبب.</Text>
          <TextInput value={note} onChangeText={setNote} maxLength={300} autoFocus placeholder="سبب الإلغاء (مطلوب)" placeholderTextColor={colors.muted}
            style={s.input} accessibilityLabel="سبب الإلغاء" testID={"withdrawal-cancel-reason-" + w.request_no} />
          <Button label={pending ? "جارٍ الإلغاء…" : "تأكيد الإلغاء"} icon="xc" color={colors.red} disabled={readonly || pending || !note.trim()}
            testID={"withdrawal-cancel-confirm-" + w.request_no} onPress={() => act(() => onCancel(w, note))} />
          <Button label="رجوع" outline disabled={pending} onPress={close} />
        </View>
      ) : mode === "assign" ? (
        <View style={{ gap: 8 }} testID={"withdrawal-assign-form-" + w.request_no}>
          <Text style={{ fontWeight: "700" }}>إسناد لكابتن من محافظتك</Text>
          {peers === undefined ? (
            <ListLoading label="جارٍ تحميل الكباتن" count={2} lines={1} />
          ) : peers === null ? (
            <View style={{ gap: 6 }}>
              <Text accessibilityRole="alert" style={{ color: colors.red }}>{peersError}</Text>
              <Button label="إعادة المحاولة" outline onPress={openAssign} />
            </View>
          ) : !peers.length ? (
            <Empty title="لا كباتن آخرون في محافظتك" detail="لا يوجد كابتن فعّال آخر في محافظتك الآن. يمكنك إلغاء الطلب بسبب واضح." />
          ) : (
            <View accessibilityRole="radiogroup" style={{ gap: 6 }}>
              {peers.map((c) => {
                const on = peer?.id === c.id;
                return (
                  <Pressable key={c.id} testID={"withdrawal-peer-" + c.id} accessibilityRole="radio" accessibilityLabel={c.name}
                    aria-checked={on} accessibilityState={{ checked: on, disabled: pending }} disabled={pending} onPress={() => setPeer(c)}
                    style={({ pressed }) => [s.card, s.row, { padding: 8, minHeight: 56, borderColor: on ? colors.primary : colors.border,
                      backgroundColor: on ? colors.soft : colors.card, opacity: pressed ? 0.8 : 1 }]}>
                    <PeerRecipientMark name={c.name} selected={on} size={40} />
                    <Text style={{ fontSize: 17, fontWeight: "700", flex: 1 }}>{c.name}</Text>
                    {on && <Icon name="checkc" size={18} />}
                  </Pressable>
                );
              })}
            </View>
          )}
          {!!peers?.length && (
            <>
              <TextInput value={note} onChangeText={setNote} maxLength={300} multiline placeholder="ملاحظة للكابتن (مطلوبة)" placeholderTextColor={colors.muted}
                style={[s.input, { minHeight: 72, textAlignVertical: "top" }]} accessibilityLabel="ملاحظة للكابتن" testID={"withdrawal-assign-note-" + w.request_no} />
              <Button label={pending ? "جارٍ الإسناد…" : peer ? `إسناد إلى ${peer.name}` : "اختر كابتنًا"} icon="truck"
                disabled={readonly || pending || !peer || !note.trim()} testID={"withdrawal-assign-confirm-" + w.request_no}
                onPress={() => peer && act(() => onAssign(w, peer, note))} />
            </>
          )}
          <Button label="رجوع" outline disabled={pending} onPress={close} />
        </View>
      ) : mode === "deliver" ? (
        <View style={{ gap: 8 }}>
          {attempt ? (
            <Text accessibilityRole="alert" style={{ color: colors.red }}>لا تدفع مرة أخرى. أكّد التسجيل فقط إذا سبق أن سلّمت {money(w.net, currency)} للمستلمة نفسها وتحقّقت من السجل.</Text>
          ) : <Text style={s.muted}>ادفع {money(w.net, currency)} للمسوّقة ثم أكّد. تنقص عهدتك {money(w.amount, currency)}.</Text>}
          <HoldToConfirm
            prefs={prefs}
            pending={pending}
            disabled={!check.allowed || readonly || busy || changed}
            action="تأكيد تسليم المبلغ"
            pendingLabel="جارٍ تسجيل التسليم…"
            testID={"withdrawal-hold-" + w.request_no}
            onConfirm={() => {
              setPending(true);
              const go = (from?: { x: number; y: number }) => void onDeliver(w, from)
                .catch(() => {})
                .finally(() => setPending(false));
              if (cardRef.current) cardRef.current.measureInWindow((x: number, y: number, width: number, height: number) => go({ x: x + width / 2 - 60, y: y + height / 2 }));
              else go();
            }}
          />
          <Button label="إلغاء" outline disabled={pending} onPress={() => setMode("none")} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Button
            label="تم التسليم"
            icon="checkc"
            disabled={readonly || busy || changed || !check.allowed}
            testID={"withdrawal-deliver-" + w.request_no}
            onPress={() => setMode("deliver")}
          />
          {/* Three outlined buttons share a 360 row: text only, so each label reads in full (roadmap ع5). */}
          <View style={s.row}>
            <Button style={{ flex: 1 }} label="الحالة" outline disabled={readonly || busy} onPress={() => setMode("stage")} />
            <Button style={{ flex: 1 }} label="إسناد" outline disabled={readonly || busy || !!attempt} testID={"withdrawal-assign-" + w.request_no} onPress={openAssign} />
            <Button style={{ flex: 1 }} label="إلغاء" outline color={colors.red} disabled={readonly || busy || !!attempt} testID={"withdrawal-cancel-" + w.request_no}
              onPress={() => { setNote(""); setMode("cancel"); }} />
          </View>
        </View>
      )}
    </Card>
    </View>
  );
}

/** Ticket-shaped receipt (Dqnamo Ticket + Stamp): number, amounts, custody before and after. */
export function WithdrawalTicket({ r, currency }: { r: WithdrawalReceipt; currency: string }) {
  const { colors, s } = useTheme();
  const row = (label: string, value: string, strong = false) => (
    <View style={s.row}>
      <Text style={[s.muted, { flex: 1 }]}>{label}</Text>
      <Text style={{ fontWeight: strong ? "700" : "400", fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
  return (
    <View testID="withdrawal-receipt" style={[s.card, { gap: 8, borderStyle: "dashed", borderWidth: 1, borderColor: colors.border }]}>
      <View style={s.row}>
        <Icon name="checkc" size={26} color={colors.green} />
        <Text style={{ fontWeight: "700", flex: 1 }}>سُلّم طلب القبض #{r.request_no}</Text>
        <View style={{ borderWidth: 2, borderColor: colors.green, borderRadius: 8, paddingHorizontal: 8, transform: [{ rotate: "-6deg" }] }}>
          <Text style={{ color: colors.green, fontWeight: "700", fontSize: 12 }}>تم التسليم</Text>
        </View>
      </View>
      {row("المسوّقة", r.name)}
      {row("المدفوع لها", money(r.net, currency), true)}
      {row("أجرتك", money(r.fee, currency))}
      <View style={s.hr} />
      {row("عهدتك قبل", money(r.custody_before, currency))}
      {row("عهدتك بعد", money(r.custody_after, currency), true)}
      <Text style={s.muted}>{date(r.delivered_at)}</Text>
    </View>
  );
}
