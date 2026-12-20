import { requestedDownload } from "../AccountDownloadRequest";
import { authSubtitle, sharedSalesWeb } from "../salesPlatform";
// The install invitation of the marketer web (owner, 7 December 2026): on the first visit, on whatever screen opens (the
// sign-in screen too: an iPhone home-screen app keeps its own storage and asks for its own sign-in), right after the boot
// splash hands over, a NatureCare sheet invites her to add the app to her home screen. Chromium opens its own install
// dialog from «تثبيت»; iPhone and iPad get an animated Share › «إضافة إلى الشاشة الرئيسية» › «إضافة» guide; in-app
// browsers send her to Safari or Chrome with the link copied. Then: the success state, never again once installed;
// «لاحقًا» remembered (again after three days, three invitations at most, web/install.ts). «تثبيت التطبيق» stays on
// the sign-in screen and in «حسابي» while it is not installed. Nothing of this exists on the phones or in a home-screen
// launch.
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { BellRing, ChevronLeft, Copy, Download, ExternalLink, Maximize2, Zap } from "lucide-react-native";
import { AddToHomeGlyph, AnimatedLogo, InstallBanner, InstallBenefits, InstallChips, InstallHero, InstallSteps, MenuGlyph, MoreGlyph, PointerArrow, ShareGlyph, WordGlyph,
  type InstallStep } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { font, radius, shadow, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { Sheet, rtlRow, useSheetClose } from "../storefront/controls";
import { installPlatform, inviteDue, invited, type InstallPlatform } from "./install";
import { bootFinished, copyAppLink, installedElsewhere, installedNow, installOffered, onInstallChange, openInChrome, promptInstall, pwaEnabled,
  readInviteRecord, standalone, writeInviteRecord } from "./pwa";

const ICON = require("../../../web/icon-192.png");
/** After the splash hands over, the first screen is seen for a moment before the sheet rises. */
const SETTLE = 700;
/** Chromium may make its offer a little after the page starts: the sheet waits this long for it, then guides by the menu. */
const OFFER_WAIT = 3000;
/** The hint left at the browser's Share button after «حسنًا» on an iPhone or iPad. */
const COACH_FOR = 9000;

// One sheet for the whole app: the invitation opens it by itself, the entries open it from her tap.
type Store = { open: boolean; coach: boolean; installed: boolean };
let store: Store = { open: false, coach: false, installed: false };
const listeners = new Set<() => void>();
const set = (next: Partial<Store>) => { store = { ...store, ...next }; listeners.forEach((l) => l()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const useStore = () => useSyncExternalStore(subscribe, () => store, () => store);
export const openInstallSheet = () => set({ open: true, coach: false });

const platformNow = (): InstallPlatform => (pwaEnabled ? installPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0) : { kind: "none" });

/** Whether this browser is a NatureCare install away (the entries' condition). */
function useInstallable() {
  const { installed } = useStore();
  const [offer, setOffer] = useState(installOffered);
  useEffect(() => onInstallChange(() => {
    setOffer(installOffered());
    // Chromium offers only while the app is not installed: an earlier install was removed, so the entries come back.
    if (installedNow()) set({ installed: true });
    else if (installOffered() && store.installed) set({ installed: false });
  }), []);
  const platform = platformNow();
  return { platform, offer, available: pwaEnabled && !installed && !installedNow() && !standalone() && platform.kind !== "none" };
}

/** Mounted once at the app's root, after the fonts (the splash's hand-over). */
export function InstallInvite() {
  const { open, coach } = useStore();
  useEffect(() => {
    if (!pwaEnabled || standalone() || requestedDownload()) return;
    const platform = platformNow();
    const record = readInviteRecord();
    if (platform.kind === "none" || !record) return;
    if (record.installed) { set({ installed: true }); return; }
    if (!inviteDue(record, Date.now())) return;
    let alive = true;
    let interacting = false;
    const defer = () => { interacting = true; };
    if (sharedSalesWeb) {
      window.addEventListener("pointerdown", defer, true);
      window.addEventListener("keydown", defer, true);
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    let stop = () => {};
    const show = () => {
      if (!alive || interacting || (sharedSalesWeb && new URLSearchParams(location.search).get("auth") === "register") || store.open || installedNow()) return;
      alive = false;
      stop();
      writeInviteRecord(invited(record, Date.now()));
      set({ open: true });
    };
    const settle = () => {
      if (platform.kind !== "prompt" || installOffered()) { timers.push(setTimeout(show, SETTLE)); return; }
      // Chromium: open as soon as the offer comes (one tap installs), or guide by the menu if it does not come.
      stop = onInstallChange(() => { if (installOffered()) show(); });
      timers.push(setTimeout(show, OFFER_WAIT));
    };
    void installedElsewhere().then((already) => {
      if (!alive) return;
      if (already) { set({ installed: true }); writeInviteRecord({ ...record, installed: true }); return; }
      if (bootFinished()) settle(); else timers.push(setTimeout(settle, 300));
    });
    return () => {
      alive = false; stop(); timers.forEach(clearTimeout);
      if (sharedSalesWeb) {
        window.removeEventListener("pointerdown", defer, true);
        window.removeEventListener("keydown", defer, true);
      }
    };
  }, []);
  if (!pwaEnabled) return null;
  return <>
    {open && <InstallSheet onClose={(next) => set({ open: false, coach: next === "coach" })} />}
    {coach && <ShareCoach onDone={() => set({ coach: false })} />}
  </>;
}

type Phase = "invite" | "waiting" | "done" | "declined";

function InstallSheet({ onClose }: { onClose: (next?: "coach") => void }) {
  const { platform, offer } = useInstallable();
  const [phase, setPhase] = useState<Phase>("invite");
  const [copied, setCopied] = useState(false);
  const next = useRef<"coach" | undefined>(undefined);
  const title = phase === "done" ? "أُضيف NatureCare إلى شاشتك"
    : platform.kind === "inapp" || platform.kind === "open-safari" ? "افتحي NatureCare في المتصفح"
      : platform.kind === "ios" ? "أضيفي NatureCare إلى الشاشة الرئيسية" : "ثبّتي NatureCare كتطبيق";
  // Installed meanwhile (the browser's own menu, another tab): the sheet shows the success.
  useEffect(() => onInstallChange(() => { if (installedNow()) setPhase("done"); }), []);
  const install = async () => {
    setPhase("waiting");
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      const record = readInviteRecord();
      if (record) writeInviteRecord({ ...record, installed: true });
      set({ installed: true });
      setPhase("done");
    } else setPhase(outcome === "dismissed" ? "declined" : "invite");
  };
  const copy = async () => { setCopied(await copyAppLink()); };
  return (
    <Sheet title={title} focusKey={phase} opensItself onClose={() => onClose(next.current)}
      footer={<Footer platform={platform} offer={offer} phase={phase} copied={copied} onInstall={() => void install()} onCopy={() => void copy()}
        onCoach={() => { next.current = "coach"; }} />}>
      {phase === "done" ? <Done /> : <Body platform={platform} offer={offer} declined={phase === "declined"} />}
    </Sheet>
  );
}

function Body({ platform, offer, declined }: { platform: InstallPlatform; offer: boolean; declined: boolean }) {
  const color = usePalette();
  // The guides lead with their steps (the only way to install there): a compact banner above, the benefits as chips under.
  const chips = useMemo(() => [
    { icon: <Maximize2 size={13} color={color.brand} />, label: "بملء الشاشة" },
    { icon: <BellRing size={13} color={color.brand} />, label: "إشعارات فورية" },
    { icon: <Zap size={13} color={color.brand} />, label: "فتح أسرع" },
  ], [color.brand]);
  const benefits = useMemo(() => [
    { icon: <Maximize2 size={20} color={color.brand} />, title: "بملء الشاشة مثل التطبيق", body: "دون شريط المتصفح، ويفتح من أيقونته مباشرة." },
    { icon: <BellRing size={20} color={color.brand} />, title: "إشعارات فورية", body: "بالطلبات الجديدة وتحديثات الكابتن والأرباح." },
    { icon: <Zap size={20} color={color.brand} />, title: "أسرع في الفتح", body: "يُحفظ على جهازك ويعمل حتى مع اتصال ضعيف." },
  ], [color.brand]);
  const banner = <InstallBanner icon={ICON} name="NatureCare" subtitle={authSubtitle} testID="install-hero" />;
  const perks = <InstallChips chips={chips} testID="install-benefits" />;
  if (platform.kind === "inapp" || platform.kind === "open-safari") {
    const ios = platform.kind === "open-safari" || platform.os === "ios";
    const browser = ios ? "Safari" : "Chrome";
    const where = platform.kind === "inapp" && platform.app ? `متصفح ${platform.app}` : "هذا المتصفح";
    const steps: InstallStep[] = platform.kind === "open-safari"
      ? [{ text: "انسخي الرابط من الزر بالأسفل" }, { text: "افتحي Safari والصقيه في شريط العنوان" }, { text: "ثم أضيفي NatureCare إلى الشاشة الرئيسية من زر المشاركة", glyph: <ShareGlyph /> }]
      : ios
        ? [{ text: `اضغطي ••• أو زر المشاركة في ${platform.app ?? "التطبيق"}`, glyph: <MoreGlyph /> }, { text: "اختاري «فتح في Safari» أو «فتح في المتصفح»", glyph: <ExternalLink size={20} color={color.info} /> }, { text: "ثم أضيفي NatureCare إلى الشاشة الرئيسية", glyph: <AddToHomeGlyph /> }]
        : [{ text: "اضغطي «فتح في Chrome» بالأسفل" }, { text: `أو اضغطي ⋮ في ${platform.app ?? "التطبيق"} ثم «فتح في المتصفح»`, glyph: <MenuGlyph /> }, { text: "ثم ثبّتي NatureCare من Chrome", glyph: <Download size={20} color={color.ink} /> }];
    return <View style={{ gap: space.md }}>
      {banner}
      <Txt tone="soft" testID="install-inapp-reason">{`${where} لا يستطيع تثبيت التطبيقات. افتحي الرابط في ${browser} لتضيفيه إلى شاشتك الرئيسية.`}</Txt>
      <InstallSteps steps={steps} testID="install-steps" />
      {perks}
    </View>;
  }
  // Chromium with its offer in hand: one tap on «تثبيت» installs, so the sheet shows what she gets.
  if (platform.kind === "prompt" && offer) return <View style={{ gap: space.lg }}>
    <InstallHero icon={ICON} name="NatureCare" testID="install-hero" />
    <InstallBenefits items={benefits} />
  </View>;
  return <View style={{ gap: space.md }}>
    {banner}
    {declined && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite" testID="install-declined">
      لم يكتمل التثبيت. ثبّتيه من قائمة المتصفح بالخطوات التالية، أو لاحقًا من «تثبيت التطبيق» في شاشة الدخول وفي «حسابي».
    </Txt>}
    <Guide platform={platform} offer={offer} perks={perks} />
  </View>;
}

/** The steps for browsers whose install the app cannot open itself. */
function Guide({ platform, offer, perks }: { platform: InstallPlatform; offer: boolean; perks: React.ReactNode }) {
  const color = usePalette();
  if (platform.kind === "ios") {
    const add: InstallStep = { text: "اختاري «إضافة إلى الشاشة الرئيسية»", glyph: <AddToHomeGlyph />, testID: "install-step-add" };
    const confirm: InstallStep = { text: "ثم اضغطي «إضافة» في الأعلى", glyph: <WordGlyph word="إضافة" />, testID: "install-step-confirm" };
    const share: InstallStep = platform.moreFirst
      ? { text: "اضغطي ••• في شريط Safari، ثم زر المشاركة", glyph: <View style={{ flexDirection: "row-reverse", gap: 4, alignItems: "center" }}><MoreGlyph size={20} /><ShareGlyph size={20} /></View>, testID: "install-step-share" }
      : { text: platform.shareAt === "top" ? "اضغطي زر المشاركة في أعلى الشاشة" : "اضغطي زر المشاركة في شريط Safari بالأسفل", glyph: <ShareGlyph />, testID: "install-step-share" };
    return <View style={{ gap: space.md }}>
      {platform.shareAt === "top" && <PointerArrow direction="up" label="زر المشاركة في الأعلى" testID="install-pointer" />}
      <InstallSteps steps={[share, add, confirm]} testID="install-steps" />
      {perks}
      {platform.shareAt === "bottom" && <PointerArrow direction="down" label={platform.moreFirst ? "زر ••• في الشريط بالأسفل" : "زر المشاركة في الشريط بالأسفل"} testID="install-pointer" />}
    </View>;
  }
  if (platform.kind === "mac-safari")
    return <><InstallSteps testID="install-steps" steps={[{ text: "من شريط القوائم اختاري «ملف»" }, { text: "ثم «إضافة إلى Dock…»", glyph: <AddToHomeGlyph /> }, { text: "واضغطي «إضافة»", glyph: <WordGlyph word="إضافة" /> }]} />{perks}</>;
  if (platform.kind === "menu" || (platform.kind === "prompt" && !offer))
    return <><InstallSteps testID="install-steps" steps={platform.kind === "prompt" && platform.os === "desktop"
      ? [{ text: "اضغطي أيقونة التثبيت في شريط العنوان، أو قائمة المتصفح", glyph: <MenuGlyph /> }, { text: "اختاري «تثبيت NatureCare»", glyph: <Download size={20} color={color.ink} /> }, { text: "ثم «تثبيت»", glyph: <WordGlyph word="تثبيت" /> }]
      : [{ text: "اضغطي ⋮ في أعلى المتصفح", glyph: <MenuGlyph /> }, { text: "اختاري «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»", glyph: <AddToHomeGlyph /> }, { text: "ثم «تثبيت»", glyph: <WordGlyph word="تثبيت" /> }]} />{perks}</>;
  return null;
}

function Done() {
  return <View style={{ alignItems: "center", gap: space.md, paddingVertical: space.md }} testID="install-done" accessibilityLiveRegion="polite">
    <AnimatedLogo size={96} variant="done" label="تم التثبيت" />
    <Txt style={{ textAlign: "center" }}>افتحي NatureCare من أيقونته على الشاشة الرئيسية. يفتح بملء الشاشة، وتدخلين فيه مرة واحدة.</Txt>
  </View>;
}

function Footer({ platform, offer, phase, copied, onInstall, onCopy, onCoach }: {
  platform: InstallPlatform; offer: boolean; phase: Phase; copied: boolean; onInstall: () => void; onCopy: () => void; onCoach: () => void;
}) {
  const close = useSheetClose();
  const later = <Button title="لاحقًا" variant="ghost" onPress={close} testID="install-later" />;
  if (phase === "done") return <Button title="تم" onPress={close} testID="install-finish" />;
  if (platform.kind === "inapp" || platform.kind === "open-safari") {
    const copy = <Button title={copied ? "نُسخ الرابط" : "نسخ الرابط"} icon={Copy} completed={copied} variant={platform.kind === "inapp" && platform.os === "android" ? "secondary" : "primary"}
      onPress={onCopy} testID="install-copy" />;
    if (platform.kind === "inapp" && platform.os === "android")
      return <><Button title="فتح في Chrome" icon={ExternalLink} onPress={openInChrome} testID="install-open-chrome" />{copy}</>;
    return <>{copy}{later}</>;
  }
  if (platform.kind === "prompt" && (offer || phase === "waiting"))
    return <><Button title="تثبيت" icon={Download} loading={phase === "waiting"} onPress={onInstall} testID="install-now" />{later}</>;
  if (platform.kind === "ios")
    return <><Button title="حسنًا، سأضيفه الآن" onPress={() => { onCoach(); close(); }} testID="install-understood" />{later}</>;
  return <><Button title="فهمت" onPress={close} testID="install-understood" />{later}</>;
}

/** After «حسنًا» on an iPhone or iPad: a small hint stays by the browser's Share button for a few seconds. */
function ShareCoach({ onDone }: { onDone: () => void }) {
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const platform = platformNow();
  const [enter] = useState(() => new Animated.Value(reduced ? 1 : 0));
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  const leave = useCallback(() => {
    if (reduced) { done.current(); return; }
    Animated.timing(enter, { toValue: 0, duration: 180, useNativeDriver: false }).start(() => done.current());
  }, [enter, reduced]);
  useEffect(() => {
    if (!reduced) Animated.timing(enter, { toValue: 1, duration: 280, useNativeDriver: false }).start();
    const timer = setTimeout(leave, COACH_FOR);
    return () => clearTimeout(timer);
  }, [enter, leave, reduced]);
  if (platform.kind !== "ios") return null;
  const top = platform.shareAt === "top";
  return (
    <Animated.View pointerEvents="box-none" style={[styles.coachLayer, top ? styles.coachTop : styles.coachBottom, { opacity: enter,
      transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [top ? -12 : 12, 0] }) }] }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="إخفاء التلميح" onPress={leave} style={({ pressed }) => [styles.coach, pressed && styles.coachPressed]} testID="install-coach">
        {top && <PointerArrow direction="up" label="" />}
        <View style={styles.coachRow}>
          {platform.moreFirst ? <MoreGlyph size={22} /> : <ShareGlyph size={22} />}
          <Txt kind="small" style={styles.coachText}>{platform.moreFirst ? "اضغطي ••• ثم المشاركة، ثم «إضافة إلى الشاشة الرئيسية»" : "اضغطي المشاركة، ثم «إضافة إلى الشاشة الرئيسية»"}</Txt>
        </View>
        {!top && <PointerArrow direction="down" label="" />}
      </Pressable>
    </Animated.View>
  );
}

/** «تثبيت التطبيق»: on the sign-in screen and in «حسابي», while the app is not installed. */
export function InstallEntry({ settings = false, auth = false }: { settings?: boolean; auth?: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const { available, platform } = useInstallable();
  if (!available || (auth && requestedDownload())) return null;
  const hint = platform.kind === "inapp" || platform.kind === "open-safari" ? "افتحيه في المتصفح لتثبيته" : "بملء الشاشة، وإشعارات، وفتح أسرع";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`تثبيت التطبيق، ${hint}`} onPress={openInstallSheet} testID={settings ? "install-entry-settings" : "install-entry"}
      style={({ pressed }) => [styles.entry, settings && styles.entrySettings, auth && styles.entryAuth, pressed && styles.pressed]}>
      <View style={styles.entryIcon}><Download size={18} color={color.brand} /></View>
      <View style={styles.entryText}>
        <Txt kind="small" tone="brand" style={styles.bold}>تثبيت التطبيق</Txt>
        <Txt kind="caption" tone="soft" numberOfLines={2}>{hint}</Txt>
      </View>
      <ChevronLeft size={18} color={color.inkSoft} />
    </Pressable>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  entry: { ...rtlRow, gap: space.md, minHeight: touch, paddingHorizontal: space.md, paddingVertical: space.sm, marginHorizontal: space.lg,
    marginBottom: space.sm, borderRadius: radius.md, backgroundColor: color.brandSoft },
  entrySettings: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  // Inside the sign-in card, under its links: full width of the card, on its own soft tint.
  entryAuth: { marginHorizontal: 0, marginBottom: 0, marginTop: space.xs },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  entryIcon: { width: 34, height: 34, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: color.surface },
  entryText: { flex: 1 },
  bold: { fontFamily: font.bold },
  coachLayer: { position: "absolute", left: 0, right: 0, alignItems: "center", paddingHorizontal: space.lg },
  coachBottom: { bottom: space.lg },
  coachTop: { top: space.lg },
  coach: { maxWidth: 420, alignItems: "center", gap: space.xs, paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.lg,
    backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, ...shadow.raised },
  coachPressed: { opacity: 0.82, transform: [{ scale: 0.98 }] },
  coachRow: { ...rtlRow, gap: space.sm },
  coachText: { flexShrink: 1 },
}));
