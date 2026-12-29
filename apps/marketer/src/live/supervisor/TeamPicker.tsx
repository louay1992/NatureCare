import React, { useRef, useState } from "react";
import { View } from "react-native";
import { ArrowLeftRight, CheckCircle2, ChevronDown, Circle, Search, UsersRound } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { Field, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { rtlRow, Sheet } from "../storefront/controls";
import { describeTeam, matchingTeams, searchable, type TeamOption } from "./teamChoice";

type Props = {
  teams: readonly TeamOption[]; value?: string | null; onChange: (id: string) => void;
  compact?: boolean; disabled?: boolean; label?: string; testID?: string;
};

// Inside an editor the choices remain inline. Opening another sheet would compete
// with its own Back, dismissal gesture and keyboard.
export function TeamChoices({ teams, value, onChange, disabled, label = "الفريق", testID = "team-switch" }: Props) {
  const c = usePalette();
  const corners = useCorners();
  const [query, setQuery] = useState("");
  const filtered = searchable(teams) ? matchingTeams(teams, query) : teams;
  return <View style={{ gap: space.sm }} testID={testID + "-list"}>
    {searchable(teams) && <Field label="اسم الفريق" hideLabel placeholder="ابحثي باسم الفريق" icon={Search}
      value={query} onChangeText={setQuery} editable={!disabled} testID={testID + "-search"} />}
    {!filtered.length && <Txt tone="soft" accessibilityLiveRegion="polite">لا يوجد فريق بهذا الاسم. جرّبي جزءاً منه.</Txt>}
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: space.sm }}>
      {filtered.map(t => {
        const selected = value === t.id;
        const Icon = selected ? CheckCircle2 : Circle;
        const detail = describeTeam(t);
        return <Pressable key={t.id} testID={t.testID ?? `${testID}-${t.id}`} accessibilityRole="radio"
          accessibilityLabel={[t.name, detail].filter(Boolean).join("، ")} accessibilityState={{ checked: selected, disabled }}
          aria-checked={selected} disabled={disabled} onPress={() => onChange(t.id)}
          style={({ pressed }) => [rtlRow, { minHeight: touch, padding: space.md, borderRadius: corners.md,
            borderWidth: 1, borderColor: selected ? c.brand : c.lineStrong, gap: space.md, opacity: disabled ? 0.6 : 1,
            backgroundColor: pressed ? c.surfaceAlt : selected ? c.brandSoft : c.surface }]}>
          <View style={{ flex: 1 }}>
            <Txt tone={selected ? "brand" : "ink"} style={{ fontFamily: font.bold }}>{t.name}</Txt>
            {!!detail && <Txt kind="small" tone={selected ? "brand" : "soft"} numeric>{detail}</Txt>}
          </View>
          <Icon size={22} color={selected ? c.brand : c.inkFaint} aria-hidden />
        </Pressable>;
      })}
    </View>
  </View>;
}

// One stable-height button in every pinned header. Long names and the primary
// designation are available in full in the list and the spoken label.
export function TeamPicker({ compact, teams, value, onChange, label = "الفريق", testID = "team-switch", disabled }: Props) {
  const c = usePalette();
  const corners = useCorners();
  const [open, setOpen] = useState(false);
  const close = useRef<(() => void) | null>(null);
  const team = teams.find(t => t.id === value);
  const detail = team && describeTeam(team);
  if (teams.length < 2) return null;
  return <>
    <Pressable testID={testID} accessibilityRole="button"
      accessibilityLabel={team ? [`${label} الحالي`, team.name, detail].filter(Boolean).join("، ") : "اختاري الفريق"}
      accessibilityHint="عرض الفرق وتبديل الفريق" disabled={disabled} accessibilityState={{ expanded: open, disabled }}
      onPress={() => setOpen(true)} style={({ pressed }) => [rtlRow, { minHeight: touch,
        paddingHorizontal: compact ? 0 : space.md, paddingVertical: space.xs, gap: compact ? space.xs : space.sm, borderRadius: corners.md,
        borderWidth: compact ? 0 : 1, borderColor: c.line, backgroundColor: pressed ? c.surfaceAlt : compact ? "transparent" : c.surface, opacity: disabled ? 0.6 : 1 }]}>
      {!compact && <UsersRound size={20} color={c.brand} aria-hidden />}
      <View style={{ flex: 1 }}>
        <ScreenTransition kind="fade" fill={false} initial={false} transitionKey={value ?? "none"}>
          <Txt numberOfLines={compact ? 2 : 1} kind={compact ? "small" : "body"} tone={compact ? "brand" : "ink"} style={{ fontFamily: font.bold }}>{team?.name ?? "اختاري الفريق"}</Txt>
        </ScreenTransition>
      </View>
      {compact ? <ChevronDown size={16} color={c.brand} aria-hidden /> : <View style={[rtlRow, { borderRadius: corners.sm, gap: space.xs, backgroundColor: c.brandSoft,
        paddingHorizontal: space.sm, paddingVertical: space.xs }]}>
        <ArrowLeftRight size={16} color={c.brand} aria-hidden />
        <Txt tone="brand" kind="small" style={{ fontFamily: font.bold }}>تبديل</Txt>
        <ChevronDown size={16} color={c.brand} aria-hidden />
      </View>}
    </Pressable>
    {open && <Sheet title="اختاري الفريق" closeRef={close} onClose={() => setOpen(false)}>
      <TeamChoices teams={teams} value={value} label={label} testID={testID} disabled={disabled} onChange={id => {
        if (value !== id) onChange(id);
        close.current?.();
      }} />
    </Sheet>}
  </>;
}
