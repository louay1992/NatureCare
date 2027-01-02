import {Capacity, Canopy} from "../../design/interaction/Artwork";
import React, { type ReactNode } from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowDownLeft, ArrowUpRight, ChartNoAxesCombined, Clock3, KeyRound, PenLine, ReceiptText, UsersRound, Wallet } from "lucide-react-native";
import { NatureCareFlower, withAlpha } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, shadow, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { InviteCode } from "./TeamCodes";
import { earningsHeading } from "./accountReads";
import type { EarningsSplit, SupervisorTeam } from "./data";
import { earningsRows, periodNet } from "./earningsView";
import { shownMoney } from "./overview";

const actions = { ...rtlRow, gap: space.sm, flexWrap: "wrap" } as const;
const action = { flexGrow: 1, flexBasis: 120 };
const bold = { fontFamily: font.bold };

function ManagementCard({ testID, face, children }: { testID: string; face: ReactNode; children: ReactNode }) {
  const c = usePalette();
  const corners = useCorners();
  return <View testID={testID} style={{ borderRadius: corners.lg, backgroundColor: c.surface, ...shadow.card }}>
    <View style={{ overflow: "hidden", borderRadius: corners.lg }}>
      <LinearGradient testID={"pane-"+testID} colors={[c.heroFrom, c.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }}
        style={{ gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.lg, overflow: "hidden" }}>
        <View pointerEvents="none" aria-hidden style={{ position: "absolute", left: -38, top: -46, opacity: 0.075 }}>
          <NatureCareFlower size={180} color={c.onHero} side={false} />
        </View>
        <Canopy type={testID==="team-card"?"identity":"net"}/>
        {face}
      </LinearGradient>
      <View style={{ padding: space.md, gap: space.md }}>{children}</View>
    </View>
  </View>;
}

export function IdentityCard({ team, name, busy, canEditCode, edit, retry }: {
  team: SupervisorTeam; name: string; busy: boolean; canEditCode: boolean;
  edit: (field: "code" | "rename") => void; retry: () => void;
}) {
  const c = usePalette();
  return <ManagementCard testID="team-card" face={<>
    <View style={[rtlRow, { gap: space.sm }]}>
      <UsersRound size={20} color={c.heroAccent} aria-hidden />
      <Txt kind="small" style={{ color: c.heroAccent, ...bold, flex: 1 }}>{team.primary ? "الفريق الأساسي" : "فريق إضافي"}</Txt>
      <Txt kind="small" numeric tone="onHero" style={{ flexShrink: 1 }}>{`المفعّلات ${team.active_members} من ${team.capacity}`}</Txt>
    </View>
    <View testID="team-identity" style={{ gap: space.xs }}>
      <Txt kind="title" tone="onHero" accessibilityRole="header">{team.name}</Txt>
      {!!name && <Txt kind="small" style={{ color: c.heroMuted }}>المشرفة · {name}</Txt>}
      {!!team.manager_name && <Txt kind="small" style={{ color: c.heroMuted }}>مديرة المبيعات · {team.manager_name}</Txt>}
    </View>
    <Capacity active={team.active_members} total={team.capacity}/>
  </>}>
    <InviteCode team={team} testID="team-code-share" onRetry={retry} card />
    <View style={actions}>
      <Button small variant="secondary" style={action} title="تعديل الاسم" icon={PenLine}
        disabled={busy} testID="edit-name" onPress={() => edit("rename")} />
      <Button small variant="secondary" style={action} title="تعديل الكود" icon={KeyRound}
        disabled={busy || !canEditCode} testID="edit-code" onPress={() => edit("code")} />
    </View>
  </ManagementCard>;
}

export function FinanceCard({ split, team, period, hidden, details, statement }: {
  split: EarningsSplit; team: string; period: number; hidden: boolean; details: () => void; statement: () => void;
}) {
  const c = usePalette();
  const corners = useCorners();
  const [mine] = earningsRows(split);
  const mask = (value: number) => shownMoney(value, hidden);
  return <ManagementCard testID="earnings" face={<>
    <View style={[rtlRow, { gap: space.sm }]}>
      <Wallet size={20} color={c.heroAccent} aria-hidden />
      <Txt kind="small" style={{ color: c.heroAccent, flex: 1, ...bold }} accessibilityRole="header">{earningsHeading(period)}</Txt>
    </View>
    <View testID="earnings-net">
      <Txt tone="onHero" style={bold}>{team}</Txt>
      <Txt kind="small" style={{ color: c.heroMuted }}>صافي حصتي بعد المرتجعات</Txt>
      <Txt kind="display" tone="onHero" numeric>{mask(periodNet(mine))}</Txt>
    </View>
    <View style={[actions, { alignItems: "flex-end", borderTopWidth: 1, borderTopColor: withAlpha(c.onHero, 0.22), paddingTop: space.md }]}>
      {([{ label: "المُضاف لرصيدي", value: mine.credited, Icon: ArrowDownLeft },
        { label: "المرتجعات", value: mine.reversed, Icon: ArrowUpRight }]).map(({ label, value, Icon }) =>
        <View key={label} style={{ flexGrow: 1, flexBasis: mask(value).length < 15 ? 135 : 210 }}>
          <View style={[rtlRow, { gap: space.xs }]}>
            <Icon size={16} color={c.heroAccent} aria-hidden />
            <Txt kind="small" style={{ color: c.heroMuted, flexShrink: 1 }}>{label}</Txt>
          </View>
          <Txt numeric tone="onHero" style={bold}>{mask(value)}</Txt>
        </View>)}
    </View>
  </>}>
    <View testID="expected102" style={{ gap: space.xs, padding: space.md, borderRadius: corners.md, backgroundColor: c.surfaceAlt }}>
      <View style={actions}>
        <Clock3 size={18} color={c.brand} aria-hidden />
        <Txt tone="brand" kind="small" style={{ flexGrow: 1, ...bold }}>متوقّع الآن · كل الفترات</Txt>
        <Txt tone="brand" numeric style={{ ...bold, flexShrink: 1 }}>{mask(mine.expected)}</Txt>
      </View>
      <Txt kind="caption" tone="soft">بانتظار التسليم أو التحصيل. لا يدخل في الصافي.</Txt>
    </View>
    <View style={actions}>
      <Button small style={action} title="تفاصيل الأرباح" icon={ChartNoAxesCombined} onPress={details}
        hint="حسب المسوّقة والطلب وحصة النائبة" testID="earnings-open" />
      <Button small style={action} variant="secondary" title="كشف حسابي" icon={ReceiptText} onPress={statement}
        hint="كل حركات رصيدكِ الشخصي قبل كل عملية وبعدها" testID="statement-open" />
    </View>
  </ManagementCard>;
}
