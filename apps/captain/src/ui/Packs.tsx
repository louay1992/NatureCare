// Boxes and sachets in the stock section (docs/packs.ar.md, phase 4). A box and its sachets show as one card,
// «علب مغلقة + ظروف مفتوحة», with «تفكيك» and «تجميع». Each opens a sheet: how many boxes (stepper), what will be on
// hand after (a live preview), then confirm. The server checks again and answers with the pair's new numbers, or with
// why not (in Arabic, shown in the sheet; the pair's numbers are read again so the limits are current). On success the
// sheet closes, a toast says what changed, and the card's figures settle while one dot travels the way the stock went
// (PackPair in @naturecare/ui). Offline the card reads, and its actions say why they are off.
import React, { useCallback, useState } from "react";
import { Platform, View } from "react-native";
import * as Haptics from "expo-haptics";
import { BalanceShift, CountStepper, PackPair, type HapticHandler, type PackFlow } from "@naturecare/ui";
import { Button, Icon, Sheet, Text, UiContext, useTheme } from "./primitives";
import { Stagger } from "./motion";
import { api, NetworkError } from "../services/api";
import {
  boxesWord, packAfter, packBlock, packLimit, packPreview, sachetsWord, type PackAction, type PackState,
} from "../domain/packs";

const native = Platform.OS !== "web";

export function usePackHaptic(): HapticHandler {
  const { prefs } = React.useContext(UiContext);
  return useCallback((kind) => {
    if (!prefs.haptics || !native) return;
    if (kind === "success") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    else if (kind === "error" || kind === "warning") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    else void Haptics.selectionAsync().catch(() => {});
  }, [prefs.haptics]);
}

const held = (side: PackState["box"]) => Math.max(0, side.on_hand - side.free);

/** The pair's card in the stock list. */
export function PackCard({ pack, index, flow, readonly, onSide, onAction }: {
  pack: PackState;
  index: number;
  flow?: PackFlow | null;
  readonly: boolean;
  onSide: (which: "box" | "sachet") => void;
  onAction: (action: PackAction) => void;
}) {
  const { colors, s } = useTheme();
  const key = pack.sachet.id;
  const reasons = readonly ? ["بلا اتصال: التفكيك والتجميع يحتاجان الخادم"]
    : (["open", "assemble"] as const).map((a) => packBlock(pack, a)).filter(Boolean);
  const action = (a: PackAction, label: string) => {
    const off = readonly || packLimit(pack, a) === 0;
    return <Button testID={`pack-${a}-${key}`} label={label} icon={a === "open" ? "unpack" : "pack"} outline disabled={off}
      onPress={() => onAction(a)} style={{ flex: 1, minHeight: 48 }} />;
  };
  return (
    <Stagger index={index} group="stock">
      <View testID={`pack-card-${key}`} style={[s.card, { padding: 12, gap: 10 }]}>
        <View style={{ gap: 2 }}>
          <Text numberOfLines={2} style={{ fontWeight: "700", fontSize: 16, lineHeight: 24 }}>{pack.box.name}</Text>
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 20 }}>علب مغلقة + ظروف مفتوحة · العلبة {sachetsWord(pack.size)}</Text>
        </View>
        <PackPair ratio={`العلبة ${sachetsWord(pack.size)}`} flow={flow}
          box={{ label: "علب مغلقة", value: pack.box.free, note: held(pack.box) ? `محجوز ${held(pack.box)}` : undefined,
            onPress: () => onSide("box"), hint: "يفتح بطاقة العلبة وحركتها", testID: `pack-box-${key}` }}
          sachet={{ label: "ظروف مفتوحة", value: pack.sachet.free, note: held(pack.sachet) ? `محجوز ${held(pack.sachet)}` : undefined,
            onPress: () => onSide("sachet"), hint: "يفتح بطاقة الظرف وحركته", testID: `pack-sachet-${key}` }} />
        <View style={[s.row, { gap: 8 }]}>
          {action("open", "تفكيك")}
          {action("assemble", "تجميع")}
        </View>
        {reasons.map((r) => (
          <View key={r} style={[s.row, { gap: 6, alignItems: "flex-start" }]}>
            <Icon name="info" size={15} color={colors.muted} />
            <Text testID={`pack-reason-${key}`} style={{ flex: 1, color: colors.muted, fontSize: 13, lineHeight: 20 }}>{r}</Text>
          </View>
        ))}
      </View>
    </Stagger>
  );
}

const words: Record<PackAction, { title: string; verb: string; busy: string; rule: (size: number) => string }> = {
  open: { title: "تفكيك علب", verb: "تفكيك", busy: "جارٍ التفكيك…", rule: (n) => `كل علبة مغلقة تصير ${sachetsWord(n)} مفتوحة.` },
  assemble: { title: "تجميع ظروف في علب", verb: "تجميع", busy: "جارٍ التجميع…", rule: (n) => `كل ${sachetsWord(n)} حرة تصير علبة مغلقة.` },
};

/** How many boxes to open or assemble, what that leaves, and the confirmation. */
export function PackSheet({ pack: start, action, onClose, onDone }: {
  pack: PackState;
  action: PackAction;
  onClose: () => void;
  onDone: (after: PackState, boxes: number) => void;
}) {
  const { colors } = useTheme();
  const haptic = usePackHaptic();
  const [pack, setPack] = useState(start);
  const [boxes, setBoxes] = useState<number | null>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const w = words[action];
  const max = packLimit(pack, action);
  const n = boxes ?? 0;
  const problem = max === 0 ? packBlock(pack, action) : n < 1 ? "اختر علبة واحدة على الأقل" : n > max ? `الحد الآن ${boxesWord(max)}` : "";
  const shown = Math.min(Math.max(n, 1), Math.max(max, 1));
  const after = packAfter(pack, action, shown);
  const confirm = async () => {
    if (problem || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await api.packAction(pack.sachet.id, action, n);
      haptic("success");
      onDone(next, n);
    } catch (e) {
      haptic("warning");
      setError(e instanceof NetworkError ? "تعذّر الاتصال بالخادم؛ لم يتغيّر شيء." : e instanceof Error && e.message ? e.message : "تعذّر التنفيذ");
      // The numbers may have moved (an order reserved sachets meanwhile): the limits follow the server.
      try { setPack(await api.packState(pack.sachet.id)); } catch { /* the last numbers stay */ }
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet testID="pack-sheet" title={w.title} onClose={onClose} closeDisabled={busy}
      footer={<Button testID="pack-confirm" label={busy ? w.busy : `${w.verb} ${boxesWord(n || 1)}`} icon={action === "open" ? "unpack" : "pack"}
        disabled={!!problem || busy} onPress={() => void confirm()} />}>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 4 }}>
          <Text style={{ fontWeight: "700", fontSize: 16 }}>{pack.box.name}</Text>
          <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 22 }}>{w.rule(pack.size)}</Text>
        </View>
        <View style={{ gap: 6 }}>
          <CountStepper testID="pack-count" value={boxes} min={1} max={Math.max(1, max)} onChange={(v) => { setBoxes(v); setError(""); }} label="عدد العلب" unit="علبة"
            disabled={max === 0 || busy} invalid={!!problem && max > 0} onHaptic={haptic} />
          <Text style={{ color: problem ? colors.red : colors.muted, fontSize: 13, textAlign: "center" }} accessibilityLiveRegion="polite">
            {problem || `المتاح الآن حتى ${boxesWord(max)}`}
          </Text>
        </View>
        <View testID="pack-preview-card" style={{ gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.soft }}>
          <Text testID="pack-preview" accessibilityLiveRegion="polite" style={{ fontWeight: "700", fontSize: 16, lineHeight: 24 }}>{packPreview(pack, action, shown)}</Text>
          <BalanceShift label="علب مغلقة" before={String(pack.box.on_hand)} after={String(after.boxes)} tone={action === "assemble" ? "up" : "plain"} testID="pack-shift-box" />
          <BalanceShift label="ظروف مفتوحة" before={String(pack.sachet.on_hand)} after={String(after.sachets)} tone={action === "open" ? "up" : "plain"} testID="pack-shift-sachet" />
        </View>
        {error ? (
          <View testID="pack-error" accessibilityRole="alert" style={{ flexDirection: "row-reverse", gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.dangerFill }}>
            <Icon name="info" size={18} color={colors.red} />
            <Text style={{ flex: 1, color: colors.red, fontWeight: "700", lineHeight: 22 }}>{error}</Text>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}
