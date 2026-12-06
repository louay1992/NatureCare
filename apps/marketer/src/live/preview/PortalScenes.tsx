// The preview bar's gallery of the Plus portal's scenes (owner's brief 1.2 §10, preview builds only): each chip plays
// its scene on the flower itself, from its kept place, so a scene can be judged where it really lives. The list stays
// open between scenes; the last one played stays marked.
import React, { useState } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import type { SceneId } from "@naturecare/ui";
import { Chip, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { galleryScenes, galleryTosses, playPortalScene, playPortalToss, sceneLabels, tossLabels, type TossKind } from "./portalScenes";

export function PortalScenes() {
  const reduced = useReducedMotion();
  const [last, setLast] = useState<SceneId | TossKind | null>(null);
  return (
    <View style={{ gap: space.xs, paddingBottom: space.xs }} testID="portal-scenes">
      <Txt kind="caption" tone="soft">
        {reduced
          ? "«تقليل الحركة» مفعّل في الهاتف، فلا يتحرك الشعار. أوقفيه من إعدادات الهاتف لمعاينة الحركات."
          : "تعمل فوق الرئيسية والمنتجات وطلباتي وحسابي، من مكان الشعار المحفوظ. وللرمي باليد: اضغطي مطوّلاً على الشعار ثم اسحبيه وأفلتيه بسرعة."}
      </Txt>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", columnGap: space.xs }}>
        {galleryScenes.map((id) => (
          <Chip key={id} title={sceneLabels[id]} active={last === id} disabled={reduced}
            onPress={() => { setLast(id); playPortalScene(id); }} />
        ))}
        {galleryTosses.map((kind) => (
          <Chip key={kind} title={tossLabels[kind]} active={last === kind} disabled={reduced}
            onPress={() => { setLast(kind); playPortalToss(kind); }} />
        ))}
      </View>
    </View>
  );
}
