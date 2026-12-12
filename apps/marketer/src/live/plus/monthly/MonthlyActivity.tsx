import { rewardTermsText, rewardVoucherLabels, type RewardVoucherKind } from "../rewardVoucherModel";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, ScrollView as BrowserScrollView, StyleSheet, View } from "react-native";
import { ScrollView as NativeScrollView } from "react-native-gesture-handler";
import { ArrowLeft, CalendarDays, Check, ChevronDown, ChevronLeft, Gift, LockKeyhole, MapPin, PackageCheck, RefreshCw, ShoppingBag, Sparkles, Tag, Trophy } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeIn, FadeInDown, FadeInLeft, FadeOutRight, ReduceMotion, ZoomIn, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { PumpCounter } from "@naturecare/ui";
import { BrandLoading } from "../../../design/BrandLoading";
import { useNotify } from "../../../design/Feedback";
import { formatDay, formatMoney, formatQty, pointsCount } from "../../../design/format";
import { Banner, Button, Txt } from "../../../design/kit";
import { MotionIcon } from "../../../design/MotionIcon";
import { EASE_OUT, useReducedMotionSetting } from "../../../design/motion";
import { SuccessCheck } from "../../../design/SuccessCheck";
import { themedStyles, usePalette } from "../../../design/Theme";
import { radius, shadow, space, touch } from "../../../design/tokens";
import { useSound } from "../../../sound/SoundProvider";
import { useStableCallback } from "../../stable";
import { Sheet } from "../../storefront/controls";
import { vault } from "../../vault";
import { loadMonthlyActivity, type MonthlyAction, type MonthlyActivity, type MonthlyTask } from "./api";
import { ScratchCard } from "./ScratchCard";
import { SCRATCH_THRESHOLD } from "./scratchCoverage";

const prizeText=(kind:string|undefined,value:number,hidden:boolean)=>hidden?"••••":kind==="cash"?formatMoney(value):!kind||kind==="points"?pointsCount(value):kind==="product_delivery"?"منتج وتوصيل مجانيان":"قسيمة جائزة";
const prizeTerms=(reward:NonNullable<MonthlyActivity["reward"]>,hidden:boolean)=>{
  if(!reward.kind||!(reward.kind in rewardVoucherLabels)||!reward.terms)return "";
  return rewardTermsText({id:reward.id??"",kind:reward.kind as RewardVoucherKind,title:reward.label,value:reward.value??0,terms:reward.terms,issued_at:"",expires_at:"",state:"active"},n=>hidden?"••••":formatMoney(n))+` الصلاحية ${formatQty(reward.terms.valid_days)} يوم من الإصدار. استخدام واحد ولا تجمع مع عروض المنتجات.`;
};
const taskIcons = { orders: PackageCheck, product: ShoppingBag, value: ShoppingBag, province: MapPin, product_province: MapPin, offers: Tag };
const taskKinds = { orders: "تسليم", product: "منتج", value: "مبيعات", province: "محافظة", product_province: "منتج ومنطقة", offers: "عروض" };
const taskRequirements = {
  orders: "طلبات مسلّمة ومعتمدة", product: "المنتج المختار لهذا النشاط", value: "صافي قيمة منتجات طلب واحد",
  province: "طلبات في المحافظة المختارة", product_province: "المنتج والمحافظة المحددان للنشاط", offers: "من أحد العروض المحددة في التفاصيل",
};
const ticketNumber = (position: number) => String(position).padStart(2, "0");
const taskActions = { orders: "عرض الطلبات", product: "عرض المنتج", value: "إنشاء طلب", province: "إنشاء طلب", product_province: "عرض المنتج", offers: "عرض العروض" };
const shownCompletions = new Set<string>();
const revealedRewards = new Set<string>();
const brandedWait = <BrandLoading compact quiet size={20} />;
const ScrollView = Platform.OS === "web" ? BrowserScrollView : NativeScrollView;

export function MonthlyActivityScreen({ owner, updatedAt, hidden, covered, onAward, onTask, onBack }: {
  owner: string;
  updatedAt: number;
  hidden: boolean;
  covered: boolean;
  onAward: () => void;
  onTask: (task: MonthlyTask) => void;
  onBack: () => void;
}) {
  const s = useStyles();
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const notify = useNotify();
  const play = useSound();
  const [activity, setActivity] = useState<MonthlyActivity | null>(null);
  const [announcement, announce] = useState("");
  const [pending, setPending] = useState<MonthlyAction | null>(null);
  const [problem, setProblem] = useState<{ action: MonthlyAction; message: string } | null>(null);
  const [popup, setPopup] = useState<string | null>(null);
  const [completionReady, setCompletionReady] = useState<string | null>(null);
  const [rewardSeen, setRewardSeen] = useState<string | null>(null);
  const [scratchProgress, setScratchProgress] = useState<{ key: string; percent: number } | null>(null);
  const [finishedScratch, setFinishedScratch] = useState<{ key: string; percent: number } | null>(null);
  const flight = useRef<{ controller: AbortController; quiet: boolean } | null>(null);
  const selectedCampaign = useRef<string | null>(null);
  const [carryover, setCarryover] = useState<string | null>(null);
  const popupClose = useRef<(() => void) | null>(null);
  const automaticReveal = useRef<string | null>(null);
  const lastAward = useRef<string | null>(null);
  const submittedClaim = useRef<string | null>(null);
  const refreshAward = useStableCallback(onAward);

  const request = useCallback(async (action: MonthlyAction, campaign: string | null = null, step: number | null = null, quiet = false) => {
    if (flight.current && (!flight.current.quiet || quiet)) return;
    flight.current?.controller.abort();
    const controller = new AbortController();
    flight.current = { controller, quiet };
    if (!quiet) setPending(action);
    if (action === "claim") submittedClaim.current = campaign;
    setProblem((previous) => !quiet || previous?.action === "view" ? null : previous);
    try {
      const snapshot = await loadMonthlyActivity(action, campaign, step, controller.signal);
      if (controller.signal.aborted) return;
      setActivity(snapshot);
      setProblem((previous) => {
        if (previous?.action === "claim" && snapshot.status === "claimed") return null;
        if (previous?.action === "reveal" && snapshot.status !== "scratch") return null;
        return previous;
      });
      if (snapshot.status === "reward" && snapshot.campaign && snapshot.current_campaign_id && snapshot.current_campaign_id !== snapshot.campaign.id) {
        setCarryover(snapshot.campaign.id);
      }
      if (snapshot.status === "claimed" || snapshot.status === "expired") {
        setCarryover((id) => id === snapshot.campaign?.id ? null : id);
      }
      if (snapshot.status === "claimed" && snapshot.reward?.claimed_at && snapshot.campaign?.id === submittedClaim.current) {
        submittedClaim.current = null;
        const receipt = snapshot.reward.id ?? snapshot.reward.claimed_at;
        if (lastAward.current !== receipt) {
          lastAward.current = receipt;
          play("goal");
          notify(true);
          refreshAward();
        }
      }
      if (action === "reveal" && snapshot.status === "active" && snapshot.task?.position === step) {
        play("step_next");
        if (Platform.OS === "web") announce(snapshot.task.title);
        else AccessibilityInfo.announceForAccessibility(snapshot.task.title);
      }
      if (action === "claim" && snapshot.status !== "claimed" && snapshot.message) notify(false);
    } catch (failure) {
      if (controller.signal.aborted) return;
      const message = failure instanceof Error ? failure.message : "تعذّر تحديث النشاط. أعيدي المحاولة.";
      setProblem({ action, message });
      if (action !== "view") notify(false);
    } finally {
      if (flight.current?.controller === controller) {
        flight.current = null;
        if (!controller.signal.aborted) setPending(null);
      }
    }
  }, [notify, play, refreshAward]);

  useEffect(() => () => { flight.current?.controller.abort(); flight.current = null; }, []);
  useEffect(() => {
    let present = true;
    void Promise.resolve().then(() => {
      if (present) void request("view", selectedCampaign.current, null, true);
    });
    return () => { present = false; };
  }, [request, updatedAt]);

  const campaign = activity?.campaign;
  const status = activity?.status;
  const completion = status === "scratch" || status === "reward" ? activity?.completion_id : null;
  const completionKey = completion && campaign ? `monthly.complete.${owner}.${campaign.id}.${completion}` : null;
  const rewardKey = status === "reward" && campaign ? `monthly.foil.${owner}.${campaign.id}` : null;

  useEffect(() => {
    if (!completionKey || covered) return;
    let present = true;
    let stampTimer: ReturnType<typeof setTimeout> | undefined;
    const saved = shownCompletions.has(completionKey) ? Promise.resolve(true) : vault.get<boolean>(completionKey).catch(() => null);
    void saved.then((seen) => {
      if (!present) return;
      if (seen || shownCompletions.has(completionKey)) { setCompletionReady(completionKey); return; }
      stampTimer = setTimeout(() => {
        if (!present) return;
        shownCompletions.add(completionKey);
        setCompletionReady(completionKey);
        setPopup(completionKey);
        void vault.set(completionKey, true).catch(() => {});
        play("goal");
        notify(true);
      }, reduced ? 0 : 480);
    });
    return () => { present = false; clearTimeout(stampTimer); };
  }, [completionKey, covered, notify, play, reduced]);

  useEffect(() => {
    if (!rewardKey) return;
    let present = true;
    const saved = revealedRewards.has(rewardKey) ? Promise.resolve(true) : vault.get<boolean>(rewardKey).catch(() => null);
    void saved.then((seen) => {
      if (seen && present) { revealedRewards.add(rewardKey); setRewardSeen(rewardKey); }
    });
    return () => { present = false; };
  }, [rewardKey]);

  const next = status === "scratch" ? activity?.next : null;
  const reward = activity?.reward;
  const needsScratch = !!next || !!rewardKey && rewardSeen !== rewardKey;
  const scratchKey = next ? completionKey : rewardKey;
  const percent = scratchKey !== null && scratchProgress?.key === scratchKey ? scratchProgress.percent : 0;
  const readScratchPercent = useCallback((percent: number) => {
    if (scratchKey) setScratchProgress({ key: scratchKey, percent });
  }, [scratchKey]);
  const finishScratch = useCallback((percent: number) => {
    if (scratchKey) setFinishedScratch({ key: scratchKey, percent });
  }, [scratchKey]);
  const foilBusy = !!pending || popup === completionKey && popup !== null || covered || !!completionKey && completionReady !== completionKey;
  const reveal = useCallback(() => {
    if (next && campaign) { void request("reveal", campaign.id, next.position); return; }
    if (!rewardKey) return;
    revealedRewards.add(rewardKey);
    setRewardSeen(rewardKey);
    void vault.set(rewardKey, true).catch(() => {});
    play("step_next");
    if (reward) {
      if (Platform.OS === "web") announce(reward.label);
      else AccessibilityInfo.announceForAccessibility(reward.label);
    }
  }, [campaign, next, play, request, reward, rewardKey]);

  useEffect(() => {
    // The progress stays live, but replacing the foil waits for the finger to lift.
    // A response must not remove the pointer's captured target during the same stroke.
    if (!scratchKey || finishedScratch?.key !== scratchKey || finishedScratch.percent < SCRATCH_THRESHOLD
      || !needsScratch || foilBusy || automaticReveal.current === scratchKey) return;
    automaticReveal.current = scratchKey;
    reveal();
  }, [finishedScratch, foilBusy, needsScratch, reveal, scratchKey]);

  const closePopup = () => popupClose.current?.();
  const retry = () => {
    const action = problem?.action ?? "view";
    if (action === "reveal") { reveal(); return; }
    void request(action, action === "view" ? selectedCampaign.current : campaign?.id);
  };
  const currentCampaign = activity?.current_campaign_id;
  const showCampaign = (id: string) => {
    selectedCampaign.current = id;
    void request("view", id);
  };
  const softEntrance = reduced ? undefined : FadeInLeft.duration(420).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
  const ticketExit = reduced ? undefined : FadeOutRight.duration(180).reduceMotion(ReduceMotion.System);
  const rise = reduced ? undefined : FadeInDown.duration(230).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
  const statusCopy = !campaign || status === "none" ? { title: "لا يوجد نشاط متاح الآن", body: "يظهر النشاط هنا عند فتح المشاركة." }
    : status === "expired" ? { title: "انتهى النشاط", body: "يمكنكِ العودة إلى مكافآتي ومتابعة الأنشطة القادمة." }
    : { title: "اكتمل عدد المشاركات", body: "تابعي مكافآتي لمعرفة موعد النشاط القادم." };

  if (!activity && !problem) return <BrandLoading label="جارٍ تحميل النشاط الشهري…" />;
  return <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
    {Platform.OS === "web" && <Txt style={s.announcer} aria-live="polite">{announcement}</Txt>}
    {problem && problem.action !== "reveal" && <Banner tone="danger" message={problem.message} action={{ title: "إعادة المحاولة", onPress: retry }} />}
    {!!activity?.message && !problem && <Banner tone="warning" message={activity.message} />}
    {currentCampaign && currentCampaign !== campaign?.id && <Button
      title="عرض النشاط الحالي" onPress={() => showCampaign(currentCampaign)} variant="secondary"
      disabled={!!pending || !!popup} />}
    {carryover && campaign && carryover !== campaign.id && <Button
      title="عرض جائزة النشاط السابق" onPress={() => showCampaign(carryover)} variant="secondary" disabled={!!pending || !!popup} />}
    {campaign && activity && <>
      <Animated.View entering={rise} style={s.intro} testID="monthly-activity-heading">
        <View style={s.timeline}><Txt kind="small" tone="soft">{status === "reward" ? "استلام الجائزة حتى " + formatDay(campaign.claim_until) : "حتى " + formatDay(campaign.ends_at)}</Txt>
          <View style={s.monthMark}><CalendarDays size={14} color={c.goldInk} /><Txt kind="caption" tone="gold">النشاط الشهري</Txt></View></View>
        <Txt kind="title" accessibilityRole="header" style={s.campaignTitle}>{campaign.title}</Txt>
        {!!campaign.description && <Txt kind="small" tone="soft">{campaign.description}</Txt>}
        <View style={s.timeline}>
          <Txt kind="small" tone="brand">اكتمل {formatQty(activity.completed_count)} من {formatQty(campaign.step_count)}</Txt>
          <Txt kind="caption" tone="soft">مهمّة وراء مهمّة</Txt>
        </View>
        <View style={s.rewardContext}><View style={s.rewardContextMark}><Gift size={22} color={c.goldInk} /></View>
          <View style={s.flex}><Txt kind="caption" tone="soft">{campaign.reward_label}</Txt>
            <Txt kind="heading" tone="gold">{prizeText(campaign.reward_kind,campaign.reward_kind==="points"||!campaign.reward_kind?campaign.reward_points:campaign.reward_value??0,hidden)}</Txt></View></View>
        <MissionJourney steps={activity.steps} status={activity.status} />
      </Animated.View>
      {status === "ready" && <Animated.View entering={softEntrance} style={s.card} testID="monthly-activity-card">
        <FeatureFace label="نشاط متاح" title="مهمتك الأولى جاهزة" body="كل مهمة تكتمل تفتح لكِ المهمة التالية في البطاقة نفسها." icon="start" />
        <View style={s.controls}><Button title="ابدئي النشاط" testID="monthly-activity-start" loading={pending === "start"} loadingIcon={brandedWait}
          disabled={!!pending && pending !== "start"} onPress={() => void request("start", campaign.id)} icon={Sparkles} /></View>
      </Animated.View>}
      {status === "active" && activity.task && <ActiveTask key={activity.task.position} entrance={softEntrance} exit={ticketExit} task={activity.task} hidden={hidden}
        waiting={pending === "view"} refresh={() => void request("view", campaign.id)} open={onTask} />}
      {needsScratch && (next || reward) && <Animated.View key={scratchKey} entering={softEntrance} exiting={ticketExit} style={s.card} testID="monthly-activity-card">
        {!!completionKey && (popup === completionKey || completionReady !== completionKey) && activity.task ? <View style={s.completedTicket}>
          <TaskFace task={activity.task} hidden={hidden} /><View style={s.completedStamp}><Txt kind="heading" tone="gold">أُنجزت</Txt><Check size={17} color={c.goldInk} /></View>
        </View> : <View style={s.foil}>
          <ScratchCard key={scratchKey} onPercent={readScratchPercent} onEnd={finishScratch} disabled={foilBusy} number={next?.position} reward={!!reward}>
            {next ? <TaskFace task={next} hidden={hidden} /> : reward && <FeatureFace label="جائزتكِ" title={reward.label}
              body={prizeText(reward.kind,reward.value??reward.points,hidden)} icon="reward" />}
          </ScratchCard>
        </View>}
        <View style={s.scratchControls}>
          <View style={s.timeline}>
            <Txt kind="small" tone="brand">{next ? `اكشفي المهمة ${ticketNumber(next.position)}` : "لحظة اكتشاف جائزتكِ"}</Txt>
            <View testID="monthly-scratch-percent" accessible accessibilityRole="progressbar" accessibilityLabel="نسبة كشف الغطاء"
              accessibilityValue={{ min: 0, max: 100, now: percent, text: `${percent}٪` }}
              {...(Platform.OS === "web" ? { "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percent, "aria-valuetext": `${percent}٪` } : {})}><Txt kind="heading" tone="gold" numeric>{percent}٪</Txt></View>
          </View>
          <Progress value={percent} gold />
          <View style={s.timeline}>
            <Txt kind="caption" tone="soft" style={s.flex}>امسحي حتى {SCRATCH_THRESHOLD}٪ لتُفتح البطاقة</Txt>
            <Button title={next ? "اكشفي المهمة التالية" : "اكشفي الجائزة"} small variant="ghost" testID="monthly-activity-reveal"
              loading={pending === "reveal"} loadingIcon={brandedWait} disabled={foilBusy && pending !== "reveal"} onPress={reveal} />
          </View>
          {problem?.action === "reveal" && <Banner tone="danger" message={problem.message} action={{ title: "إعادة المحاولة", onPress: retry }} />}
        </View>
      </Animated.View>}
      {!needsScratch && status === "reward" && reward && <Animated.View entering={rise} style={s.card} testID="monthly-activity-card">
        <FeatureFace label="اكتملت كل المهمات" title={reward.label} body={prizeText(reward.kind,reward.value??reward.points,hidden)} icon="reward" />
        {!!prizeTerms(reward,hidden) && <View style={s.controls}><Txt kind="small" tone="soft">{prizeTerms(reward,hidden)}</Txt></View>}
        <View style={s.controls}><Button title="استلمي جائزتك" testID="monthly-activity-claim" icon={Gift} loading={pending === "claim"} loadingIcon={brandedWait}
          disabled={!!pending && pending !== "claim"} onPress={() => void request("claim", campaign.id)} /></View>
      </Animated.View>}
      {status === "claimed" && reward && <Animated.View entering={rise} style={s.card} testID="monthly-activity-card" accessibilityLiveRegion="polite">
        <FeatureFace label="تم استلام الجائزة" title={reward.label} body={reward.kind==="cash"?"أُضيفت جائزتك إلى رصيدك المالي.":reward.kind&&reward.kind!=="points"?"جائزتك في Plus ← قسائمي. اطلبي استلام المنتج أو استخدمي القسيمة وفق شروطها.":`سُجّلت ${prizeText(reward.kind,reward.value??reward.points,hidden)} في كشف نقاطكِ.`} icon="claimed" />
        <View style={s.controls}><Button title="العودة إلى مكافآتي" variant="ghost" onPress={onBack} /></View>
      </Animated.View>}
    </>}
    {!!activity && (!campaign || status === "none" || status === "expired" || status === "full") && <Animated.View entering={softEntrance} style={s.card}>
      <FeatureFace label="النشاط الشهري" title={statusCopy.title} body={statusCopy.body} icon="empty" />
      <View style={s.controls}><Button title="العودة إلى مكافآتي" variant="ghost" onPress={onBack} /></View>
    </Animated.View>}
    {!!popup && popup === completionKey && !covered && <Sheet title="أحسنتِ، اكتملت المهمة" opensItself closeRef={popupClose}
      onClose={() => setPopup(null)} footer={<Button title={status === "reward" ? "اكتشفي جائزتكِ" : `اكشفي المهمة ${ticketNumber(next?.position ?? activity?.completed_count ?? 1)}`}
        testID="monthly-completion-continue" onPress={closePopup} icon={ChevronLeft} />}>
      <Animated.View entering={rise} style={s.popupBody}>
        <CompletionSeal number={activity?.completed_count ?? 1} />
        <Txt kind="title" style={s.center}>{status === "reward" ? "وصلتِ إلى الجائزة" : "إنجاز يفتح لكِ إنجازاً"}</Txt>
        {status !== "reward" && <View style={s.nextTeaser}><Txt kind="small" tone="soft">التالي في رحلتكِ</Txt><ArrowLeft size={20} color={c.goldInk} />
          <View style={s.nextNumber}><Txt kind="heading" tone="brand" numeric>{ticketNumber(next?.position ?? 2)}</Txt></View><LockKeyhole size={17} color={c.goldInk} /></View>}
        <Txt tone="soft" style={s.center}>{status === "reward" ? "كل أختامكِ اكتملت. اكشفي الغطاء الذهبي واستلمي جائزتكِ." : "المهمة الجديدة بانتظاركِ تحت الغطاء الذهبي. امسحيه لتكتشفيها."}</Txt>
      </Animated.View>
    </Sheet>}
  </ScrollView>;
}

function MissionJourney({ steps, status }: { steps: MonthlyActivity["steps"]; status: MonthlyActivity["status"] }) {
  const s = useStyles();
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const activePosition = status === "scratch" ? steps.find((step) => step.state !== "done")?.position : steps.find((step) => step.state === "current")?.position;
  return <View style={s.journey} testID="monthly-journey" accessible accessibilityLabel={steps.map((step) => `المهمة ${step.position} ${step.state === "done" ? "مكتملة" : step.state === "current" ? "الحالية" : "مقفلة"}`).join("، ")}>
    {steps.map((step) => <React.Fragment key={step.position}>
      <Animated.View entering={reduced ? undefined : FadeInDown.delay(step.position * 40).duration(250)} style={[s.station,
        step.state === "done" && s.stationDone, step.position === activePosition && s.stationActive]}>
        <Txt kind="caption" numeric style={[s.stationText, step.state === "done" && s.stationDoneText]}>{ticketNumber(step.position)}</Txt>
        {step.state === "done" && <View style={s.stationTick}><Check size={8} color={c.heroFrom} strokeWidth={3} /></View>}
      </Animated.View>
      <View style={[s.journeyLink, step.state === "done" && s.journeyLinkDone]} />
    </React.Fragment>)}
    <View style={[s.prizeStation, (status === "reward" || status === "claimed") && s.stationActive]}>
      <Gift size={16} color={c.goldInk} />
    </View>
  </View>;
}

function ActiveTask({ task, hidden, waiting, refresh, open, entrance, exit }: {
  task: MonthlyTask; hidden: boolean; waiting: boolean; refresh: () => void;
  open: (task: MonthlyTask) => void; entrance: ReturnType<typeof FadeIn.duration> | undefined;
  exit: ReturnType<typeof FadeOutRight.duration> | undefined;
}) {
  const s = useStyles();
  const c = usePalette();
  const [details, setDetails] = useState(false);
  const format = (n: number) => task.metric === "value" ? hidden ? "••••" : formatMoney(n) : formatQty(n);
  const criteria = [task.description, task.product_name, task.province, task.offer_names?.join("، ")].filter(Boolean);
  return <Animated.View entering={entrance} exiting={exit} style={s.card} testID="monthly-activity-card">
    <TaskFace task={task} hidden={hidden} />
    <View style={s.controls}>
      {!!task.pending && <View style={s.pendingRow}><View style={s.pendingDot} /><Txt kind="caption" tone="warning">{format(task.pending)} بانتظار اعتماد التسليم</Txt></View>}
      <Button title={taskActions[task.metric] ?? "عرض الطلبات"} onPress={() => open(task)} icon={ArrowLeft} />
      <View style={s.secondaryActions}>
        {!!criteria.length && <Pressable accessibilityRole="button" accessibilityState={{ expanded: details }} onPress={() => setDetails(!details)}
          style={({ pressed }) => [s.disclosure, pressed && s.pressed]}>
          <Txt kind="small" tone="brand">تفاصيل المهمة</Txt><MotionIcon icon={ChevronDown} selected={details} color={c.brand} size={16} />
        </Pressable>}
        <Button title="تحديث التقدّم" testID="monthly-activity-refresh" small variant="ghost" icon={RefreshCw} loading={waiting} loadingIcon={brandedWait} onPress={refresh} />
      </View>
      {details && <Animated.View entering={entrance} style={s.details}>{criteria.map((line, index) => <Txt key={index} kind="small" tone="soft">{line}</Txt>)}</Animated.View>}
    </View>
  </Animated.View>;
}

function TaskFace({ task, hidden }: { task: MonthlyTask; hidden: boolean }) {
  const s = useStyles();
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const Icon = taskIcons[task.metric] ?? ShoppingBag;
  const format = (n: number) => task.metric === "value" ? hidden ? "••••" : formatMoney(n) : formatQty(n);
  const amountSize = task.confirmed >= 1000000 ? 27 : 36;
  const requirement = [task.product_name, task.province].filter(Boolean).join(" · ") || task.description || taskRequirements[task.metric];
  return <View style={s.taskFace} testID="monthly-task-face">
    <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.ticketSpine}>
      <Txt kind="caption" tone="onHero" style={s.center}>المهمة</Txt>
      <Txt kind="title" numeric style={s.ticketNumber}>{ticketNumber(task.position)}</Txt>
      <View style={s.spineRule} />
      <MotionIcon icon={Icon} size={25} color={c.heroAccent} />
      <Txt kind="caption" tone="onHero" style={s.spineKind}>{taskKinds[task.metric]}</Txt>
    </LinearGradient>
    <View style={s.ticketBody}>
      <Txt kind="heading" accessibilityRole="header" style={s.missionTitle} testID="monthly-task-title">{task.title}</Txt>
      <Txt kind="small" tone="soft" testID="monthly-task-requirement">{requirement}</Txt>
      <View style={s.ticketFigures}>
        <PumpCounter value={task.confirmed} color={c.ink} size={amountSize} currency={false}
          hidden={hidden && task.metric === "value"} still={reduced} accessibilityLabel={`التقدم المعتمد ${format(task.confirmed)}`} />
        <Txt kind="small" tone="soft">من {format(task.target)}</Txt>
      </View>
      <Progress value={task.target > 0 ? 100 * task.confirmed / task.target : 0} />
      <View style={s.timeline}><Txt kind="caption" tone="soft">التقدّم المعتمد</Txt>
        <Txt kind="caption" tone="gold" numeric>{Math.min(100, Math.floor(100 * task.confirmed / task.target))}٪</Txt></View>
    </View>
    <View style={s.ticketPerforation} aria-hidden />
    <View style={[s.ticketNotch, s.notchTop]} aria-hidden /><View style={[s.ticketNotch, s.notchBottom]} aria-hidden />
  </View>;
}

function CompletionSeal({ number }: { number: number }) {
  const s = useStyles();
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  return <View style={s.sealScene}>
    <View style={s.sealOrbit} />
    <Animated.View entering={reduced ? undefined : ZoomIn.duration(380).springify().damping(15)} style={s.seal}>
      <Txt kind="caption" tone="onHero" style={s.center}>المهمة</Txt><Txt kind="title" numeric style={s.sealNumber}>{ticketNumber(number)}</Txt>
      <View style={s.sealCheck}><SuccessCheck size={22} ink={c.heroFrom} /></View>
    </Animated.View>
    <Animated.View entering={reduced ? undefined : FadeInDown.delay(180).duration(260)} style={s.sealStamp}><Txt kind="heading" tone="gold">أُنجزت</Txt></Animated.View>
  </View>;
}

function FeatureFace({ label, title, body, icon }: { label: string; title: string; body: string; icon: "start" | "reward" | "claimed" | "empty" }) {
  const s = useStyles();
  const c = usePalette();
  const Icon = icon === "start" ? Sparkles : icon === "empty" ? LockKeyhole : icon === "claimed" ? Check : Trophy;
  return <View style={s.taskFace}>
    <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.ticketSpine}>
      {icon === "claimed" ? <SuccessCheck size={39} ink={c.heroAccent} /> : <MotionIcon icon={Icon} size={33} color={c.heroAccent} />}
      <View style={s.spineRule} /><Txt kind="caption" tone="onHero" style={s.center}>{icon === "reward" || icon === "claimed" ? "الجائزة" : "رحلتكِ"}</Txt>
    </LinearGradient>
    <View style={s.ticketBody}>
      <Txt kind="caption" tone="gold">{label}</Txt>
      <Txt kind="heading" accessibilityRole="header">{title}</Txt>
      <Txt kind={icon === "reward" ? "title" : "small"} tone={icon === "reward" ? "brand" : "soft"}>{body}</Txt>
    </View>
    <View style={s.ticketPerforation} aria-hidden />
    <View style={[s.ticketNotch, s.notchTop]} aria-hidden /><View style={[s.ticketNotch, s.notchBottom]} aria-hidden />
  </View>;
}

function Progress({ value, gold = false }: { value: number; gold?: boolean }) {
  const s = useStyles();
  const reduced = useReducedMotionSetting();
  const style = useAnimatedStyle(() => {
    const width = Math.max(0, Math.min(value, 100));
    return { width: reduced ? `${width}%` : withTiming(`${width}%`, { duration: 140, reduceMotion: ReduceMotion.System }) } as const;
  });
  return <View style={s.track} aria-hidden><Animated.View style={[s.fill, gold && s.goldFill, style]} /></View>;
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  page: { width: "100%", maxWidth: 620, alignSelf: "center", padding: space.lg, paddingBottom: space.xxl, gap: space.lg },
  pressed: { opacity: 0.83 },
  intro: { gap: space.sm },
  campaignTitle: { fontSize: 27, lineHeight: 39 },
  monthMark: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: space.md },
  timeline: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  rewardContext: { flexDirection: "row-reverse", alignItems: "center", gap: space.md, backgroundColor: c.goldSoft, borderRadius: corners.md, padding: space.sm },
  rewardContextMark: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  journey: { flexDirection: "row-reverse", alignItems: "center", paddingVertical: space.sm, minHeight: 54 },
  station: { width: 29, height: 29, borderRadius: 10, borderWidth: 1, borderColor: c.lineStrong, backgroundColor: c.surfaceAlt, justifyContent: "center", alignItems: "center" },
  stationText: { color: c.inkSoft, textAlign: "center", fontSize: 11 },
  stationDone: { backgroundColor: c.heroTo, borderColor: c.heroTo },
  stationDoneText: { color: c.onHero },
  stationActive: { borderColor: c.gold, borderWidth: 2, backgroundColor: c.goldSoft, transform: [{ rotate: "-6deg" }, { scale: 1.12 }] },
  stationTick: { position: "absolute", right: -3, top: -4, width: 12, height: 12, backgroundColor: c.gold, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  journeyLink: { flex: 1, minWidth: 1, height: 2, backgroundColor: c.lineStrong },
  journeyLinkDone: { backgroundColor: c.gold },
  prizeStation: { width: 30, height: 30, borderRadius: 10, borderWidth: 1, borderColor: c.gold, backgroundColor: c.goldSoft, justifyContent: "center", alignItems: "center" },
  card: { ...shadow.card, borderWidth: 1, borderColor: c.line, borderRadius: corners.lg, borderCurve: "continuous", backgroundColor: c.surface, overflow: "hidden" },
  taskFace: { flexDirection: "row-reverse", minHeight: 192, backgroundColor: c.surface, position: "relative" },
  ticketSpine: { width: 76, flexShrink: 0, alignItems: "center", justifyContent: "center", gap: space.xs, paddingVertical: space.md, paddingHorizontal: space.xs },
  ticketNumber: { color: c.heroAccent, fontSize: 49, lineHeight: 62, textAlign: "center", writingDirection: "ltr" },
  spineRule: { height: 1, width: 28, marginVertical: space.xs, backgroundColor: c.heroAccent, opacity: 0.35 },
  spineKind: { fontSize: 10, lineHeight: 15, textAlign: "center" },
  ticketBody: { flex: 1, minWidth: 0, padding: space.lg, justifyContent: "center", gap: space.sm },
  missionTitle: { fontSize: 20, lineHeight: 30 },
  ticketFigures: { flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "baseline", columnGap: space.sm },
  ticketPerforation: { position: "absolute", right: 75, top: 14, bottom: 14, borderRightWidth: 1, borderStyle: "dashed", borderColor: c.gold },
  ticketNotch: { position: "absolute", right: 67, width: 18, height: 18, borderRadius: 9, backgroundColor: c.ivory },
  notchTop: { top: -10 },
  notchBottom: { bottom: -10 },
  featureFace: { padding: space.lg, minHeight: 192, justifyContent: "center" },
  featureMark: { width: 62, height: 62, borderRadius: corners.md, borderWidth: 1, borderColor: c.heroAccent, alignItems: "center", justifyContent: "center" },
  heroAccent: { color: c.heroAccent },
  track: { height: 6, flexShrink: 0, minWidth: 0, borderRadius: radius.pill, overflow: "hidden", backgroundColor: c.surfaceAlt },
  fill: { height: "100%", alignSelf: "flex-end", borderRadius: radius.pill, backgroundColor: c.brand },
  goldFill: { backgroundColor: c.gold },
  controls: { borderTopWidth: 1, borderTopColor: c.line, padding: space.md, gap: space.sm },
  secondaryActions: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: space.sm },
  disclosure: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs, minHeight: touch },
  details: { alignItems: "stretch", borderRadius: corners.md, backgroundColor: c.ivory, padding: space.md, gap: space.xs },
  pendingRow: { flexDirection: "row-reverse", gap: space.xs, alignItems: "center" },
  pendingDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: c.warning },
  foil: { overflow: "hidden" },
  completedTicket: { position: "relative" },
  completedStamp: { position: "absolute", left: 20, top: 48, flexDirection: "row-reverse", alignItems: "center", gap: space.sm, padding: space.sm, borderWidth: 2, borderColor: c.gold, borderRadius: corners.sm, backgroundColor: c.surface, transform: [{ rotate: "-11deg" }] },
  scratchControls: { padding: space.md, gap: space.sm },
  popupBody: { alignItems: "center", gap: space.md, paddingVertical: space.lg },
  sealScene: { width: 184, height: 164, alignItems: "center", justifyContent: "center" },
  sealOrbit: { position: "absolute", top: 7, width: 144, height: 144, borderRadius: 72, borderWidth: 1, borderColor: c.gold },
  seal: { width: 122, height: 122, borderRadius: 38, backgroundColor: c.heroTo, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-8deg" }] },
  sealNumber: { fontSize: 54, lineHeight: 65, color: c.heroAccent, textAlign: "center", writingDirection: "ltr" },
  sealCheck: { position: "absolute", width: 33, height: 33, bottom: -10, right: -7, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: c.gold },
  sealStamp: { position: "absolute", bottom: 0, left: 5, paddingHorizontal: space.md, paddingVertical: space.xs, borderWidth: 1, borderColor: c.gold, backgroundColor: c.surface, borderRadius: corners.sm, transform: [{ rotate: "-8deg" }] },
  nextTeaser: { flexDirection: "row-reverse", alignItems: "center", gap: space.md, paddingVertical: space.xs },
  nextNumber: { width: 43, height: 43, borderRadius: corners.sm, backgroundColor: c.goldSoft, alignItems: "center", justifyContent: "center" },
  center: { textAlign: "center" },
  announcer: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 },
}));
