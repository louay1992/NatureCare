import { rewardVoucherLabels, type RewardVoucherKind } from "./rewardVoucherModel";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ChevronDown, ChevronUp, Gift } from "lucide-react-native";
import { Celebration, PumpCounter, StatePanel } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { Banner, Button, Card, Row, Txt } from "../../design/kit";
import { formatMoney, formatQty, pointsCount } from "../../design/format";
import { space } from "../../design/tokens";
import { useNotify } from "../../design/Feedback";
import { useAppActive } from "../../design/icons/runtime";
import { useSound } from "../../sound/SoundProvider";
import { ServerError } from "../api";
import { vault } from "../vault";
import { Sheet } from "../storefront/controls";
import { maskMoney } from "../storefront/club";
import { Progress } from "./Progress";
import { RewardWheelDial } from "./RewardWheelDial";
import { WheelWinArt } from "./WheelWinArt";
import { wheelAwardDestination, type WheelAwardDestination } from "./wheelAward";
import { closeWheelAttempt, spinWheel, takeWheelAttempt, wheelAttemptKey, wheelState, type WheelAttempt, type WheelDraw, type WheelState } from "./rewardWheel";

const conditions = {
  orders: "عدد الطلبات المسلّمة",
  product: "عدد القطع المبيعة من المنتج المحدد",
  sales: "قيمة المبيعات المسلّمة",
  goal: "تحقيق الهدف المحدد",
};

export function RewardWheelSheet({ owner, hidden, snapshot, onState, onAward, onNavigate, onClose }: {
  owner: string;
  hidden: boolean;
  snapshot?: WheelState;
  onState: (wheel: WheelState) => void;
  onAward: () => void;
  onNavigate: (destination: WheelAwardDestination) => void;
  onClose: () => void;
}) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const active = useAppActive();
  const sound = useSound();
  const notify = useNotify();
  const key = wheelAttemptKey(owner);
  const running = useRef(false);
  const mounted = useRef(false);
  const confirmed = useRef(false);
  const [wheel, setWheel] = useState(snapshot);
  const [pending, setPending] = useState<WheelAttempt | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmedDraw, setConfirmedDraw] = useState<WheelDraw | null>(null);
  const [revealed, setRevealed] = useState(true);
  const [skip, setSkip] = useState(false);
  const [error, setError] = useState("");
  const [loadTry, setLoadTry] = useState(0);
  const [showOdds, setShowOdds] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const nextDestination = useRef<WheelAwardDestination | null>(null);
  const announced = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    void Promise.allSettled([vault.get<WheelAttempt>(key), wheelState()]).then(([saved, state]) => {
      if (!current) return;
      setLoading(false);
      if (saved.status === "fulfilled") setPending(saved.value ?? null);
      else setError("تعذّر قراءة محاولة التدوير السابقة من هذا الجهاز. أعيدي المحاولة.");
      if (state.status === "fulfilled") {
        setWheel(state.value);
        onState(state.value);
      } else {
        setWheel(undefined);
        setError("تعذّر تحميل حالة قرص الجوائز. تحقّقي من الاتصال وأعيدي المحاولة.");
      }
    });
    return () => { current = false; mounted.current = false; };
  }, [key, loadTry, onState]);

  const animating = !!confirmedDraw && !revealed;
  const result = confirmedDraw ?? wheel?.last_draw;
  const canSpin = !!wheel?.campaign && !!wheel.next_request && wheel.spins > 0 && !error;
  const count = wheel?.spins ?? 0;
  const threshold = wheel?.threshold ?? 0;
  const progress = wheel?.progress ?? 0;
  const earnedFraction = threshold > 0 ? Math.min(1, Math.max(0, progress / threshold)) : 0;
  const condition = wheel?.condition;

  async function spin() {
    if (running.current || loading || busy || animating || (!pending && (!canSpin || !wheel?.campaign))) return;
    let attempt: WheelAttempt | null = null;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      // Another tab may already have saved the server-issued turn. Recover it ahead of any new turn.
      attempt = pending ?? await takeWheelAttempt(key, wheel?.campaign && wheel.next_request
        ? { campaign: wheel.campaign, request: wheel.next_request } : undefined);
      if (!mounted.current) return;
      if (!attempt) { setLoading(true); setLoadTry((n) => n + 1); return; }
      setPending(attempt);
      const answer = await spinWheel(attempt);
      await closeWheelAttempt(key, attempt).catch(() => {});
      if (!mounted.current) return;
      setPending(null);
      setWheel(answer);
      onState(answer);
      if (!answer.draw) {
        setError(answer.message ?? "ما في دورة متاحة حالياً.");
        return;
      }
      confirmed.current = true;
      setConfirmedDraw(answer.draw);
      setSkip(false);
      const immediate = reduced || !answer.prizes.some((prize) => prize.id === answer.draw?.prize_id);
      setRevealed(immediate);
      setCelebrating(immediate);
    } catch (reason) {
      if (mounted.current) {
        // A definite rejection did not commit this request. A network failure leaves its id available for replay.
        if (attempt && reason instanceof ServerError && reason.definitive) {
          await closeWheelAttempt(key, attempt).catch(() => {});
          if (mounted.current) setPending(null);
        }
        if (mounted.current) setError("تعذّر تأكيد التدوير. إذا بقيت محاولة محفوظة بتقدري تتحققي من نتيجتها بنفس الطلب.");
      }
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function close() {
    if (confirmed.current) onAward();
    onClose();
  }

  function reading(value: number) {
    if (condition === "sales") return hidden ? "•••" : formatMoney(value);
    return formatQty(value);
  }

  const action = pending ? "التحقق من التدوير السابق" : count > 0 ? "دوّري القرص" : "لا توجد دورات متاحة";
  return (
    <>
    <Sheet title="قرص الجوائز" onClose={close} busy={busy} holdClose={() => animating || celebrating}
      footer={pending || wheel?.campaign ? <View style={s.footer}>
        <Button title={action} onPress={() => void spin()} loading={busy}
          disabled={loading || animating || (!pending && !canSpin)} testID="reward-wheel-spin" />
        <View style={s.count}>
          <Txt kind="small" tone="soft">الدورات المتاحة</Txt>
          <PumpCounter value={count} currency={false} color={c.brand} size={22} still={reduced} accessibilityLabel={`الدورات المتاحة ${formatQty(count)}`} />
          {animating && <Txt kind="small" tone="warning" aria-hidden>−١</Txt>}
        </View>
      </View> : undefined}>
      {error ? <Banner tone="warning" message={error} action={!pending ? { title: "تحديث الحالة", onPress: () => {
        setError("");
        setLoading(true);
        setLoadTry((n) => n + 1);
      } } : undefined} /> : null}
      {loading ? <Txt kind="small" tone="soft">عم نتحقق من الحملة والدورات المتاحة…</Txt> : null}
      {!loading && wheel && !wheel.campaign && !pending && <StatePanel icon={<Gift size={26} color={c.brand} />}
        title="لا توجد حملة نشطة حالياً." body="تظهر هون شروط التدوير والجوائز عند إطلاق حملة." />}
      {!!wheel?.campaign && <>
        <Txt kind="heading" style={s.center}>{wheel.title}</Txt>
        <Txt kind="caption" tone="soft" style={s.center}>كل دورة فرصة لجائزة من NatureCare</Txt>
        <RewardWheelDial key={wheel.campaign} prizes={wheel.prizes} draw={confirmedDraw} skip={skip} hidden={hidden} onSettled={() => {
          setRevealed(true);
          setCelebrating(true);
        }} />
        {animating && <Button title="عرض النتيجة الآن" onPress={() => setSkip(true)} variant="ghost" small />}
        {condition && threshold > 0 && <Card style={s.details}>
          <Txt kind="heading">إنجاز شرط التدوير</Txt>
          <Txt kind="small" tone="soft">{conditions[condition]}</Txt>
          {!!wheel.target_label && <Txt kind="small">{maskMoney(wheel.target_label, hidden)}</Txt>}
          <Progress value={earnedFraction} label="إنجاز شرط التدوير" />
          {(!hidden || condition !== "sales") && <>
            <Row label="المكتمل" value={reading(progress)} />
            <Row label="المتبقي" value={reading(Math.max(0, threshold - progress))} />
          </>}
        </Card>}
        {!!wheel.prizes.length && <>
          <Button title={showOdds ? "إخفاء فرص الجوائز" : "الجوائز وفرص الفوز"} variant="ghost" small
            icon={showOdds ? ChevronUp : ChevronDown} onPress={() => setShowOdds((value) => !value)} />
          {showOdds && <PrizeOdds prizes={wheel.prizes} hidden={hidden} />}
        </>}
      </>}
      {result && revealed && <View testID="reward-wheel-result"><Card style={s.details}>
        <Txt kind="small" tone="brand">{confirmedDraw ? "جائزتكِ" : "آخر جائزة"}</Txt>
        <Txt kind="heading">{maskMoney(result.label, hidden)}</Txt>
        <Txt kind="body" tone="brand" accessibilityLiveRegion="polite">{awardValue(result.kind, result.value, hidden)}</Txt>
        <Button title={wheelAwardDestination(result.kind).title} small variant="secondary" onPress={() => {
          close(); onNavigate(wheelAwardDestination(result.kind).destination);
        }} />
      </Card></View>}
    </Sheet>
    {confirmedDraw && <Celebration visible={celebrating && active} testID="reward-wheel-celebration"
      eyebrow="جائزة مؤكدة" title="مبروك، وصلت جائزتكِ!"
      body={`${maskMoney(confirmedDraw.label, hidden)}\n${awardValue(confirmedDraw.kind, confirmedDraw.value, hidden)}`}
      note={wheelAwardDestination(confirmedDraw.kind).receipt}
      label={maskMoney(`مبروك، ${confirmedDraw.label}. ${wheelAwardDestination(confirmedDraw.kind).receipt}`, hidden)}
      art={(state) => <WheelWinArt state={state} />} pulse={celebrating ? 1 : 0}
      primary={{ label: wheelAwardDestination(confirmedDraw.kind).title, testID: "reward-wheel-open-prize", onPress: () => {
        nextDestination.current = wheelAwardDestination(confirmedDraw.kind).destination;
        setCelebrating(false);
      } }}
      secondary={{ label: "الرجوع إلى القرص", testID: "reward-wheel-back", onPress: () => setCelebrating(false) }}
      onClose={() => setCelebrating(false)}
      onShown={() => {
        if (announced.current === confirmedDraw.id) return;
        announced.current = confirmedDraw.id;
        sound("goal");
        notify(true);
      }}
      onHidden={() => {
        const destination = nextDestination.current;
        nextDestination.current = null;
        if (destination) { close(); onNavigate(destination); }
      }} />}
    </>
  );
}

function PrizeOdds({ prizes, hidden }: Pick<WheelState, "prizes"> & { hidden: boolean }) {
  const remaining = prizes.reduce((total, prize) => total + prize.remaining, 0);
  return (
    <Card style={s.details}>
      <Txt kind="heading">فرص الجوائز الحالية</Txt>
      <Txt kind="caption" tone="soft">بتتغيّر حسب الكميات المتبقية عند التدوير.</Txt>
      {prizes.map((prize) => <Row key={prize.id} label={maskMoney(prize.label, hidden)}
        value={`${formatQty(prize.remaining)} متبقية · ${formatQty(remaining > 0 ? Math.round(1000 * prize.remaining / remaining) / 10 : 0)}٪`} />)}
    </Card>
  );
}

const s = StyleSheet.create({
  center: { textAlign: "center" },
  footer: { gap: space.sm },
  count: { flexDirection: "row-reverse", justifyContent: "center", alignItems: "center", gap: space.sm, minHeight: 32 },
  details: { gap: space.sm },
});

function awardValue(kind: string, value: number, hidden: boolean) {
 if (kind === "points") return pointsCount(value);
 if (hidden) return "•••";
 if (kind === "cash") return formatMoney(value);
 if (kind === "invoice_percent") return `خصم ${formatQty(value)}٪`;
 return rewardVoucherLabels[kind as RewardVoucherKind] ?? "قسيمة جائزة";
}
