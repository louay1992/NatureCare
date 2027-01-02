import {PricingFace} from "../../design/interaction/Artwork";
import React from "react";
import { StyleSheet } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { ActionPressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow } from "./controls";

type ToolProps = {
  testID: string; icon: LucideIcon; title?: string; label: string;
  /** Where the press was, for what opens from it. */
  onPress: (at: { x: number; y: number }) => void;
  tone?: "solid" | "gold"; disabled?: boolean;
};

export function Tool({ testID, icon: Icon, title, label, onPress, tone, disabled }: ToolProps) {
  const c = usePalette();
  const rich=!!title&&(testID==="customer-help"||testID==="customer-templates");
  const ink = tone === "solid" ? c.onBrand : tone === "gold" ? c.goldInk : c.brand;
  const surface = tone === "solid" ? c.brand : tone === "gold" ? c.goldSoft : c.brandSoft;
  return (
    <ActionPressable testID={testID} accessibilityLabel={label} accessibilityRole="button"
      disabled={disabled} accessibilityState={{ disabled: !!disabled }} onPress={e => onPress({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
      style={({ pressed }) => [styles.tool, rich ? {alignSelf:"stretch",borderRadius:18} : title ? styles.grow : styles.square,
        { backgroundColor: surface, opacity: disabled ? 0.56 : pressed ? 0.76 : 1 }]}>
      {rich && title ? <PricingFace help={testID==="customer-help"} title={title}/> : <>
      <Icon color={ink} size={18} aria-hidden />
      {title && <Txt kind="small" style={{ color: ink, fontFamily: font.bold, flexShrink: 1 }}>{title}</Txt>}
      </>}
    </ActionPressable>
  );
}

const styles = StyleSheet.create({
  tool: { ...rtlRow, minHeight: touch, justifyContent: "center", gap: space.xs, paddingHorizontal: space.xs, paddingVertical: space.xs, borderRadius: radius.pill },
  grow: { flexGrow: 1, flexShrink: 1, flexBasis: 86 },
  square: { width: touch },
});
