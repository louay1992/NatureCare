// «قصة إنجازي»: what a reached goal was, in her own record: when it began and when she arrived, what made it, and the
// stations she passed with their days. Sharing is her choice and carries no figure of her income unless she switches
// «أضيف الرقم» on (off every time the sheet opens); it never carries her reason or a customer's name.
import React, { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Flag, Share2 } from "lucide-react-native";
import { shareText, textShareNotice } from "../share/shareText";
import { useToast } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { maskMoney } from "../storefront/club";
import { tabular } from "../storefront/ClubParts";
import { rtlRow, Sheet } from "../storefront/controls";
import { calendarDay, instantDay, milestoneTitle, storyLines, storyText, type PersonalGoal } from "./model";
import { GoalArrivalArt, SwitchRow } from "./parts";

export function GoalStorySheet({ goal, today, hidden, onClose }: { goal: PersonalGoal; today: string; hidden: boolean; onClose: () => void }) {
  const c = usePalette();
  const s = useStyles();
  const toast = useToast();
  const [withFigure, setWithFigure] = useState(false);
  const [busy, setBusy] = useState(false);
  const money = goal.metric === "profit";
  const mask = (text: string) => maskMoney(text, hidden && money);
  const text = storyText(goal, withFigure);
  function share() {
    if (busy) return;
    setBusy(true);
    // Called inside the tap (iOS Safari). Closing the share sheet is not a failure; a browser without one copies the text.
    void shareText(text).then((result) => {
      setBusy(false);
      if (result === "copied") toast.show({ title: textShareNotice(result) ?? "", meaning: "done" });
      else if (result === "failed" || result === "unavailable")
        // The quote below is selectable on every platform, so the way out she is given really works.
        toast.show({ title: "تعذّرت المشاركة من هذا الجهاز", message: Platform.OS === "web" ? "حدّدي النص من الأعلى وانسخيه." : "اضغطي مطوّلاً على النص في الأعلى لنسخه.", meaning: "attention" });
    });
  }
  return (
    <Sheet title="قصة إنجازي" onClose={onClose} expanded footer={<Button title="مشاركة" icon={Share2} loading={busy} onPress={share} hint="يفتح المشاركة بالنص المعروض" />}>
      <View style={s.hero}>
        <GoalArrivalArt icon={goal.icon} reached height={120} entered reduced />
        <Txt kind="title" accessibilityRole="header" style={s.center} testID="goal-story-title">{goal.title}</Txt>
        {!!goal.reason && <Txt kind="small" tone="soft" style={s.center}>{goal.reason}</Txt>}
      </View>
      <View style={s.lines} testID="goal-story-lines">
        {storyLines(goal, today).map((line) => <Txt key={line} kind="body" style={tabular}>{mask(line)}</Txt>)}
      </View>
      {!!goal.events.length && (
        <View style={s.stations}>
          <Txt kind="small" tone="soft" accessibilityRole="header" style={s.bold}>محطات الطريق</Txt>
          {goal.events.map((event) => (
            <View key={event.kind} style={s.station}>
              <Flag size={15} color={event.kind === "reached" ? c.goldInk : c.brand} strokeWidth={1.9} aria-hidden />
              <Txt kind="small" style={s.flex}>{milestoneTitle(event.kind)}</Txt>
              <Txt kind="caption" tone="soft" style={tabular}>{calendarDay(instantDay(event.at), today)}</Txt>
            </View>
          ))}
        </View>
      )}
      <View style={s.share}>
        <Txt kind="small" tone="soft" accessibilityRole="header" style={s.bold}>مشاركة اختيارية</Txt>
        <SwitchRow title="أضيف الرقم" detail={withFigure ? "يظهر في النص ما حققتِه." : "مطفأ: النص بلا أي رقم من دخلكِ."} value={withFigure} onChange={setWithFigure} />
        {/* The label sits on the text itself (not on a focusable box around it), so the text stays selectable. */}
        <View style={s.quote}>
          <Txt kind="small" style={tabular} selectable accessibilityLabel={`النص الذي سيُشارَك: ${mask(text)}`} testID="goal-story-text">{mask(text)}</Txt>
        </View>
        <Txt kind="caption" tone="soft">لا يُشارَك سببكِ الخاص ولا اسم أي عميل.</Txt>
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  center: { textAlign: "center" },
  hero: { alignItems: "center", gap: space.xs, paddingVertical: space.sm },
  lines: { gap: space.xs, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.goldSoft },
  stations: { gap: space.xs },
  station: { ...rtlRow, gap: space.sm, minHeight: 30 },
  share: { gap: space.sm, paddingTop: space.md, borderTopWidth: 1, borderColor: c.line },
  quote: { padding: space.md, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1, borderColor: c.line, backgroundColor: c.surfaceAlt },
}));
