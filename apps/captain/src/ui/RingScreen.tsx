// «رنين الطلب السريع»: whether this phone will ring for a fast order, what is wrong when it will not, and the tone he hears. He tries it here
// with the phone locked, before the first real order.
import React, { useEffect, useState } from "react";
import { Animated, Modal, Pressable, ScrollView, View } from "react-native";
import { duration, Landing, PrefAction, PrefGroup, PrefRow, StateGlyph, ToastLayer, useToast } from "@naturecare/ui";
import { pressTo } from "@naturecare/ui/src/motion";
import { RingLeaf } from "@naturecare/ui/src/RingLeaf";
import { useAnimatedValue } from "./animation";
import { Band } from "./FieldKit";
import { BackBar, Button, Empty, FlexSwitch, Icon, Sheet, Text, useMotion, useTheme } from "./primitives";
import { countAr } from "../domain/arabic";
import { when } from "../domain/operations34";
import { entry, ringRows, type RingFix, type RingRow } from "../domain/ring";
import { ring, useRing, useRingReady, type RingChoices } from "../services/ring";

const TONES: { id: RingChoices["tone"]; label: string }[] = [{ id: "bloom", label: "تفتّح" }, { id: "bell", label: "جرس" }, { id: "beat", label: "نبض قوي" }];
const WAIT = 6000;
const SECONDS = { one: "ثانية واحدة", two: "ثانيتين", few: "ثوانٍ", many: "ثانية" };

/** Leads to the page from wherever he turns the fast orders on, and says whether the phone rings. */
export function RingEntry({ onPress, badOnly = false, testID = "ring-entry" }: { onPress: () => void; /** Only when the phone will not ring. */ badOnly?: boolean; testID?: string }) {
  const { colors } = useTheme();
  const { ready } = useRingReady();
  if (!ready) return null;
  const e = entry(ready);
  if (badOnly && e.state !== "stop") return null;
  const color = e.state === "stop" ? colors.red : e.state === "warn" ? colors.warning : colors.primary;
  return (
    <Landing style={{ borderWidth: 1, borderColor: e.state === "stop" ? colors.red : colors.border, borderRadius: 16, overflow: "hidden", backgroundColor: colors.card }}>
      <PrefAction testID={testID} icon={<Icon name={e.state === "stop" ? "unavailable" : "bell"} size={18} color={color} />} title={e.title} detail={e.detail} onPress={onPress} />
    </Landing>
  );
}

const stateIcon = { ok: "check", warn: "info", stop: "unavailable", look: "eye" } as const;

export function RingScreen({ backLabel, onBack, enable }: {
  backLabel: string; onBack: () => void;
  /** Asks for the permission and ties the phone to his account; fails when he refused before. */
  enable: () => Promise<void>;
}) {
  const { colors, s } = useTheme();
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
    <ScrollView contentContainerStyle={s.content} testID="ring-screen">
      <BackBar label={backLabel} onPress={onBack} title="رنين الطلب السريع" />
      <Empty title="الرنين يعمل على هاتف أندرويد" detail="افتح تطبيق الكابتن على هاتفك ليرن عند وصول طلب سريع." icon="bell" />
    </ScrollView>
  );
  const deaf = !!ready && ready.notices !== "on";
  return (
    <>
      <ScrollView contentContainerStyle={s.content} testID="ring-screen">
        <BackBar label={backLabel} onPress={onBack} title="رنين الطلب السريع" />
        <Band style={{ paddingVertical: 16, paddingHorizontal: 18 }}>
          <View style={[s.row, { gap: 16 }]}>
            <RingLeaf beat={beat} />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text accessibilityRole="header" style={{ color: "#fff", fontWeight: "700", fontSize: 19, lineHeight: 29 }}>{deaf ? "هاتفك لن يرن الآن" : "يرن دقيقة كاملة حتى تجيب"}</Text>
              <Text style={{ color: "rgba(255,255,255,0.94)", fontSize: 14.5, lineHeight: 23 }}>{deaf ? "أصلح ما في الأسفل أولاً، ثم جرّبه."
                : "ولو كان الهاتف مقفلاً والتطبيق مغلقاً. لا يوقفه إلا قبولك أو اعتذارك."}</Text>
            </View>
          </View>
        </Band>

        {ready && (
          <PrefGroup order={0} title="هل هاتفك جاهز؟" testID="ring-ready">
            {ringRows(ready).map((row) => {
              const color = row.state === "ok" ? colors.green : row.state === "stop" ? colors.red : row.state === "warn" ? colors.warning : colors.primary;
              return (
                <PrefRow key={row.key} testID={"ring-row-" + row.key} icon={<Icon name={stateIcon[row.state]} size={18} color={color} />} title={row.title} detail={row.detail}>
                  {row.fix && <Button testID={"ring-fix-" + row.key} style={{ minWidth: 76, flexShrink: 0 }} compact outline={row.state === "look"} disabled={busy} label={row.fix.label} about={row.title} onPress={() => void fix(row)} />}
                </PrefRow>
              );
            })}
          </PrefGroup>
        )}

        {now && "soon" in now ? <Countdown onStop={() => ring.stopTrial()} /> : (
          <View style={{ gap: 7 }}>
            <Button testID="ring-try" icon="bell" label="جرّب الرنين والهاتف مقفل" disabled={!ready || deaf || waiting} onPress={() => void tryOut()} />
            {choices?.tried ? (
              <Landing key={choices.tried} testID="ring-tried" accessibilityLiveRegion="polite" style={[s.row, { gap: 7, justifyContent: "center" }]}>
                <StateGlyph meaning="done" size={20} />
                <Text style={{ color: colors.green, fontWeight: "700", fontSize: 14, flexShrink: 1 }}>وصل الرنين في آخر تجربة: {when(choices.tried)}</Text>
              </Landing>
            ) : <Text style={[s.muted, { textAlign: "center" }]}>تجربة على هاتفك وحده، ولا تصل إلى أحد.</Text>}
          </View>
        )}

        {choices && (
          <PrefGroup order={1} title="النغمة" caption="المس النغمة لتسمعها.">
            <View style={{ padding: 12 }}>
              <View accessibilityRole="radiogroup" accessibilityLabel="النغمة" style={[s.row, { gap: 8 }]}>
                {TONES.map((t) => <ToneButton key={t.id} label={t.label} testID={"ring-tone-" + t.id} chosen={choices.tone === t.id}
                  onPress={() => { change({ tone: t.id }); ring.hear(t.id); setBeat((n) => n + 1); }} />)}
              </View>
            </View>
            <PrefRow title="يرن والهاتف صامت" detail={choices.loud ? "للطلب السريع وحده" : "يهتز فقط والهاتف صامت"}>
              <FlexSwitch testID="ring-loud" label="يرن والهاتف صامت" value={choices.loud} onChange={(loud) => change({ loud })} />
            </PrefRow>
            <PrefRow title="يهتز مع الرنين">
              <FlexSwitch testID="ring-shake" label="يهتز مع الرنين" value={choices.shake} onChange={(shake) => change({ shake })} />
            </PrefRow>
          </PrefGroup>
        )}
      </ScrollView>
      {mend?.fix && (
        <Modal visible transparent onRequestClose={() => setMend(null)}><Sheet edge testID="ring-mend" title={mend.fix.title!} onClose={() => setMend(null)}>
          <Text style={{ fontSize: 15.5, lineHeight: 25 }}>{mend.fix.text}</Text>
          <Button testID="ring-settings" label="افتح الإعدادات" onPress={() => { const what = mend.key as RingFix; setMend(null); void open(what); }} />
          <Button outline label="رجوع" onPress={() => setMend(null)} />
        </Sheet><ToastLayer /></Modal>
      )}
    </>
  );
}

/** He has until the end of it to lock the phone. */
function Countdown({ onStop }: { onStop: () => void }) {
  const { colors, s } = useTheme();
  const [end] = useState(() => performance.now() + WAIT);
  const [left, setLeft] = useState(WAIT / 1000);
  useEffect(() => {
    const timer = setInterval(() => setLeft(Math.max(1, Math.ceil((end - performance.now()) / 1000))), 200);
    return () => clearInterval(timer);
  }, [end]);
  return (
    <Landing accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[s.card, { gap: 10, alignItems: "center" }]}>
      <Text style={{ fontWeight: "700", fontSize: 18, color: colors.primary, textAlign: "center" }}>أقفل الهاتف الآن</Text>
      <Text importantForAccessibility="no" testID="ring-count" style={{ fontSize: 15, textAlign: "center", fontVariant: ["tabular-nums"] }}>يرن بعد {countAr(left, SECONDS)}</Text>
      <Button testID="ring-stop" style={{ minWidth: 150 }} outline compact label="إلغاء التجربة" onPress={onStop} />
    </Landing>
  );
}

function ToneButton({ label, chosen, onPress, testID }: { label: string; chosen: boolean; onPress: () => void; testID: string }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const dip = useAnimatedValue(1);
  return (
    <Animated.View style={{ flex: 1, transform: [{ scale: dip }] }}>
      <Pressable testID={testID} accessibilityRole="radio" accessibilityLabel={label} aria-checked={chosen} accessibilityState={{ checked: chosen }} onPress={onPress}
        onPressIn={() => pressTo(dip, 0.96, duration.press, !motion)} onPressOut={() => pressTo(dip, 1, duration.feedback, !motion)}
        style={{ minHeight: 48, borderRadius: 14, borderCurve: "continuous", alignItems: "center", justifyContent: "center", paddingHorizontal: 6, borderWidth: 1.5,
          borderColor: chosen ? colors.action : colors.border, backgroundColor: chosen ? colors.action : colors.card }}>
        <Text style={{ fontWeight: "700", fontSize: 14.5, textAlign: "center", color: chosen ? "#fff" : colors.primary }}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}
