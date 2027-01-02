import {Choice} from "../../design/interaction/Choice";
import { TeamBloom } from "./TeamMotion";
// Shared pieces of the supervisor's screens: the screen header with Back, money, the status badge, the loading and
// problem states, and the list card. NatureCare's palette and type only (design/tokens through usePalette).
import React, { type ReactNode, useState } from "react";
import { View } from "react-native";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { ChevronRight, RefreshCw, type LucideIcon } from "lucide-react-native";
import { StatePanel, SkeletonList } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Card, Chip, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { StateBadge, StatusBadge } from "../parts";
import { rtlRow } from "../storefront/controls";
import { RtlRail } from "../storefront/RtlRail";
import { shareLine, type ShareSource } from "./shareLine";

export const money = (n: number) => formatMoney(Number(n) || 0);

export function ScreenHeader({ title, subtitle, onBack, trailing, testID }: { title: string; subtitle?: string; onBack?: () => void; trailing?: ReactNode; testID?: string }) {
  const palette = usePalette();
  return (
    <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }}>
      {onBack && (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="رجوع" hitSlop={8} testID="supervisor-back"
          style={({ pressed }) => ({ width: touch, height: touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center",
            backgroundColor: pressed ? palette.surfaceAlt : "transparent" })}>
          <ChevronRight size={24} color={palette.ink} />
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        <Txt kind="heading" accessibilityRole="header" testID={testID} numberOfLines={2}>{title}</Txt>
        {!!subtitle && <Txt kind="small" tone="soft" numberOfLines={2}>{subtitle}</Txt>}
      </View>
      {trailing}
    </View>
  );
}

const memberStatus: Record<string, string> = { approved: "مفعّلة", pending: "بانتظار قراركِ", suspended: "موقوفة", rejected: "مرفوضة" };

export function StatusPill({ status, member = false }: { status: string; member?: boolean }) {
  if (!member) return <StatusBadge status={status} />;
  const meaning = status === "approved" ? "done" : status === "pending" ? "attention"
    : status === "suspended" || status === "rejected" ? "problem" : "info";
  return <StateBadge label={memberStatus[status] ?? status} meaning={meaning} align="auto" />;
}

export function TeamHeading({ title, icon: Icon, count, children }: {
  title: string; icon: LucideIcon; count?: number; children?: ReactNode;
}) {
  const c = usePalette();
  return (
    <View style={[rtlRow, { columnGap: space.sm, rowGap: space.xs, flexWrap: "wrap" }]}>
      <Icon size={20} color={c.brand} aria-hidden />
      <Txt kind="heading" accessibilityRole="header" style={{ flexShrink: 1 }}>{title}</Txt>
      {!!count && <View style={{ backgroundColor: c.goldSoft, paddingHorizontal: space.sm, borderRadius: radius.pill }}>
        <Txt kind="small" tone="gold" style={{ fontFamily: font.bold }} numeric>{count}</Txt>
      </View>}
      {children}
    </View>
  );
}

/** The first Arabic choice starts on the right, and an external selection (e.g. «طلبات الانضمام» from home)
 * reveals its chip even before the first scroll. Measure again when the server adds each count. */
export function FilterRail<K extends string>(props:{options:{key:K;label:string}[];value:K;onChange:(choice:K)=>void;prefix:string}){
 const label=({"orders-state":"حالة الطلبات","reward-kind":"نوع المكافأة وحالتها","reward-time":"مدة العرض"} as Record<string,string>)[props.prefix]
 return label?<Choice {...props} title={label}/>:<OtherFilters {...props}/>
}
function OtherFilters<K extends string>({ options, value, onChange, prefix }: {
  options: { key: K; label: string }[]; value: K; onChange: (choice: K) => void; prefix: string;
}) {
  const c = usePalette();
  const [frames, setFrames] = useState<Record<string, { x: number; width: number }>>({});
  return (
    <RtlRail fade={c.ivory} reveal={frames[value]} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: space.sm, paddingVertical: 2, flexGrow: 1 }}>
      {options.map(({ key, label }) => (
        <View key={key} onLayout={({ nativeEvent: { layout: { x, width } } }) => {
          if (width > 0) setFrames((last) => last[key]?.x === x && last[key]?.width === width ? last : { ...last, [key]: { x, width } });
        }}>
          <Chip testID={`${prefix}-${key}`} title={label} active={key === value} onPress={() => onChange(key)} />
        </View>
      ))}
    </RtlRail>
  );
}

export function Loading({ label, count = 4 }: { label: string; count?: number }) {
  return <View style={{ padding: space.lg, gap: space.md }}>
    <View accessible accessibilityLabel={label} accessibilityRole="progressbar" accessibilityState={{ busy: true }}
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
      <TeamBloom size={36} /><Txt kind="small" tone="soft" style={{ flexShrink: 1 }}>{label}</Txt>
    </View>
    <SkeletonList count={count} />
  </View>;
}

export function Problem({ message, retry }: { message: string; retry: () => void }) {
  const palette = usePalette();
  return (
    <View style={{ padding: space.lg }}>
      <StatePanel tone="problem" title="تعذّر التحميل" body={message} testID="supervisor-problem"
        icon={<RefreshCw size={24} color={palette.danger} aria-hidden />}
        action={<Button title="إعادة المحاولة" variant="ghost" onPress={retry} testID="supervisor-retry" />} />
    </View>
  );
}

/** A refresh that failed over figures already on screen: they stay, marked as not updated, with a retry (NC355-24). */
export function StaleProblem({ message, retry, testID }: { message: string; retry: () => void; testID?: string }) {
  return (
    <View testID={testID}>
      <Banner tone="warning" message={`لم يُحدَّث: ${message}`} action={{ title: "إعادة المحاولة", onPress: retry }} />
    </View>
  );
}

export function ListCard({ children, onPress, testID, label }: { children: ReactNode; onPress?: () => void; testID?: string; label?: string }) {
  const palette = usePalette();
  const style = { padding: space.md, gap: space.sm };
  // A card that is not pressed still names itself (a statement entry: «قسيمة إلى …: خرج 12»); the label is its description,
  // without grouping, so the buttons inside a decision card stay reachable (run 49069571760 read an empty description).
  if (!onPress) return <View testID={testID} accessibilityLabel={label}><Card style={style}>{children}</Card></View>;
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {({ pressed }) => <Card style={[style, pressed && { backgroundColor: palette.surfaceAlt, borderColor: palette.lineStrong }]}>{children}</Card>}
    </Pressable>
  );
}

export function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "success" | "danger" | "gold" }) {
  return (
    <View style={[rtlRow, { justifyContent: "space-between", columnGap: space.sm, flexWrap: "wrap" }]}>
      <Txt kind="small" tone="soft" style={{ flexShrink: 1 }}>{label}</Txt>
      <Txt kind={strong ? "body" : "small"} tone={tone ?? "ink"} numeric style={{ fontFamily: strong ? font.bold : font.regular, flexShrink: 1 }}>{value}</Txt>
    </View>
  );
}

/** «حصتي» on an order row, by the share state the server names (NC355-14, NC355-116). */
export function ShareRow({ row, hidden }: { row: ShareSource; hidden: boolean }) {
  const line = shareLine(row);
  return (
    <>
      <Line label={line.label} value={line.amount === null ? "لا حصة" : hidden ? "••••" : money(line.amount)}
        tone={line.amount === null ? undefined : "success"} />
      {!!line.note && <Txt kind="caption" tone="faint">{line.note}</Txt>}
    </>
  );
}

export function message(problem: unknown): string {
  return problem instanceof Error && problem.message ? problem.message : "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.";
}
