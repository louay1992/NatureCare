// Pieces «طلباتي» and the order screen share: a stage told in words with its icon (never colour alone), the page's
// header with its way back, the line that says what is shown from the device while offline, the status line a screen
// reader hears when an order changes, and the QR code of an order's link.
import React, { useMemo } from "react";
import { View, type TextStyle, type ViewStyle } from "react-native";
import { ArrowRight, Bike, CalendarCheck, CalendarClock, CircleCheck, CircleX, Clock, Package, PhoneMissed, PhoneOff, ReceiptText, Store, TriangleAlert,
  Truck, Undo2, WifiOff } from "lucide-react-native";
import makeQr from "qrcode-generator";
import { QrCode } from "@naturecare/ui/src/QrCode";
import { meaningColors, useUITheme } from "@naturecare/ui/src/theme";
import { damascusTime } from "./format";
import { stageLook, type Stage, type StageIcon } from "./orders";
import { IconButton, PrimaryButton, T, rtlRow } from "./ui";

/** Amounts, order numbers and hours keep their width as they change (a refresh never shifts a column). */
export const tabular: TextStyle = { fontVariant: ["tabular-nums"] };

const ICONS: Record<StageIcon, typeof Clock> = {
  clock: Clock, package: Package, "calendar-check": CalendarCheck, "calendar-clock": CalendarClock, bike: Bike, "phone-missed": PhoneMissed,
  "phone-off": PhoneOff, truck: Truck, store: Store, alert: TriangleAlert, check: CircleCheck, undo: Undo2, x: CircleX, receipt: ReceiptText,
};

const MIRRORED = new Set<StageIcon>(["bike", "truck", "undo"]);

export function StageIconGlyph({ stage, size = 18, color }: { stage: Stage; size?: number; color?: string }) {
  const theme = useUITheme();
  const look = stageLook(stage);
  const Icon = ICONS[look.icon];
  const icon = <Icon size={size} color={color ?? meaningColors(theme, look.tone).ink} />;
  // What moves or turns back faces the way right-to-left reads (forward is to the left).
  return MIRRORED.has(look.icon) ? <View style={{ transform: [{ scaleX: -1 }] }}>{icon}</View> : icon;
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
  title: string; subtitle?: string; back: () => void; backLabel?: string; children?: React.ReactNode; testID?: string;
}) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { gap: 10, paddingVertical: 8, alignItems: "center" }]}>
      <IconButton label={backLabel} onPress={back} testID={testID ? `${testID}-back` : undefined}><ArrowRight size={22} color={theme.ink} /></IconButton>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={20} bold accessibilityRole="header" numberOfLines={1} style={tabular}>{title}</T>
        {!!subtitle && <T size={13} color={theme.inkSoft} numberOfLines={1}>{subtitle}</T>}
      </View>
      {children}
    </View>
  );
}

/** Shown from what the device kept, because the server could not be reached. */
export function StaleLine({ at, retry, testID }: { at: string | null; retry: () => void; testID?: string }) {
  const theme = useUITheme();
  return (
    <View testID={testID} accessibilityLiveRegion="polite"
      style={{ backgroundColor: theme.goldSoft, borderRadius: theme.radius.md, padding: 12, gap: 8 }}>
      <View style={[rtlRow, { gap: 8, alignItems: "flex-start" }]}>
        <WifiOff size={18} color={theme.goldInk} />
        <T size={13} color={theme.goldInk} style={{ flex: 1 }}>
          دون اتصال. هذا آخر ما حفظناه على جهازك{at ? `، الساعة ${damascusTime(at)}` : ""}، وقد يكون تغيّر.
        </T>
      </View>
      <PrimaryButton tone="soft" label="حاول مجدداً" onPress={retry} testID={testID ? `${testID}-retry` : undefined} />
    </View>
  );
}

/** What a screen reader hears when the order changes: one sentence, politely, kept off the screen so nothing moves. */
const offscreen: ViewStyle = { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0, left: 0, top: 0 };
export function StatusLine({ text, testID }: { text: string | null; testID?: string }) {
  return (
    <View style={offscreen} pointerEvents="none" accessibilityLiveRegion="polite" role="status" testID={testID}>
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
