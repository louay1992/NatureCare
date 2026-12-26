import NetInfo from "@react-native-community/netinfo";
import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  AppState,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  addNotificationResponseReceivedListener,
  getLastNotificationResponse,
} from "expo-notifications";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  historyFor,
  manifest,
  metric,
  local,
  markSeen,
  prepare,
  type IntroClient,
} from "./cache";
import { shouldShow, type App, type Film } from "./policy";

type Props = {
  client: IntroClient;
  app: App;
  waiting?: boolean;
  blocked: boolean;
  loader?: (
    progress: number,
    verified: boolean,
    sound: boolean,
    close: () => void,
  ) => React.ReactNode;
};
type Clip = { item: Film; uri: string };
export function LaunchIntro(props: Props) {
  const { client, app, waiting, blocked, loader } = props;
  const [expired, setExpired] = useState(false);
  const [download, setDownload] = useState<Film | null>(null);
  const [progress, setProgress] = useState(0);
  const [clip, setClip] = useState<Clip | null>(null);
  const [play, setPlay] = useState(false);
  const [deadline] = useState(() => Date.now() + 3200);
  const close = React.useCallback(() => setExpired(true), []);
  const stop = blocked || expired;
  const needsRetry = useRef(false);
  // A retry is silent, including when the customer has already left the loader.
  useEffect(() => {
    let offline = false,
      alive = true;
    async function recover() {
      const { item, offline: stale } = await manifest(client, app);
      if (
        !alive ||
        stale ||
        !item ||
        item.trial ||
        !shouldShow(item, await historyFor(app))
      )
        return;
      if (!(await local(app, item)) && alive)
        await prepare(client, app, item, () => {});
    }
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected === false || state.isInternetReachable === false) {
        offline = true;
        return;
      }
      if (!offline || !state.isConnected) return;
      offline = false;
      if (!needsRetry.current || AppState.currentState !== "active") return;
      needsRetry.current = false;
      void recover().catch(() => {
        needsRetry.current = true;
      });
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [app, client]);
  useEffect(() => {
    if (blocked) setExpired(true);
  }, [blocked]);
  useEffect(() => {
    if (stop) return;
    let active = true;
    const events = [
      AppState.addEventListener("change", (s) => {
        if (s !== "active") close();
      }),
      Linking.addEventListener("url", close),
      addNotificationResponseReceivedListener(close),
      AccessibilityInfo.addEventListener("reduceMotionChanged", close),
      AccessibilityInfo.addEventListener("screenReaderChanged", close),
    ];
    const watchdog = setTimeout(close, 30000);
    async function begin() {
      const [motion, reader, url] = await Promise.all([
        AccessibilityInfo.isReduceMotionEnabled(),
        AccessibilityInfo.isScreenReaderEnabled(),
        Linking.getInitialURL(),
      ]);
      if (
        !active ||
        motion ||
        reader ||
        url ||
        getLastNotificationResponse() ||
        AppState.currentState !== "active"
      )
        return;
      const [{ item, offline }, seen] = await Promise.all([
        manifest(client, app),
        historyFor(app),
      ]);
      if (offline) needsRetry.current = true;
      if (!active || !item || !shouldShow(item, seen)) return;
      let uri = await local(app, item);
      if (!active) return;
      if (!uri) {
        if (offline) return;
        if (loader && Date.now() <= deadline) setDownload(item);
        else if (loader) return;
        uri = await prepare(client, app, item, (p) => {
          if (active) setProgress(p);
        });
      } else if (Date.now() > deadline) return;
      if (
        active &&
        item.until > Date.now() &&
        (loader || Date.now() <= deadline)
      ) {
        clearTimeout(watchdog);
        setClip({ item, uri });
      } else close();
    }
    if (!waiting)
      void begin().catch(() => {
        needsRetry.current = true;
        close();
      });
    return () => {
      active = false;
      events.forEach((e) => e.remove());
      clearTimeout(watchdog);
    };
  }, [stop, waiting, app, client, loader, deadline, close]);
  useEffect(() => {
    if (!clip || stop) return;
    const id = setTimeout(
      () => {
        if (clip.item.until > Date.now()) setPlay(true);
        else close();
      },
      download ? 860 : 0,
    );
    return () => clearTimeout(id);
  }, [clip, download, stop, close]);
  if (stop || (!download && !play)) return null;
  const skip = () => {
    if (play && clip && !clip.item.skippable) return;
    if (play && clip) void metric(client, app, clip.item, "skipped");
    close();
  };
  return (
    <Modal
      visible
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={skip}
    >
      <View style={s.black}>
        {play && clip ? (
          <FilmPlayer {...{ client, app, clip, skip, close }} />
        ) : (
          download && loader?.(progress, !!clip, download.sound, close)
        )}
      </View>
    </Modal>
  );
}
function FilmPlayer({
  client,
  app,
  clip: { item, uri },
  skip,
  close,
}: {
  client: IntroClient;
  app: App;
  clip: Clip;
  skip: () => void;
  close: () => void;
}) {
  const [muted, setMuted] = useState(!item.sound);
  const player = useVideoPlayer({ uri }, (p) => {
    p.muted = !item.sound;
    p.audioMixingMode = "mixWithOthers";
  });
  const shown = useRef(false);
  useEffect(() => {
    let finished = false;
    function end(failed: boolean) {
      if (finished) return;
      finished = true;
      void metric(client, app, item, failed ? "play_failed" : "completed");
      close();
    }
    const done = player.addListener("playToEnd", () => end(false));
    const status = player.addListener("statusChange", (e) => {
      if (e.status === "error") end(true);
    });
    const timeout = setTimeout(() => end(true), item.duration + 2700);
    if (player.status === "error") end(true);
    else player.play();
    return () => {
      clearTimeout(timeout);
      done.remove();
      status.remove();
    };
  }, [player, client, app, item, close]);
  return (
    <>
      <VideoView
        style={StyleSheet.absoluteFill}
        player={player}
        contentFit="contain"
        nativeControls={false}
        surfaceType="textureView"
        onFirstFrameRender={() => {
          if (!shown.current) {
            shown.current = true;
            void markSeen(app, item).catch(() => {});
          }
        }}
      />
      <View style={s.row}>
        {item.skippable && (
          <Pressable
            style={({ pressed }) => pressed && { opacity: 0.6 }}
            accessibilityRole="button"
            onPress={skip}
          >
            <Text style={s.label}>تخطّي</Text>
          </Pressable>
        )}
        {item.sound && (
          <Pressable
            style={({ pressed }) => pressed && { opacity: 0.6 }}
            accessibilityRole="button"
            onPress={() => {
              player.muted = !muted;
              setMuted(!muted);
            }}
          >
            <Text style={s.label}>{muted ? "تشغيل الصوت" : "كتم الصوت"}</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}
const s = StyleSheet.create({
  black: { flex: 1, backgroundColor: "#000" },
  row: {
    position: "absolute",
    bottom: 52,
    left: 24,
    right: 24,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  label: {
    fontFamily: "ArabicBold",
    color: "#ffe5ac",
    backgroundColor: "#02150fba",
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
});
