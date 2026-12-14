import React, { useRef, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { CheckCircle2, ChevronDown, Circle, UsersRound } from "lucide-react-native";
import { Segmented } from "@naturecare/ui";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow, Sheet } from "../storefront/controls";
import type { SupervisorTeam } from "./data";
import { teamChoice } from "./teamChoice";

/** Keep the same quick switch as the shop when the names fit. One compact button otherwise opens
 * the shared sheet, where she can read each complete name, even on a narrow phone with larger type. */
export function TeamPicker({ teams, team, onChange }: {
  teams: readonly SupervisorTeam[]; team: SupervisorTeam; onChange: (id: string) => void;
}) {
  const c = usePalette();
  const corners = useCorners();
  const { width, fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const close = useRef<(() => void) | null>(null);
  const mode = teamChoice(teams, width - 2 * space.lg, useTextScale() * fontScale);
  if (mode === "none") return null;
  if (mode === "track" && !open) {
    return <Segmented label="الفريق" testID="team-switch" value={team.id} maxInTrack={3}
      options={teams.map(t => ({ key: t.id, label: t.name }))} onChange={onChange} />;
  }
  return (
    <>
      <Pressable testID="team-switch" accessibilityRole="button" accessibilityLabel={`الفريق الحالي، ${team.name}`}
        accessibilityHint="اختيار فريق آخر" accessibilityState={{ expanded: open }} onPress={() => setOpen(true)}
        style={({ pressed }) => [rtlRow, { minHeight: touch, paddingHorizontal: space.lg, paddingVertical: space.sm,
          borderRadius: radius.pill, backgroundColor: pressed ? c.surfaceAlt : c.brandSoft, gap: space.sm }]}>
        <UsersRound size={20} color={c.brand} aria-hidden />
        <Txt tone="brand" numberOfLines={1} style={{ flex: 1, fontFamily: font.bold }}>{team.name}</Txt>
        <ChevronDown size={20} color={c.brand} aria-hidden />
      </Pressable>
      {open && <Sheet title="اختاري الفريق" closeRef={close} onClose={() => setOpen(false)}>
        <View accessibilityRole="radiogroup" accessibilityLabel="الفريق" style={{ gap: space.sm }}>
          {teams.map(t => {
            const selected = team.id === t.id;
            const Icon = selected ? CheckCircle2 : Circle;
            const count = `المفعّلات ${t.active_members} من ${t.capacity}`;
            return (
              <Pressable key={t.id} testID={`team-switch-${t.id}`} accessibilityRole="radio" accessibilityLabel={t.name}
                accessibilityState={{ checked: selected }} aria-checked={selected} accessibilityHint={count}
                onPress={() => { if (!selected) onChange(t.id); close.current?.(); }}
                style={({ pressed }) => [rtlRow, { minHeight: touch, padding: space.md, borderRadius: corners.md,
                  borderWidth: 1, borderColor: selected ? c.brand : c.line, gap: space.md,
                  backgroundColor: pressed ? c.surfaceAlt : selected ? c.brandSoft : c.surface }]}>
                <View style={{ flex: 1 }}>
                  <Txt tone={selected ? "brand" : "ink"} style={{ fontFamily: font.bold }}>{t.name}</Txt>
                  <Txt kind="small" tone="soft" numeric>{count}</Txt>
                </View>
                <Icon size={22} color={selected ? c.brand : c.inkFaint} aria-hidden />
              </Pressable>
            );
          })}
        </View>
      </Sheet>}
    </>
  );
}
