// Telecom in the captain's app: its server, its sounds and his unlock, around the operation the kit carries out and the pages that show it.
import React, { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import * as Haptics from "expo-haptics";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { createSoundGate, type SoundId } from "@naturecare/ui";
import { useTelecom, type TelecomProps } from "@naturecare/ui/src/telecom/Flow";
import type { RPC } from "@naturecare/ui/src/telecom/Journal";
import { biometric } from "../services/biometric";
import { vault } from "../services/vault";
import { client } from "../services/api";
import { previewOperations } from "../services/previewOperations";
import type { Preferences } from "../domain/preferences";
import { TelecomPages } from "./telecom/Pages";

export { TelecomGate } from "./telecom/Pages";

const sounds: Partial<Record<SoundId, number>> = {
  tap: require("../../../marketer/assets/sounds/zumurrud/tap.m4a"),
  step_next: require("../../../marketer/assets/sounds/zumurrud/step_next-0.m4a"),
  step_back: require("../../../marketer/assets/sounds/zumurrud/step_back-0.m4a"),
  step_review: require("../../../marketer/assets/sounds/zumurrud/step_review.m4a"),
  refresh_pull: require("../../../marketer/assets/sounds/zumurrud/refresh_pull.m4a"),
  send: require("../../../marketer/assets/sounds/zumurrud/send.m4a"),
  delivered: require("../../../marketer/assets/sounds/zumurrud/delivered.m4a"),
  inv_rejected: require("../../../marketer/assets/sounds/zumurrud/inv_rejected.m4a"),
  st_returned: require("../../../marketer/assets/sounds/zumurrud/st_returned.m4a"),
};

const rpc: RPC = (name, args = {}, signal) =>
  previewOperations.run(async () => {
    const request = {
      telecom_home_v2: () => client.rpc("captain_telecom_home_v2", args),
      telecom_history_v2: () => client.rpc("captain_telecom_history_v2", args),
      telecom_reserve: () => client.rpc("captain_telecom_reserve", args),
      telecom_status: () => client.rpc("captain_telecom_status", args),
      telecom_refresh_status: () => client.rpc("captain_telecom_refresh_status", args),
    }[name]();
    const { data, error, status } = await (signal ? request.abortSignal(signal) : request);
    if (error)
      throw {
        code: error.code,
        message: error.message,
        definitive: status >= 400 && status < 500 && error.code === "P0001",
      };
    return data;
  });
// The pages answer the way back themselves: they know which of them lies over the other.
const pagesDo = () => {};
type Props = Pick<TelecomProps, "owner" | "hidden" | "registerBack" | "onStatement" | "onChanged"> & {
  prefs: Preferences; currency: string; verify: boolean; offline: boolean; say: React.ComponentProps<typeof TelecomPages>["say"];
};
export function CaptainTelecom({ prefs, currency, verify, offline, say, registerBack, ...props }: Props) {
  const gate = useRef(createSoundGate()), player = useRef<AudioPlayer | null>(null);
  useEffect(() => {
    if (prefs.telecomSounds)
      void setAudioModeAsync({
        playsInSilentMode: false,
        interruptionMode: "mixWithOthers",
        shouldPlayInBackground: false,
      }).catch(() => {});
    return () => {
      try {
        player.current?.remove();
      } catch {}
      player.current = null;
    };
  }, [prefs.telecomSounds]);
  const sound = (id: SoundId) => {
    if (prefs.haptics && Platform.OS !== "web" && (id === "tap" || id === "step_next"))
      void Haptics.selectionAsync().catch(() => {});
    const source = sounds[id];
    if (!source || !prefs.telecomSounds || AppState.currentState !== "active" || !gate.current.pass(id, Date.now())) return;
    try {
      player.current?.remove();
      player.current = createAudioPlayer(source);
      player.current.volume = 0.44;
      player.current.play();
    } catch {
      /* A silent device must still be able to confirm. */
    }
  };
  const flow = useTelecom({
    ...props, registerBack: pagesDo, bottom: 0, custody: true, rpc, vault, sound, next: randomUUID,
    verify: async () => !verify || (await biometric.unlock(props.owner)) === "ok",
    notify: (ok) => {
      if (prefs.haptics && Platform.OS !== "web")
        void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    },
  });
  return <TelecomPages flow={flow} offline={offline} rpc={rpc} prefs={prefs} currency={currency} sound={sound} say={say} onStatement={props.onStatement} registerBack={registerBack} />;
}
