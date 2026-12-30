import React from "react";
import { Pressable, View } from "react-native";
import type { PeerCaptain } from "../domain/peer-transfers";
import { Icon, Text, useTheme } from "./primitives";
import { PeerRecipientMark } from "./PeerMotion";

/** Separate radio and favourite targets: starring a colleague never selects a different recipient. */
export function PeerCaptainOption({ captain, selected, disabled, saving, onSelect, onFavorite }: {
  captain: PeerCaptain; selected: boolean; disabled: boolean; saving: boolean; onSelect: () => void; onFavorite: () => void;
}) {
  const { s, colors } = useTheme();
  return <View style={[s.card, s.row, { padding: 8, gap: 4, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.soft : colors.card }]}>
    <Pressable testID={`peer-recipient-${captain.id}`} accessibilityRole="radio" accessibilityLabel={`${captain.name}، ${captain.warehouse_name}`}
      aria-checked={selected}
      accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onSelect}
      style={({ pressed }) => [s.row, { flex: 1, minHeight: 64, padding: 4, opacity: disabled ? 0.55 : pressed ? 0.75 : 1 }]}>
      <PeerRecipientMark name={captain.name} selected={selected} size={48} />
      <View style={{ flex: 1 }}><Text style={{ fontSize: 18, fontWeight: "700" }}>{captain.name}</Text><Text style={[s.muted, { fontSize: 14 }]}>{captain.warehouse_name}</Text></View>
      {selected && <Icon name="checkc" size={18} />}
    </Pressable>
    <Pressable testID={`peer-favorite-${captain.id}`} accessibilityRole="button" accessibilityState={{ selected: !!captain.favorite, disabled: disabled || saving, busy: saving }}
      aria-pressed={!!captain.favorite}
      accessibilityLabel={`${captain.favorite ? "إزالة" : "إضافة"} ${captain.name} ${captain.favorite ? "من" : "إلى"} المفضلة`}
      disabled={disabled || saving} onPress={onFavorite}
      style={({ pressed }) => ({ width: 48, minHeight: 48, borderRadius: 16, alignItems: "center", justifyContent: "center",
        backgroundColor: captain.favorite ? colors.warningFill : colors.paper, opacity: disabled || saving ? 0.45 : pressed ? 0.7 : 1 })}>
      <Icon name="star" size={22} color={captain.favorite ? colors.warning : colors.muted} />
    </Pressable>
  </View>;
}
