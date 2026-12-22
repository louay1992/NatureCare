// Moments in order, top to bottom: a rail of marks on the start side (right) and, beside each, what it is, when it is
// and one optional line of detail. A mark says its state by shape as well as colour: a filled mark with a check is
// behind us, a ring with a filled centre is where we are now (it may carry a short word such as «الآن»), an empty ring
// is still to come. It is a record to read, so nothing in it moves.
import React from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { T } from "./internal";
import { useUITheme } from "./theme";

export type TimelineStep = {
  key: string;
  label: string;
  /** The moment itself («الخميس 10 كانون الأول · 18:00»). */
  value?: string;
  detail?: string;
  state: "done" | "current" | "next";
  /** A short word beside the current step. */
  tag?: string;
  /** What a screen reader hears for the step, when it should not be read in the drawn order (the step before its time). */
  spoken?: string;
};

const MARK = 18;

export function Timeline({ steps, label, testID }: { steps: TimelineStep[]; label?: string; testID?: string }) {
  const theme = useUITheme();
  const said = { done: "تمّ", current: "الآن", next: "لاحقاً" } as const;
  return (
    <View testID={testID} accessibilityRole="list" accessibilityLabel={label}>
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        const ink = step.state === "next" ? theme.inkSoft : theme.ink;
        return (
          <View key={step.key} accessible accessibilityLabel={step.spoken ?? [step.label, step.value, step.detail, step.state === "current" && step.tag ? step.tag : said[step.state]].filter(Boolean).join("، ")}
            style={{ flexDirection: "row-reverse", gap: 12 }}>
            <View importantForAccessibility="no-hide-descendants" aria-hidden style={{ width: MARK, alignItems: "center" }}>
              <View style={{ width: MARK, height: MARK, borderRadius: MARK / 2, marginTop: 3, alignItems: "center", justifyContent: "center",
                backgroundColor: step.state === "done" ? theme.brandFill ?? theme.brand : theme.surface,
                borderWidth: step.state === "done" ? 0 : 2, borderColor: step.state === "current" ? theme.brand : theme.line }}>
                {step.state === "done" && (
                  <Svg width={11} height={11} viewBox="0 0 24 24"><Path d="M5 12.5 L10 17.5 L19 7.5" stroke={theme.onBrand} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
                )}
                {step.state === "current" && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.brand }} />}
              </View>
              {!last && <View style={{ flex: 1, width: 2, marginTop: 3, borderRadius: 1, backgroundColor: step.state === "done" ? theme.brandFill ?? theme.brand : theme.line }} />}
            </View>
            <View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 14 }}>
              <View style={{ flexDirection: "row-reverse", alignItems: "center", flexWrap: "wrap", columnGap: 8 }}>
                <T size={13} color={theme.inkSoft} style={{ flexShrink: 1 }}>{step.label}</T>
                {step.state === "current" && !!step.tag && (
                  <View style={{ paddingHorizontal: 8, borderRadius: 999, backgroundColor: theme.brandSoft }}>
                    <T size={11.5} bold color={theme.brand}>{step.tag}</T>
                  </View>
                )}
              </View>
              {!!step.value && <T size={15} bold color={ink}>{step.value}</T>}
              {!!step.detail && <T size={12.5} color={theme.inkSoft}>{step.detail}</T>}
            </View>
          </View>
        );
      })}
    </View>
  );
}
