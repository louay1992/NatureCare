// Who is in: a row of initials chips, right to left (a team challenge's members, the people of a shared task). Names
// only, never a figure. The reader's own chip leads the row in the brand fill; past `max` the rest fold into «+N».
//
// Motion: one chip may arrive (`entering` is its key, set by the screen only when the server confirmed the change).
// It scales 0.6 → 1 and fades in over 260 ms on a strong ease-out while the chips after it glide aside by one step, as
// one move (transform and opacity only). The screen clears `entering` in `onEntered`, so a row that mounts again does
// not replay it; reduced motion shows the row as it ends.
import React, { useEffect, useRef } from "react";
import { Animated, Easing, View } from "react-native";
import { native } from "./motion";
import { T } from "./internal";
import { landRun } from "./readableFade";
import { useReduceMotion, useUITheme } from "./theme";

export type Person = { key: string; initials: string; me?: boolean };

const ARRIVE = Easing.bezier(0.23, 1, 0.32, 1);

export function PeopleRow({ people, label, max = 6, size = 40, entering, enterMs = 260, onEntered, testID }: {
  people: Person[];
  /** What a screen reader hears for the whole row (the count and the names). */
  label: string;
  max?: number;
  size?: number;
  /** The key of the chip that has just joined; it arrives once. */
  entering?: string | null;
  enterMs?: number;
  /** The arrival finished (or was skipped for reduced motion): the screen forgets `entering`. */
  onEntered?: () => void;
  testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const ordered = [...people.filter((p) => p.me), ...people.filter((p) => !p.me)];
  const shown = ordered.slice(0, max), more = ordered.length - shown.length;
  const step = size - 10;
  // 0 → 1 once for the chip that arrives; every other chip is at rest.
  const present = !!entering && shown.some((p) => p.key === entering);
  const arrive = useRef(new Animated.Value(present && !reduced ? 0 : 1)).current;
  const played = useRef<string | null>(null);
  const done = useRef(onEntered);
  useEffect(() => { done.current = onEntered; });
  useEffect(() => {
    if (!present || !entering || played.current === entering) return;
    played.current = entering;
    if (reduced) { arrive.setValue(1); done.current?.(); return; }
    arrive.setValue(0);
    const run = Animated.timing(arrive, { toValue: 1, duration: enterMs, easing: ARRIVE, useNativeDriver: native });
    const leave = landRun(run, () => { arrive.setValue(1); done.current?.(); }, enterMs);
    // Leaving or changing mid-way lands on the end state; it never replays.
    return () => { leave(); arrive.setValue(1); };
  }, [present, entering, reduced, arrive, enterMs]);
  const at = shown.findIndex((p) => p.key === entering);
  // The chips after the arriving one start where they stood before it came (one step towards the start side).
  const aside = arrive.interpolate({ inputRange: [0, 1], outputRange: [step, 0] });
  return (
    <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={label} style={{ flexDirection: "row-reverse", alignItems: "center", minHeight: size }}>
      {shown.map((person, i) => {
        const arriving = i === at;
        const fill = person.me ? theme.brandFill ?? theme.brand : theme.brandSoft;
        return (
          <Animated.View key={person.key} testID={person.me ? "people-me" : undefined} importantForAccessibility="no-hide-descendants" aria-hidden
            style={{ width: size, height: size, borderRadius: size / 2, marginRight: i ? -10 : 0, alignItems: "center", justifyContent: "center",
              backgroundColor: fill, borderWidth: 2, borderColor: theme.surface, zIndex: shown.length - i,
              opacity: arriving ? arrive : 1,
              transform: arriving ? [{ scale: arrive.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] : at >= 0 && i > at ? [{ translateX: aside }] : [] }}>
            <T size={13} bold center fixed numberOfLines={1} color={person.me ? theme.onBrand : theme.brand}>{person.initials}</T>
          </Animated.View>
        );
      })}
      {more > 0 && (
        <Animated.View importantForAccessibility="no-hide-descendants" aria-hidden
          style={{ minWidth: size, height: size, borderRadius: size / 2, marginRight: -10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center",
            backgroundColor: theme.surfaceAlt, borderWidth: 2, borderColor: theme.surface, transform: at >= 0 ? [{ translateX: aside }] : [] }}>
          <T size={12} bold center fixed numberOfLines={1} color={theme.inkSoft}>{`+${more}`}</T>
        </Animated.View>
      )}
    </View>
  );
}
