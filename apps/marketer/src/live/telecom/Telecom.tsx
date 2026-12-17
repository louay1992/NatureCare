import React from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { randomUUID } from "expo-crypto";
import { Flow } from "@naturecare/ui/src/telecom/Flow";
import { useNotify, useFeedback } from "../../design/Feedback";
import { useSound } from "../../sound/SoundProvider";
import { rpc } from "../api";
import { confirmOnDevice } from "../authProtection";
import { vault } from "../vault";
import { forgetWallet } from "../screens/wallet/memory";

type Props = {
  owner: string;
  hidden: boolean;
  requireVerification: boolean;
  registerBack: (back: (() => boolean) | null) => void;
  onExit: () => void;
  onChanged: () => void;
  onStatement: () => void;
};

export function Telecom(props: Props) {
  const bottom = useSafeAreaInsets().bottom,
    sound = useSound(),
    tick = useFeedback(),
    notify = useNotify();
  return (
    <Flow
      {...props}
      bottom={bottom}
      notify={notify}
      vault={vault}
      rpc={rpc}
      next={randomUUID}
      sound={(id) => {
        sound(id);
        if (id === "tap" || id === "step_next") tick();
      }}
      verify={async () => !props.requireVerification || (await confirmOnDevice("تأكيد الحجز من رصيدك لخدمات الاتصالات"))}
      onChanged={() => {
        forgetWallet(props.owner);
        props.onChanged();
      }}
    />
  );
}
