// Her order notifications, in the two places the store offers them (phase 4.3b):
//   PushConsentCard  on the order-placed screen, after her order and never at a first visit: «نخبرك حين يتحرّك طلبك؟»,
//                    what she would get (a generic lock-screen line, order updates only, off any time from «حسابي»),
//                    «نعم، أخبرني» and «ليس الآن» (kept on the device). On an iPhone or iPad in a tab it shows instead how to
//                    add the store to the home screen, and says plainly it cannot work otherwise.
//   PushSettingsRow  in «حسابي»: «الإشعارات» with its switch, and the same states. In «طلباتي» and the notification centre
//                    it is an invitation (`invite`): there while they can be turned on here and are not, and gone, with a
//                    word on where the switch is, once she turns them on (owner, 25 December 2026).
// Neither shows while the owner has notifications off (customer_push_status's `available`, 20261224050500): nothing is
// promised that nothing would send. A browser still saved for her then reads as paused, with the way to remove it.
// States: asking (the bell breathes while the browser and the server answer), on (the check draws: «سنخبرك بتحديثات
// طلبك»), denied (her choice, not a fault: this browser's steps to allow them, and «تحقّق مجدداً»), failed (the reason and
// «أعد المحاولة»), paused, unsupported (nothing shown). Every change of state lands in place (Landing); «ليس الآن»
// leaves on the exit's 200 ms and hands the focus to «تابع طلبك». The bell swings once a visit. Reduced motion: no
// swing, no breathing, the card simply goes.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Image, Platform, Pressable, View } from "react-native";
import { BellOff, BellRing, RotateCw, Smartphone } from "lucide-react-native";
import { AddToHomeGlyph, InstallSteps, MoreGlyph, ShareGlyph, type InstallStep } from "@naturecare/ui/src/InstallGuide";
import { Landing } from "@naturecare/ui/src/Landing";
import { StateGlyph } from "@naturecare/ui/src/StateGlyph";
import { Toggle } from "@naturecare/ui/src/Toggle";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { useToast } from "@naturecare/ui/src/Toast";
import { leaf, round } from "./identity";
import { deniedSteps, installSteps, type InstallStepKey } from "./pushSupport";
import { usePush, type PushController, type PushView } from "./usePush";
import { Press, PrimaryButton, T, rtlRow } from "./ui";

/** The store's own icon as the home screen will show it (public/icons, served by the web build). */
const ICON = { uri: "/icons/icon-192.png" };

/** The bell swings once a visit, the first time it is drawn (not again on every state or screen). */
let rung = false;

/** The bell: a small «ding» once, breathing while she waits for an answer. `off`: refused (her choice: the follow-up
 *  meaning, never the danger colour) or failed (a problem). */
function Bell({ waiting, off, size = 22 }: { waiting?: boolean; off?: "attention" | "problem"; size?: number }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [swing] = useState(() => new Animated.Value(0));
  const [breath] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced || off || rung) return;
    rung = true;
    const run = Animated.sequence([
      Animated.delay(duration.enter),
      Animated.timing(swing, { toValue: 1, duration: 120, easing: ease.out, useNativeDriver: native }),
      Animated.timing(swing, { toValue: -0.7, duration: 140, easing: ease.inOut, useNativeDriver: native }),
      Animated.timing(swing, { toValue: 0.35, duration: 120, easing: ease.inOut, useNativeDriver: native }),
      Animated.timing(swing, { toValue: 0, duration: 160, easing: ease.out, useNativeDriver: native }),
    ]);
    run.start();
    return () => { run.stop(); swing.setValue(0); };
  }, [reduced, off, swing]);
  useEffect(() => {
    if (!waiting || reduced) { breath.stopAnimation(); breath.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 0.5, duration: duration.breathe / 2, easing: ease.breathe, useNativeDriver: native }),
      Animated.timing(breath, { toValue: 1, duration: duration.breathe / 2, easing: ease.breathe, useNativeDriver: native }),
    ]));
    loop.start();
    return () => { loop.stop(); breath.setValue(1); };
  }, [waiting, reduced, breath]);
  const rotate = swing.interpolate({ inputRange: [-1, 1], outputRange: ["-16deg", "16deg"] });
  const tile = off === "problem" ? theme.dangerSoft : off === "attention" ? theme.warningSoft : theme.brandSoft;
  const ink = off === "problem" ? theme.danger : off === "attention" ? theme.warning : theme.brand;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants"
      style={{ width: 44, height: 44, borderRadius: theme.radius.md, backgroundColor: tile, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ opacity: breath, transform: [{ rotate }] }}>
        {off ? <BellOff size={size} color={ink} /> : <BellRing size={size} color={ink} />}
      </Animated.View>
    </View>
  );
}

const GLYPHS: Record<InstallStepKey, React.ReactNode> = {
  more: <MoreGlyph size={22} />,
  share: <ShareGlyph size={22} />,
  add: <AddToHomeGlyph size={22} />,
  open: <View style={{ width: 28, height: 28, borderRadius: 7, overflow: "hidden" }}>
    <Image source={ICON} style={{ width: 28, height: 28 }} accessibilityIgnoresInvertColors />
  </View>,
};

function useInstallSteps(): InstallStep[] {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const touch = typeof navigator !== "undefined" ? navigator.maxTouchPoints ?? 0 : 0;
  return installSteps(ua, touch).map((step) => ({ text: step.text, testID: `push-install-${step.key}`, glyph: GLYPHS[step.key] }));
}

const device = () => (typeof navigator !== "undefined" && (/iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && (navigator.maxTouchPoints ?? 0) > 1)) ? "iPad" : "iPhone");

/** iPhone or iPad in a browser tab: why, and the three steps. */
function InstallHelp({ compact }: { compact?: boolean }) {
  const theme = useUITheme();
  const steps = useInstallSteps();
  const name = device();
  return (
    <View style={{ gap: 12 }} testID="push-install">
      <T size={14} color={theme.inkSoft} testID="push-install-why">
        {`لا يرسل ${name} الإشعارات إلى صفحة في المتصفح، فلا تعمل إلا من المتجر على الشاشة الرئيسية. أضفه هكذا:`}
      </T>
      <InstallSteps steps={steps} testID="push-install-steps" />
      {!compact && <View style={[rtlRow, { gap: 8, alignItems: "flex-start" }]}>
        <Smartphone size={16} color={theme.inkSoft} />
        <T size={12} color={theme.inkSoft} style={{ flex: 1 }}>{`في المتجر المضاف تدخل برقم موبايلك مرة واحدة، فهو منفصل عن ${name === "iPad" ? "المتصفح" : "Safari"}.`}</T>
      </View>}
    </View>
  );
}

/** The browser refused: its own steps to allow them again, honestly (the store cannot ask twice). */
function DeniedHelp({ view, retry }: { view: PushView; retry: () => void }) {
  const theme = useUITheme();
  const steps = deniedSteps(view.platform, view.standalone);
  return (
    <View style={{ gap: 10 }} testID="push-denied">
      <T size={14} color={theme.inkSoft}>المتصفح يمنع الإشعارات عن المتجر، ولا يسمح لنا بالسؤال مرة أخرى. لتفعيلها:</T>
      <View accessibilityRole="list" style={{ gap: 6 }}>
        {steps.map((step, i) => (
          <View key={step} accessibilityRole={"listitem" as never} style={[rtlRow, { gap: 10, alignItems: "flex-start" }]}>
            <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: theme.surfaceAlt, alignItems: "center", justifyContent: "center", marginTop: 1 }}>
              <T size={12} bold color={theme.inkSoft} center>{(i + 1).toLocaleString("ar-EG")}</T>
            </View>
            <T size={14} style={{ flex: 1 }}>{step}</T>
          </View>
        ))}
      </View>
      <PrimaryButton tone="soft" label="سمحت بها، تحقّق مجدداً" onPress={retry} icon={<RotateCw size={18} color={theme.brand} />} testID="push-denied-retry" />
      {view.stillDenied && <T size={13} bold center color={theme.warning} accessibilityLiveRegion="polite" testID="push-still-denied">
        ما زال المتصفح يمنعها. راجع الخطوات أعلاه.
      </T>}
    </View>
  );
}

/** «نعم، أخبرني» and «ليس الآن» side by side where they fit, stacked on the narrowest screens and at large text. The yes is
 *  soft: the order's own «تابع طلبك» stays the one filled button of the screen. */
function Actions({ yes, later, yesLabel = "نعم، أخبرني", laterLabel = "ليس الآن", busy }: {
  yes?: () => void; later?: () => void; yesLabel?: string; laterLabel?: string; busy?: boolean;
}) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]}>
      {yes && <View style={{ flexGrow: 1, flexBasis: 150 }}>
        <PrimaryButton tone="soft" label={busy ? "ننتظر جوابك في المتصفح…" : yesLabel} onPress={yes} disabled={busy} testID="push-yes" />
      </View>}
      {later && <View style={{ flexGrow: 1, flexBasis: 110 }}>
        <Press onPress={later} label={laterLabel} testID="push-later" disabled={busy}
          style={{ minHeight: 52, borderRadius: 999, paddingHorizontal: 20, alignItems: "center", borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface }}>
          <T size={16} bold center color={theme.inkSoft}>{laterLabel}</T>
        </Press>
      </View>}
    </View>
  );
}

const CONSENT_BODY = "يصلك تنبيه عام على شاشة القفل «تحديث على طلبك» دون تفاصيل، لتحديثات طلباتك فقط. توقفه متى شئت من «حسابي».";

/** Gives the keyboard and screen-reader focus to an element of the page by its testID (the web build only). */
function focusTestID(testID: string) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  (document.querySelector(`[data-testid="${testID}"]`) as HTMLElement | null)?.focus?.();
}

/** After her order, under its own buttons. `delay`: waits for the order-placed screen's words to land first. `focusAfter`:
 *  the testID that takes the focus once the card has gone, so it never falls to the page. */
export function PushConsentCard({ delay = 0, focusAfter }: { delay?: number; focusAfter?: string }) {
  const push = usePush();
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { view } = push;
  const [leaving, setLeaving] = useState(false);
  const [exit] = useState(() => new Animated.Value(1));
  if (view.phase === "checking" || view.phase === "hidden" || !view.consent) return null;
  /** `remember`: «ليس الآن», kept on the device; a paused card only goes. */
  const leave = (remember: boolean) => {
    if (leaving) return;
    setLeaving(true);
    const gone = () => { if (remember) push.putOff(); else push.close(); if (focusAfter) setTimeout(() => focusTestID(focusAfter), 0); };
    if (reduced) { gone(); return; }
    // Gone at its end, or soon after its time if the animation is lost.
    landRun(Animated.timing(exit, { toValue: 0, duration: duration.exit, easing: ease.out, useNativeDriver: native }), gone, duration.exit);
  };
  return (
    <Landing from={{ y: 12 }} ms={duration.enter} delay={delay} gentle style={{ alignSelf: "stretch" }}>
      <Animated.View testID="push-card"
        style={{ opacity: exit, transform: [{ translateY: exit.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          backgroundColor: theme.surface, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: view.phase === "on" ? theme.success : theme.line,
          padding: 16, gap: 14 }}>
        <Landing key={view.phase} from={{ y: 6 }} ms={duration.feedback} gentle style={{ gap: 14 }}>
          <CardBody push={push} later={() => leave(true)} close={() => leave(false)} />
        </Landing>
      </Animated.View>
    </Landing>
  );
}

function CardBody({ push, later, close }: { push: PushController; later: () => void; close: () => void }) {
  const theme = useUITheme();
  const { view, enable } = push;
  // Only the words are announced when the state changes, not the buttons around them.
  const head = (title: string, body?: string, icon: React.ReactNode = <Bell waiting={view.phase === "asking"} />) => (
    <View style={[rtlRow, { gap: 12, alignItems: "flex-start" }]}>
      {icon}
      <View style={{ flex: 1, gap: 4 }} accessibilityLiveRegion="polite">
        <T size={17} bold accessibilityRole="header" testID="push-title">{title}</T>
        {!!body && <T size={14} color={theme.inkSoft} testID="push-body">{body}</T>}
      </View>
    </View>
  );
  switch (view.phase) {
    case "install":
      return <>
        {head(`الإشعارات على ${device()} من الشاشة الرئيسية فقط`, undefined, <Bell />)}
        <InstallHelp />
        <Actions later={later} />
      </>;
    case "on":
      return head("سنخبرك بتحديثات طلبك", "تصلك على هذا الجهاز. توقفها متى شئت من «حسابي».",
        <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><StateGlyph meaning="done" size={40} /></View>);
    case "paused":
      return <>
        {head("الإشعارات متوقفة الآن", "أوقف المتجر الإشعارات مؤقتاً، فلم نفعّلها ولم نحفظ شيئاً. نسألك حين تعود.", <Bell off="attention" />)}
        <Actions later={close} laterLabel="حسناً" />
      </>;
    case "denied":
      return <>
        {head("لم يسمح المتصفح بالإشعارات", undefined, <Bell off="attention" />)}
        <DeniedHelp view={view} retry={enable} />
        <Actions later={later} />
      </>;
    case "failed":
      return <>
        {head("تعذّر تفعيل الإشعارات", view.error, <Bell off="problem" />)}
        <Actions yes={enable} yesLabel="أعد المحاولة" later={later} />
      </>;
    case "asking":
      return <>
        {head("نخبرك حين يتحرّك طلبك؟", "اختر «السماح» حين يسألك المتصفح.")}
        <Actions yes={enable} later={later} busy />
      </>;
    default:
      return <>
        {head("نخبرك حين يتحرّك طلبك؟", view.unanswered ? "لم يصلنا جواب المتصفح. اضغط «نعم، أخبرني» واختر «السماح»." : CONSENT_BODY)}
        <Actions yes={enable} later={later} />
      </>;
  }
}

const DETAIL_ID = "push-row-detail-text";

/** «الإشعارات»: the whole row is the switch; under it, what to do when it cannot simply turn on. */
export function PushSettingsRow({ active, chat = false, invite = false }: { active: boolean; chat?: boolean; /** Only while they are not on. */ invite?: boolean }) {
  if (!active) return null;
  return <ActivePushRow chat={chat} invite={invite} />;
}

function ActivePushRow({ chat, invite }: { chat: boolean; invite: boolean }) {
  const toast = useToast();
  const push = usePush();
  const theme = useUITheme();
  const { view, enable, disable, setChat } = push;
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  // Turned on from the invitation: it has nothing left to ask, and says where the switch is.
  const asked = useRef(false);
  useEffect(() => {
    if (view.phase === "asking") { asked.current = true; return; }
    if (invite && asked.current && view.phase === "on") toast.show({ title: "فعّلنا الإشعارات على هذا الجهاز", message: "توقفها متى شئت من «حسابي».", meaning: "done" });
    asked.current = false;
  }, [view.phase, invite, toast]);
  if (view.phase === "hidden") return null;
  if (invite && !["off", "asking", "failed", "denied", "install"].includes(view.phase)) return null;
  const on = view.phase === "on" || (view.phase === "stopping" && !view.saved);
  const busy = view.phase === "asking" || view.phase === "stopping" || view.phase === "checking";
  const detail = {
    checking: "نتحقق من الإشعارات على هذا الجهاز…",
    hidden: "",
    paused: view.saved ? "متوقفة مؤقتاً من المتجر، فلن يصلك شيء الآن. هذا الجهاز ما زال محفوظاً، ويمكنك إزالته."
      : view.error ?? "متوقفة مؤقتاً من المتجر. لا شيء محفوظ لهذا الجهاز.",
    install: `على ${device()} تعمل من المتجر على الشاشة الرئيسية. اضغط لترى كيف.`,
    off: view.unanswered ? "لم يصلنا جواب المتصفح. اضغط مجدداً واختر «السماح»." : "متوقفة. فعّلها ليصلك تنبيه عام حين يتحرّك طلبك.",
    asking: "اختر «السماح» حين يسألك المتصفح…",
    on: view.error ? `${view.error} لم نوقفها، وما زالت مفعّلة.` : chat ? "مفعّلة على هذا الجهاز، لتحديثات طلباتك." : "مفعّلة على هذا الجهاز، لتحديثات طلباتك فقط.",
    stopping: "نوقف الإشعارات…",
    denied: "المتصفح يمنعها. اضغط لترى كيف تسمح بها.",
    failed: view.error ?? "تعذّر تفعيل الإشعارات.",
  }[view.phase];
  const help = view.phase === "install" || view.phase === "denied";
  const paused = view.phase === "paused" || (view.phase === "stopping" && view.saved);
  const press = () => {
    if (busy) return;
    if (help) { setOpen((o) => !o); return; }
    if (paused) { if (view.saved) disable(); return; }
    if (on) disable(); else enable();
  };
  // React Native Web's press responder answers Enter, but keeps Space for buttons only.
  const keyboard = Platform.OS === "web" ? { onKeyDown: (event: { nativeEvent: { key: string; repeat?: boolean }; preventDefault: () => void }) => {
    if (event.nativeEvent.key !== " " || event.nativeEvent.repeat) return;
    event.preventDefault();
    press();
  } } : {};
  // The web drops accessibilityHint: the detail is linked to the row instead, and the row draws its own focus ring.
  const web = Platform.OS === "web" ? { "aria-describedby": DETAIL_ID } : { accessibilityHint: detail };
  const ring = focused ? { outlineColor: theme.brand, outlineWidth: 2, outlineStyle: "solid", outlineOffset: -2 } : { outlineWidth: 0 };
  const problem = view.phase === "failed" || (view.phase === "on" && !!view.error) || (paused && !!view.error);
  const role = help ? "button" : paused ? (view.saved ? "button" : "text") : "switch";
  const aside = help ? <T size={13} bold color={theme.brand}>{open ? "إخفاء" : "كيف؟"}</T>
    : view.phase === "failed" ? <T size={13} bold color={theme.brand} testID="push-row-retry">أعد المحاولة</T>
    : paused ? (view.saved || view.phase === "stopping" ? <T size={13} bold color={theme.brand} testID="push-row-remove">{view.phase === "stopping" ? "نزيله…" : "إزالة"}</T> : null)
    : <Toggle value={on} busy={busy && view.phase !== "checking"} disabled={view.phase === "checking"} testID="push-row-toggle" />;
  return (
    <View testID="push-row" style={{ backgroundColor: theme.surface, ...leaf(round.panel), borderWidth: 1, borderColor: theme.line, overflow: "hidden" }}>
      <Pressable {...keyboard} {...(web as object)} onPress={press} testID="push-row-switch" accessibilityLabel="الإشعارات"
        accessibilityRole={role} accessibilityState={role === "switch" ? { checked: on, busy, disabled: busy } : help ? { expanded: open } : { busy }}
        aria-checked={role === "switch" ? on : undefined} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={({ pressed }) => [rtlRow, { gap: 12, minHeight: 60, paddingVertical: 10, paddingHorizontal: 12, borderRadius: theme.radius.md,
          backgroundColor: pressed ? theme.surfaceAlt : theme.surface }, ring as object]}>
        <Bell waiting={view.phase === "asking"} off={view.phase === "denied" || paused ? "attention" : view.phase === "failed" ? "problem" : undefined} size={20} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={15} bold>الإشعارات</T>
          {/* At least two lines whatever the state says, so nothing under the row moves when it changes (her list's
              place); a longer state wraps. */}
          <T size={12} color={problem ? theme.danger : theme.inkSoft} testID="push-row-detail" nativeID={DETAIL_ID} accessibilityLiveRegion="polite"
            style={{ minHeight: Math.round(12 * (theme.textScale ?? 1) * 1.5) * 2 }}>
            {detail}
          </T>
        </View>
        {aside}
      </Pressable>
      {help && open && <Landing from={{ y: 6 }} ms={duration.feedback} gentle style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
        {view.phase === "install" ? <InstallHelp compact /> : <DeniedHelp view={view} retry={enable} />}
      </Landing>}
      {chat && view.phase === "on" && <ChatSwitch on={!view.chatMuted} busy={!!view.chatBusy} error={view.chatError} set={setChat} />}
    </View>
  );
}

/** Under her order updates, once they are on: the chat's own switch. */
function ChatSwitch({ on, busy, error, set }: { on: boolean; busy: boolean; error?: string; set: (on: boolean) => void }) {
  const theme = useUITheme();
  const press = () => { if (!busy) set(!on); };
  const keyboard = Platform.OS === "web" ? { onKeyDown: (event: { nativeEvent: { key: string; repeat?: boolean }; preventDefault: () => void }) => {
    if (event.nativeEvent.key !== " " || event.nativeEvent.repeat) return;
    event.preventDefault();
    press();
  } } : {};
  return (
    <Pressable {...keyboard} onPress={press} testID="push-chat-switch" accessibilityRole="switch" accessibilityLabel="رسائل المحادثة"
      accessibilityState={{ checked: on, busy, disabled: busy }} aria-checked={on}
      style={({ pressed }) => [rtlRow, { gap: 12, minHeight: 52, paddingVertical: 8, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: theme.line,
        backgroundColor: pressed ? theme.surfaceAlt : theme.surface }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={14} bold>رسائل المحادثة</T>
        <T size={12} color={error ? theme.danger : theme.inkSoft} accessibilityLiveRegion="polite" testID="push-chat-detail">
          {error ?? (on ? "ننبّهك حين يصلك رد، من غير نصّه." : "لا ننبّهك. تجد الردود في المحادثة.")}
        </T>
      </View>
      <Toggle value={on} busy={busy} disabled={false} testID="push-chat-toggle" />
    </Pressable>
  );
}
