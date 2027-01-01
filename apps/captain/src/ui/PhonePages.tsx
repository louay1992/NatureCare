// What this phone lets the app do. «وصول الإشعارات»: whether a new order really reaches this phone, the answer first and then each link of the
// chain with the one thing that mends it. «أذونات الهاتف»: what the app asked the phone for, and why. And the page that asks for the notices.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Image, Linking, View } from "react-native";
import { L, LeafButton, Note, PageScroll, PaperPage, Row, Rows, StateWord, useLeaf } from "@naturecare/ui";
import { allowed, askable, reachSays, reachSteps, type PhoneNotices, type ReachFix, type ReachStep } from "../domain/phone";
import { entry, ringRows } from "../domain/ring";
import { ago } from "../domain/stand";
import { useBrandSource } from "../services/branding";
import { askCamera, cameraPermission } from "../services/cameraPermission";
import { push } from "../services/push";
import { ring, useRingReady } from "../services/ring";
import { installerSettings } from "../services/updates";
import { useInnerBack } from "./InnerPages";
import { Sheet } from "./primitives";

type Say = (text: string, icon?: string) => void;
const clockNow = () => Date.now();
const pause = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
const wordOf = (e: unknown) => (e as Error)?.message || "لم يجب الهاتف. أعد المحاولة.";

/** What the phone says of its notices: read as the page opens, and again whenever he comes back to it. */
function useReach(asking: boolean) {
  const [now, setNow] = useState<PhoneNotices | null>(null), [error, setError] = useState("");
  const look = useCallback(async () => {
    try { const next = await push.diagnostics(); setNow(next); setError(""); return next; } catch (e) { setError(wordOf(e)); return null; }
  }, []);
  useEffect(() => {
    if (asking) return;
    void Promise.resolve().then(look);
    const back = AppState.addEventListener("change", (state) => { if (state === "active") void look(); });
    return () => back.remove();
  }, [asking, look]);
  return { now, error, look };
}

const WAIT = 15_000;
type Trial = { step: "sends" | "wait" | "late"; before: number };
export function ReachPage({ online, asking, hidden, locked, onProbe, onAsk, onBind, say, onRing, onAmounts, onPermissions }: {
  online: boolean; /** The page that asks for the notices stands over this one. */ asking: boolean; /** The amounts are hidden in what arrives. */ hidden: boolean;
  /** Something runs. */ locked: boolean;
  /** Reaches the server now. */ onProbe: () => Promise<void>; onAsk: () => void; onBind: () => Promise<void>; say: Say;
  onRing: () => void; onAmounts: () => void; onPermissions: () => void;
}) {
  const c = useLeaf(), { now, error, look } = useReach(asking), { ready } = useRingReady();
  const [checking, setChecking] = useState(false), [at, setAt] = useState(0), [busy, setBusy] = useState<ReachFix["does"] | "">(""), [wrong, setWrong] = useState(""), [trial, setTrial] = useState<Trial | null>(null);
  const steps = now ? reachSteps(now, online) : [], answer = now && reachSays(steps, now), reading = checking || (!now && !error);
  const arrived = useRef(say);
  useEffect(() => { arrived.current = say; });
  // He sent one to himself: it is looked for until it comes, and told when it does not.
  useEffect(() => {
    if (trial?.step !== "wait") return;
    const { before } = trial;
    let live = true;
    const timer = setInterval(() => void look().then((d) => { if (live && d && d.lastReceivedAt > before) { setTrial(null); arrived.current("وصل الإشعار التجريبي إلى هذا الهاتف", "bell"); } }), 1500);
    const end = setTimeout(() => setTrial({ step: "late", before }), WAIT);
    return () => { live = false; clearInterval(timer); clearTimeout(end); };
  }, [trial, look]);
  const check = async () => {
    setChecking(true); setWrong("");
    // Long enough to be seen: an answer that does not move looks like the old one.
    await Promise.all([look(), onProbe().catch(() => {}), pause(500)]);
    setAt(clockNow()); setChecking(false);
  };
  const mend = async (does: ReachFix["does"]) => {
    if (does === "allow") { onAsk(); return; }
    setBusy(does); setWrong("");
    try {
      if (does === "bind") { await onBind(); say("ارتبط هذا الهاتف بحسابك", "check"); } else await onProbe();
      await look();
    } catch (e) { setWrong(wordOf(e)); } finally { setBusy(""); }
  };
  const test = async () => {
    const before = now?.lastReceivedAt ?? 0;
    setTrial({ step: "sends", before }); setWrong("");
    try { await push.test(); setTrial({ step: "wait", before }); } catch (e) { setTrial(null); setWrong(wordOf(e)); }
  };
  const chain: ReachStep[] = now ? steps : reachSteps({ permission: "granted", bound: true, configured: true, preview: false, lastReceivedAt: 1 }, true);
  const able = !!now && now.permission === "granted" && now.bound && online, state = ready && entry(ready), stop = ready && ringRows(ready).find((row) => row.state === "stop");
  return (
    <PaperPage title="وصول الإشعارات" titleTestID="page-title" testID="diagnostics-screen"
      foot={<LeafButton testID="diag-check" kind="second" icon="refresh" busy={checking} label={checking ? "نفحص الآن" : at ? "افحص من جديد" : "افحص كل خطوة"} onPress={() => void check()} />}>
      <PageScroll>
        {reading ? <Note testID="diag-answer" icon="refresh" title="نفحص الآن" />
          : error ? <Note testID="diag-answer" icon="unavailable" tone="bad" title="تعذّر الفحص" alert>{error}</Note>
            : answer && <Note testID="diag-answer" icon={answer.icon} tone={answer.tone} title={answer.title}>{answer.text}</Note>}
        {chain.length > 0 && !error && (
          <Rows label="خطوات وصول الإشعار" style={{ marginTop: 16 }}>
            {chain.map((x) => (
              <Row key={x.key} testID={"diag-" + x.key} icon={reading ? "clock" : x.ok ? "check" : x.key === "last" ? "clock" : "xc"} tone={reading || x.ok ? undefined : x.key === "last" ? "warn" : "bad"} title={x.title} note={reading ? "نفحصه" : x.note}
                end={!reading && x.fix ? <LeafButton testID={"diag-fix-" + x.key} size="small" kind="second" label={x.fix.label} name={`${x.fix.label}: ${x.title}`} busy={busy === x.fix.does} disabled={locked || !!busy} onPress={() => void mend(x.fix!.does)} /> : undefined} />
            ))}
          </Rows>
        )}
        {!!at && !checking && <L size={13} color={c.muted} style={{ marginTop: 8 }}>آخر فحص {ago(at)}</L>}
        {!!wrong && <Note icon="unavailable" tone="bad" alert style={{ marginTop: 12 }}>{wrong}</Note>}
        <Rows style={{ marginTop: 16 }}>
          {steps.length > 0 && <Row testID="diag-test" icon="bell" title="أرسل إشعاراً تجريبياً" chevron={false} disabled={!able || locked || trial?.step === "sends" || trial?.step === "wait"} onPress={() => void test()}
            note={trial?.step === "late" ? "لم يصل حتى الآن. افحص كل خطوة" : trial ? "في الطريق إليك" : "يظهر أعلى الشاشة خلال ثوانٍ"} noteColor={trial?.step === "late" ? c.warn : undefined} />}
          {ring.supported && state && <Row testID="diag-ring" icon="flash" tone={state.state === "ok" ? undefined : "warn"} title="رنين الطلب السريع" note={stop ? stop.detail : state.detail} onPress={onRing} />}
          <Row testID="diag-amounts" icon="eyeoff" title="المبالغ في الإشعارات" note={hidden ? "مخفية على شاشة القفل" : "ظاهرة على شاشة القفل"} onPress={onAmounts} />
          <Row testID="diag-permissions" icon="shield" title="أذونات الهاتف" onPress={onPermissions} />
        </Rows>
      </PageScroll>
    </PaperPage>
  );
}

export function PermissionsPage({ asking, onAsk, onReach, onRing }: { asking: boolean; onAsk: () => void; onReach: () => void; onRing: () => void }) {
  const c = useLeaf(), { now } = useReach(asking), { ready } = useRingReady(), [camera, setCamera] = useState<string | null>(null), [wrong, setWrong] = useState("");
  useEffect(() => {
    let live = true;
    const look = () => void cameraPermission().then((state) => { if (live) setCamera(state); }, () => {});
    look();
    const back = AppState.addEventListener("change", (state) => { if (state === "active") look(); });
    return () => { live = false; back.remove(); };
  }, []);
  const notices = now && !now.preview ? now.permission : null, known = allowed(notices), on = notices === "granted", page = ready && (ready.page ? "granted" : "denied");
  const end = (state: string | null) => { const a = allowed(state); return a ? <StateWord {...a} label={a.word} /> : undefined; };
  const open = (work: () => Promise<unknown>) => { setWrong(""); void work().catch(() => setWrong("لا يفتح هاتفك هذه الصفحة. ابحث عنها في إعداداته.")); };
  return (
    <PaperPage title="أذونات الهاتف" titleTestID="page-title" testID="permissions-screen"
      foot={known && !on ? <LeafButton testID="permissions-notices" icon="bell" label="فعّل إشعارات الطلبات" onPress={onAsk} /> : undefined}>
      <PageScroll>
        <L color={c.muted} style={{ paddingBottom: 10 }}>نطلب كل إذن حين تحتاجه فقط، ولا نطلب موقعك.</L>
        <Rows>
          <Row testID="permission-notices" icon="bell" tone={known && !on ? "warn" : undefined} title="الإشعارات" note="طلب جديد، أو تعديل مبلغ، والتطبيق مغلق" end={end(notices)} label={["الإشعارات", known?.word].filter(Boolean).join("، ")} onPress={known && !on ? onAsk : onReach} />
          {ring.supported && ready && <Row testID="permission-page" icon="flash" tone={page === "granted" ? undefined : "warn"} title="الظهور فوق شاشة القفل" note="ليرن الطلب السريع بصفحة كاملة" end={end(page)} label={"الظهور فوق شاشة القفل، " + allowed(page)?.word} onPress={onRing} />}
          <Row testID="permission-camera" icon="camera" title="الكاميرا" note={camera === "undetermined" ? "تُطلب عند أول مسح لباركود" : "لقراءة الباركود وتصوير الإيصالات"} end={end(camera)} label={["الكاميرا", allowed(camera)?.word].filter(Boolean).join("، ")}
            onPress={camera === "undetermined" ? () => open(() => askCamera().then(setCamera)) : camera === "denied" ? () => open(() => Linking.openSettings()) : undefined} />
          <Row testID="permission-install" icon="refresh" title="تثبيت التحديثات" note="يُطلب مرة واحدة عند أول تحديث" onPress={() => open(installerSettings)} />
        </Rows>
        {!!wrong && <Note icon="unavailable" tone="bad" alert style={{ marginTop: 12 }}>{wrong}</Note>}
        <Note icon="info" style={{ marginTop: 16 }}>ما ترفضه لا يوقف عملك: تكتب الباركود بيدك، وترى الجديد عند فتح التطبيق.</Note>
        <Rows style={{ marginTop: 16 }}><Row testID="phone-settings" icon="gear" title="افتح إعدادات الهاتف" note="كل أذونات التطبيق في مكان واحد" onPress={() => open(() => Linking.openSettings())} /></Rows>
      </PageScroll>
    </PaperPage>
  );
}

/** He is asked for the notices once he sees what one looks like. After a refusal the phone does not ask again: only its settings turn them on. */
export function NoticesAsk({ hidden, onTurn, onDone, onClose }: { hidden: boolean; onTurn: () => Promise<void>; /** They are on, or he refused them now. */ onDone: (on: boolean) => void; onClose: () => void }) {
  const c = useLeaf(), brand = useBrandSource(), [now, setNow] = useState<PhoneNotices | null>(null), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(""), sent = useRef(false), closing = useRef<(() => void) | null>(null), latest = useRef({ onTurn, onDone });
  useEffect(() => { latest.current = { onTurn, onDone }; });
  useInnerBack(busy ? () => {} : () => (closing.current ?? onClose)());
  const may = !now || now.permission === "granted" || askable(now);
  const turn = useCallback(async () => {
    setBusy(true); setWrong("");
    try { await latest.current.onTurn(); latest.current.onDone(true); return; } catch (e) {
      const after = await push.diagnostics().catch(() => null);
      if (after) setNow(after);
      if (after && (after.permission === "denied" || after.permission === "undetermined")) { latest.current.onDone(false); return; }
      setWrong(wordOf(e));
    }
    setBusy(false);
  }, []);
  useEffect(() => {
    void push.diagnostics().then(setNow, () => {});
    // Back from the phone's settings, where he turned them on: the phone is tied to his account at once.
    const back = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !sent.current) return;
      sent.current = false;
      void push.diagnostics().then((next) => { setNow(next); if (next.permission === "granted") void turn(); }, () => {});
    });
    return () => back.remove();
  }, [turn]);
  const go = () => {
    if (may) { void turn(); return; }
    sent.current = true;
    void Linking.openSettings().catch(() => setWrong("لا يفتح هاتفك هذه الصفحة. ابحث عنها في إعداداته."));
  };
  return (
    <Sheet testID="notices-ask" title="يصلك الطلب والتطبيق مغلق" onClose={onClose} closeRef={closing} closeDisabled={busy}
      footer={<>
        <LeafButton testID="notices-allow" icon="bell" busy={busy} label={may ? "فعّل الإشعارات" : "افتح إعدادات الهاتف"} onPress={go} />
        <LeafButton testID="notices-later" kind="text" label="ليس الآن" disabled={busy} onPress={() => (closing.current ?? onClose)()} />
      </>}>
      {!!wrong && <Note icon="unavailable" tone="bad" alert>{wrong}</Note>}
      <View accessible accessibilityLabel="مثال: طلب جديد في المالكي" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, padding: 14, borderRadius: 22, backgroundColor: c.wash }}>
        <Image source={brand} accessibilityIgnoresInvertColors style={{ width: 38, height: 38, borderRadius: 12 }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <L weight={700}>طلب جديد في المالكي</L>
          <L size={13} color={c.muted}>{hidden ? "الطلب 52، 3 قطع، المبلغ مخفي" : "الطلب 52، 3 قطع، 305,000 ل.س"}</L>
        </View>
        <L size={13} color={c.muted}>الآن</L>
      </View>
      <L>تفتح الإشعار فيظهر الطلب نفسه. من دونها لا تعرف بطلب جديد أو تعديل مبلغ إلا إذا فتحت التطبيق.</L>
      <L size={13} color={c.muted}>تصل إلى هذا الهاتف وهذا الحساب فقط، والمبلغ مخفي على شاشة القفل ما لم تُظهره.</L>
    </Sheet>
  );
}
