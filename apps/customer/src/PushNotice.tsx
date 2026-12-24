// Her order notifications, in the two places the store offers them (phase 4.3b):
//   PushConsentCard  on the order-placed screen, after her order and never at a first visit: «نخبرك حين يتحرّك طلبك؟»,
//                    what she would get (a generic lock-screen line, order updates only, off any time from «طلباتي»),
//                    «نعم، أخبرني» and «ليس الآن» (kept on the device). On an iPhone or iPad in a tab it shows instead how to
//                    add the store to the home screen, and says plainly it cannot work otherwise.
//   PushSettingsRow  in «طلباتي» (the store has no «حسابي» yet): «الإشعارات» with its switch, and the same states.
// States: asking (the bell breathes while the browser and the server answer), on (the check draws: «سنخبرك بتحديثات
// طلبك»), denied (this browser's steps to allow them, and «تحقّق مجدداً»), failed (the reason and «أعد المحاولة»),
// unsupported (nothing shown). Every change of state lands in place (Landing); «ليس الآن» leaves on the exit's 200 ms.
// Reduced motion: no bell swing, no breathing, the card simply goes.
import React, { useEffect, useState } from "react";
import { Animated, Image, Platform, Pressable, View } from "react-native";
import { BellOff, BellRing, RotateCw, Smartphone } from "lucide-react-native";
import { AddToHomeGlyph, InstallSteps, MoreGlyph, ShareGlyph, type InstallStep } from "@naturecare/ui/src/InstallGuide";
import { Landing } from "@naturecare/ui/src/Landing";
import { StateGlyph } from "@naturecare/ui/src/StateGlyph";
import { Toggle } from "@naturecare/ui/src/Toggle";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { deniedSteps, installSteps, type InstallStepKey } from "./pushSupport";
import { usePush, type PushController, type PushView } from "./usePush";
import { Press, PrimaryButton, T, rtlRow } from "./ui";

/** The store's own icon as the home screen will show it (public/icons, served by the web build). */
const ICON = { uri: "/icons/icon-192.png" };

/** The bell: swings once when it appears (a small «ding»), breathes while she waits for an answer. */
function Bell({ waiting, off, size = 22 }: { waiting?: boolean; off?: boolean; size?: number }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [swing] = useState(() => new Animated.Value(0));
  const [breath] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced || off) return;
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
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants"
      style={{ width: 44, height: 44, borderRadius: theme.radius.md, backgroundColor: off ? theme.dangerSoft : theme.brandSoft, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ opacity: breath, transform: [{ rotate }] }}>
        {off ? <BellOff size={size} color={theme.danger} /> : <BellRing size={size} color={theme.brand} />}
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
    </View>
  );
}

/** «نعم، أخبرني» and «ليس الآن» side by side where they fit, stacked on the narrowest screens and at large text. */
function Actions({ yes, later, yesLabel = "نعم، أخبرني", busy }: { yes?: () => void; later?: () => void; yesLabel?: string; busy?: boolean }) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]}>
      {yes && <View style={{ flexGrow: 1, flexBasis: 150 }}>
        <PrimaryButton label={busy ? "ننتظر جوابك في المتصفح…" : yesLabel} onPress={yes} disabled={busy} testID="push-yes" />
      </View>}
      {later && <View style={{ flexGrow: 1, flexBasis: 110 }}>
        <Press onPress={later} label="ليس الآن" testID="push-later" disabled={busy}
          style={{ minHeight: 52, borderRadius: 999, paddingHorizontal: 20, alignItems: "center", borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface }}>
          <T size={16} bold center color={theme.inkSoft}>ليس الآن</T>
        </Press>
      </View>}
    </View>
  );
}

const CONSENT_BODY = "يصلك تنبيه عام على شاشة القفل «تحديث على طلبك» دون تفاصيل، لتحديثات طلباتك فقط. توقفه متى شئت من «طلباتي».";

/** After her order. `delay`: waits for the order-placed screen's own words to land first. */
export function PushConsentCard({ delay = 0 }: { delay?: number }) {
  const push = usePush();
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { view } = push;
  const [leaving, setLeaving] = useState(false);
  const [exit] = useState(() => new Animated.Value(1));
  if (view.phase === "checking" || view.phase === "hidden" || !view.consent) return null;
  const later = () => {
    if (leaving) return;
    setLeaving(true);
    if (reduced) { push.putOff(); return; }
    // Gone at its end, or soon after its time if the animation is lost.
    landRun(Animated.timing(exit, { toValue: 0, duration: duration.exit, easing: ease.out, useNativeDriver: native }), () => push.putOff(), duration.exit);
  };
  return (
    <Landing from={{ y: 12 }} ms={duration.enter} delay={delay} gentle style={{ alignSelf: "stretch" }}>
      <Animated.View testID="push-card" accessibilityLiveRegion="polite"
        style={{ opacity: exit, transform: [{ translateY: exit.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          backgroundColor: theme.surface, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: view.phase === "on" ? theme.success : theme.line,
          padding: 16, gap: 14 }}>
        <Landing key={view.phase} from={{ y: 6 }} ms={duration.feedback} gentle style={{ gap: 14 }}>
          <CardBody push={push} later={later} />
        </Landing>
      </Animated.View>
    </Landing>
  );
}

function CardBody({ push, later }: { push: PushController; later: () => void }) {
  const theme = useUITheme();
  const { view, enable } = push;
  const head = (title: string, body?: string, icon: React.ReactNode = <Bell waiting={view.phase === "asking"} />) => (
    <View style={[rtlRow, { gap: 12, alignItems: "flex-start" }]}>
      {icon}
      <View style={{ flex: 1, gap: 4 }}>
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
      return head("سنخبرك بتحديثات طلبك", "تصلك على هذا المتصفح. توقفها متى شئت من «طلباتي».",
        <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><StateGlyph meaning="done" size={40} /></View>);
    case "denied":
      return <>
        {head("لم يسمح المتصفح بالإشعارات", undefined, <Bell off />)}
        <DeniedHelp view={view} retry={enable} />
        <Actions later={later} />
      </>;
    case "failed":
      return <>
        {head("تعذّر تفعيل الإشعارات", view.error, <Bell off />)}
        <Actions yes={enable} yesLabel="أعد المحاولة" later={later} />
      </>;
    case "asking":
      return <>
        {head("نخبرك حين يتحرّك طلبك؟", "اختر «السماح» حين يسألك المتصفح.")}
        <Actions yes={enable} busy />
      </>;
    default:
      return <>
        {head("نخبرك حين يتحرّك طلبك؟", view.unanswered ? "لم يصلنا جواب المتصفح. اضغط «نعم، أخبرني» واختر «السماح»." : CONSENT_BODY)}
        <Actions yes={enable} later={later} />
      </>;
  }
}

/** «الإشعارات» in «طلباتي»: the whole row is the switch; under it, what to do when it cannot simply turn on. */
export function PushSettingsRow({ active }: { active: boolean }) {
  const push = usePush(active);
  const theme = useUITheme();
  const { view, enable, disable } = push;
  const [open, setOpen] = useState(false);
  if (!active || view.phase === "hidden") return null;
  const on = view.phase === "on" || view.phase === "stopping";
  const busy = view.phase === "asking" || view.phase === "stopping" || view.phase === "checking";
  const detail = {
    checking: "نتحقق من الإشعارات على هذا المتصفح…",
    hidden: "",
    install: `على ${device()} تعمل من المتجر على الشاشة الرئيسية. اضغط لترى كيف.`,
    off: view.unanswered ? "لم يصلنا جواب المتصفح. اضغط مجدداً واختر «السماح»." : "متوقفة. فعّلها ليصلك تنبيه عام حين يتحرّك طلبك.",
    asking: "اختر «السماح» حين يسألك المتصفح…",
    on: "مفعّلة على هذا المتصفح، لتحديثات طلباتك فقط.",
    stopping: "نوقف الإشعارات…",
    denied: "المتصفح يمنعها. اضغط لترى كيف تسمح بها.",
    failed: view.error ?? "تعذّر تفعيل الإشعارات.",
  }[view.phase];
  const help = view.phase === "install" || view.phase === "denied";
  const press = () => {
    if (busy) return;
    if (help) { setOpen((o) => !o); return; }
    if (on) disable(); else enable();
  };
  // React Native Web's press responder answers Enter, but keeps Space for buttons only.
  const keyboard = Platform.OS === "web" ? { onKeyDown: (event: { nativeEvent: { key: string; repeat?: boolean }; preventDefault: () => void }) => {
    if (event.nativeEvent.key !== " " || event.nativeEvent.repeat) return;
    event.preventDefault();
    press();
  } } : {};
  const problem = view.phase === "failed" || (view.phase === "on" && !!view.error);
  return (
    <View testID="push-row" style={{ backgroundColor: theme.surface, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.line, overflow: "hidden" }}>
      <Pressable {...keyboard} onPress={press} testID="push-row-switch" accessibilityLabel="الإشعارات" accessibilityHint={detail}
        accessibilityRole={help ? "button" : "switch"} accessibilityState={help ? { expanded: open } : { checked: on, busy, disabled: busy }}
        aria-checked={help ? undefined : on}
        style={({ pressed }) => [rtlRow, { gap: 12, minHeight: 60, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: pressed ? theme.surfaceAlt : theme.surface }]}>
        <Bell waiting={view.phase === "asking"} off={view.phase === "denied" || view.phase === "failed"} size={20} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={15} bold>الإشعارات</T>
          {/* Two lines kept whatever the state says, so nothing under the row moves when it changes (her list's place). */}
          <T size={12} color={problem ? theme.danger : theme.inkSoft} testID="push-row-detail" accessibilityLiveRegion="polite" numberOfLines={2}
            style={{ minHeight: Math.round(12 * (theme.textScale ?? 1) * 1.5) * 2 }}>
            {view.phase === "on" && view.error ? `${view.error} لم نوقفها، وما زالت مفعّلة.` : detail}
          </T>
        </View>
        {help ? <T size={13} bold color={theme.brand}>{open ? "إخفاء" : "كيف؟"}</T>
          : <Toggle value={on} busy={busy && view.phase !== "checking"} disabled={view.phase === "checking"} testID="push-row-toggle" />}
      </Pressable>
      {help && open && <Landing from={{ y: 6 }} ms={duration.feedback} gentle style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
        {view.phase === "install" ? <InstallHelp compact /> : <DeniedHelp view={view} retry={enable} />}
      </Landing>}
      {view.phase === "failed" && <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
        <PrimaryButton tone="soft" label="أعد المحاولة" onPress={enable} testID="push-row-retry" />
      </View>}
    </View>
  );
}
