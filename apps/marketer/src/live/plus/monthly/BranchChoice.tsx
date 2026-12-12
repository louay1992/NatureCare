import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { CheckCircle2, Circle } from "lucide-react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { ActionPressable } from "../../../design/ActionPressable";
import { Button, Txt } from "../../../design/kit";
import { themedStyles, usePalette } from "../../../design/Theme";
import { shadow, space } from "../../../design/tokens";
import { taskProgress } from "./journeyModel";
import type { MonthlyAction, MonthlyTask } from "./api";
import type { BloomSound } from "./BloomSound";

function Criterion({ task, hidden }: { task: MonthlyTask; hidden: boolean }) {
  const { target, singleOrder } = taskProgress(task, hidden);
  const scope = [task.product_name, task.province, task.offer_names?.join("، ")].filter(Boolean).join(" · ");
  return <>
    <Txt kind="body">{task.title}</Txt>
    <Txt kind="small" tone="brand">{singleOrder ? "صافي طلب واحد · " : ""}{target}{scope ? " · " + scope : ""}</Txt>
    {!!task.description && <Txt kind="small" tone="soft">{task.description}</Txt>}
  </>;
}

export function BranchChoice({ task, alternative, hidden, selected, select, pending, reduced, confirm }: {
  task: MonthlyTask; alternative: MonthlyTask; hidden: boolean; selected: 0 | 1; select: (index: 0 | 1) => void;
  pending: MonthlyAction | null; reduced: boolean; confirm: () => void;
}) {
  const s = useStyles();
  const c = usePalette();
  const choosing = !!pending?.startsWith("choose_");
  return <Animated.View entering={reduced ? undefined : FadeIn.duration(230)} style={s.card} testID="monthly-activity-card">
    <Txt kind="heading" accessibilityRole="header">اختاري مساركِ</Txt>
    <Txt kind="small" tone="soft">حرّكي الزهرة أو اضغطي على مسار. الجائزة نفسها في الحالتين.</Txt>
    <View style={s.stack}>
      {([0, 1] as const).map(index => {
        const chosen = selected === index;
        const route = index === 0 ? task : alternative;
        const label = [chosen ? "المسار المحدد" : "اختيار المسار", route.title, taskProgress(route, hidden).target,
          route.product_name, route.province, route.offer_names?.join("، "), route.description].filter(Boolean).join("، ");
        return <ActionPressable key={index} accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ selected: chosen }} disabled={!!pending}
          testID={"monthly-choice-" + index} onPress={() => select(index)} style={({ pressed }) => [s.row, chosen && s.chosen, pressed && s.pressed]}>
          {chosen ? <CheckCircle2 size={21} color={c.brand} /> : <Circle size={21} color={c.gold} />}
          <View style={s.content}><Criterion task={route} hidden={hidden} /></View>
        </ActionPressable>;
      })}
    </View>
    <Txt kind="small">يبدأ احتساب المسار عند التثبيت. لا يمكن تغييره إلا عند نفاد المنتج وتوفّر بديل.</Txt>
    <Button title={selected === 0 ? "تثبيت المسار الأول" : "تثبيت المسار الثاني"} testID="monthly-confirm-choice" onPress={confirm} sound={null}
      disabled={!!pending && !choosing} loading={choosing} />
  </Animated.View>;
}

export function RescueChoice({ task, hidden, busy, confirm, sound }: {
  task: MonthlyTask; hidden: boolean; busy: boolean; confirm: () => void; sound: BloomSound;
}) {
  const [review, setReview] = useState(false);
  const s = useStyles();
  return <View style={s.stack}>
    <Txt tone="warning" kind="small">نفد المنتج. يمكنكِ اعتماد بديل مع الاحتفاظ بالجائزة نفسها.</Txt>
    {review && <>
      <Criterion task={task} hidden={hidden} />
      <Txt kind="small">يبدأ احتساب البديل من لحظة التأكيد. لا يمكنكِ الرجوع إلى المسار السابق.</Txt>
      <Button title="تأكيد الانتقال للبديل" testID="monthly-confirm-rescue" sound={null} disabled={busy} onPress={confirm} />
    </>}
    <Button title={review ? "الاحتفاظ بمهمتي" : "راجعي البديل"} testID="monthly-review-rescue" variant="secondary"
      small sound={null} disabled={busy} onPress={() => { sound.play("tap"); setReview(!review); }} />
  </View>;
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  card: { ...shadow.card, backgroundColor: c.surface, padding: space.md, borderRadius: corners.lg, gap: space.sm },
  stack: { gap: space.sm },
  content: { flex: 1, minWidth: 0, gap: space.xs },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: space.sm, padding: space.md, borderRadius: corners.md,
    borderWidth: 1, borderColor: c.line },
  pressed: { opacity: 0.77 },
  chosen: { borderColor: c.brand, backgroundColor: c.surfaceAlt },
}));
