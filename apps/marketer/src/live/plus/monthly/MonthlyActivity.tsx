import { prizeAmount, prizeTerms, prizeText, receiptText, taskProgress, ticketNumber } from "./journeyModel";
import { CampaignHeader } from "./CampaignHeader";
import { PrizeArt } from "./PrizeArt";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, ScrollView as BrowserScrollView, StyleSheet, View } from "react-native";
import { ScrollView as NativeScrollView } from "react-native-gesture-handler";
import { ArrowLeft, Check, Clock3, ChevronDown, Gift, MapPin, PackageCheck, RefreshCw, ShoppingBag, Sparkles, Tag, Trophy } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeIn, FadeInDown, FadeInLeft, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { PumpCounter } from "@naturecare/ui";
import { BrandLoading } from "../../../design/BrandLoading";
import { BloomCelebration } from "./BloomCelebration";
import { BloomSoundControls, useBloomSound, type BloomSound } from "./BloomSound";
import type { BloomPreferences } from "./bloomSoundModel";
import { BranchChoice, RescueChoice } from "./BranchChoice";
import { formatDate, formatQty } from "../../../design/format";
import { Banner, Button, Txt } from "../../../design/kit";
import { MotionIcon } from "../../../design/MotionIcon";
import { EASE_OUT, useReducedMotionSetting } from "../../../design/motion";
import { SuccessCheck } from "../../../design/SuccessCheck";
import { themedStyles, usePalette } from "../../../design/Theme";
import { font, radius, shadow, space, touch } from "../../../design/tokens";

import { useStableCallback } from "../../stable";

import { vault } from "../../vault";
import { loadMonthlyActivity, type MonthlyAction, type MonthlyActivity, type MonthlyTask } from "./api";
import { ScratchCard } from "./ScratchCard";
import { SCRATCH_THRESHOLD } from "./scratchCoverage";

const taskIcons = { orders: PackageCheck, product: ShoppingBag, value: ShoppingBag, province: MapPin, product_province: MapPin, offers: Tag };
const taskKinds = { orders: "تسليم", product: "منتج", value: "طلب واحد", province: "محافظة", product_province: "منتج بمحافظة", offers: "عروض" };
const taskRequirements = {
  orders: "طلبات مسلّمة ومعتمدة", product: "المنتج المختار لهذا النشاط", value: "صافي قيمة منتجات طلب واحد",
  province: "طلبات في المحافظة المختارة", product_province: "المنتج والمحافظة المحددان للنشاط", offers: "من أحد العروض المحددة في التفاصيل",
};
const taskActions = { orders: "عرض الطلبات", product: "عرض المنتج", value: "إنشاء طلب", province: "إنشاء طلب", product_province: "عرض المنتج", offers: "عرض العروض" };
const shownCompletions = new Set<string>();
const revealedRewards = new Set<string>();
const brandedWait = <BrandLoading compact quiet size={20} />;
const ScrollView = Platform.OS === "web" ? BrowserScrollView : NativeScrollView;

const Reduced = React.createContext(false);
export function MonthlyActivityScreen({ owner, updatedAt, hidden, covered, onAward, onTask, onBack, soundPrefs }: {
  soundPrefs: BloomPreferences;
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
  const sound = useBloomSound(owner, soundPrefs, covered);
  const reduced = useReducedMotionSetting() || sound.reduceMotion;
  const { play, step: chime, award } = sound;
  const [activity, setActivity] = useState<MonthlyActivity | null>(null);
  const [announcement, announce] = useState("");
  const [pending, setPending] = useState<MonthlyAction | null>(null);
  const [problem, setProblem] = useState<{ action: MonthlyAction; message: string; campaign: string | null; step: number | null } | null>(null);
  const [popup, setPopup] = useState<string | null>(null);
  const [completionReady, setCompletionReady] = useState<string | null>(null);
  const [rewardSeen, setRewardSeen] = useState<string | null>(null);
  const [finishedScratch, setFinishedScratch] = useState<{ key: string; percent: number } | null>(null);
  const flight = useRef<{ controller: AbortController; quiet: boolean } | null>(null);
  const selectedCampaign = useRef<string | null>(null);
  const [carryover, setCarryover] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ campaign: string; scene: "prize" | "win" } | null>(null);
  const [selection, setSelection] = useState<{ key: string; index: 0 | 1 } | null>(null);
  const automaticReveal = useRef<string | null>(null);
  const lastAward = useRef<string | null>(null);
  const submittedClaim = useRef<string | null>(null);
  const refreshAward = useStableCallback(onAward);

  const request = useStableCallback(async (action: MonthlyAction, campaign: string | null = null, step: number | null = null, quiet: boolean = false) => {
    if (flight.current && (!flight.current.quiet || quiet)) return;
    flight.current?.controller.abort();
    const controller = new AbortController();
    flight.current = { controller, quiet };
    if (!quiet) {
      setPending(action);
      if (action === "claim" || action === "rescue" || action.startsWith("choose_")) play("wait");
    }
    if (action === "claim") submittedClaim.current = campaign;
    setProblem((previous) => !quiet || previous?.action === "view" ? null : previous);
    try {
      const snapshot = await loadMonthlyActivity(action, campaign, step, controller.signal);
      if (controller.signal.aborted) return;
      setActivity(snapshot);
      setProblem((previous) => {
        if (previous?.campaign && previous.campaign !== snapshot.campaign?.id) return null;
        if (previous?.action === "claim" && snapshot.status !== "reward") return null;
        if (previous?.action === "rescue" && !snapshot.task?.rescue) return null;
        if (previous?.action.startsWith("choose_") && (!snapshot.next?.alternative || snapshot.next.position !== previous.step)) return null;
        if (previous?.action === "start" && snapshot.status !== "ready") return null;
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
          setDialog({ campaign: snapshot.campaign.id, scene: "win" });
          award(snapshot.reward.kind ?? "points");
          refreshAward();
        }
      }
      if (snapshot.status === "active" && snapshot.task && (action === "start" ||
        ((action === "reveal" || action.startsWith("choose_") || action === "rescue") && snapshot.task.position === step && !snapshot.message))) {
        play("active");
        if (Platform.OS === "web") announce(snapshot.task.title);
        else AccessibilityInfo.announceForAccessibility(snapshot.task.title);
      }
      if (action === "claim" && snapshot.status === "reward") {
        setProblem({ action, campaign, step, message: snapshot.message || "لم يتأكد الاستلام بعد. أعيدي المحاولة." });
        play("soft");
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      const message = failure instanceof Error ? failure.message : "تعذّر تحديث النشاط. أعيدي المحاولة.";
      setProblem({ action, message, step, campaign });
      if (action !== "view") play("soft");
    } finally {
      if (flight.current?.controller === controller) {
        flight.current = null;
        if (!controller.signal.aborted) setPending(null);
      }
    }
  });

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
        chime(activity?.completed_count ?? 1, campaign?.step_count ?? 1);
      }, reduced ? 0 : 480);
    });
    return () => { present = false; clearTimeout(stampTimer); };
  }, [activity?.completed_count, campaign?.step_count, chime, completionKey, covered, reduced]);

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
  const choice = selection && selection.key === completionKey && next?.alternative ? selection.index : undefined;
  const changeChoice = useStableCallback((index: 0 | 1) => {
    if (!completionKey || pending || choice === undefined || choice === index) return;
    play(index === 0 ? "dial0" : "dial1");
    setSelection({ key: completionKey, index });
    setProblem(null);
  });
  const notch = useStableCallback(() => play("notch"));
  const needsScratch = (!!next && choice === undefined) || !!rewardKey && rewardSeen !== rewardKey;
  const terms = status === "reward" && reward && !needsScratch ? prizeTerms(reward, hidden) : "";
  const scratchKey = next ? completionKey : rewardKey;
  const finishScratch = useCallback((percent: number) => {
    if (scratchKey) setFinishedScratch({ key: scratchKey, percent });
  }, [scratchKey]);
  const scene = popup && popup === completionKey ? "step"
    : dialog && dialog.campaign === campaign?.id && ((dialog.scene === "prize" && status === "reward" && !needsScratch)
      || (dialog.scene === "win" && status === "claimed")) ? dialog.scene : null;
  const popupVisible = !!scene && !covered;
  const foilBusy = !!pending || popupVisible || covered || !!completionKey && completionReady !== completionKey;
  const openPrize = useStableCallback(() => {
    if (!campaign || !reward || status !== "reward" || pending) return;
    setDialog({ campaign: campaign.id, scene: "prize" });
    play("open");
  });
  const reveal = useStableCallback(() => {
    if (foilBusy || !campaign || !needsScratch) return;
    if (next && completionKey) {
      play("sweep");
      if (next.alternative) setSelection({ key: completionKey, index: 0 });
      else void request("reveal", campaign.id, next.position);
      return;
    }
    if (!rewardKey) return;
    revealedRewards.add(rewardKey);
    setRewardSeen(rewardKey);
    void vault.set(rewardKey, true).catch(() => {});
    openPrize();
  });

  useEffect(() => {
    // The progress stays live, but replacing the foil waits for the finger to lift.
    // A response must not remove the pointer's captured target during the same stroke.
    if (problem?.action === "reveal" || !scratchKey || finishedScratch?.key !== scratchKey || finishedScratch.percent < SCRATCH_THRESHOLD
      || !needsScratch || foilBusy || automaticReveal.current === scratchKey) return;
    automaticReveal.current = scratchKey;
    reveal();
  }, [finishedScratch, foilBusy, needsScratch, problem, reveal, scratchKey]);

  const closePopup = () => {
    if (pending) return;
    if (scene === "step") { setPopup(null); play("sweep"); }
    else { setDialog(null); play("tap"); }
  };
  const retry = () => {
    if (!problem) return;
    void request(problem.action, problem.campaign, problem.step);
  };
  const currentCampaign = activity?.current_campaign_id;
  const showCampaign = (id: string) => {
    play("tap");
    setDialog(null);
    selectedCampaign.current = id;
    void request("view", id);
  };
  const softEntrance = reduced ? undefined : FadeInLeft.duration(420).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
  const revealEntrance = reduced ? undefined : FadeIn.duration(200).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
  const rise = reduced ? undefined : FadeInDown.duration(230).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
  const statusCopy = !campaign || status === "none" ? { title: "لا يوجد نشاط متاح الآن", body: "يظهر النشاط هنا عند فتح المشاركة." }
    : status === "expired" ? { title: "انتهى النشاط", body: "يمكنكِ العودة إلى مكافآتي ومتابعة الأنشطة القادمة." }
    : { title: "اكتمل عدد المشاركات", body: "تابعي مكافآتي لمعرفة موعد النشاط القادم." };

  if (!activity && !problem) return <BrandLoading label="جارٍ تحميل النشاط الشهري…" />;
  return <Reduced.Provider value={reduced}><ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
    {Platform.OS === "web" && <Txt style={s.announcer} aria-live="polite">{announcement}</Txt>}
    {problem && problem.action !== "reveal" && problem.action !== "claim" && <Banner tone="danger" message={problem.message} action={{ title: "إعادة المحاولة", onPress: retry }} />}
    {!!activity?.message && !problem && <Banner tone="warning" message={activity.message} />}
    {currentCampaign && currentCampaign !== campaign?.id && <Button
      sound={null} title="عرض النشاط الحالي" onPress={() => showCampaign(currentCampaign)} variant="secondary"
      disabled={!!pending || popupVisible} />}
    {carryover && campaign && carryover !== campaign.id && <Button
      sound={null} title="عرض جائزة النشاط السابق" onPress={() => showCampaign(carryover)} variant="secondary" disabled={!!pending || popupVisible} />}
    {campaign && activity && <>
      <CampaignHeader key={campaign.id} activity={activity} hidden={hidden} opened={!needsScratch}
        choice={choice} onChoice={pending ? undefined : changeChoice} onNotch={notch} reduced={reduced} />
      {status === "ready" && <Animated.View entering={softEntrance} style={s.card} testID="monthly-activity-card">
        <FeatureFace label="قبل البدء" title="مهمتكِ الأولى جاهزة" body={campaign.description || "أكملي المهمات بالترتيب لتحصلي على الجائزة."} icon="start" />
        <View style={s.controls}>
          <Txt kind="small" tone="soft" style={s.center}>{campaign.step_count === 1 ? "بعد اعتماد المهمة، امسحي الغطاء لكشف جائزتكِ." : "بعد كل إنجاز، امسحي الغطاء الذهبي لاكتشاف ما يليه."}</Txt>
          <Button sound={null} title="ابدئي النشاط" testID="monthly-activity-start" loading={pending === "start"} loadingIcon={brandedWait}
          disabled={!!pending && pending !== "start"} onPress={() => { play("tap"); void request("start", campaign.id); }} icon={Sparkles} /></View>
      </Animated.View>}
      {status === "active" && activity.task && <ActiveTask key={campaign.id + "." + activity.task.position} entrance={revealEntrance} task={activity.task} hidden={hidden}
        sound={sound} waiting={pending === "view"} busy={!!pending}
        rescue={() => void request("rescue", campaign.id, activity.task!.position)}
        refresh={() => { play("tap"); void request("view", campaign.id); }} open={onTask} />}
      {choice !== undefined && next?.alternative && <BranchChoice task={next} alternative={next.alternative} hidden={hidden}
        selected={choice} select={changeChoice} pending={pending} reduced={reduced}
        confirm={() => void request(choice === 0 ? "choose_primary" : "choose_alternative", campaign.id, next.position)} />}
      {needsScratch && (next || reward) && <Animated.View key={scratchKey} entering={revealEntrance} style={s.card} testID="monthly-activity-card">
        {!!completionKey && (popup === completionKey || completionReady !== completionKey) && activity.task ? <View style={s.completedTicket}>
          <TaskFace task={activity.task} hidden={hidden} /><View style={s.completedStamp}><Txt kind="heading" tone="gold">أُنجزت</Txt><Check size={17} color={c.goldInk} /></View>
        </View> : <RevealTicket sound={sound} hidden={hidden} next={next} reward={reward} busy={foilBusy}
          onEnd={finishScratch} onReveal={reveal} loading={pending === "reveal"}
          error={problem?.action === "reveal" ? problem.message : null} retry={retry} />}
      </Animated.View>}
      {!needsScratch && status === "reward" && reward && <Animated.View entering={revealEntrance} style={s.card} testID="monthly-activity-card">
        <FeatureFace label="اكتملت كل المهمات" title={hidden ? "مكافأة النشاط" : reward.label} body={prizeText(reward.kind,prizeAmount(reward),hidden)} icon="reward" />
        {!!terms && <View style={s.controls}><Txt kind="small" tone="soft">{terms}</Txt></View>}
        <View style={s.controls}>
          <Button title="عرض الجائزة" testID="monthly-open-prize" icon={Gift} sound={null} disabled={!!pending} onPress={openPrize} />
        </View>
      </Animated.View>}
      {status === "claimed" && scene !== "win" && reward && <Animated.View entering={rise} style={s.card} testID="monthly-activity-card" accessibilityLiveRegion="polite">
        <FeatureFace label="تم استلام الجائزة" title={hidden ? "مكافأة النشاط" : reward.label} body={receiptText(reward,hidden)} icon="claimed" />
        <View style={s.controls}>
          {!!reward.claimed_at && <Txt kind="small" tone="soft">تاريخ الاستلام {formatDate(reward.claimed_at)} بتوقيت دمشق</Txt>}
          {!!prizeTerms(reward, hidden) && <Txt kind="small">{prizeTerms(reward, hidden)}</Txt>}
        </View>
        <View style={s.controls}><Button title="العودة إلى مكافآتي" variant="ghost" sound={null} onPress={onBack} /></View>
      </Animated.View>}
    </>}
    {!!activity && (!campaign || status === "none" || status === "expired" || status === "full") && <Animated.View entering={softEntrance} style={s.card}>
      <FeatureFace label="النشاط الشهري" title={statusCopy.title} body={statusCopy.body} icon="empty" />
      <View style={s.controls}><Button title="العودة إلى مكافآتي" variant="ghost" sound={null} onPress={onBack} /></View>
    </Animated.View>}
    {campaign && <BloomSoundControls sound={sound} />}
  </ScrollView>
    {activity && campaign && scene && !covered && <BloomCelebration activity={activity} scene={scene} hidden={hidden}
      sound={sound} reduced={reduced} busy={!!pending} close={closePopup} back={onBack}
      error={problem?.action === "claim" ? problem.message : undefined}
      verify={() => void request("view", campaign.id)} claim={() => void request("claim", campaign.id)} />}
  </Reduced.Provider>;
}

// Keep the high-frequency scratch updates local. The campaign, stations and artwork stay mounted.
function RevealTicket({ sound, hidden, next, reward, busy, onEnd, onReveal, loading, error, retry }: {
  sound: BloomSound; hidden: boolean; next: MonthlyTask | null | undefined; reward: MonthlyActivity["reward"] | undefined; busy: boolean;
  onEnd: (percent: number) => void; onReveal: () => void; loading: boolean; error: string | null; retry: () => void;
}) {
  const s = useStyles();
  const reduced = React.useContext(Reduced);
  const [percent, setPercent] = useState(0);
  const last = useRef({ time: 0, percent: 0 });
  const progress = useStableCallback((value: number) => {
    const now = Date.now();
    const previous = last.current;
    if (previous.percent < SCRATCH_THRESHOLD && value >= SCRATCH_THRESHOLD) {
      sound.stopScratch();
      sound.play("edge");
    } else if (value > previous.percent && value < SCRATCH_THRESHOLD) {
      sound.scratch(Math.min(1, (value - previous.percent) * 15 / Math.max(12, now - previous.time)));
    }
    last.current = { time: now, percent: value };
    setPercent(value);
  });
  const [holding, setHolding] = useState(false);
  const finish = useStableCallback((value: number, canceled: boolean = false) => {
    sound.stopScratch();
    setHolding(false);
    if (!canceled) onEnd(value);
  });
  const ready = percent >= SCRATCH_THRESHOLD;
  const hint = loading ? "جارٍ فتح المهمة…" : error ? "تعذّر فتح المهمة" : ready ? holding ? "ارفعي إصبعكِ للكشف" : "المسي الغطاء أو اضغطي للكشف"
    : percent ? "تابعي المسح حتى " + SCRATCH_THRESHOLD + "٪" : "امسحي " + SCRATCH_THRESHOLD + "٪ من الغطاء";
  return <>
    <View style={s.foil}>
      <ScratchCard reduceMotion={reduced} onPercent={progress} onStart={setHolding} onEnd={finish} disabled={busy || !!error} number={next?.position} reward={!!reward}>
        {next ? <TaskFace task={next} hidden={hidden} /> : reward && <FeatureFace label="جائزتكِ" title={hidden ? "مكافأة النشاط" : reward.label}
          body={prizeText(reward.kind, prizeAmount(reward), hidden)} icon="reward" />}
      </ScratchCard>
    </View>
    <View style={s.scratchControls}>
      <View style={s.timeline}>
        <Txt kind="body" tone="brand" style={[s.strong, s.flex]} testID="monthly-scratch-hint">{hint}</Txt>
        <View testID="monthly-scratch-percent" accessible accessibilityRole="progressbar" accessibilityLabel="نسبة كشف الغطاء"
          accessibilityValue={{ min: 0, max: 100, now: percent, text: percent + "٪" }}
          {...(Platform.OS === "web" ? { "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percent, "aria-valuetext": percent + "٪" } : {})}>
          <Txt kind="heading" tone="gold" numeric>{percent}٪</Txt></View>
      </View>
      <Progress value={percent} gold />
      {error ? <Banner tone="danger" message={error} action={{ title: "إعادة المحاولة", onPress: retry }} />
        : <Button title={next ? "اكشفي المهمة التالية" : "اكشفي الجائزة"} small variant="secondary" testID="monthly-activity-reveal" sound={null}
          loading={loading} loadingIcon={brandedWait} disabled={busy && !loading} onPress={onReveal} icon={Sparkles} />}
    </View>
  </>;
}

function ActiveTask({ task, hidden, waiting, refresh, open, entrance, sound, busy, rescue }: {
  sound: BloomSound; busy: boolean; rescue: () => void;
  task: MonthlyTask; hidden: boolean; waiting: boolean; refresh: () => void;
  open: (task: MonthlyTask) => void; entrance: ReturnType<typeof FadeIn.duration> | undefined;
}) {
  const s = useStyles();
  const c = usePalette();
  const [details, setDetails] = useState(false);
  const progress = taskProgress(task, hidden);
  const reduced = React.useContext(Reduced);
  const turn = useAnimatedStyle(() => {
    const angle = details ? "180deg" : "0deg";
    const rotate = reduced ? angle : withTiming(angle, { duration: 180, reduceMotion: ReduceMotion.System });
    return { transform: [{ rotate }] };
  });
  return <Animated.View entering={entrance} style={s.card} testID="monthly-activity-card">
    <TaskFace task={task} hidden={hidden} />
    <View style={s.controls}>
      {!!task.opened_at && <Txt kind="small" tone="soft">بدأ الاحتساب {formatDate(task.opened_at)} بتوقيت دمشق</Txt>}
      {!!task.rescue && !task.confirmed && !task.pending && <RescueChoice key={task.rescue.title} task={task.rescue} hidden={hidden} busy={busy} confirm={rescue} sound={sound} />}
      {!!progress.waiting && <View style={s.pendingRow}><Clock3 size={16} color={c.warning} aria-hidden />
        <Txt kind="small" style={s.flex} tone="warning" testID="monthly-pending">{progress.waiting}</Txt></View>}
      <Button title={taskActions[task.metric] ?? "عرض الطلبات"} sound={null} disabled={busy} onPress={() => { sound.play("tap"); open(task); }} icon={ArrowLeft} />
      <View style={s.secondaryActions}>
        <Pressable testID="monthly-counting-toggle" accessibilityRole="button" accessibilityState={{ expanded: details }} aria-expanded={details}
          onPress={() => { sound.play("tap"); setDetails(!details); }} style={({ pressed }) => [s.disclosure, pressed && s.pressed]}>
          <Txt kind="small" style={s.strong} tone="brand">كيف تُحسب؟</Txt>
          <Animated.View style={turn} aria-hidden><ChevronDown size={16} color={c.brand} /></Animated.View>
        </Pressable>
        <Button title="تحديث التقدّم" testID="monthly-activity-refresh" sound={null} disabled={busy && !waiting} small variant="ghost" icon={RefreshCw} loading={waiting} loadingIcon={brandedWait} onPress={refresh} />
      </View>
      {details && <Animated.View entering={reduced ? undefined : FadeInDown.duration(180)} style={s.details} testID="monthly-counting-details">
        <Txt kind="small" style={s.strong} tone="brand">{progress.rule}</Txt>
        {!!task.description && (!!task.product_name || !!task.province) && <Txt kind="small">{task.description}</Txt>}
        {!!task.offer_names?.length && <Txt kind="small">العروض المشمولة · {task.offer_names.join("، ")}</Txt>}
        <Txt kind="small" tone="soft">نحتسب طلباتكِ التي تُسلّم بعد فتح المهمة، وبعد التحصيل عند الحاجة. لا يتكرّر الطلب بين المهمات، وقد يغيّر المرتجع تقدّمكِ.</Txt>
      </Animated.View>}
    </View>
  </Animated.View>;
}

const ProgressCircle = Animated.createAnimatedComponent(Circle);

function NumberSeal({ position, percent }: { position: number; percent: number }) {
  const s = useStyles();
  const c = usePalette();
  const reduced = React.useContext(Reduced);
  const amount = useSharedValue(0);
  useEffect(() => {
    amount.set(reduced ? percent : withTiming(percent, { duration: 480, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [amount, percent, reduced]);
  const circumference = 2 * Math.PI * 30;
  const arc = useAnimatedProps(() => ({ strokeDashoffset: circumference * (1 - amount.get() / 100) }));
  return <View style={s.numberSeal}>
    <Svg style={StyleSheet.absoluteFill} height={68} width={68} viewBox="0 0 68 68" aria-hidden>
      <Circle cx={34} cy={34} r={30} fill="none" stroke={c.heroMuted} strokeWidth={2} opacity={0.25} />
      <ProgressCircle cx={34} cy={34} r={30} stroke={c.heroAccent} fill="none" strokeWidth={3.5}
        strokeLinecap="round" strokeDasharray={[circumference, circumference]} animatedProps={arc} transform="rotate(-90 34 34)" />
    </Svg>
    <Txt kind="title" numeric maxFontSizeMultiplier={1.15} style={s.ticketNumber}>{ticketNumber(position)}</Txt>
  </View>;
}

const TaskFace = React.memo(function TaskFace({ task, hidden }: { task: MonthlyTask; hidden: boolean }) {
  const s = useStyles();
  const c = usePalette();
  const reduced = React.useContext(Reduced);
  const Icon = taskIcons[task.metric] ?? ShoppingBag;
  const p = taskProgress(task, hidden);
  const requirement = [task.product_name, task.province].filter(Boolean).join(" · ") || task.description || taskRequirements[task.metric];
  const longValue = task.confirmed >= 1000000 || !Number.isInteger(task.confirmed);
  return <View style={s.taskFace} testID="monthly-task-face">
    <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.ticketSpine}>
      <Txt kind="caption" tone="onHero" style={s.center}>المهمة</Txt>
      <NumberSeal position={task.position} percent={p.percent} />
      <View style={s.spineRule} />
      <MotionIcon icon={Icon} size={22} color={c.heroAccent} aria-hidden />
      <Txt kind="caption" tone="onHero" style={s.spineKind}>{taskKinds[task.metric]}</Txt>
    </LinearGradient>
    <View style={s.ticketBody}>
      <Txt kind="heading" accessibilityRole="header" testID="monthly-task-title">{task.title}</Txt>
      <Txt kind="small" tone="soft" testID="monthly-task-requirement">{requirement}</Txt>
      <View style={s.ticketFigures} accessible accessibilityRole="progressbar" accessibilityLabel={p.hint}
        accessibilityValue={{min: 0, max: 100, now: p.percent, text: p.confirmed + " من " + p.target}}>
        {longValue ? <Txt kind="heading" tone="brand" style={s.shrink} numeric>{p.confirmed}</Txt>
          : <PumpCounter value={task.confirmed} color={c.brand} size={task.confirmed >= 1000 ? 23 : 32} currency={false}
            hidden={hidden && p.singleOrder} still={reduced} accessible={false} />}
        <Txt kind="small" tone="soft" style={s.shrink}>من {p.singleOrder ? p.target : formatQty(task.target)}</Txt>
      </View>
      <Progress value={p.percent} />
      <View style={s.timeline}><Txt kind="small" style={s.flex} tone="soft">{p.hint}</Txt>
        <Txt kind="small" style={s.strong} tone="gold" numeric>{p.percent}٪</Txt></View>
    </View>
    <TicketEdge />
  </View>;
});

function TicketEdge() {
  const s = useStyles();
  return <>
    <View style={s.ticketPerforation} aria-hidden />
    <View style={[s.ticketNotch, s.notchTop]} aria-hidden /><View style={[s.ticketNotch, s.notchBottom]} aria-hidden />
  </>;
}

function FeatureFace({ label, title, body, icon }: { label: string; title: string; body: string; icon: "start" | "reward" | "claimed" | "empty" }) {
  const s = useStyles();
  const c = usePalette();
  const Icon = icon === "start" ? Sparkles : Trophy;
  if (icon === "reward" || icon === "claimed") return <LinearGradient colors={[c.heroFrom, c.heroTo]} style={s.prizeFace}>
    <PrizeArt open size={108} />
    <View style={s.flex}>
      <View style={s.prizeHeading}>{icon === "claimed" && <SuccessCheck size={18} ink={c.heroAccent} />}
        <Txt kind="small" tone="onHero" style={s.shrink}>{label}</Txt></View>
      <Txt kind="heading" tone="onHero" accessibilityRole="header">{title}</Txt>
      <Txt kind={icon === "reward" ? "title" : "small"} style={s.heroAccent}>{body}</Txt>
    </View>
  </LinearGradient>;
  return <View style={s.taskFace}>
    <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.ticketSpine}>
      <MotionIcon icon={Icon} size={33} color={c.heroAccent} aria-hidden />
      <View style={s.spineRule} /><Txt kind="caption" tone="onHero" style={s.center}>رحلتكِ</Txt>
    </LinearGradient>
    <View style={s.ticketBody}>
      <Txt kind="caption" tone="gold">{label}</Txt>
      <Txt kind="heading" accessibilityRole="header">{title}</Txt>
      <Txt kind="small" tone="soft">{body}</Txt>
    </View>
    <TicketEdge />
  </View>;
}

function Progress({ value, gold = false }: { value: number; gold?: boolean }) {
  const s = useStyles();
  const reduced = React.useContext(Reduced);
  const amount = useSharedValue(0);
  useEffect(() => {
    const next = Math.max(0, Math.min(value, 100));
    amount.set(reduced || gold ? next : withTiming(next, {duration: 480, easing: EASE_OUT, reduceMotion: ReduceMotion.System}));
  }, [amount, gold, reduced, value]);
  const style = useAnimatedStyle(() => ({width: `${amount.get()}%` as const}));
  return <View style={s.track} aria-hidden><Animated.View style={[s.fill, gold && s.goldFill, style]} />{gold && <View style={s.threshold} />}</View>;
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  page: { width: "100%", maxWidth: 620, alignSelf: "center", padding: space.lg, paddingBottom: space.xxl, gap: space.lg },
  pressed: { opacity: 0.83 },
  strong: { fontFamily: font.bold },
  shrink: { flexShrink: 1 },
  numberSeal: { width: 68, height: 68, alignItems: "center", justifyContent: "center" },
  timeline: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  prizeFace: { minHeight: 192, flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md },
  prizeHeading: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs },
  card: { ...shadow.card, borderWidth: 1, borderColor: c.line, borderRadius: corners.lg, borderCurve: "continuous", backgroundColor: c.surface, overflow: "hidden" },
  taskFace: { flexDirection: "row-reverse", minHeight: 192, backgroundColor: c.surface, position: "relative" },
  ticketSpine: { width: 76, flexShrink: 0, alignItems: "center", justifyContent: "center", gap: space.xs, paddingVertical: space.md, paddingHorizontal: space.xs },
  ticketNumber: { color: c.heroAccent, fontSize: 31, lineHeight: 41, textAlign: "center", writingDirection: "ltr" },
  spineRule: { height: 1, width: 28, marginVertical: space.xs, backgroundColor: c.heroAccent, opacity: 0.35 },
  spineKind: { textAlign: "center" },
  ticketBody: { flex: 1, minWidth: 0, padding: space.md, justifyContent: "center", gap: space.xs },
  ticketFigures: { flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", columnGap: space.sm },
  ticketPerforation: { position: "absolute", right: 75, top: 14, bottom: 14, borderRightWidth: 1, borderStyle: "dashed", borderColor: c.gold },
  ticketNotch: { position: "absolute", right: 67, width: 18, height: 18, borderRadius: 9, backgroundColor: c.ivory },
  notchTop: { top: -10 },
  notchBottom: { bottom: -10 },
  heroAccent: { color: c.heroAccent },
  threshold: { position: "absolute", right: `${SCRATCH_THRESHOLD}%`, height: "100%", width: 3, backgroundColor: c.goldInk },
  track: { height: 8, flexShrink: 0, minWidth: 0, borderRadius: radius.pill, overflow: "hidden", backgroundColor: c.surfaceAlt },
  fill: { height: "100%", alignSelf: "flex-end", borderRadius: radius.pill, backgroundColor: c.brand },
  goldFill: { backgroundColor: c.gold },
  controls: { borderTopWidth: 1, borderTopColor: c.line, padding: space.md, gap: space.sm },
  secondaryActions: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: space.sm },
  disclosure: { flexDirection: "row-reverse", alignItems: "center", gap: space.xs, minHeight: touch },
  details: { alignItems: "stretch", borderRadius: corners.md, backgroundColor: c.ivory, padding: space.md, gap: space.xs },
  pendingRow: { flexDirection: "row-reverse", gap: space.sm, alignItems: "center" },
  foil: { overflow: "hidden" },
  completedTicket: { position: "relative" },
  completedStamp: { position: "absolute", left: 20, top: 48, flexDirection: "row-reverse", alignItems: "center", gap: space.sm, padding: space.sm, borderWidth: 2, borderColor: c.gold, borderRadius: corners.sm, backgroundColor: c.surface, transform: [{ rotate: "-11deg" }] },
  scratchControls: { padding: space.md, gap: space.sm },
  center: { textAlign: "center" },
  announcer: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 },
}));
