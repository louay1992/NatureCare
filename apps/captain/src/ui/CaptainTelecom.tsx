import React, { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { randomUUID } from "expo-crypto";
import * as Haptics from "expo-haptics";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { createSoundGate, type SoundId } from "@naturecare/ui";
import { Flow } from "@naturecare/ui/src/telecom/Flow";
import type { RPC } from "@naturecare/ui/src/telecom/Journal";
import { biometric } from "../services/biometric";
import { vault } from "../services/vault";
import { client } from "../services/api";
import { previewOperations } from "../services/previewOperations";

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
type Props = Pick<
  React.ComponentProps<typeof Flow>,
  "owner" | "hidden" | "registerBack" | "onExit" | "onStatement" | "onChanged"
> & { sounds: boolean; haptics: boolean; verify: boolean };
export function CaptainTelecom(props: Props) {
  const { bottom } = useSafeAreaInsets(),
    gate = useRef(createSoundGate()).current;
  const player = useRef<AudioPlayer | null>(null);
  useEffect(() => {
    if (props.sounds)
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
  }, [props.sounds]);
  return (
    <Flow
      {...props}
      bottom={bottom}
      custody
      rpc={rpc}
      vault={vault}
      next={randomUUID}
      verify={async () => !props.verify || (await biometric.unlock(props.owner)) === "ok"}
      notify={(ok) => {
        if (props.haptics && Platform.OS !== "web")
          void Haptics.notificationAsync(
            ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
          ).catch(() => {});
      }}
      sound={(id) => {
        if (props.haptics && Platform.OS !== "web" && (id === "tap" || id === "step_next"))
          void Haptics.selectionAsync().catch(() => {});
        const source = sounds[id];
        if (!source || !props.sounds || AppState.currentState !== "active" || !gate.pass(id, Date.now())) return;
        try {
          player.current?.remove();
          player.current = createAudioPlayer(source);
          player.current.volume = 0.44;
          player.current.play();
        } catch {
          /* A silent device must still be able to confirm. */
        }
      }}
    />
  );
}
