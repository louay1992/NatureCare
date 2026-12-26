// «هوية متجري»: her name, logo, cover and colour with the store's head drawn live above them, then her words and hours.
// Colours are NatureCare's five covers, each with ink that reads on it; a photo of hers is darkened under the words.
import React, { useRef, useState } from "react";
import { Image, Pressable, StyleSheet, View, type ScrollView } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { GradientFill, useReduceMotion } from "@naturecare/ui";
import { EASE_OUT } from "@naturecare/ui/src/curves";
import { NatureCareFlower } from "@naturecare/ui/src/Flower";
import { COVER_KEYS, IDENTITY_TITLES, SHOWCASE_COVERS, SHOWCASE_LIMITS, validHour, type ShowcaseIdentity } from "@naturecare/ui/src/showcase";
import { Button, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { Group } from "./OfferEditor";
import { PhotoField, useShowcasePhoto } from "./ShowcasePhotos";
import type { StoreDesk } from "./storeDesk";
import { LeaveAsk, StorePage, useLeaveAsk } from "./StoreWindow";

export function StoreIdentity({ desk, onClose }: { desk: StoreDesk; onClose: () => void }) {
  const colors = usePalette(), reduced = useReduceMotion();
  const [start] = useState(desk.draft.identity);
  const [next, setNext] = useState(start), [uploading, setUploading] = useState(0), [tried, setTried] = useState(false);
  const cover = useShowcasePhoto(next.cover_photo), logo = useShowcasePhoto(next.photo);
  const set = <K extends keyof ShowcaseIdentity>(key: K, value: ShowcaseIdentity[K]) => setNext(n => ({ ...n, [key]: value }));
  const busy = (on: boolean) => setUploading(n => n + (on ? 1 : -1));
  const from = next.reply_hours.from ?? "", to = next.reply_hours.to ?? "";
  const nameBad = next.display_name.trim() ? "" : "اكتبي اسم المتجر";
  const hoursBad = (from || to) && !(validHour(from) && validHour(to)) ? "اكتبي الساعتين مثل 09:00 و21:30، أو اتركيهما فارغتين." : "";
  const dirty = JSON.stringify(next) !== JSON.stringify(start);
  const leave = useLeaveAsk(dirty || uploading > 0), page = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const save = () => {
    if (uploading) return;
    // The first thing to fix comes into view: her name at the top, or the hours at the end.
    if (nameBad || hoursBad) { setTried(true); if (nameBad) page.current?.scrollTo({ y: 0, animated: !reduced }); else page.current?.scrollToEnd({ animated: !reduced }); return; }
    desk.commit(now => ({ ...now, identity: { ...next, display_name: next.display_name.trim(), bio: next.bio.trim(), welcome: next.welcome.trim(), reply_hours: from && to ? { from, to } : {} } }));
    desk.say({ ok: true, title: "حُفظت الهوية في المسوّدة", message: "يراها زبائنكِ بعد «نشر التغييرات»." });
    onClose();
  };
  return (
    <StorePage title="هوية متجري" testID="store-identity" scrollRef={page} footer={leave.asking
      ? <LeaveAsk title="حفظ المسوّدة" problem={nameBad || hoursBad || (uploading ? "تُرفع الصورة الآن. انتظريها لتُحفظ مع هويتكِ." : undefined)} onSave={save} onLeave={onClose} onStay={leave.stay} />
      : <Button title="حفظ المسوّدة" loading={uploading > 0} disabled={!dirty || uploading > 0} onPress={save} testID="showcase-identity-save"
        hint={uploading ? "تُرفع الصورة الآن" : dirty ? undefined : "لا تعديل بعد"} />}>
      <View style={{ gap: space.sm }}>
        <View testID="store-identity-preview" style={{ gap: space.sm }}>
          <View style={[rtlRow, { alignItems: "center", gap: space.sm }]}>
            {logo ? <Image source={{ uri: logo }} style={{ width: 44, height: 44, borderRadius: 22 }} /> : <NatureCareFlower size={44} />}
            <View style={{ flex: 1 }}><Txt kind="heading" numberOfLines={1}>{next.display_name || "اسم متجركِ"}</Txt>
              <Txt kind="caption" tone="brand">NatureCare</Txt></View>
          </View>
          <View style={{ height: 74, borderRadius: 18, overflow: "hidden" }}>
            {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} /> :
              <GradientFill colors={[SHOWCASE_COVERS[next.cover].from, SHOWCASE_COVERS[next.cover].to]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />}
          </View>
        </View>
        <Txt kind="caption" tone="soft">يظهر الاسم والشعار في رأس المتجر، والغلاف عند فتح معلومات المتجر. تصل التغييرات للزبائن بعد النشر.</Txt>
      </View>
      <Field label={IDENTITY_TITLES.display_name} value={next.display_name} onChangeText={t => set("display_name", t)} maxLength={SHOWCASE_LIMITS.name} error={nameBad && (tried || dirty) ? nameBad : undefined} testID="showcase-name" />
      <PhotoField kind="photo" path={next.photo} onChange={path => set("photo", path)} onBusy={busy} testID="showcase-photo" />
      <PhotoField kind="cover" path={next.cover_photo} onChange={path => set("cover_photo", path)} onBusy={busy} testID="showcase-cover-photo" />
      <Group label="لون الغلاف" note={next.cover_photo ? "يظهر حين تزيلين صورة الغلاف." : undefined}>
        <View style={[rtlRow, { gap: space.md, flexWrap: "wrap" }]} accessibilityRole="radiogroup" accessibilityLabel="لون الغلاف">
          {COVER_KEYS.map(key => {
            const tone = SHOWCASE_COVERS[key], on = next.cover === key;
            return (
              <Pressable key={key} onPress={() => set("cover", key)} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={`غلاف ${tone.label}`} testID={`showcase-cover-${key}`}
                style={({ pressed }) => [styles.hit, pressed && styles.pressed]}>
                <Ring active={on} reduced={reduced} style={[styles.swatch, { borderColor: on ? colors.gold : colors.line, borderWidth: on ? 3 : 1 }]}>
                  <GradientFill colors={[tone.from, tone.to]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />
                </Ring>
                <Txt kind="caption" tone={on ? "brand" : "soft"} style={{ textAlign: "center" }}>{tone.label}</Txt>
              </Pressable>
            );
          })}
        </View>
      </Group>
      <Field label={IDENTITY_TITLES.bio} value={next.bio} onChangeText={t => set("bio", t)} maxLength={SHOWCASE_LIMITS.bio} multiline hint={`${next.bio.length} من ${SHOWCASE_LIMITS.bio}`} />
      <Field label={IDENTITY_TITLES.welcome} value={next.welcome} onChangeText={t => set("welcome", t)} maxLength={SHOWCASE_LIMITS.welcome} multiline hint="أول ما يقرؤه الزبون تحت اسمكِ" />
      <Group label={IDENTITY_TITLES.reply_hours}>
        <View style={[rtlRow, { gap: space.md }]}>
          <View style={styles.fill}><Field label="من" ltr value={from} placeholder="09:00" maxLength={5} keyboardType="numbers-and-punctuation" onChangeText={t => set("reply_hours", { ...next.reply_hours, from: t.trim() })} /></View>
          <View style={styles.fill}><Field label="إلى" ltr value={to} placeholder="21:00" maxLength={5} keyboardType="numbers-and-punctuation" onChangeText={t => set("reply_hours", { ...next.reply_hours, to: t.trim() })} /></View>
        </View>
        {!!hoursBad && <Txt kind="small" tone={tried ? "danger" : "soft"} accessibilityLiveRegion="polite">{hoursBad}</Txt>}
      </Group>
    </StorePage>
  );
}

/** The chosen colour grows a little into its gold ring over 180 ms, in step with the cover's own cross-fade above. */
function Ring({ active, reduced, style, children }: { active: boolean; reduced: boolean; style: React.ComponentProps<typeof View>["style"]; children: React.ReactNode }) {
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: withTiming(active && !reduced ? 1.06 : 1, { duration: reduced ? 0 : 180, easing: EASE_OUT }) }] }), [active, reduced]);
  return <Animated.View style={[style, grow]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  hit: { minWidth: touch, alignItems: "center", gap: space.xs },
  pressed: { opacity: 0.72, transform: [{ scale: 0.96 }] },
  swatch: { width: touch, height: touch, borderRadius: radius.pill, overflow: "hidden" },
});
