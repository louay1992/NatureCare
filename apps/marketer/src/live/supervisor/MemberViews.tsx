// The same level model and living badge as مستواي. A marketer's rank is
// independent of her redeemable balance and of her supervisor's own club.
import React from "react";
import { View } from "react-native";
import { daysCount } from "../goals/model";
import { Txt } from "../../design/kit";
import { pointsCount } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { RankBadge } from "../rank/RankBadge";
import { Progress } from "../plus/Progress";
import { type MemberProfile } from "./data";
import { pointsLevel } from "./points";
import { ListCard, Line } from "./parts";
import { recentOrderTime } from "./memberOrderTime";

export { MemberOrders } from "./MemberOrders";

export function MemberLevel({ profile }: { profile: MemberProfile }) {
  const reduced = useReducedMotionSetting();
  const club = profile.club;
  const level = club ? pointsLevel(club) : null;
  if (profile.status !== "approved" && profile.status !== "suspended") return null;
  const lastOrder = profile.last_order ?? profile.orders[0]?.created_at;
  return (
    <ListCard testID="member-level">
      {level && (
        <>
          <View accessible accessibilityRole="image" accessibilityLabel={`مستوى المسوّقة ${level.tier.title} خلال آخر ${daysCount(level.days)}`}>
            <View aria-hidden importantForAccessibility="no-hide-descendants">
              <RankBadge rank={level} size="large" tone="surface" onPress={null} playToken={1}
                caption={`مستواها خلال آخر ${daysCount(level.days)}`} testID="member-rank" />
            </View>
          </View>
          <Progress label="تقدّم المسوّقة للمستوى التالي" value={level.progress} instantValue={reduced ? level.progress : undefined} />
          <Txt kind="small" tone="soft">{level.next
            ? `بقي للوصول إلى ${level.next.title} · ${pointsCount(level.remaining)}`
            : "وصلت إلى أعلى مستوى في النادي"}</Txt>
        </>
      )}
      {!level && <Txt kind="small" tone="soft">مستوى النادي غير متاح حالياً</Txt>}
      {club && <>
        <Line label="نقاط المستوى" value={pointsCount(club.level_points)} strong />
        <Line label="المتاح للاستبدال" value={pointsCount(club.available)} />
      </>}
      <Txt kind="caption" tone="soft">{recentOrderTime(lastOrder, profile.periods["30"]?.count)}</Txt>
    </ListCard>
  );
}
