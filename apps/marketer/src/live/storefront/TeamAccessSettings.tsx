import React from "react";
import { Pressable, View } from "react-native";
import { CheckCircle2, FlipHorizontal2, Leaf, Orbit } from "lucide-react-native";
import { useDraft, type DraftField } from "@naturecare/ui";
import { Chip, Txt } from "../../design/kit";
import { useCorners, useJasmine, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { DraftSheet } from "./DraftSheet";
import { teamModes, type TeamAccess } from "./teamAccess";

const fields: DraftField<TeamAccess>[] = [
  { key: "mode", label: "الوصول إلى فريقي", show: v => teamModes[v.mode] },
  { key: "side", label: "جهة الاختصار", show: v => v.side === "left" ? "اليسار" : "اليمين" },
];
const options = [
  ["orbit", Orbit, "لمسة تفتح فريقي. اضغطي مطوّلاً واسحبي إلى الانضمام أو المسوّقات أو المالية ثم ارفعي إصبعكِ."],
  ["leaf", Leaf, "اسحبي الورقة للداخل قليلاً لمعاينة طلبات الانضمام، أو أبعد لفتح فريقي مباشرة."],
  ["flip", FlipHorizontal2, "انقري «الرئيسية» مرتين لفتح فريقي، و«الملخّص» مرتين للعودة. يبقى المتجر بلا اختصار عائم للفريق."],
] as const;
const jasmineHints = {
  orbit: "المسي الرمز لفتح فريقي، أو اضغطي مطوّلاً واسحبي إلى الانضمام أو المسوّقات أو المالية ثم ارفعي إصبعكِ.",
  leaf: "عند استخدام «الأصلي»، اسحبي الورقة قليلاً لمعاينة طلبات الانضمام أو أبعد لفتح فريقي. في «الياسمين» يبقى رمز فريقي في مكانه.",
  flip: "انقري «الرئيسية» مرتين لفتح فريقي، و«الملخّص» مرتين للعودة. يبقى رمز فريقي متاحاً أيضاً في «الياسمين».",
};

export function TeamAccessSettings({ current, close, save }: {
  current: TeamAccess; close: () => void; save: (next: TeamAccess) => Promise<void>;
}) {
  const c = usePalette();
  const corners = useCorners();
  const jasmine = useJasmine();
  const form = useDraft(current, fields, { save, fallbackError: "تعذّر حفظ طريقة الوصول. حاولي مجدداً." });
  const { draft, busy } = form;
  return <DraftSheet title="الوصول إلى فريقي" draft={form} onClose={close} applyTitle="اعتماد الطريقة"
    idle="يُحفظ اختياركِ لهذا الحساب على هذا الجهاز. يمكنكِ دائماً فتح فريقي من حسابي.">
    {jasmine && <Txt kind="small" tone="soft">في «الياسمين» يبقى رمز فريقي في مكانه مع كل الخيارات. اضغطي عليه مطوّلاً لفتح الاختصارات الثلاثة.</Txt>}
    <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
      {options.map(([mode, Icon, hint]) => {
        const active = mode === draft.mode;
        return <Pressable key={mode} testID={`access-${mode}`} accessibilityRole="radio" accessibilityState={{ checked: active }}
          disabled={busy} onPress={() => form.set({ ...draft, mode, side: mode === "flip" ? current.side : draft.side })}
          style={({ pressed }) => ({ flexDirection: "row-reverse", gap: space.md, alignItems: "center", padding: space.md,
            borderRadius: corners.lg, borderWidth: 1, borderColor: active ? c.brand : c.line, backgroundColor: active || pressed ? c.brandSoft : c.surface })}>
          <Icon size={24} color={c.brand} aria-hidden />
          <View style={{ flex: 1, gap: space.xs }}>
            <Txt style={{ fontFamily: font.bold }}>{teamModes[mode]}{mode === "orbit" ? " · الافتراضي" : ""}</Txt>
            <Txt kind="small" tone="soft">{jasmine ? jasmineHints[mode] : hint}</Txt>
          </View>
          {active && <CheckCircle2 size={20} color={c.brand} aria-hidden />}
        </Pressable>;
      })}
    </View>
    {draft.mode !== "flip" && <>
      <Txt kind="small" tone="soft">{jasmine ? "جهة الاختصار العائم في «الأصلي»" : "جهة الاختصار"}</Txt>
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row-reverse", gap: space.sm }}>
        {(["right", "left"] as const).map(side => <Chip key={side} radio title={side === "right" ? "اليمين" : "اليسار"}
          active={draft.side === side} disabled={busy} onPress={() => form.set({ ...draft, side })} />)}
      </View>
    </>}
  </DraftSheet>;
}
