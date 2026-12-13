// Shared pieces of the supervisor's screens: the screen header with Back, money, the status badge, the loading and
// problem states, and the list card. NatureCare's palette and type only (design/tokens through usePalette).
import React, { type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ChevronRight, RefreshCw } from "lucide-react-native";
import { StatePanel, SkeletonList } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { radius, space } from "../../design/tokens";
import { orderStatusLabel } from "../model";
import { shareLine, type ShareSource } from "./shareLine";

export const money = (n: number) => formatMoney(Number(n) || 0);

export function ScreenHeader({ title, subtitle, onBack, trailing, testID }: { title: string; subtitle?: string; onBack?: () => void; trailing?: ReactNode; testID?: string }) {
  const palette = usePalette();
  return (
    <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }}>
      {onBack && (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="رجوع" hitSlop={8} testID="supervisor-back"
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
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

const statusTone: Record<string, { fg: keyof ReturnType<typeof usePalette>; bg: keyof ReturnType<typeof usePalette> }> = {
  delivered: { fg: "success", bg: "successSoft" }, cancelled: { fg: "danger", bg: "dangerSoft" }, returned: { fg: "danger", bg: "dangerSoft" },
  no_answer: { fg: "warning", bg: "warningSoft" }, closed: { fg: "warning", bg: "warningSoft" }, other: { fg: "warning", bg: "warningSoft" },
  approved: { fg: "success", bg: "successSoft" }, pending: { fg: "warning", bg: "warningSoft" }, suspended: { fg: "danger", bg: "dangerSoft" },
};
const memberStatus: Record<string, string> = { approved: "مفعّلة", pending: "بانتظار قراركِ", suspended: "موقوفة", rejected: "مرفوضة" };

export function StatusPill({ status, member = false }: { status: string; member?: boolean }) {
  const palette = usePalette();
  const tone = statusTone[status] ?? { fg: "info", bg: "infoSoft" };
  return (
    <View style={{ paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: palette[tone.bg] }}>
      <Txt kind="caption" style={{ color: palette[tone.fg] }}>{member ? memberStatus[status] ?? status : orderStatusLabel(status)}</Txt>
    </View>
  );
}

export function Loading({ label, count = 4 }: { label: string; count?: number }) {
  return <View accessibilityLabel={label} style={{ padding: space.lg }}><SkeletonList count={count} /></View>;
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
  const style = { backgroundColor: palette.surface, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, padding: space.md, gap: 6 };
  // A card that is not pressed still names itself (a statement entry: «قسيمة إلى …: خرج 12»); the label is its description,
  // without grouping, so the buttons inside a decision card stay reachable (run 49069571760 read an empty description).
  if (!onPress) return <View testID={testID} accessibilityLabel={label} style={style}>{children}</View>;
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [style, pressed && { backgroundColor: palette.surfaceAlt, transform: [{ scale: 0.985 }] }]}>
      {children}
    </Pressable>
  );
}

export function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "success" | "danger" | "gold" }) {
  return (
    <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: space.sm }}>
      <Txt kind="small" tone="soft">{label}</Txt>
      <Txt kind={strong ? "body" : "small"} tone={tone ?? "ink"} numeric style={strong ? { fontWeight: "700" } : undefined}>{value}</Txt>
    </View>
  );
}

/** «حصتي» on an order row, by the share state the server names (NC355-14, NC355-116). */
export function ShareRow({ row, hidden }: { row: ShareSource; hidden: boolean }) {
  const line = shareLine(row);
  if (line.amount === null) return <Line label={line.label} value={line.note ?? ""} />;
  return (
    <>
      <Line label={line.label} value={hidden ? "••••" : money(line.amount)} tone="success" />
      {!!line.note && <Txt kind="caption" tone="faint">{line.note}</Txt>}
    </>
  );
}

export function message(problem: unknown): string {
  return problem instanceof Error && problem.message ? problem.message : "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.";
}
