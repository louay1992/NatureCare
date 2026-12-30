// «رنين الطلب السريع»: whether this phone will ring for a fast order, what is wrong when it will not, and the tone he hears. He tries it here
// with the phone locked, before the first real order.
import React, { useEffect, useState } from "react";
import { Modal, View } from "react-native";
import { Chip, Ground, L, Landing, LeafButton, LeafPage, PageScroll, PaperPage, Row, Rows, Section, ToastLayer, useLeaf, useToast } from "@naturecare/ui";
import { RingLeaf } from "@naturecare/ui/src/RingLeaf";
import { countAr } from "../domain/arabic";
import { entry, ringRows, type RingFix, type RingRow } from "../domain/ring";
import { ago } from "../domain/stand";
import { ring, useRing, useRingReady, type RingChoices } from "../services/ring";
import { Empty, Sheet } from "./primitives";

const TONES: { id: RingChoices["tone"]; label: string }[] = [{ id: "bloom", label: "تفتّح" }, { id: "bell", label: "جرس" }, { id: "beat", label: "نبض قوي" }];
const WAIT = 6000;
const SECONDS = { one: "ثانية واحدة", two: "ثانيتين", few: "ثوانٍ", many: "ثانية" };

/** Leads to the page from wherever he turns the fast orders on, and says whether the phone rings. */
export function RingEntry({ onPress, badOnly = false, testID = "ring-entry" }: { onPress: () => void; /** Only when the phone will not ring. */ badOnly?: boolean; testID?: string }) {
  const { ready } = useRingReady();
  if (!ready) return null;
  const e = entry(ready);
  if (badOnly && e.state !== "stop") return null;
  return <Landing><Row testID={testID} icon="bell" tone={e.state === "stop" ? "bad" : e.state === "warn" ? "warn" : undefined} title={e.title} note={e.detail} onPress={onPress} /></Landing>;
}

const mark = { ok: { icon: "check" }, warn: { icon: "unavailable", tone: "warn" }, stop: { icon: "unavailable", tone: "warn" }, look: { icon: "eye", tone: "plain" } } as const;

export function RingScreen({ enable }: {
  /** Asks for the permission and ties the phone to his account; fails when he refused before. */
  enable: () => Promise<void>;
}) {
  const c = useLeaf();
  const toast = useToast();
  const { ready, read } = useRingReady();
  const now = useRing();
  const [choices, setChoices] = useState<RingChoices | null>(null);
  const [beat, setBeat] = useState(0);
  const [mend, setMend] = useState<RingRow | null>(null);
  const [busy, setBusy] = useState(false);
  const wrong = (title: string) => toast.show({ title, meaning: "problem", key: "ring" });

  // The trial leaves its time behind once the phone has rung: that is read when it is over, and when he comes back to the app.
  const waiting = !!now;
  useEffect(() => { let live = true; void ring.choices().then((next) => { if (live) setChoices(next); }, () => {}); return () => { live = false; }; }, [waiting, ready]);
  useEffect(() => () => ring.quiet(), []);

  const change = (part: Partial<Omit<RingChoices, "tried">>) => {
    setChoices((was) => was && { ...was, ...part });
    void ring.choose(part).then((next) => { if (next) setChoices(next); }, () => wrong("لم يُحفظ اختيارك. حاول مرة أخرى"));
  };
  const open = (what: RingFix) => ring.fix(what).then((opened) => { if (!opened) wrong("لا يفتح هاتفك هذه الصفحة. ابحث عنها في إعداداته"); return read(); });
  const fix = async (row: RingRow) => {
    if (row.fix?.title) { setMend(row); return; }
    setBusy(true);
    try {
      if (row.key === "notices") {
        // The phone asks him only once or twice. After that only its settings can turn them on.
        try { await enable(); } catch (e) { if (ready?.notices === "off") await open("notices"); else wrong((e as Error).message); }
        await read();
      } else await open(row.key as RingFix);
    } finally { setBusy(false); }
  };
  const tryOut = async () => {
    if (await ring.tryOut(WAIT)) return;
    wrong(now && "key" in now ? "طلب سريع ينتظر جوابك الآن. جرّب الرنين بعده" : "لم تبدأ التجربة. تأكد من الإشعارات أولاً");
    void read();
  };

  if (!ring.supported) return (
    <PaperPage title="رنين الطلب السريع" titleTestID="page-title" testID="ring-screen">
      <PageScroll><Empty title="الرنين يعمل على هاتف أندرويد" detail="افتح تطبيق الكابتن على هاتفك ليرن عند وصول طلب سريع." icon="bell" /></PageScroll>
    </PaperPage>
  );
  const deaf = !!ready && ready.notices !== "on";
  return (
    <>
      <LeafPage title="رنين الطلب السريع" titleTestID="page-title" testID="ring-screen"
        foot={now && "soon" in now ? <Countdown onStop={() => ring.stopTrial()} />
          : <LeafButton testID="ring-try" icon="bell" label="جرّب الرنين والهاتف مقفل" disabled={!ready || deaf || waiting} onPress={() => void tryOut()} />}
        lead={
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 20, paddingTop: 4, minHeight: 104 }}>
            <RingLeaf height={100} beat={beat} />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <L size={22} weight={700} color="#FFFFFF" accessibilityRole="header">{deaf ? "هاتفك لن يرن الآن" : "يرن دقيقة كاملة حتى تجيب"}</L>
              <L size={14} color="#FFFFFF">{deaf ? "أصلح ما في الأسفل أولاً، ثم جرّبه." : "ولو كان الهاتف مقفلاً والتطبيق مغلقاً. لا يوقفه إلا قبولك أو اعتذارك."}</L>
            </View>
          </View>
        }>
        <View style={{ paddingBottom: 24 }}>
          {ready && <>
            <Section title="هل هاتفك جاهز؟" first />
            <Rows testID="ring-ready">
              {ringRows(ready).map((row) => (
                <Row key={row.key} testID={"ring-row-" + row.key} {...mark[row.state]} title={row.title} note={row.detail}
                  end={row.fix ? <LeafButton testID={"ring-fix-" + row.key} size="small" kind="second" label={row.fix.label} name={`${row.fix.label}: ${row.title}`} disabled={busy} onPress={() => void fix(row)} /> : undefined} />
              ))}
            </Rows>
          </>}
          {choices && <>
            <Section title="النغمة" />
            <View accessibilityRole="radiogroup" accessibilityLabel="النغمة" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
              {TONES.map((t) => <Chip key={t.id} role="radio" testID={"ring-tone-" + t.id} label={t.label} on={choices.tone === t.id} onPress={() => { change({ tone: t.id }); ring.hear(t.id); setBeat((n) => n + 1); }} />)}
            </View>
            <L size={13} color={c.muted} style={{ marginTop: 8 }}>المس النغمة لتسمعها.</L>
            <Ground style={{ marginTop: 12 }}>
              <Row testID="ring-loud" title="يرن والهاتف صامت" note={choices.loud ? "للطلب السريع وحده" : "يهتز فقط والهاتف صامت"} label="يرن والهاتف صامت" mark="switch" on={choices.loud} onPress={() => change({ loud: !choices.loud })} />
              <Row testID="ring-shake" title="يهتز مع الرنين" mark="switch" on={choices.shake} onPress={() => change({ shake: !choices.shake })} />
            </Ground>
            {choices.tried ? <Landing key={choices.tried} testID="ring-tried" accessibilityLiveRegion="polite" style={{ marginTop: 8 }}><L size={13} color={c.muted}>آخر تجربة {ago(choices.tried)}، ووصل الرنين.</L></Landing>
              : <L size={13} color={c.muted} style={{ marginTop: 8 }}>التجربة على هاتفك وحده، ولا تصل إلى أحد.</L>}
          </>}
        </View>
      </LeafPage>
      {mend?.fix && (
        <Modal visible transparent onRequestClose={() => setMend(null)}><Sheet testID="ring-mend" title={mend.fix.title!} onClose={() => setMend(null)}
          footer={<>
            <LeafButton testID="ring-settings" label="افتح الإعدادات" onPress={() => { const what = mend.key as RingFix; setMend(null); void open(what); }} />
            <LeafButton kind="text" label="ليس الآن" onPress={() => setMend(null)} />
          </>}>
          <L>{mend.fix.text}</L>
        </Sheet><ToastLayer /></Modal>
      )}
    </>
  );
}

/** He has until the end of it to lock the phone. */
function Countdown({ onStop }: { onStop: () => void }) {
  const [end] = useState(() => performance.now() + WAIT);
  const [left, setLeft] = useState(WAIT / 1000);
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(1, Math.ceil((end - performance.now()) / 1000))), 200);
    return () => clearInterval(timer);
  }, [end]);
  return (
    <>
      <Landing accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ alignItems: "center", paddingVertical: 6 }}>
        <L size={20} weight={700} style={{ textAlign: "center" }}>أقفل الهاتف الآن</L>
        <L importantForAccessibility="no" testID="ring-count" style={{ textAlign: "center" }}>يرن بعد {countAr(left, SECONDS)}</L>
      </Landing>
      <LeafButton testID="ring-stop" kind="second" label="إلغاء التجربة" onPress={onStop} />
    </>
  );
}
