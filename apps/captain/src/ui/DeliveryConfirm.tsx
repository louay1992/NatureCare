import { useCallback } from "react";
import { Platform, View } from "react-native";
import * as Haptics from "expo-haptics";
import { SwipeConfirm } from "@naturecare/ui/src/SwipeConfirm";
import { HoldButton, type HapticHandler } from "@naturecare/ui";
import { Button } from "./primitives";
import type { Preferences } from "../domain/preferences";

/** A deliberate confirmation: hold for the captain's chosen 2/3/5 seconds, or a plain button when he chose "tap".
 *  TalkBack and keyboards confirm with the accessibility action. */
export function HoldToConfirm({
  prefs,
  pending,
  onConfirm,
  action,
  pendingLabel,
  label,
  disabled = false,
  testID,
  icon = "checkc",
  onWhy,
  note,
}: {
  prefs: Preferences;
  pending: boolean;
  onConfirm: () => void;
  action: string;
  pendingLabel: string;
  /** What the hold button is called when its action alone does not say it. */
  label?: string;
  /** What else he does with it: the change he gives back. */
  note?: string;
  /** Pressed while something is still missing: leads to it. */
  onWhy?: () => void;
  disabled?: boolean;
  testID?: string;
  /** The button's mark: the check for a hand-over; another meaning (cash coming in) names its own. */
  icon?: string;
}) {
  const holdSeconds = prefs.deliveryHold === "tap" ? 0 : Number(prefs.deliveryHold), off = pending || disabled;
  // The swipe's haptics through the captain's own preference (the kit's HapticHandler contract): a click as the thumb
  // crosses the point of no return, a firm one on the confirm.
  const swipeHaptic = useCallback<HapticHandler>((kind) => {
    if (!prefs.haptics || Platform.OS === "web") return;
    void (kind === "selection" ? Haptics.selectionAsync() : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)).catch(() => {});
  }, [prefs.haptics]);
  if (prefs.deliveryHold === "swipe")
    // An extra 8 points below keep a slipping thumb clear of «إلغاء» under it (16 in all with the parent's gap).
    return (
      <View style={{ marginBottom: 8 }}>
        <SwipeConfirm
          testID={testID}
          label={"اسحب ل" + action}
          pendingLabel={pendingLabel}
          pending={pending}
          disabled={disabled}
          onHaptic={swipeHaptic}
          onConfirm={onConfirm}
        />
      </View>
    );
  if (!holdSeconds)
    return (
      <Button
        label={pending ? pendingLabel : action}
        icon={icon}
        onPress={() => { if (!off) onConfirm(); }}
        disabled={off}
        testID={testID}
      />
    );
  return (
    <HoldButton testID={testID} label={label ?? action} note={note && `${note}. اضغط مطوّلاً ثم ارفع إصبعك`} busyLabel={pendingLabel} seconds={holdSeconds} icon={icon} busy={pending} disabled={disabled} onDone={onConfirm} onWhy={onWhy}
      onHaptic={(kind) => { if (prefs.haptics && Platform.OS !== "web") void (kind === "ready" ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) : Haptics.selectionAsync()).catch(() => {}); }} />
  );
}
