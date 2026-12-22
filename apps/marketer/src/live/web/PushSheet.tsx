// «إشعارات الطلبات» on the marketer web (owner, 7 December 2026: her order notifications reach the web app, designed
// as a whole journey). One sheet, opened from the notifications row in «حسابي» and from the notification centre's
// problem line, that follows the browser's real state:
//   iPhone or iPad in a tab   → why it needs the home-screen app, the three steps, and the install guide (InstallInvite).
//   ready                     → what she will receive (order number and status only), then the browser's question,
//                               asked from her tap.
//   waiting                   → the bell tips and breathes while the browser and the server answer. While the browser's
//                               question is open she can still close the sheet («لاحقًا», ×, the scrim); once it is
//                               answered the sheet holds until the server has saved it. A question the browser leaves
//                               open ends after a minute as not allowed (web/webPush.ts PERMISSION_WAIT).
//   on (success)              → the bell rings once; «تم». Opened again: on, with «إيقاف الإشعارات».
//   refused                   → this browser's steps to allow them, and «أعيدي الفحص» (also when she comes back).
//   failed                    → the reason and «إعادة المحاولة».
//   an older iOS, an in-app browser, an unsupported browser → what to do instead.
// A tab speaks of «المتصفح»; the home-screen app and the installed app speak of the device (pushSupport.ts pushPlace).
// Nothing of this exists on the phones: the phone's row keeps its switch.
import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { Animated, AppState, Platform, StyleSheet, View } from "react-native";
import { BellRing, Copy, ExternalLink, Gift, Package, RefreshCw, Settings, Smartphone, Wallet } from "lucide-react-native";
import { landRun, AddToHomeGlyph, InstallBenefits, InstallSteps, ShareGlyph, type InstallStep } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { radius, space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { AlertsIcon } from "../../design/icons/AlertsIcon";
import { alertMode, alertsReducer, initialAlerts } from "../../design/icons/account-states";
import { pushStatus } from "../../design/icons";
import { Sheet, useSheetClose } from "../storefront/controls";
import { notificationProblem } from "../notificationProblem";
import { push, type PushState } from "../push";
import { installPlatform } from "./install";
import { copyAppLink, openInChrome, standalone } from "./pwa";
import { deniedSteps } from "./pushSupport";
import { place as pushPlace } from "./webPush";
import { openInstallSheet } from "./InstallInvite";

// One sheet for the whole app.
let open = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const setOpen = (next: boolean) => { open = next; listeners.forEach((l) => l()); };
/** Opens the notifications sheet (the web app only; the phones keep their switch). */
export const openPushSheet = () => { if (Platform.OS === "web") setOpen(true); };

/** Mounted once at the app's root. */
export function PushSheetHost() {
  const visible = useSyncExternalStore(subscribe, () => open, () => open);
  if (Platform.OS !== "web" || !visible) return null;
  return <PushSheet onClose={() => setOpen(false)} />;
}

type Phase = "loading" | "install" | "update" | "inapp" | "unsupported" | "ready" | "waiting" | "done" | "on" | "denied" | "failed";
function phaseOf(status: PushState | null): Phase {
  if (!status) return "loading";
  if (!status.configured) return status.web === "install" ? "install" : status.web === "update" ? "update" : status.web === "inapp" ? "inapp" : "unsupported";
  if (status.permission === "denied") return "denied";
  return status.bound ? "on" : "ready";
}
const TITLES: Record<Phase, string> = {
  loading: "إشعارات الطلبات",
  install: "الإشعارات على الشاشة الرئيسية",
  update: "حدّثي iOS لتصلك الإشعارات",
  inapp: "افتحي NatureCare في المتصفح",
  unsupported: "هذا المتصفح لا يدعم الإشعارات",
  ready: "فعّلي إشعارات الطلبات",
  waiting: "جارٍ تفعيل الإشعارات…",
  done: "تم تفعيل الإشعارات",
  on: "الإشعارات مفعّلة",
  denied: "إذن الإشعارات مرفوض",
  failed: "تعذّر تفعيل الإشعارات",
};

function PushSheet({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<PushState | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState("");
  const [stopping, setStopping] = useState(false);
  // The browser's question is still open (her tap asked it): the sheet can still be closed.
  const [asking, setAsking] = useState(false);
  const place = usePlace();
  const [alerts, dispatch] = useReducer(alertsReducer, undefined, () => initialAlerts());
  const running = useRef(false);
  const apply = useCallback((next: PushState | null, keep?: Phase) => {
    if (!next) return;
    setStatus(next);
    pushStatus.set(next);
    dispatch({ type: "status", mode: alertMode(next) });
    if (!running.current) setPhase((current) => (keep && current === keep ? current : phaseOf(next)));
  }, []);
  const read = useCallback(async (keep?: Phase) => apply(await push.status().catch(() => null), keep), [apply]);
  useEffect(() => {
    void push.status().catch(() => null).then((next) => apply(next));
    // Back from the browser's or the phone's settings (or the home-screen app opened meanwhile): read the state again.
    const listener = AppState.addEventListener("change", (state) => { if (state === "active") void read("done"); });
    return () => listener.remove();
  }, [apply, read]);

  // From her tap: push.enable() asks the browser before anything is awaited.
  const enable = () => {
    if (running.current) return;
    running.current = true;
    setError("");
    setPhase("waiting");
    setAsking(true);
    dispatch({ type: "start", enable: true });
    let ok = true;
    void push.enable(() => setAsking(false)).catch((problem) => { ok = false; setError(notificationProblem(problem, place)); }).finally(async () => {
      const next = await push.status().catch(() => null);
      running.current = false;
      setAsking(false);
      if (next) { setStatus(next); pushStatus.set(next); }
      const mode = next ? alertMode(next) : "unknown";
      dispatch({ type: "end", ok: ok && mode === "on", mode });
      setPhase(ok && next?.bound ? "done" : next?.permission === "denied" ? "denied" : ok ? phaseOf(next) : "failed");
    });
  };
  const disable = () => {
    if (running.current) return;
    running.current = true;
    setStopping(true);
    setError("");
    dispatch({ type: "start", enable: false });
    let ok = true;
    void push.disable().catch((problem) => { ok = false; setError(notificationProblem(problem, place)); }).finally(async () => {
      const next = await push.status().catch(() => null);
      running.current = false;
      setStopping(false);
      if (next) { setStatus(next); pushStatus.set(next); }
      dispatch({ type: "end", ok, mode: next ? alertMode(next) : "unknown" });
      setPhase(phaseOf(next));
    });
  };

  const busy = (phase === "waiting" && !asking) || stopping;
  return (
    <Sheet title={TITLES[phase]} focusKey={phase} busy={busy} onClose={onClose}
      footer={<Footer phase={phase} stopping={stopping} status={status} onEnable={enable} onDisable={disable} onCheck={() => void read()} />}>
      <Step phase={phase}>
        <View style={styles.hero}><Hero alerts={alerts} phase={phase} /></View>
        <Body phase={phase} status={status} />
        {!!error && (phase === "failed" || phase === "on" || phase === "ready") &&
          <Banner tone="danger" message={error} action={phase === "failed" ? { title: "إعادة المحاولة", onPress: enable } : undefined} />}
      </Step>
    </Sheet>
  );
}

/** Each step of the sheet arrives with a short rise (its height eases with the sheet); still with reduced motion. */
function Step({ phase, children }: { phase: Phase; children: React.ReactNode }) {
  const reduced = useReducedMotionSetting();
  const [enter] = useState(() => new Animated.Value(1));
  const rise = useMemo(() => enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }), [enter]);
  const first = useRef(true);
  const family = phase === "waiting" ? "ready" : phase;
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduced) { enter.setValue(1); return; }
    enter.setValue(0);
    const run = Animated.timing(enter, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== "web" });
    return landRun(run, () => enter.setValue(1), 220);
  }, [family, enter, reduced]);
  return <Animated.View testID={"push-sheet-" + phase} style={{ gap: space.md, opacity: enter,
    transform: [{ translateY: rise }] }}>{children}</Animated.View>;
}

function Hero({ alerts, phase }: { alerts: ReturnType<typeof initialAlerts>; phase: Phase }) {
  const color = usePalette();
  const tone = phase === "denied" || phase === "failed" ? color.warningSoft : color.brandSoft;
  const entrance = useMemo(() => ({ delay: 120, seq: 1 }), []);
  return <View style={[styles.mark, { backgroundColor: tone }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <AlertsIcon size={40} color={phase === "denied" ? color.warning : color.brand} halo={tone} state={alerts} entrance={entrance} testID="push-sheet-bell" />
  </View>;
}

/** Where the notifications arrive, in her words (a tab: the browser; the home-screen or installed app: the device). */
function usePlace() {
  return useMemo(() => pushPlace(), []);
}

function Body({ phase, status }: { phase: Phase; status: PushState | null }) {
  const color = usePalette();
  const platform = useMemo(() => installPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0), []);
  const place = usePlace();
  const app = place.asker !== "المتصفح";
  const device = platform.kind === "ios" || platform.kind === "open-safari" ? (platform.device === "ipad" ? "iPad" : "iPhone") : "الجهاز";
  const receive = useMemo(() => [
    { icon: <Package size={20} color={color.brand} />, title: "تحديثات طلباتك", body: "رقم الطلب وحالته فقط، دون اسم الزبون أو رقمه." },
    { icon: <Wallet size={20} color={color.brand} />, title: "طلبات القبض والاستثمار", body: "عند تأكيدها أو تغيّر حالتها." },
    { icon: <Gift size={20} color={color.brand} />, title: "مستواكِ في النادي", body: "حين تصلين إلى مستوى جديد." },
  ], [color.brand]);
  switch (phase) {
    case "loading":
      return <Txt tone="soft" style={styles.center}>{`جارٍ التحقق من الإشعارات على ${place.here}…`}</Txt>;
    case "install": {
      const steps: InstallStep[] = [
        { text: "أضيفي NatureCare: زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»", glyph: <ShareGlyph />, testID: "push-step-add" },
        { text: "افتحي NatureCare من أيقونته على الشاشة الرئيسية", glyph: <AddToHomeGlyph />, testID: "push-step-open" },
        { text: "من «حسابي» ← «إشعارات الطلبات» اضغطي «السماح بالإشعارات»", glyph: <BellRing size={20} color={color.brand} />, testID: "push-step-allow" },
      ];
      return <>
        <Txt testID="push-install-reason">{`على ${device} لا تصل الإشعارات إلى صفحات المتصفح، بل إلى NatureCare حين تفتحينه من الشاشة الرئيسية (iOS 16.4 أو أحدث).`}</Txt>
        <InstallSteps steps={steps} testID="push-install-steps" />
      </>;
    }
    case "update":
      return <>
        <Txt>{`يحتاج ${device} إلى iOS 16.4 أو أحدث ليستقبل إشعارات NatureCare من الشاشة الرئيسية.`}</Txt>
        <InstallSteps testID="push-update-steps" steps={[{ text: "افتحي «الإعدادات» ثم «عام»", glyph: <Settings size={20} color={color.ink} /> },
          { text: "اختاري «تحديث البرنامج» وثبّتي التحديث", glyph: <RefreshCw size={20} color={color.ink} /> },
          { text: "ثم افتحي NatureCare واسمحي بالإشعارات من «حسابي»", glyph: <BellRing size={20} color={color.brand} /> }]} />
      </>;
    case "inapp": {
      const ios = platform.kind === "inapp" ? platform.os === "ios" : false;
      return <Txt testID="push-inapp-reason">{`هذا المتصفح داخل تطبيق آخر ولا يستقبل الإشعارات. افتحي NatureCare في ${ios ? "Safari ثم أضيفيه إلى الشاشة الرئيسية" : "Chrome"} لتصلك تحديثات طلباتك.`}</Txt>;
    }
    case "unsupported":
      return <Txt>هذا المتصفح لا يستقبل إشعارات الويب. افتحي NatureCare في Chrome على Android أو أضيفيه إلى الشاشة الرئيسية من Safari على iPhone. تبقى الإشعارات متاحة داخل التطبيق.</Txt>;
    case "ready":
    case "waiting":
      return <>
        <InstallBenefits items={receive} />
        <Txt kind="small" tone="soft" testID="push-ready-note">{status?.permission === "granted"
          ? `الإذن ممنوح على ${place.here}؛ يكفي التفعيل لهذا الحساب.`
          : `سيسألكِ ${place.asker} مرة واحدة: اختاري «سماح». يمكنكِ إيقافها من هنا متى شئتِ.`}</Txt>
      </>;
    case "done":
      return <Txt style={styles.center} accessibilityLiveRegion="polite" testID="push-done">{`ستصلكِ تحديثات طلباتكِ على ${app ? place.here : "هذا " + device} حتى لو كان التطبيق مغلقًا. رقم الطلب وحالته فقط.`}</Txt>;
    case "on":
      return <>
        <Txt style={styles.center} testID="push-on-reason">{app
          ? `تصل تحديثات طلباتكِ إلى NatureCare على ${place.here} لهذا الحساب، وتتوقف عند تسجيل الخروج.`
          : "تصل تحديثات طلباتكِ إلى هذا المتصفح لهذا الحساب، وتتوقف عند تسجيل الخروج."}</Txt>
        <InstallBenefits items={receive} />
      </>;
    case "denied":
      return <>
        <Txt testID="push-denied-reason">{platform.kind === "ios" || platform.kind === "open-safari"
          ? `رفض ${device} إذن الإشعارات لـ NatureCare. اسمحي بها من الإعدادات ثم ارجعي هنا.`
          : app ? `رُفض إذن الإشعارات لـ NatureCare على ${place.here}، فلا يستطيع التطبيق أن يسأل مجددًا. اسمحي بها من إعداداته:`
            : "رُفض إذن الإشعارات في هذا المتصفح، فلا يستطيع التطبيق أن يسأل مجددًا. اسمحي بها من إعدادات الموقع:"}</Txt>
        <InstallSteps testID="push-denied-steps" steps={deniedSteps(platform, standalone()).map((text, i) => ({ text,
          glyph: i === 0 ? <Settings size={20} color={color.ink} /> : i === 1 ? <BellRing size={20} color={color.ink} /> : <Smartphone size={20} color={color.ink} /> }))} />
      </>;
    case "failed":
      return <Txt tone="soft">لم تتغيّر إشعاراتكِ. يمكنكِ المحاولة مجددًا الآن.</Txt>;
  }
}

function Footer({ phase, stopping, status, onEnable, onDisable, onCheck }: {
  phase: Phase; stopping: boolean; status: PushState | null; onEnable: () => void; onDisable: () => void; onCheck: () => void;
}) {
  const close = useSheetClose();
  const [copied, setCopied] = useState(false);
  const later = <Button title="لاحقًا" variant="ghost" onPress={close} testID="push-later" />;
  switch (phase) {
    case "install":
      return <><Button title="طريقة الإضافة إلى الشاشة الرئيسية" icon={ExternalLink} testID="push-install-guide"
        onPress={() => { close(); setTimeout(openInstallSheet, 260); }} />{later}</>;
    case "inapp": {
      const android = typeof navigator !== "undefined" && /Android/.test(navigator.userAgent);
      const copy = <Button title={copied ? "نُسخ الرابط" : "نسخ الرابط"} icon={Copy} completed={copied} variant={android ? "secondary" : "primary"}
        onPress={() => void copyAppLink().then(setCopied)} testID="push-copy" />;
      return android ? <><Button title="فتح في Chrome" icon={ExternalLink} onPress={openInChrome} testID="push-open-chrome" />{copy}</> : <>{copy}{later}</>;
    }
    case "ready":
    case "waiting":
      return <><Button title={phase === "waiting" ? "جارٍ التفعيل…" : "السماح بالإشعارات"} icon={BellRing} loading={phase === "waiting"}
        onPress={onEnable} testID="push-allow" />{later}</>;
    case "denied":
      return <><Button title="أعيدي الفحص" icon={RefreshCw} onPress={onCheck} testID="push-recheck" />{later}</>;
    case "failed":
      return <><Button title="إعادة المحاولة" icon={RefreshCw} onPress={onEnable} testID="push-retry" />{later}</>;
    case "on":
      return <><Button title="تم" onPress={close} testID="push-finish" />
        <Button title={stopping ? "جارٍ الإيقاف…" : "إيقاف الإشعارات"} variant="ghost" loading={stopping} onPress={onDisable} testID="push-stop" /></>;
    case "done":
      return <Button title="تم" onPress={close} testID="push-finish" />;
    default:
      return <Button title={status ? "حسنًا" : "إغلاق"} onPress={close} testID="push-ok" />;
  }
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", paddingTop: space.xs },
  mark: { width: 76, height: 76, borderRadius: radius.xl, alignItems: "center", justifyContent: "center" },
  center: { textAlign: "center" },
});
