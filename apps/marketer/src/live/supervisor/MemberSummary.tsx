import React from "react";
import { View } from "react-native";
import { Award, Clock3 } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { rtlRow } from "../storefront/controls";
import type { MemberRow } from "./data";
import { recentOrderTime } from "./memberOrderTime";

export function MemberSummary({ member }: { member: MemberRow }) {
  const palette = usePalette();
  if (member.status === "pending") return null;
  const recent = recentOrderTime(member.last_order, member.period_count);
  return (
    <View style={[rtlRow, { columnGap: space.md, rowGap: space.xs, flexWrap: "wrap" }]}>
      {!!member.club_tier && <View style={[rtlRow, { gap: space.xs, flexShrink: 1 }]}>
        <Award size={16} color={palette.goldInk} aria-hidden />
        <Txt kind="small" tone="gold" style={{ fontFamily: font.bold, flexShrink: 1 }}>{member.club_tier}</Txt>
      </View>}
      <View style={[rtlRow, { gap: space.xs, flexShrink: 1 }]}>
        <Clock3 size={15} color={palette.inkSoft} aria-hidden />
        <Txt kind="caption" tone="soft" style={{ flexShrink: 1 }}>{recent}</Txt>
      </View>
    </View>
  );
}
