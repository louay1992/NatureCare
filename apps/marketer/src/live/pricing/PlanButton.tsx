import React from "react";
import { ActivityIndicator, type StyleProp, type ViewStyle } from "react-native";
import { Check } from "lucide-react-native";
import { Landing } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { ActionPressable } from "../../design/ActionPressable";
import { useFeedback } from "../../design/Feedback";
import { font } from "../../design/tokens";
import { usePlanColors } from "./PlanSlider";

export function PlanButton({
  title,
  onPress,
  testID,
  variant,
  disabled,
  loading,
  completed,
  style,
}: {
  title: string;
  onPress: () => void;
  testID?: string;
  variant?: "secondary";
  disabled?: boolean;
  loading?: boolean;
  completed?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = usePlanColors(),
    tick = useFeedback(),
    off = !!(disabled || loading || completed);
  const ink = variant ? c.brand : "#fff";
  return (
    <ActionPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ busy: !!loading, disabled: off }}
      aria-busy={!!loading}
      aria-disabled={off}
      testID={testID}
      disabled={off}
      onPress={() => {
        tick();
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: variant ? 44 : 48,
          borderRadius: 16,
          backgroundColor: variant ? c.track : c.nav,
          paddingHorizontal: 12,
          paddingVertical: 6,
          alignItems: "center",
          justifyContent: "center",
          opacity: off && !loading && !completed ? 0.48 : pressed ? 0.86 : 1,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={ink} />
      ) : completed ? (
        <Landing ms={180}>
          <Check size={23} color={ink} />
        </Landing>
      ) : (
        <Txt kind={variant ? "small" : "body"} style={{ textAlign: "center", fontFamily: font.bold, color: ink }}>
          {title}
        </Txt>
      )}
    </ActionPressable>
  );
}
