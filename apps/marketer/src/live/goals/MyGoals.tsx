// «أهدافي» · her personal goals inside NatureCare Plus. One sentence shapes the section: «هذا هدفكِ، هذا ما تحقق فعلاً،
// هذا ما قد يتحقق بعد التسليم، هذا سبب الرقم، وهذه أفضل خطوة تستطيعين فعلها الآن». The goal in front, the nearest step,
// the tools, her other goals and the record; every write goes through a sheet that waits for the server, and one scene
// celebrates what really happened while she was away (never a tap, never twice).
//
// States: no copy yet → a skeleton shaped like the goal card and the step card; the section is off on this server →
// exactly the introduction the tab showed before; a read that failed with nothing to show → the problem in place with
// retry; a read that failed over a copy → the copy stays with a calm note; a refresh keeps the content.
// Motion: goals/motion.ts, rows 1–15.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSound } from "../../sound/SoundProvider";
import { Pressable, StyleSheet, View } from "react-native";
import { Archive, CircleAlert, Pause, Pencil, Play, Plus, ReceiptText, Star, WifiOff, type LucideIcon } from "lucide-react-native";
import { Celebration, SkeletonActive, SkeletonBlock, StatePanel, useToast, type CelebrationArtState } from "@naturecare/ui";
import { useNotify } from "../../design/Feedback";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { themedStyles, useCorners, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { ServerError } from "../api";
import { GoalsArt, GoalsIntro } from "../plus/Intros";
import { maskMoney } from "../storefront/club";
import { AnimatedChevron, Collapsible } from "../storefront/ClubParts";
import { rtlRow, Sheet, useSheetClose } from "../storefront/controls";
import { goalAction, loadGoalsHome, markGoalSeen } from "./api";
import { ArchivedRow, GoalCard, GoalRow } from "./GoalCard";
import { GoalDeck } from "./GoalDeck";
import { GoalGalleryWaiting, GoalWaitingMark } from "./GoalGalleryWaiting";
import type { GoalBrowse } from "./GoalsHome";
import { personalPreview } from "./goalViews";
import { metricHelp } from "./leaderGoals";
import { GoalDetailsSheet } from "./GoalDetails";
import { useCoversScene } from "../plus/ambience/screen";
import { GoalEditor, type EditorStart } from "./GoalEditor";
import { GoalStorySheet } from "./GoalStory";
import { PlansSheet, RhythmSheet, SupportSheet, ToolsCard, type Tool } from "./GoalTools";
import {
  activeGoals, archivedGoals, arrival, canAddGoal, cardState, markSeen, PATHS, pathStart, primaryGoal, renewDraft,
  type Arrival, type GoalPath, type GoalsHome, type PersonalGoal,
} from "./model";
import { NextStepCard } from "./NextStep";
import { GoalArrivalArt, PressCard, SectionTitle } from "./parts";
import { useResource } from "./useResource";

export type MyGoalsProps = {
  owner: string;
  /** Amounts are hidden (her preference, or the wallet lock). */
  hidden: boolean;
  now: number;
  /** Changes when the screen around it was refreshed: the section reads the server again. */
  refreshKey: number;
  /** Another scene owns the screen (a tier celebration, the notification centre): an arrival waits for it to end. */
  quiet: boolean;
  onNewOrder?: () => void;
  onOpenOrder?: (orderId: string) => void;
  /** A supervisor, manager or deputy: goals count her share of the team's orders, and there is no «طلب جديد». */
  leader?: boolean;
  /** A supervisor, who also sells in her name: her own sales count with her team share (leaderGoals). */
  seller?: boolean;
  browse?: GoalBrowse;
};

/** The server's own sentence when the limit is reached (goal_save), shown before she even tries. */
const LIMIT_LINE = "تتابعين خمسة أهداف كحد أقصى. أرشفي هدفاً لتضيفي غيره";
/** Arrivals shown in this session, by account: a scene never plays twice, whatever is mounted again. */
const shownArrivals = new Set<string>();

type SheetState =
  | { k: "editor"; start: EditorStart }
  | { k: "manage"; goal: string; confirm?: boolean }
  | { k: "details"; goal: string }
  | { k: "story"; goal: string }
  | { k: Tool };

export function MyGoals({ owner, hidden, refreshKey, quiet, onNewOrder, onOpenOrder, leader, seller, browse }: MyGoalsProps) {
  const c = usePalette();
  const s = useStyles();
  const toast = useToast();
  const notify = useNotify();
  const sound = useSound();
  const resource = useResource<GoalsHome>("goals", owner, loadGoalsHome, refreshKey);
  const { data, accept, refresh } = resource;
  const [sheet, setSheet] = useState<SheetState | null>(null);
  // What opens when the sheet on screen has finished leaving (a choice in one sheet that leads to another).
  const after = useRef<SheetState | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [resuming, setResuming] = useState("");
  const [scene, setScene] = useState<{ arrival: Arrival; icon: string; goal: string; visible: boolean } | null>(null);
  const storyAfterScene = useRef("");
  // Her sheets and the arrival hold the seasonal scene on the Plus card behind them.
  useCoversScene(!!sheet || !!scene);

  const home = data && data.enabled ? data : null;
  const closeSheet = useCallback(() => { setSheet(after.current); after.current = null; }, []);

  // One arrival for everything unseen, only from an answer the server gave in this visit (never from the session copy,
  // never because the section was mounted again), and only when nothing else owns the screen.
  // A write's reply is not a visit: only a new read of the page (`fresh`) is considered, once.
  const answered = resource.fresh > 0 && !resource.stale && !resource.error && !resource.loading;
  const [considered, setConsidered] = useState(0);
  // While something else owns the screen (another scene, one of her sheets) the answer waits for it.
  if (home && answered && considered !== resource.fresh && !quiet && !sheet && !scene) {
    setConsidered(resource.fresh);
    const next = arrival(activeGoals(home));
    if (next && !shownArrivals.has(`${owner}:${next.key}`)) {
      const lead = home.goals.find((g) => g.id === next.seen[0]?.goal);
      setScene({ arrival: next, icon: lead?.icon ?? "target", goal: lead?.id ?? "", visible: true });
    }
  }

  const onSceneShown = useCallback(() => {
    if (!scene) return;
    shownArrivals.add(`${owner}:${scene.arrival.key}`);
    notify(true);
    sound("goal");
    // She saw it: the server remembers, and this copy stops offering it.
    for (const entry of scene.arrival.seen) void markGoalSeen(entry.goal, entry.kinds).catch(() => {});
    accept((current) => markSeen(current, scene.arrival.seen));
  }, [scene, owner, notify, accept, sound]);

  if (data === undefined) {
    if (resource.error) {
      return (
        <StatePanel tone="problem" icon={<WifiOff size={26} color={c.danger} strokeWidth={1.7} />} title="تعذّر تحميل أهدافكِ" body="لم نصل إلى أهدافكِ الآن. تحققي من الاتصال وأعيدي المحاولة."
          action={<Button small title="إعادة المحاولة" onPress={refresh} />} testID="goals-problem" />
      );
    }
    return browse ? <GoalGalleryWaiting layout={browse.layout} testID="goals-skeleton" label="جارٍ تحميل أهدافكِ" />
      : <SkeletonActive.Provider value={false}><GoalsSkeleton /></SkeletonActive.Provider>;
  }
  // No such section on this server, or it is switched off: what the tab showed before.
  if (!home) return <GoalsIntro />;

  const today = home.today;
  const primary = primaryGoal(home);
  const live = activeGoals(home);
  const others = live.filter((g) => g.id !== primary?.id);
  const focused = live.find((g) => g.id === browse?.focus) ?? primary;
  const archived = archivedGoals(home);
  const goalOf = (id: string) => home.goals.find((g) => g.id === id) ?? null;
  const saved = (next: GoalsHome, message: string, partial?: string) => { accept(next); toast.show({ title: message, message: partial, meaning: partial ? "attention" : "done" }); };
  const create = (path: GoalPath | null, then?: { action: "primary" }) =>
    setSheet({ k: "editor", start: { mode: "create", draft: pathStart(path, today, home.baseline), then } });

  async function resume(goal: PersonalGoal) {
    if (resuming) return;
    setResuming(goal.id);
    try { saved(await goalAction(goal.id, "resume"), "عاد هدفكِ إلى العدّ"); }
    catch (e) { notify(false); toast.show({ title: "تعذّر استئناف الهدف", message: (e as Error).message, meaning: "problem" }); }
    setResuming("");
  }

  const current = sheet && "goal" in sheet ? goalOf(sheet.goal) : null;
  const sceneGoal = scene ? goalOf(scene.goal) : null;
  const sceneMasked = (text: string) => maskMoney(text, hidden);

  return (
    <View style={s.section} testID="my-goals">
      {!browse && <SectionTitle title="هدفي الشخصي" note={live.length > 1 ? `${live.length} من ${home.limit}` : undefined} />}
      {!!resource.error && (
        <Banner tone="neutral" message="تعذّر التحديث الآن. ما ترينه من آخر قراءة، وقد لا تكون الأرقام محدّثة." action={{ title: "إعادة المحاولة", onPress: refresh }} />
      )}

      {primary && focused && browse ? (
        <>
          <GoalDeck items={[primary, ...others].map((goal) => personalPreview(goal, today, hidden))} {...browse}
            onOpen={(id) => setSheet({ k: "details", goal: id })} testID="personal-goals-gallery" dialogOpen={!!sheet} openLabel="كيف حُسب هذا الرقم؟" />
          {leader && seller && <Txt kind="small" tone="soft">{metricHelp(focused.metric, leader, seller)}</Txt>}
          <View style={s.group}>
            <Button title={maskMoney(`إدارة الهدف: ${focused.title}`, hidden)} icon={Pencil} variant="secondary" small onPress={() => setSheet({ k: "manage", goal: focused.id })} />
            {cardState(focused) === "paused" && <Button title="استئناف الهدف" icon={Play} small loading={resuming === focused.id} onPress={() => void resume(focused)} />}
            {cardState(focused) === "reached" && <View style={s.group} testID="goal-reached">
              <Button title="قصة إنجازي" icon={Star} small onPress={() => setSheet({ k: "story", goal: focused.id })} />
              {canAddGoal(home) && <Button title="هدف جديد" icon={Plus} small variant="secondary" onPress={() => create(home.profile.path, { action: "primary" })} />}
              <Button title="أرشفة" icon={Archive} small variant="ghost" onPress={() => setSheet({ k: "manage", goal: focused.id, confirm: true })} />
            </View>}
            {cardState(focused) === "ended" && <Button title="فترة جديدة بالهدف نفسه" small disabled={!canAddGoal(home)}
              onPress={() => setSheet({ k: "editor", start: { mode: "create", title: "فترة جديدة", draft: renewDraft(focused, today), then: { action: "archive", goal: focused.id } } })} />}
          </View>
          <NextStepCard home={home} goal={focused} leader={leader && !seller} onNewOrder={onNewOrder} onOpenOrder={onOpenOrder} />
          <ToolsCard home={home} leader={leader} onOpen={(k) => setSheet({ k })} />
        </>
      ) : primary ? (
        <>
          <GoalCard key={primary.id} goal={primary} today={today} hidden={hidden} leader={leader} seller={seller} busy={resuming === primary.id}
            onManage={() => setSheet({ k: "manage", goal: primary.id })} onDetails={() => setSheet({ k: "details", goal: primary.id })}
            onStory={() => setSheet({ k: "story", goal: primary.id })} onNew={() => create(home.profile.path, { action: "primary" })}
            onRenew={() => setSheet({ k: "editor", start: { mode: "create", title: "فترة جديدة", draft: renewDraft(primary, today), then: { action: "archive", goal: primary.id } } })}
            onArchive={() => setSheet({ k: "manage", goal: primary.id, confirm: true })} onResume={() => void resume(primary)} />
          <NextStepCard home={home} goal={primary} leader={leader && !seller} onNewOrder={onNewOrder} onOpenOrder={onOpenOrder} />
          <ToolsCard home={home} leader={leader} onOpen={(k) => setSheet({ k })} />
        </>
      ) : <FirstGoal home={home} onPath={(path) => create(path)} />}

      {!!primary && (!browse || !focused || cardState(focused) !== "reached" || !canAddGoal(home)) && (
        <View style={s.group}>
          {!browse && !!others.length && <SectionTitle title="أهداف أخرى أتابعها" />}
          {!browse && !!others.length && (
            <Card style={s.list}>
              {others.map((goal, i) => (
                <React.Fragment key={goal.id}>
                  {i > 0 && <View style={s.rule} />}
                  <GoalRow goal={goal} today={today} hidden={hidden} onPress={() => setSheet({ k: "manage", goal: goal.id })} />
                </React.Fragment>
              ))}
            </Card>
          )}
          <Button title="هدف جديد" icon={Plus} variant="secondary" small disabled={!canAddGoal(home)} onPress={() => create(home.profile.path)}
            hint={canAddGoal(home) ? "يفتح نموذج هدف جديد" : LIMIT_LINE} />
          {!canAddGoal(home) && <Txt kind="caption" tone="soft" testID="goals-limit">{LIMIT_LINE}.</Txt>}
        </View>
      )}

      {!!archived.length && (
        <View style={s.group}>
          <Pressable accessibilityRole="button" accessibilityLabel={`السجل، ${archived.length}`} accessibilityHint="أهداف مؤرشفة بما تحقق فيها" accessibilityState={{ expanded: historyOpen }}
            aria-expanded={historyOpen} onPress={() => setHistoryOpen((value) => !value)} style={({ pressed }) => [s.toggle, { opacity: pressed ? 0.7 : 1 }]} testID="goals-history">
            <Archive size={16} color={c.inkSoft} strokeWidth={1.8} aria-hidden />
            <Txt kind="small" tone="soft" style={[s.bold, s.flex]}>السجل · {archived.length}</Txt>
            <AnimatedChevron open={historyOpen} color={c.inkSoft} />
          </Pressable>
          <Collapsible open={historyOpen}>
            <Card style={s.list}>
              {archived.map((goal, i) => (
                <React.Fragment key={goal.id}>
                  {i > 0 && <View style={s.rule} />}
                  <ArchivedRow goal={goal} today={today} hidden={hidden} onPress={() => setSheet({ k: goal.reached_at ? "story" : "details", goal: goal.id })} />
                </React.Fragment>
              ))}
            </Card>
            <View style={{ height: space.xs }} />
          </Collapsible>
        </View>
      )}

      {sheet?.k === "editor" && <GoalEditor start={sheet.start} home={home} hidden={hidden} leader={leader} seller={seller} onClose={closeSheet} onSaved={saved} />}
      {sheet?.k === "manage" && current && (
        <ManageSheet goal={current} home={home} confirm={!!sheet.confirm} onClose={closeSheet} onDone={saved}
          onNext={(next) => { after.current = next; }} />
      )}
      {sheet?.k === "details" && current && <GoalDetailsSheet goal={current} home={home} hidden={hidden} leader={leader} seller={seller} onClose={closeSheet} />}
      {sheet?.k === "story" && current && <GoalStorySheet goal={current} today={today} hidden={hidden} onClose={closeSheet} />}
      {sheet?.k === "plans" && <PlansSheet home={home} onClose={closeSheet} onChanged={accept} />}
      {sheet?.k === "rhythm" && <RhythmSheet home={home} onClose={closeSheet} onChanged={accept} />}
      {sheet?.k === "support" && <SupportSheet home={home} onClose={closeSheet} onChanged={accept} />}

      {scene && (
        <Celebration visible={scene.visible} testID="goal-arrival" eyebrow={scene.arrival.reached ? "هدف اكتمل" : "محطة في طريقكِ"} title={scene.arrival.title}
          body={sceneMasked(scene.arrival.body)} note="محسوب من أرباح مؤكدة بعد التسليم." label={`${scene.arrival.title}. ${sceneMasked(scene.arrival.body)}`}
          art={(state: CelebrationArtState) => <GoalArrivalArt icon={scene.icon} reached={scene.arrival.reached} height={state.heroHeight} entered={state.entered} reduced={state.reduced} />}
          pulse={scene.visible ? 1 : 0} onShown={onSceneShown}
          onClose={() => setScene((value) => (value ? { ...value, visible: false } : value))}
          onHidden={() => { setScene(null); if (storyAfterScene.current) { const goal = storyAfterScene.current; storyAfterScene.current = ""; setSheet({ k: "story", goal }); } }}
          primary={scene.arrival.reached && sceneGoal
            ? { label: "قصة إنجازي", testID: "goal-arrival-story", onPress: () => { storyAfterScene.current = scene.goal; setScene((value) => (value ? { ...value, visible: false } : value)); } }
            : { label: "متابعة", testID: "goal-arrival-continue", onPress: () => setScene((value) => (value ? { ...value, visible: false } : value)) }}
          secondary={scene.arrival.reached && sceneGoal ? { label: "متابعة", testID: "goal-arrival-continue", onPress: () => setScene((value) => (value ? { ...value, visible: false } : value)) } : undefined} />
      )}
    </View>
  );
}

/** No goal yet: an invitation, and three places to start from. A path only opens the editor with a period and, when her
 * last thirty days give one, a figure; nothing is created until she saves. */
function FirstGoal({ home, onPath }: { home: GoalsHome; onPath: (path: GoalPath) => void }) {
  const c = usePalette();
  const s = useStyles();
  const corners = useCorners();
  const hasBase = home.baseline.orders > 0 && home.baseline.profit > 0;
  return (
    <Card style={s.first}>
      <View testID="goals-first" style={s.firstBody}>
        <View style={s.firstHero}>
          <View style={{ width: 84, height: 84, borderRadius: corners.lg, borderCurve: "continuous", backgroundColor: c.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
            <GoalsArt size={76} />
          </View>
          <Txt kind="heading" accessibilityRole="header" style={s.center}>ابدئي هدفكِ الأول</Txt>
          <Txt kind="small" tone="soft" style={s.center}>هدف تسمّينه أنتِ. نعدّ له ما تحقق فعلاً من أرباحكِ المؤكدة، ونُبقي ما ينتظر التسليم في رقم منفصل.</Txt>
        </View>
        <Txt kind="small" tone="soft" accessibilityRole="header" style={s.bold}>من أين تبدئين؟</Txt>
        <View style={s.paths}>
          {PATHS.map((path) => (
            <PressCard key={path.key} label={`${path.title}: ${path.body}`} hint="يفتح نموذج الهدف" onPress={() => onPath(path.key)} style={s.path} testID={`goal-path-${path.key}`}>
              <View style={s.flex}>
                <Txt kind="body" style={s.bold}>{path.title}</Txt>
                <Txt kind="caption" tone="soft">{path.body}</Txt>
              </View>
              <View style={s.pathGo}><Plus size={18} color={c.brand} strokeWidth={2.2} aria-hidden /></View>
            </PressCard>
          ))}
        </View>
        <Txt kind="caption" tone="soft">
          {hasBase ? `نقترح رقماً من طلباتكِ المسلَّمة في آخر ${home.baseline.days} يوماً، وتغيّرينه كما تشائين.` : `لا نقترح رقماً الآن: لا طلبات مسلَّمة في آخر ${home.baseline.days} يوماً نبني عليها.`} لا يُنشأ هدف قبل أن تحفظيه أنتِ.
        </Txt>
      </View>
    </Card>
  );
}

/** A goal's menu: change it, rest it, put it first, or send it to the record. Each action waits for the server and says
 * what happened; a refusal stays here in the server's words. Archiving asks once, and says nothing is deleted. */
function ManageSheet({ goal, home, confirm, onClose, onDone, onNext }: {
  goal: PersonalGoal; home: GoalsHome; confirm: boolean; onClose: () => void; onDone: (home: GoalsHome, message: string) => void; onNext: (next: SheetState) => void;
}) {
  const s = useStyles();
  const notify = useNotify();
  const [asking, setAsking] = useState(confirm);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);
  useEffect(() => { if (done) closeRef.current?.(); }, [done]);
  const state = cardState(goal);
  const primary = primaryGoal(home)?.id === goal.id;
  async function run(action: "pause" | "resume" | "archive" | "primary", message: string) {
    if (busy) return;
    setBusy(action); setProblem("");
    try {
      onDone(await goalAction(goal.id, action), message);
      setBusy(""); setDone(true);
    } catch (e) {
      setProblem(e instanceof ServerError && e.connection ? "تعذّر الاتصال. لم يتغيّر شيء في هدفكِ." : (e as Error).message || "تعذّر تنفيذ الإجراء الآن.");
      notify(false); setBusy("");
    }
  }
  return (
    <Sheet title={goal.title} onClose={onClose} busy={!!busy} closeRef={closeRef}>
      {asking ? (
        <View style={s.group} testID="goal-archive-confirm">
          <Txt kind="body" style={s.bold}>أرشفة هذا الهدف؟</Txt>
          <Txt kind="small" tone="soft">يتوقف عدّه ويُحفظ في السجل بما تحقق فيه. لا يُحذف شيء، ولا يتغيّر رصيدكِ ولا أرباحكِ.</Txt>
          {!!problem && <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable>{problem}</Txt>}
          <Button title="أرشفة الهدف" variant="danger" icon={Archive} loading={busy === "archive"} onPress={() => void run("archive", "حُفظ الهدف في السجل")} />
          <Button title="تراجع" variant="ghost" disabled={!!busy} onPress={() => (confirm ? closeRef.current?.() : setAsking(false))} />
        </View>
      ) : (
        <View style={s.menu}>
          <MenuRow icon={ReceiptText} title="كيف حُسب هذا الرقم؟" detail="الطلبات التي صنعت الرقم وطريقة حسابه" disabled={!!busy} next={{ k: "details", goal: goal.id }} onNext={onNext} />
          {state === "reached" && <MenuRow icon={Star} title="قصة إنجازي" detail="ما تحقق ومحطاته" disabled={!!busy} next={{ k: "story", goal: goal.id }} onNext={onNext} />}
          <MenuRow icon={Pencil} title="تعديل" detail="الاسم والسبب والرمز والقيمة ونهاية الفترة" disabled={!!busy} next={{ k: "editor", start: { mode: "edit", goal } }} onNext={onNext} />
          {goal.state === "paused"
            ? <MenuRow icon={Play} title="استئناف" detail="يعود الهدف إلى العدّ" busy={busy === "resume"} disabled={!!busy} onPress={() => void run("resume", "عاد هدفكِ إلى العدّ")} />
            : <MenuRow icon={Pause} title="إيقاف مؤقت" detail="يبقى ما تحقق، ولا تُسجَّل محطات جديدة حتى تستأنفي" busy={busy === "pause"} disabled={!!busy} onPress={() => void run("pause", "توقف الهدف مؤقتاً")} />}
          {!primary && <MenuRow icon={Star} title="جعلُه الهدف الأول" detail="يتقدّم الصفحة مكان الهدف الحالي" busy={busy === "primary"} disabled={!!busy} onPress={() => void run("primary", "صار هذا هدفكِ الأول")} />}
          <MenuRow icon={Archive} title="أرشفة" detail="يُحفظ في السجل ولا يُحذف شيء" tone="danger" disabled={!!busy} onPress={() => { setProblem(""); setAsking(true); }} />
          {!!problem && (
            <View style={s.problem}>
              <CircleAlert size={16} color={s.problemInk.color} aria-hidden />
              <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable style={s.flex}>{problem}</Txt>
            </View>
          )}
        </View>
      )}
    </Sheet>
  );
}

function MenuRow({ icon: Icon, title, detail, onPress, next, onNext, busy, disabled, tone }: {
  icon: LucideIcon; title: string; detail: string; onPress?: () => void; next?: SheetState; onNext?: (next: SheetState) => void; busy?: boolean; disabled?: boolean; tone?: "danger";
}) {
  const c = usePalette();
  const s = useStyles();
  const close = useSheetClose();
  const ink = tone === "danger" ? c.danger : c.brand;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail} accessibilityState={{ disabled: !!disabled, busy: !!busy }} disabled={disabled}
      onPress={() => { if (next && onNext) { onNext(next); close?.(); } else onPress?.(); }}
      style={({ pressed }) => [s.menuRow, { backgroundColor: pressed ? c.surfaceAlt : "transparent", opacity: disabled && !busy ? 0.5 : 1 }]}>
      <View style={[s.menuTile, { backgroundColor: tone === "danger" ? c.dangerSoft : c.brandSoft }]}><Icon size={18} color={ink} strokeWidth={1.8} aria-hidden /></View>
      <View style={s.flex}>
        <Txt kind="body" style={[s.bold, tone === "danger" && { color: c.danger }]}>{title}</Txt>
        <Txt kind="caption" tone="soft">{busy ? "لحظة، ننتظر ردّ النظام…" : detail}</Txt>
      </View>
    </Pressable>
  );
}

/** Fixed goal and next-step cards while the first answer is awaited outside the Plus gallery. */
function GoalsSkeleton() {
  const s = useStyles();
  const corners = useCorners();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل أهدافكِ" accessibilityState={{ busy: true }} style={s.section} testID="goals-skeleton">
      <SkeletonBlock width={96} height={14} style={{ alignSelf: "flex-end" }} />
      <View style={s.skeletonCard}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.md }}>
          <GoalWaitingMark size={44} />
          <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}><SkeletonBlock width="58%" height={16} /><SkeletonBlock width="36%" height={12} /></View>
        </View>
        <SkeletonBlock width="48%" height={34} style={{ alignSelf: "flex-end" }} />
        <SkeletonBlock height={14} radius={7} />
        <SkeletonBlock width="54%" height={13} style={{ alignSelf: "flex-end" }} />
        <SkeletonBlock width="72%" height={13} style={{ alignSelf: "flex-end" }} />
        <SkeletonBlock width="40%" height={13} style={{ alignSelf: "flex-end" }} />
      </View>
      <View style={s.skeletonCard}>
        <SkeletonBlock width="34%" height={13} style={{ alignSelf: "flex-end" }} />
        <SkeletonBlock width="66%" height={18} style={{ alignSelf: "flex-end" }} />
        <SkeletonBlock width="88%" height={12} style={{ alignSelf: "flex-end" }} />
        <SkeletonBlock height={touch} radius={corners.md} />
      </View>
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  section: { gap: space.md },
  group: { gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  center: { textAlign: "center" },
  list: { padding: space.xs, gap: 0 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginHorizontal: space.md },
  toggle: { ...rtlRow, gap: space.sm, minHeight: touch, paddingHorizontal: space.xs },
  first: { padding: 0 },
  firstBody: { padding: space.lg, gap: space.md },
  firstHero: { alignItems: "center", gap: space.sm },
  paths: { gap: space.sm },
  path: { ...rtlRow, gap: space.md, minHeight: touch + 16, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1.5, borderColor: c.line, backgroundColor: c.surface },
  pathGo: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" },
  menu: { gap: space.xs },
  menuRow: { ...rtlRow, gap: space.md, minHeight: touch + 12, paddingHorizontal: space.sm, paddingVertical: space.sm, borderRadius: corners.md, borderCurve: "continuous" },
  menuTile: { width: 38, height: 38, borderRadius: corners.sm, borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
  problem: { ...rtlRow, alignItems: "flex-start", gap: space.sm, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.dangerSoft },
  problemInk: { color: c.danger },
  skeletonCard: { gap: space.md, padding: space.lg, borderRadius: corners.lg, borderCurve: "continuous", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
}));
