import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useAudioPlayer } from "expo-audio";
import { useVideoPlayer, VideoView } from "expo-video";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { bloomTime, percentage } from "../../../../packages/naturecare-ui/intro/policy";
import { useReducedMotionSetting } from "../design/motion";

type Props = {
  fraction: number;
  verified: boolean;
  sound: boolean;
  close: () => void;
  apk?: {
    version: string;
    size: number;
    install: () => void;
    settings: () => void;
    error: string;
  };
};
export function introLoader(
  fraction: number,
  verified: boolean,
  sound: boolean,
  close: () => void,
) {
  return <Bloom {...{ fraction, verified, sound, close }} />;
}
export function Bloom({ fraction, verified, sound, close, apk }: Props) {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width, (height * 9) / 16);
  const reduced = useReducedMotionSetting();
  const [display, setDisplay] = useState(0);
  const [failed, fail] = useState(false);
  const [showExit, setShowExit] = useState(!!apk);
  const [fade] = useState(() => new Animated.Value(1));
  const goal = useRef(0);
  const video = useVideoPlayer(
    require("../../assets/app-intro/bloom.mp4"),
    (p) => {
      p.muted = true;
      p.audioMixingMode = "mixWithOthers";
    },
  );
  const music = useAudioPlayer(require("../../assets/app-intro/prelude.m4a"));
  const ding = useAudioPlayer(require("../../assets/app-intro/done.m4a"));
  const isApk = !!apk;
  useEffect(() => {
    const t = setTimeout(() => setShowExit(true), 4500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    goal.current = Math.max(0, Math.min(0.99, fraction));
  }, [fraction]);
  useEffect(() => {
    if (reduced || !sound || isApk) return;
    cue(music, 0.7);
    const cutoff = setTimeout(() => music.pause(), 5850);
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") music.pause();
    });
    return () => {
      clearTimeout(cutoff);
      sub.remove();
    };
  }, [music, reduced, sound, isApk]);
  useEffect(() => {
    if (!verified) return;
    music.pause();
    if (sound && !reduced) {
      cue(ding, 0.65);
    }
    if (!isApk)
      Animated.timing(fade, {
        toValue: 0,
        duration: 200,
        delay: 170,
        useNativeDriver: true,
      }).start();
  }, [music, ding, fade, isApk, verified, sound, reduced]);
  useEffect(() => {
    if (reduced || failed) return;
    return syncFrames(
      video,
      () => goal.current,
      verified,
      isApk,
      setDisplay,
      () => fail(true),
    );
  }, [video, verified, isApk, reduced, failed]);
  const pct = percentage(reduced || failed ? fraction : display, verified);
  const label = apk
    ? verified
      ? "التحديث جاهز للتثبيت"
      : fraction >= 1
        ? "جارٍ التحقّق من التحديث"
        : "جارٍ تنزيل تحديث التطبيق"
    : "يرجى الانتظار،";
  const mb = (n: number) => (n / 1048576).toFixed(1);
  const sub = apk
    ? "الإصدار " +
      apk.version +
      "  ·  " +
      mb(apk.size * (verified ? 1 : Math.min(1, fraction))) +
      " من " +
      mb(apk.size) +
      " م.ب"
    : "جارٍ تحميل آخر التحديثات";
  return (
    <View style={s.root}>
      <View style={{ width: w, height: (w * 16) / 9 }}>
        <Image
          source={require("../../assets/app-intro/still.webp")}
          style={[StyleSheet.absoluteFill, { width: w, height: (w * 16) / 9 }]}
        />
        {!reduced && !failed && (
          <VideoView
            style={StyleSheet.absoluteFill}
            player={video}
            surfaceType="textureView"
            nativeControls={false}
            contentFit="contain"
          />
        )}
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity: fade }]}
          accessibilityRole="progressbar"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: 100, now: pct }}
        >
          <View
            style={[
              s.center,
              {
                top: w * (8 / 9 - 0.108 - 0.06),
                height: w * 0.12,
                direction: "ltr",
                flexDirection: "row",
              },
            ]}
          >
            <Text
              allowFontScaling={false}
              style={[s.gold, { fontSize: w * 0.063 }]}
            >
              {pct}
              <Text style={{ fontSize: w * 0.036 }}>%</Text>
            </Text>
          </View>
          <View
            style={[s.center, { top: w * (8 / 9 + 0.31), height: w * 0.08 }]}
          >
            <Text
              maxFontSizeMultiplier={1.18}
              style={[s.label, { fontSize: w * 0.0425 }]}
            >
              {label}
            </Text>
          </View>
          <View
            style={[s.center, { top: w * (8 / 9 + 0.386), height: w * 0.08 }]}
          >
            <Text
              maxFontSizeMultiplier={1.18}
              style={[s.sub, { fontSize: w * 0.036 }]}
            >
              {sub}
            </Text>
          </View>
        </Animated.View>
      </View>
      <View style={[s.controls, { bottom: Math.max(28, height * 0.047) }]}>
        {!!apk?.error && (
          <Text accessibilityLiveRegion="polite" style={s.label}>
            {apk.error}
          </Text>
        )}
        {apk && verified && (
          <Pressable
            accessibilityRole="button"
            onPress={apk.install}
            style={({ pressed }) => [s.install, pressed && s.pressed]}
          >
            <Text style={[s.label, { color: "#103427" }]}>تثبيت التحديث</Text>
          </Pressable>
        )}
        {showExit && (apk || !verified) && (
          <View style={{ flexDirection: "row" }}>
            {apk && (
              <Pressable
                style={({ pressed }) => pressed && s.pressed}
                accessibilityRole="button"
                onPress={apk.settings}
              >
                <Text style={s.action}>خيارات التحديث</Text>
              </Pressable>
            )}
            <Pressable
              style={({ pressed }) => pressed && s.pressed}
              accessibilityRole="button"
              onPress={close}
            >
              <Text style={s.action}>
                {apk
                  ? verified
                    ? "لاحقًا"
                    : "متابعة في الخلفية"
                  : "متابعة إلى التطبيق"}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

export function MiniBloom({
  fraction,
  open,
}: {
  fraction: number;
  open: () => void;
}) {
  const safe = useSafeAreaInsets();
  const reduced = useReducedMotionSetting();
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) return;
    const animate = (toValue: number) =>
      Animated.timing(scale, {
        toValue,
        duration: 1150,
        useNativeDriver: true,
      });
    const cycle = Animated.loop(Animated.sequence([animate(1.09), animate(1)]));
    cycle.start();
    return () => cycle.stop();
  }, [scale, reduced]);
  return (
    <Pressable
      style={({ pressed }) => [
        s.chip,
        { top: safe.top + 60, left: safe.left + 10 },
        pressed && s.pressed,
      ]}
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={"تنزيل التحديث " + percentage(fraction) + "%"}
    >
      <Animated.Image
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          transform: [{ scale }],
        }}
        source={require("../../assets/app-intro/mini.webp")}
      />
      <Text style={s.gold}>{percentage(fraction)}%</Text>
    </Pressable>
  );
}
const s = StyleSheet.create({
  pressed: { opacity: 0.6 },
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#02150f",
  },
  center: {
    position: "absolute",
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  gold: {
    fontFamily: "Wordmark",
    color: "#ffe5a7",
    textAlign: "center",
    includeFontPadding: false,
  },
  label: { fontFamily: "ArabicBold", color: "#ffdf9f", textAlign: "center" },
  sub: { fontFamily: "Arabic", color: "#eee8d8", textAlign: "center" },
  controls: {
    position: "absolute",
    width: "95%",
    alignItems: "center",
    gap: 6,
  },
  action: {
    fontFamily: "ArabicBold",
    color: "#fff5da",
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  install: {
    paddingVertical: 12,
    paddingHorizontal: 36,
    borderRadius: 25,
    backgroundColor: "#ffe1a0",
  },
  chip: {
    position: "absolute",
    zIndex: 12,
    alignItems: "center",
    backgroundColor: "#08271f",
    borderRadius: 28,
    padding: 6,
    minWidth: 48,
  },
});

// Expo exposes imperative native player objects. Keep all writes outside render.
function cue(player: ReturnType<typeof useAudioPlayer>, volume: number) {
  player.volume = volume;
  player.play();
}
function syncFrames(
  video: ReturnType<typeof useVideoPlayer>,
  goal: () => number,
  verified: boolean,
  isApk: boolean,
  setDisplay: (n: number) => void,
  fail: (failed: boolean) => void,
) {
  let last = 0;
  let done = false;
  function tick() {
    if (video.status === "error") {
      fail(true);
      return;
    }
    const target = goal();
    last = target - last < 0.001 ? target : last + (target - last) * 0.38;
    setDisplay(last);
    if (video.status !== "readyToPlay") return;
    if (verified) {
      if (!done) {
        done = true;
        video.currentTime = 5.95;
        if (isApk) video.pause();
        else {
          video.playbackRate = 1;
          video.play();
        }
      }
      return;
    }
    const seconds = bloomTime(last);
    const gap = seconds - video.currentTime;
    if (Math.abs(gap) > 0.23) {
      video.currentTime = seconds;
    }
    if (gap > 0.035) {
      video.playbackRate = Math.max(0.35, Math.min(2, gap * 10));
      video.play();
    } else if (video.playing) video.pause();
  }
  tick();
  const id = setInterval(tick, 40);
  return () => clearInterval(id);
}
