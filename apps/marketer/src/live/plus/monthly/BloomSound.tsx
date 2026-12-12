import React, { useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, View } from "react-native";
import { Check, Minus, Play, Plus, SlidersHorizontal, Volume2, VolumeX } from "lucide-react-native";
import { ActionPressable } from "../../../design/ActionPressable";
import { useFeedback, useNotify } from "../../../design/Feedback";
import { Button, Txt } from "../../../design/kit";
import { useReducedMotionSetting } from "../../../design/motion";
import { themedStyles, usePalette } from "../../../design/Theme";
import { font, radius, space, touch } from "../../../design/tokens";
import { useStableCallback } from "../../stable";
import { IconButton, Sheet } from "../../storefront/controls";
import { vault } from "../../vault";
import { createBloomPlayer } from "./bloomPlayer";
import {
  audible, awardCue, bloomClip, bloomSettings, celebration, createBloomGate, readBloomChoice, stepCue,
  type BloomChoice, type BloomCue, type BloomPreferences, type BloomTouch,
} from "./bloomSoundModel";

const foreground = () => Platform.OS === "web" ? typeof document !== "undefined" && !document.hidden : AppState.currentState === "active";

// Serialize quick changes (including a mute immediately before navigating away).
let saving = Promise.resolve();
export function useBloomSound(owner: string, app: BloomPreferences, covered: boolean) {
  const key = "monthly.sound." + owner;
  const [player] = useState(createBloomPlayer);
  const [gate] = useState(createBloomGate);
  const [saved, setSaved] = useState<{ key: string; settings: BloomChoice }>();
  const notify = useNotify();
  const tick = useFeedback();
  const settings = saved?.key === key ? saved.settings : undefined;
  const prefs = bloomSettings(app, settings ?? { muted: true, haptics: false });

  useEffect(() => {
    let live = true;
    void saving.then(() => vault.get<BloomChoice>(key)).catch(() => null).then((value) => {
      if (live) setSaved({ key, settings: readBloomChoice(value) });
    });
    return () => { live = false; };
  }, [key]);

  useEffect(() => {
    if (covered) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") player.dispose();
    });
    return () => { subscription.remove(); player.dispose(); };
  }, [player, key, covered, app.sound, app.soundStyle]);

  useEffect(() => {
    if (!covered && prefs.level === "full" && foreground()) player.warm();
  }, [covered, player, prefs.level, key, app.soundStyle]);

  const cue = useStableCallback((name: BloomCue, speed: number = 0.5) => {
    if (!settings || covered || !foreground() || !gate.pass(name, performance.now())) return;
    const moment = celebration(name);
    if (prefs.haptics) {
      if (moment || name === "soft") notify(moment);
      else if (name === "active" || name === "edge" || name === "notch") tick();
    }
    if (!audible(prefs.level, name)) return;
    if (moment || name === "wait") player.stop();
    const grain = name.startsWith("paper");
    const strength = Number.isFinite(speed) ? Math.min(1, Math.max(0, speed)) : 0.5;
    const volume = prefs.volume / 100 * (grain ? 0.6 + strength * 0.4 : 1);
    player.play(bloomClip(grain ? gate.nextPaper() : name, prefs.style), volume, grain ? 0.81 + strength * 0.32 : 1);
  });

  // User-initiated previews may unmute the activity. They never bypass the app's
  // global mute, nor do they send a simulated success haptic or change a task.
  const change = useStableCallback((patch: BloomChoice, sample?: BloomCue) => {
    if (!settings || covered) return;
    const next = { ...settings, ...patch };
    const effective = bloomSettings(app, next);
    setSaved({ key, settings: next });
    saving = saving.then(() => vault.set(key, next)).catch(() => {});
    if (effective.level === "off") player.dispose();
    else if (sample && foreground()) {
      player.stop();
      player.play(bloomClip(sample, effective.style), effective.volume / 100);
    }
    if (patch.haptics && effective.haptics && foreground()) tick();
  });
  const toggle = useStableCallback(() => {
    if (app.sound !== "off") change({ muted: prefs.level !== "off" }, "on");
  });
  const play = useStableCallback((name: BloomTouch) => cue(name));
  const step = useStableCallback((done: number, total: number) => cue(stepCue(done, total)));
  const award = useStableCallback((kind?: string) => cue(awardCue(kind)));
  const scratch = useStableCallback((speed?: number) => cue("paper0", speed));
  const stopScratch = useStableCallback(() => player.stop(true));
  return { ...prefs, app, ready: !!settings, play, step, award, scratch, stopScratch, change, toggle };
}

export type BloomSound = ReturnType<typeof useBloomSound>;

export function BloomMute({ sound }: { sound: BloomSound }) {
  const silent = sound.level === "off";
  const locked = sound.app.sound === "off";
  return <IconButton icon={silent ? VolumeX : Volume2} label={locked ? "الصوت مكتوم في التطبيق" : silent ? "تشغيل صوت النشاط" : "كتم صوت النشاط"}
    onPress={sound.toggle} disabled={locked || !sound.ready} />;
}

export function BloomSoundControls({ sound }: { sound: BloomSound }) {
  const s = useStyles();
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const close = useRef<(() => void) | null>(null);
  const status = sound.level === "off" ? "صامت" : levels[sound.level] + " · " +
    (sound.style === "dhahab" ? "ذهب" : "زمرّد") + " · " + sound.volume + "٪";
  return <View style={s.row}>
    <ActionPressable testID="monthly-bloom-settings" accessibilityRole="button" accessibilityLabel="الصوت والحركة"
      accessibilityValue={{ text: status }} onPress={() => setOpen(true)} disabled={!sound.ready}
      style={({ pressed }) => [s.open, pressed && s.dim]}>
      <SlidersHorizontal size={20} color={c.brand} />
      <View style={s.label}>
        <Txt tone="brand" style={s.bold}>الصوت والحركة</Txt>
        <Txt kind="small" tone="soft">{status}</Txt>
      </View>
    </ActionPressable>
    <BloomMute sound={sound} />
    {open && <Sheet title="الصوت والحركة" closeRef={close} onClose={() => setOpen(false)}
      footer={<Button title="متابعة" sound={null} onPress={() => close.current?.()} />}>
      <BloomSettings sound={sound} />
    </Sheet>}
  </View>;
}

const levels = { full: "كل التفاعل", moments: "الإنجاز فقط", off: "صامت" };
const styles = { zumurrud: "زمرّد · هادئ", dhahab: "ذهب · حماسي" };
const previews = [["step2", "إنجاز مهمة"], ["award0", "استلام جائزة"], ["paper0", "ملمس الغطاء"], ["active", "فتح المهمة"]] as const;

function Choice({ title, checked, select, disabled = false }: {
  title: string; checked?: boolean; select: () => void; disabled?: boolean;
}) {
  const s = useStyles();
  const c = usePalette();
  const sample = checked === undefined;
  const toggle = Platform.OS === "web" && !sample ? { "aria-pressed": checked } : {};
  return <Pressable {...toggle} accessibilityRole="button" accessibilityState={{ selected: checked, disabled }}
    accessibilityLabel={sample ? "سماع عيّنة " + title : title} disabled={disabled} onPress={select}
    style={({ pressed }) => [s.option, sample && s.sample, checked && s.selected, (pressed || disabled) && s.dim]}>
    {sample && <Play color={c.brand} size={15} />}
    <Txt kind="small" tone="brand" style={s.optionText}>{title}</Txt>
    {checked && <Check size={16} color={c.brand} />}
  </Pressable>;
}

function Setting({ title, checked, select, disabled = false }: {
  title: string; checked: boolean; select: () => void; disabled?: boolean;
}) {
  const s = useStyles();
  const c = usePalette();
  const onKeyDown: React.ComponentProps<typeof Pressable>["onKeyDown"] = (event) => {
    if (event.nativeEvent.key !== " ") return;
    event.preventDefault();
    if (!disabled && !event.nativeEvent.repeat) select();
  };
  return <Pressable {...(Platform.OS === "web" ? { onKeyDown } : {})} accessibilityRole="checkbox" aria-checked={checked}
    accessibilityLabel={title} accessibilityState={{ checked, disabled }}
    disabled={disabled} onPress={select} style={({ pressed }) => [s.setting, pressed && s.dim]}>
    <View style={[s.check, checked && s.selected]}>{checked && <Check size={17} color={c.brand} />}</View>
    <Txt style={s.label}>{title}</Txt>
  </Pressable>;
}

function BloomSettings({ sound }: { sound: BloomSound }) {
  const s = useStyles();
  const reduced = useReducedMotionSetting();
  const { app, level, volume, change } = sound;
  const locked = app.sound === "off";
  const width = useRef(0);
  const setVolume = (next: number) => change({ volume: Math.max(10, Math.min(100, next)) }, "on");
  return <View style={s.panel}>
    <Txt style={s.bold}>متى تسمعين الصوت؟</Txt>
    {app.sound !== "full" && <Txt kind="small" tone="soft">{locked
      ? "الصوت مكتوم في التطبيق. لتشغيله، غيّري إعداد الصوت في «تفضيلات العرض»."
      : "صوت التطبيق مضبوط على لحظات الإنجاز فقط."}</Txt>}
    <View style={s.wrap}>
      {(Object.keys(levels) as (keyof typeof levels)[]).map((id) => <Choice key={id} title={levels[id]} checked={level === id}
        disabled={locked || id === "full" && app.sound === "moments"}
        select={() => change(id === "off" ? { muted: true } : { level: id, muted: false }, "on")} />)}
    </View>
    <Txt style={s.bold}>طابع الصوت</Txt>
    <View style={s.wrap}>
      {(Object.keys(styles) as (keyof typeof styles)[]).map((id) => <Choice key={id} title={styles[id]} checked={sound.style === id}
        select={() => change({ style: id }, "step2")} />)}
    </View>
    <View style={s.row}>
      <Txt style={s.label}>مستوى الصوت</Txt>
      <Txt numeric accessibilityLiveRegion="polite" style={s.bold}>{volume}٪</Txt>
    </View>
    <View style={s.trackRow}>
      <IconButton icon={Minus} label="خفض الصوت" disabled={volume <= 10} onPress={() => setVolume(volume - 10)} />
      <Pressable accessible={false} focusable={false} style={({ pressed }) => [s.trackTarget, pressed && s.dim]}
        onLayout={({ nativeEvent }) => { width.current = nativeEvent.layout.width; }}
        onPress={({ nativeEvent }) => { if (width.current > 0) setVolume(Math.round(nativeEvent.locationX / width.current * 10) * 10); }}>
        <View pointerEvents="none" style={s.track}>
          <View style={[s.fill, { width: `${volume}%` }]}><View style={s.knob} /></View>
        </View>
      </Pressable>
      <IconButton icon={Plus} label="رفع الصوت" disabled={volume >= 100} onPress={() => setVolume(volume + 10)} />
    </View>
    {!locked && <>
      <Txt kind="small" tone="soft">{level === "off" ? "سماع عيّنة يشغّل صوت النشاط." : "اضغطي لسماع عيّنة."}</Txt>
      <View style={s.wrap}>
        {previews.map(([name, title]) => <Choice key={name} title={title} select={() => change({ muted: false }, name)} />)}
      </View>
    </>}
    <Setting title={reduced ? "تقليل الحركة مفعّل في الجهاز" : "تقليل الحركة"} checked={reduced || sound.reduceMotion}
      disabled={reduced} select={() => change({ reduceMotion: !sound.reduceMotion })} />
    {Platform.OS !== "web" && <Setting title={app.haptics ? "اهتزاز خفيف عند التفاعل" : "الاهتزاز متوقّف في التطبيق"}
      checked={sound.haptics} disabled={!app.haptics} select={() => change({ haptics: !sound.haptics })} />}
  </View>;
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  open: { flex: 1, minHeight: touch, flexDirection: "row-reverse", alignItems: "center", gap: space.md, paddingHorizontal: space.sm },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: space.sm },
  wrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  panel: { gap: space.sm },
  label: { flex: 1 },
  bold: { fontFamily: font.bold },
  option: { flexGrow: 1, flexBasis: "28%", minWidth: 76, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center",
    minHeight: touch, gap: space.xs, paddingHorizontal: space.xs, paddingVertical: space.xs, borderWidth: 1, borderColor: c.lineStrong,
    backgroundColor: c.surface, borderRadius: corners.md },
  sample: { flexBasis: "44%" },
  selected: { backgroundColor: c.brandSoft, borderColor: c.brand },
  optionText: { fontFamily: font.bold, flexShrink: 1, textAlign: "center" },
  setting: { minHeight: touch, flexDirection: "row-reverse", alignItems: "center", gap: space.md, borderTopWidth: 1, borderColor: c.line },
  check: { width: 23, height: 23, borderRadius: space.xs, borderWidth: 1, borderColor: c.fieldLine, alignItems: "center", justifyContent: "center" },
  trackRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  trackTarget: { flex: 1, minHeight: touch, justifyContent: "center" },
  track: { height: 7, borderRadius: radius.pill, backgroundColor: c.lineStrong },
  fill: { height: 7, borderRadius: radius.pill, backgroundColor: c.brand, justifyContent: "center" },
  knob: { position: "absolute", right: -8, width: 17, height: 17, borderRadius: radius.pill, backgroundColor: c.brand },
  dim: { opacity: 0.55 },
}));
