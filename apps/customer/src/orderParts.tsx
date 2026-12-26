// Pieces «طلباتي» and the order screen share: a stage told in words with its icon (never colour alone), the page's
// header with its way back, the line that says what is shown from the device while offline, the status line a screen
// reader hears when an order changes, and the QR code of an order's link.
import React, { useEffect, useMemo } from "react";
import { AccessibilityInfo, Platform, View, type TextStyle, type ViewStyle } from "react-native";
import { Bike, CalendarCheck, CalendarClock, ChevronRight, CircleCheck, CircleX, Clock, DoorClosed, MessageCircle, MessageSquareText, Package, PhoneMissed, PhoneOff, ReceiptText, Store, TriangleAlert,
  Truck, Undo2, WifiOff } from "lucide-react-native";
import makeQr from "qrcode-generator";
import { QrCode } from "@naturecare/ui/src/QrCode";
import { meaningColors, useUITheme } from "@naturecare/ui/src/theme";
import { savedAt } from "./format";
import { leaf } from "./identity";
import { STEPS, stageLook, type Stage, type StageIcon } from "./orders";
import { IconButton, Press, PrimaryButton, T, rtlRow } from "./ui";

/** Amounts, order numbers and hours keep their width as they change (a refresh never shifts a column). */
export const tabular: TextStyle = { fontVariant: ["tabular-nums"] };

export type EventIcon = StageIcon | "note" | "chat";
const ICONS: Record<EventIcon, typeof Clock> = {
  note: MessageSquareText, chat: MessageCircle,
  clock: Clock, package: Package, "calendar-check": CalendarCheck, "calendar-clock": CalendarClock, bike: Bike, "phone-missed": PhoneMissed,
  "phone-off": PhoneOff, "door-closed": DoorClosed, truck: Truck, store: Store, alert: TriangleAlert, check: CircleCheck, undo: Undo2, x: CircleX, receipt: ReceiptText,
};

const MIRRORED = new Set<EventIcon>(["bike", "truck", "undo"]);

export function StageIconGlyph({ stage, size = 18, color }: { stage: Stage; size?: number; color?: string }) {
  const theme = useUITheme();
  const look = stageLook(stage);
  return <EventGlyph name={look.icon} size={size} color={color ?? meaningColors(theme, look.tone).ink} />;
}

export function EventGlyph({ name, size, color }: { name: EventIcon; size: number; color: string }) {
  const Icon = ICONS[name];
  const icon = <Icon size={size} color={color} strokeWidth={2.2} />;
  // What moves or turns back faces the way right-to-left reads (forward is to the left).
  return MIRRORED.has(name) ? <View style={{ transform: [{ scaleX: -1 }] }}>{icon}</View> : icon;
}

/** An order's state as a tag: its icon and two or three words on their meaning's own colour, in the leaf's shape. */
export function StageTag({ stage, label, testID }: { stage: Stage; label: string; testID?: string }) {
  const theme = useUITheme();
  const c = meaningColors(theme, stageLook(stage).tone);
  return (
    <View testID={testID} style={[rtlRow, { gap: 6, minHeight: 32, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: c.fill, flexShrink: 0, ...leaf(12) }]}>
      <StageIconGlyph stage={stage} size={16} />
      <T size={13} bold color={c.ink} numberOfLines={1}>{label}</T>
    </View>
  );
}

/** Where an order on its way stands, of the four steps every order takes. The one it is at wears gold; the words are said
 *  by the tag, so the line itself is not read. */
export function StepLine({ step, testID }: { step: number; testID?: string }) {
  const theme = useUITheme();
  return (
    <View testID={testID} aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[rtlRow, { gap: 4 }]}>
      {STEPS.map((label, i) => (
        <View key={label} style={{ flex: 1, gap: 4 }}>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: i + 1 < step ? theme.brand : i + 1 === step ? theme.gold : theme.line }} />
          <T size={12} bold={i + 1 === step} center numberOfLines={1} color={i + 1 === step ? theme.ink : theme.inkSoft}>{label}</T>
        </View>
      ))}
    </View>
  );
}

/** A stage on a card: its icon in a soft disc of its meaning, and the server's sentence beside it. */
export function StageLine({ stage, label, testID }: { stage: Stage; label: string; testID?: string }) {
  const theme = useUITheme();
  const c = meaningColors(theme, stageLook(stage).tone);
  return (
    <View style={[rtlRow, { gap: 8, alignItems: "flex-start" }]} testID={testID}>
      <View importantForAccessibility="no-hide-descendants" aria-hidden
        style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.fill, alignItems: "center", justifyContent: "center" }}>
        <StageIconGlyph stage={stage} size={16} />
      </View>
      <T size={14} bold color={c.ink} style={{ flex: 1, paddingTop: 2 }} numberOfLines={2}>{label}</T>
    </View>
  );
}

export function PageHeader({ title, subtitle, back, backLabel = "رجوع", children, testID }: {
  title: string; subtitle?: string; /** Absent on a tab's first page. */ back?: () => void; backLabel?: string; children?: React.ReactNode; testID?: string;
}) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { gap: 10, paddingVertical: 8, alignItems: "center" }]}>
      {!!back && <IconButton label={backLabel} onPress={back} testID={testID ? `${testID}-back` : undefined}><ChevronRight size={22} color={theme.ink} /></IconButton>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={20} bold accessibilityRole="header" numberOfLines={1} style={tabular}>{title}</T>
        {!!subtitle && <T size={13} color={theme.inkSoft} numberOfLines={2}>{subtitle}</T>}
      </View>
      {children}
    </View>
  );
}

/** Shown from what the device kept, because the server could not be reached. `compact`: one line and a small retry,
 *  for the bar at the bottom of a screen. */
export function StaleLine({ at, retry, compact, offline = true, testID }: { at: string | null; retry: () => void; compact?: boolean; /** False: the server was reached and could not answer. */ offline?: boolean; testID?: string }) {
  const theme = useUITheme();
  const words = `${offline ? "دون اتصال" : "تعذّر التحديث الآن"}. هذا آخر ما حفظناه على جهازك${at ? `، ${savedAt(at)}` : ""}، وقد يكون تغيّر.`;
  if (compact) return (
    <View testID={testID} accessibilityLiveRegion="polite"
      style={[rtlRow, { gap: 8, backgroundColor: theme.goldSoft, borderRadius: theme.radius.md, paddingHorizontal: 12, paddingVertical: 4 }]}>
      <WifiOff size={16} color={theme.goldInk} />
      <T size={12} color={theme.goldInk} style={{ flex: 1 }}>{words}</T>
      <Press onPress={retry} label="حاول مجدداً" testID={testID ? `${testID}-retry` : undefined} style={{ paddingHorizontal: 6 }}>
        <T size={13} bold color={theme.goldInk} style={{ textDecorationLine: "underline" }}>حاول مجدداً</T>
      </Press>
    </View>
  );
  return (
    <View testID={testID} accessibilityLiveRegion="polite"
      style={{ backgroundColor: theme.goldSoft, borderRadius: theme.radius.md, padding: 12, gap: 8 }}>
      <View style={[rtlRow, { gap: 8, alignItems: "flex-start" }]}>
        <WifiOff size={18} color={theme.goldInk} />
        <T size={13} color={theme.goldInk} style={{ flex: 1 }}>{words}</T>
      </View>
      <PrimaryButton tone="soft" label="حاول مجدداً" onPress={retry} testID={testID ? `${testID}-retry` : undefined} />
    </View>
  );
}

/** What a screen reader hears when the order changes: one sentence, politely. On the web it sits in a visually hidden
 *  live region (clipped to one pixel, never `opacity: 0`, which some readers skip), so nothing on screen moves; on a
 *  phone the system reads it out (announceForAccessibility). */
const visuallyHidden = { position: "absolute", width: 1, height: 1, margin: -1, padding: 0, overflow: "hidden", borderWidth: 0,
  clip: "rect(0 0 0 0)", clipPath: "inset(50%)", whiteSpace: "nowrap" } as unknown as ViewStyle;
export function StatusLine({ text, testID }: { text: string | null; testID?: string }) {
  useEffect(() => {
    if (text && Platform.OS !== "web") AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  return (
    <View style={visuallyHidden} pointerEvents="none" accessibilityLiveRegion="polite" role="status" testID={testID}>
      <T size={12}>{text ?? ""}</T>
    </View>
  );
}

/** The order's link as a QR code (dark on white, with its quiet zone), and in words beside it. */
export function OrderQr({ link, orderNo, size = 120 }: { link: string; orderNo: string; size?: number }) {
  const theme = useUITheme();
  const matrix = useMemo(() => {
    const code = makeQr(0, "M");
    code.addData(link, "Byte");
    code.make();
    const n = code.getModuleCount();
    return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => code.isDark(y, x)));
  }, [link]);
  return (
    <View style={[rtlRow, { gap: 14, alignItems: "center", flexWrap: "wrap" }]} testID="receipt-qr">
      <QrCode matrix={matrix} size={size} label={`رمز QR يفتح الطلب رقم ${orderNo}`} style={{ borderRadius: 8, overflow: "hidden" }} />
      <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
        <T size={13} color={theme.inkSoft}>رقم الطلب</T>
        <T size={22} bold style={tabular} testID="receipt-qr-number">{orderNo}</T>
        <T size={12} color={theme.inkSoft}>امسح الرمز لفتح هذا الطلب، أو افتحه من الرابط:</T>
        <T size={12} color={theme.ink} selectable style={{ writingDirection: "ltr", textAlign: "right" } as TextStyle}>{link}</T>
      </View>
    </View>
  );
}
