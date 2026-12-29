import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { channel, isEnabled } from "expo-updates";
import { SupervisorUpdateStatus } from "./SupervisorUpdateStatus";
import { automaticSupervisorUpdates } from "./supervisorUpdates";
import { ArrowDownToLine, ArrowUpCircle } from "lucide-react-native";
import { AppState, Modal, ToastAndroid, Platform, Pressable, StyleSheet, View } from "react-native";
import { Button, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { font, radius, space, touch } from "../../design/tokens";
import { JasmineIcon } from "../../design/JasmineIcon";
import { usePalette, themedStyles, useJasmine } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { pressFeedback } from "../../design/press";
import { Sheet, rtlRow, useSheetClose } from "../storefront/controls";
import { ToastLayer } from "@naturecare/ui";
import { LaunchIntro } from "../../../../../packages/naturecare-ui/intro/Launch";
import { client } from "../api";
import { Bloom, MiniBloom, introLoader } from "../Bloom";
import { appVariant } from "../variant";
import { checkRelease, type MarketerRelease } from "./releases";
import { applyUpdate, checkWorker, latestBuild, onWorkerUpdate, pwaEnabled, runningBuild } from "../web/pwa";
import { createSyncScheduler } from "../../../../../packages/naturecare-ui/src/syncScheduler";
import { watchConnection } from "../connection";
import { WEB_CHECK } from "./webCheck";

type Installer = {
  addListener(event: "downloadProgress", listener: (event: { fraction: number }) => void): { remove(): void };
  installedVersion(): Promise<number | null>;
  unmeteredWifi(): Promise<boolean>;
  download(version: string, code: number, size: number, sha256: string, wifiOnly: boolean): Promise<boolean>;
  canInstall(): Promise<boolean>;
  openInstallSettings(): Promise<void>;
  install(version: string, code: number, size: number, sha256: string): Promise<void>;
};
const installer = Platform.OS === "android" && !__DEV__ ? requireOptionalNativeModule<Installer>("MarketerUpdater") : null;
const wifiPreference = "marketer-updater.wifi";
const checkInterval = 6 * 60 * 60 * 1000;
// The web (web.nature-care.net): the build stamp is a tiny file, so it is read on each return to the app (at most every
// ten minutes; AppState follows the page's visibilitychange on the web), when the connection comes back, and on a
// 6-hour cycle of the shared sync scheduler while she stays (webCheck.ts, spec C1.8); a new service worker found by the
// browser is checked at once.
type Phase = "idle" | "checking" | "current" | "available" | "downloading" | "ready" | "error";
type UpdateControls = { enabled: boolean; phase: Phase; offer: MarketerRelease | null; open: () => void };
const Updates = createContext<UpdateControls>({ enabled: false, phase: "idle", offer: null, open: () => {} });

export function UpdateProvider({ children, production }: { children: React.ReactNode; production: boolean }) {
  if (pwaEnabled) return <WebUpdateProvider>{children}</WebUpdateProvider>;
  return <NativeUpdateProvider production={production}>{children}</NativeUpdateProvider>;
}

/** The marketer web: a deploy is offered as «نسخة أحدث جاهزة», applied from her tap (the page reloads on it). Each
 *  change to main ships the web with the server's changes, so a home-screen app kept open for days must not stay on
 *  old code. */
function WebUpdateProvider({ children }: { children: React.ReactNode }) {
  const running = runningBuild();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [applying, setApplying] = useState(false);
  const busy = useRef(false);
  const lastCheck = useRef(0);
  const check = useCallback(async (manual = false) => {
    if (!running || busy.current || (!manual && Date.now() - lastCheck.current < WEB_CHECK.gapMs)) return;
    busy.current = true;
    lastCheck.current = Date.now();
    if (manual) setPhase((current) => (current === "ready" ? current : "checking"));
    try {
      const latest = await latestBuild();
      if (latest && latest !== running) { checkWorker(); setPhase("ready"); }
      else setPhase((current) => (current === "ready" ? current : latest ? "current" : manual ? "error" : current === "checking" ? "idle" : current));
    } finally {
      busy.current = false;
    }
  }, [running]);
  useEffect(() => {
    if (!running) return;
    const first = setTimeout(() => void check(), 4000);
    const cycle = createSyncScheduler({ ...WEB_CHECK.cycle, hidden: AppState.currentState === "background", run: () => check(true) });
    cycle.start();
    const resume = AppState.addEventListener("change", (state) => {
      if (state === "active") { cycle.show(); void check(); } else cycle.hide();
    });
    const worker = onWorkerUpdate(() => void check(true));
    const connection = watchConnection({ lost: () => {}, regained: () => void check() });
    return () => { clearTimeout(first); cycle.stop(); resume.remove(); worker(); connection(); };
  }, [check, running]);
  const update = () => {
    if (applying) return;
    setApplying(true);
    void applyUpdate();
  };
  return (
    <Updates.Provider value={{ enabled: !!running, phase, offer: null, open: () => { setOpen(true); void check(true); } }}>
      {children}
      {open && <WebUpdateSheet phase={phase} applying={applying} onUpdate={update} onCheck={() => void check(true)} onClose={() => setOpen(false)} />}
    </Updates.Provider>
  );
}

function WebUpdateSheet({ phase, applying, onUpdate, onCheck, onClose }: { phase: Phase; applying: boolean; onUpdate: () => void; onCheck: () => void; onClose: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const ready = phase === "ready";
  return (
    <Sheet title={ready ? "نسخة أحدث من NatureCare" : "تحديثات التطبيق"} onClose={onClose} busy={applying} focusKey={phase}
      footer={<WebUpdateFooter ready={ready} applying={applying} checking={phase === "checking"} onUpdate={onUpdate} onCheck={onCheck} />}>
      <View style={styles.webHero} testID="web-update-state">
        <View style={[styles.webBadge, ready && styles.webBadgeReady]}>
          <ArrowUpCircle size={30} color={ready ? color.onBrand : color.brand} />
        </View>
        <View style={styles.flex}>
          <Txt kind="heading">{ready && applying ? "جارٍ تجهيز النسخة الجديدة…" : ready ? "التحديث جاهز" : phase === "checking" ? "جارٍ التحقق من التحديث…" : phase === "error" ? "تعذّر التحقق الآن" : "التطبيق محدّث"}</Txt>
          <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">
            {ready && applying ? "نحفظ النسخة الجديدة على جهازك ليعمل التطبيق حتى مع اتصال ضعيف، ثم يُعاد فتحه عليها تلقائيًا. يبقى دخولك وما حفظتِه كما هو."
              : ready ? "فيه آخر التحسينات والإصلاحات. يُعاد فتح التطبيق على النسخة الجديدة خلال ثوانٍ، ويبقى دخولك وما حفظتِه كما هو."
              : phase === "error" ? "تحقّقي من الاتصال، ثم حاولي مجددًا."
                : "تعملين على آخر نسخة من NatureCare. نتحقق من التحديثات تلقائيًا عند فتح التطبيق."}
          </Txt>
        </View>
      </View>
    </Sheet>
  );
}

function WebUpdateFooter({ ready, applying, checking, onUpdate, onCheck }: { ready: boolean; applying: boolean; checking: boolean; onUpdate: () => void; onCheck: () => void }) {
  const close = useSheetClose();
  if (ready) return <>
    <Button title={applying ? "جارٍ التحديث…" : "تحديث الآن"} icon={ArrowUpCircle} loading={applying} onPress={onUpdate} testID="web-update-now" />
    {!applying && <Button title="لاحقًا" variant="ghost" onPress={close} testID="web-update-later" />}
  </>;
  return <Button title="التحقق الآن" variant="ghost" loading={checking} onPress={onCheck} testID="web-update-check" />;
}

function NativeUpdateProvider({ children, production }: { children: React.ReactNode; production: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const module = production ? installer : null;
  const automatic = Platform.OS === "android" && automaticSupervisorUpdates(
    appVariant, production, isEnabled, channel, process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL,
  );
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [offer, setOffer] = useState<MarketerRelease | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [autoWifi, setAutoWifi] = useState(true);
  const [interacted, setInteracted] = useState(false);
  const [options, setOptions] = useState(false);
  const [bootChecked, setBootChecked] = useState(!module);
  useEffect(() => {
    if (bootChecked) return;
    const timeout = setTimeout(() => setBootChecked(true), 1700);
    return () => clearTimeout(timeout);
  }, [bootChecked]);
  const pendingInstall = "naturecare.install." + appVariant;
  const installed = useRef<number | null>(null);
  const prepared = useRef<MarketerRelease | null>(null);
  const busy = useRef(false);
  const wifi = useRef(true);
  const lastCheck = useRef(0);

  const stage = useCallback(async (item: MarketerRelease, wifiOnly: boolean) => {
    if (!module) return;
    setError("");
    setOptions(false);
    setPhase("downloading");
    setProgress(0);
    try {
      await module.download(item.version, item.code, item.size, item.sha256, wifiOnly);
      prepared.current = item;
      setPhase("ready");
    } catch {
      prepared.current = null;
      setPhase("available");
      setError(wifiOnly ? "توقّف التنزيل التلقائي. يمكنك المحاولة من هنا." : "تعذّر تنزيل ملف صالح للتثبيت. تحقّقي من الاتصال والمساحة المتاحة.");
    }
  }, [module]);

  const check = useCallback(async (manual = false) => {
    const current = installed.current;
    if (!module || current == null || busy.current || (!manual && Date.now() - lastCheck.current < checkInterval)) return;
    lastCheck.current = Date.now();
    busy.current = true;
    setError("");
    setPhase("checking");
    try {
      const next = await checkRelease(current, fetch, appVariant);
      setOffer(next);
      setBootChecked(true);
      if (!next) setPhase("current");
      else if (prepared.current?.code === next.code && prepared.current.sha256 === next.sha256) setPhase("ready");
      else {
        setPhase("available");
        if (wifi.current && (await module.unmeteredWifi().catch(() => false))) await stage(next, true);
      }
    } catch {
      setPhase("error");
      setBootChecked(true);
      setError("تعذّر التحقق من التحديث. حاولي مجدداً عند توفّر الاتصال.");
    } finally {
      busy.current = false;
    }
  }, [module, stage]);

  useEffect(() => {
    if (!module) return;
    let alive = true;
    void Promise.all([module.installedVersion(), AsyncStorage.getItem(wifiPreference).catch(() => null)])
      .then(([code, preference]) => {
        if (!alive) return;
        if (code == null) { setBootChecked(true); return; }
        void AsyncStorage.getItem(pendingInstall).then(expected => {
          if (alive && expected && code >= Number(expected)) {
            ToastAndroid.show("تم تحديث التطبيق بنجاح", ToastAndroid.SHORT);
            return AsyncStorage.removeItem(pendingInstall);
          }
        }).catch(() => {});
        installed.current = code;
        wifi.current = preference !== "off";
        setAutoWifi(wifi.current);
        setEnabled(true);
        void check();
      }).catch(() => setBootChecked(true));
    const resume = AppState.addEventListener("change", (state) => { if (state === "active") void check(); });
    const download = module.addListener("downloadProgress", ({ fraction }) => setProgress(fraction));
    return () => { alive = false; resume.remove(); download.remove(); };
  }, [check, module, pendingInstall]);

  async function download() {
    if (!offer || busy.current) return;
    busy.current = true;
    try { await stage(offer, false); } finally { busy.current = false; }
  }

  async function install() {
    if (!module || !offer || busy.current) return;
    setError("");
    busy.current = true;
    try {
      if (!(await module.canInstall())) {
        setError("اسمحي بالتثبيت من تطبيق NatureCare في إعدادات أندرويد، ثم عودي واضغطي «تثبيت التحديث».");
        await module.openInstallSettings();
        return;
      }
      await AsyncStorage.setItem(pendingInstall, String(offer.code)).catch(() => {});
      await module.install(offer.version, offer.code, offer.size, offer.sha256);
    } catch {
      prepared.current = null;
      setPhase("available");
      setError("تعذّر فتح المثبّت. نزّلي التحديث مجدداً.");
    } finally {
      busy.current = false;
    }
  }

  function setPreference(value: boolean) {
    wifi.current = value;
    setAutoWifi(value);
    void AsyncStorage.setItem(wifiPreference, value ? "on" : "off").catch(() => {
      setError("تعذّر حفظ تفضيل التنزيل على هذا الجهاز.");
    });
  }

  function openUpdate() { setOptions(false); setOpen(true); }
  const expanded = open && !options && offer && (phase === "downloading" || phase === "ready");
  return (
    <Updates.Provider value={{ enabled: enabled || automatic, phase, offer, open: openUpdate }}>
      <View style={styles.flex} onTouchStart={() => setInteracted(true)}>{children}</View>
      <LaunchIntro app={appVariant} client={client} waiting={!bootChecked}
        blocked={interacted || open || !!offer} loader={introLoader} />
      {!open && phase === "downloading" && <MiniBloom fraction={progress} open={openUpdate} />}
      {expanded && offer && <Modal visible statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <Bloom fraction={progress} verified={phase === "ready"} sound={phase === "downloading" || progress > 0}
          close={() => setOpen(false)} apk={{version: offer.version, size: offer.size, error,
            install: () => void install(), settings: () => setOptions(true)}} />
        <ToastLayer />
      </Modal>}
      {(enabled || automatic) && open && !expanded && (
        <Sheet title="تحديثات التطبيق" onClose={() => setOpen(false)}>
          {automatic && <SupervisorUpdateStatus />}
          {enabled && <>
            {automatic && <Txt kind="heading">حزمة التثبيت</Txt>}
            <View style={styles.setting}>
              <View style={styles.flex}>
                <Txt kind="heading">تنزيل تلقائي على Wi-Fi</Txt>
                <Txt kind="small" tone="soft">على شبكة غير محدودة. يبدأ التثبيت بعد تأكيدك.</Txt>
              </View>
              <Switch accessibilityLabel="تنزيل تلقائي على Wi-Fi" value={autoWifi} onValueChange={setPreference} trackColor={{ true: color.brand }} />
            </View>
            {!!offer && phase !== "current" && <Txt kind="heading">الإصدار {offer.version} · {Math.ceil(offer.size / (1024 * 1024))} م.ب</Txt>}
            {!!offer?.notes && phase !== "current" && <View style={{ gap: space.xs }}><Txt kind="small" tone="brand">ما الجديد</Txt><Txt kind="small" tone="soft">{offer.notes}</Txt></View>}
            {phase === "checking" && <Txt tone="soft" accessibilityLiveRegion="polite">جارٍ التحقق من التحديث…</Txt>}
            {phase === "current" && <Txt tone="success" accessibilityLiveRegion="polite">{automatic ? "حزمة التثبيت محدّثة." : "التطبيق محدّث."}</Txt>}
            {phase === "downloading" && (
              <View>
                <Txt kind="small" tone="brand" numeric>تنزيل التحديث · {Math.min(99, Math.floor(progress * 100))}%</Txt>
                <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.min(99, Math.floor(progress * 100)) }} style={styles.bar}>
                  <View style={[styles.progress, { width: `${Math.min(99, Math.floor(progress * 100))}%` }]} />
                </View>
              </View>
            )}
            {!!error && <Txt tone="warning" kind="small" accessibilityLiveRegion="polite">{error}</Txt>}
            {phase === "available" && <Button title="تنزيل التحديث" onPress={() => void download()} />}
            {phase === "ready" && <Button title="تثبيت التحديث" onPress={() => void install()} />}
            {phase !== "downloading" && phase !== "checking" &&
              <Button title={automatic ? "فحص حزمة التثبيت" : "التحقق الآن"} variant="ghost" onPress={() => void check(true)} />}
          </>}
        </Sheet>
      )}
    </Updates.Provider>
  );
}

export function UpdateNotice({ settings = false }: { settings?: boolean }) {
  const jasmine = useJasmine();
  const color = usePalette();
  const styles = useStyles();
  const updates = useContext(Updates);
  const reduced = useReducedMotionSetting();
  if (!updates.enabled || (!settings && !["available", "ready", "downloading"].includes(updates.phase))) return null;
  const ready = updates.phase === "ready";
  const label = settings ? (pwaEnabled && ready ? "تحديثات التطبيق · نسخة أحدث جاهزة" : "تحديثات التطبيق")
    : pwaEnabled && ready ? "نسخة أحدث جاهزة · اضغطي للتحديث" : ready ? "التحديث جاهز للتثبيت" :
    updates.phase === "downloading" ? "جارٍ تنزيل التحديث" : `تحديث ${updates.offer?.version ?? ""} متاح`;
  return (
    <Pressable accessibilityRole="button" onPress={updates.open} style={({ pressed }) => [styles.notice, pressFeedback(pressed, { reduced, scale: 0.98 })]} testID={settings ? "update-notice-settings" : "update-notice"}>
      {settings && jasmine ? <JasmineIcon name={ready ? "update" : "download"} size={23} /> : ready ? <ArrowUpCircle size={19} color={color.brand} /> : <ArrowDownToLine size={19} color={color.brand} />}
      <Txt kind="small" tone="brand" style={styles.noticeText}>{label}</Txt>
    </Pressable>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1 },
  setting: { ...rtlRow, justifyContent: "space-between", gap: space.md, backgroundColor: color.ivory, padding: space.md, borderRadius: radius.md },
  bar: { height: 7, backgroundColor: color.brandSoft, borderRadius: radius.pill, overflow: "hidden" },
  progress: { backgroundColor: color.brand, height: "100%" },
  notice: { ...rtlRow, gap: space.sm, minHeight: touch, paddingHorizontal: space.md, marginHorizontal: space.lg, marginBottom: space.sm, borderRadius: radius.md, backgroundColor: color.brandSoft },
  noticeText: { fontFamily: font.bold },
  webHero: { ...rtlRow, gap: space.md, backgroundColor: color.ivory, padding: space.md, borderRadius: radius.md },
  webBadge: { width: 52, height: 52, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: color.brandSoft },
  webBadgeReady: { backgroundColor: color.brand },
}));
