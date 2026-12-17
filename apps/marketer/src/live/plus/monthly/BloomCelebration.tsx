import React from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { ChevronLeft, Gift, X } from "lucide-react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { PumpCounter, ToastLayer } from "@naturecare/ui";
import { ActionPressScope } from "../../../design/ActionPressable";
import { BrandLoading } from "../../../design/BrandLoading";
import { formatDate } from "../../../design/format";
import { Button, Txt } from "../../../design/kit";
import { themedStyles, usePalette } from "../../../design/Theme";
import { space, touch } from "../../../design/tokens";
import type { MonthlyActivity } from "./api";
import { BloomArtwork } from "./BloomArtwork";
import { BloomMute, type BloomSound } from "./BloomSound";
import { prizeAmount, prizeTerms, prizeText, receiptText, ticketNumber } from "./journeyModel";

type Scene = "step" | "prize" | "win";

export function BloomCelebration({ activity, scene, hidden, sound, reduced, busy, error, close, claim, verify, back }: {
  activity: MonthlyActivity;
  scene: Scene;
  hidden: boolean;
  sound: BloomSound;
  reduced: boolean;
  busy: boolean;
  error?: string;
  close: () => void;
  claim: () => void;
  verify: () => void;
  back: () => void;
}) {
  const s = useStyles();
  const c = usePalette();
  const { campaign, completed_count: count, next, reward } = activity;
  if (!campaign || (scene !== "step" && !reward)) return null;
  const kind = reward?.kind ?? "points";
  const amount = reward ? prizeAmount(reward) : 0;
  const step = scene === "step";
  const win = scene === "win";
  const title = step ? "أحسنتِ، اكتملت المهمة" : win ? "تم استلام الجائزة" : "جائزتكِ جاهزة";
  const terms = reward && scene === "prize" ? prizeTerms(reward, hidden) : "";
  const countUp = win && !hidden && (kind === "points" || kind === "cash") && amount < 10000000 && Number.isInteger(amount);
  const number = ticketNumber(next?.position ?? count + 1);
  // The Android dialog is a separate surface. Its controls must be visible even
  // if an entering worklet misses the first frame when the scratch card unmounts.
  const nativeDialog = Platform.OS === "android";
  const animateChildren = !nativeDialog && !reduced;
  return <Modal transparent visible statusBarTranslucent animationType={nativeDialog && !reduced ? "fade" : "none"} onRequestClose={() => { if (!busy) close(); }}>
    <ActionPressScope.Provider value={false}>
      <Animated.View entering={animateChildren ? FadeIn.duration(150) : undefined} style={s.veil}>
        <Animated.View accessibilityViewIsModal testID={"monthly-bloom-" + scene} style={s.panel}
          entering={animateChildren ? FadeInDown.duration(240) : undefined}>
          <ScrollView bounces={false} style={s.scroll} keyboardShouldPersistTaps="handled">
            <View>
              <BloomArtwork scene={scene} completed={count} total={campaign.step_count} kind={kind}
                onScatter={() => sound.play("petals")} disabled={busy} reduced={reduced} />
              <View style={s.mute}><BloomMute sound={sound} /></View>
              <Pressable testID="monthly-bloom-close" style={({ pressed }) => [s.close, pressed && s.pressed]} accessibilityLabel="إغلاق" accessibilityRole="button"
                disabled={busy} onPress={close}><X size={21} color={c.onHero} /></Pressable>
            </View>
            <View style={s.copy}>
              <Txt kind="title" accessibilityRole="header" style={s.center}>{title}</Txt>
              {step ? <>
                <Txt kind="heading" tone="brand" style={s.center}>المهمة {ticketNumber(count)} من {ticketNumber(campaign.step_count)}</Txt>
                <Txt style={s.center} tone="soft">{next ? next.alternative
                  ? "امسحي الغطاء واختاري مساركِ. يبدأ الاحتساب بعد تثبيت اختياركِ."
                  : "امسحي الغطاء الذهبي لكشف المهمة " + number + ". يبدأ احتسابها بعد فتحها."
                  : "اكتملت زهرتكِ! امسحي الغطاء الذهبي، ثم أكّدي استلام جائزتكِ."}</Txt>
              </> : reward && <>
                {!hidden && <Txt kind="body" style={s.center}>{reward.label}</Txt>}
                {countUp ? <View accessible accessibilityLabel={prizeText(kind, amount, false)} style={s.figure}>
                  <PumpCounter value={amount} color={c.brand} size={31} currency={false} still={reduced} accessible={false} />
                  <Txt kind="heading" tone="brand">{kind === "cash" ? "ل.س" : "نقطة"}</Txt>
                </View> : <Txt kind="heading" style={s.center} tone="brand">{prizeText(kind, amount, hidden)}</Txt>}
                {win ? <Txt style={s.center}>{receiptText(reward, hidden)}</Txt>
                  : <>
                    <Txt style={s.center} kind="small" tone="soft">أكّدي الاستلام قبل {formatDate(campaign.claim_until)} بتوقيت دمشق</Txt>
                    {!!terms && <Txt style={s.center} kind="small">{terms}</Txt>}
                  </>}
              </>}
            </View>
          </ScrollView>
          <View style={s.footer}>
            {step ? <Button title={next ? "اكشفي المهمة " + number : "اكتشفي جائزتكِ"} testID="monthly-completion-continue"
              sound={null} onPress={close} icon={ChevronLeft} /> : win ? <>
              <Button title="عرض الإيصال" testID="monthly-bloom-receipt" sound={null} onPress={close} />
              <Button title="العودة إلى مكافآتي" variant="ghost" small sound={null} onPress={back} />
            </> : <>
              {!!error && <Txt kind="small" tone="danger" accessibilityRole="alert" style={s.center}>{error}</Txt>}
              <Button title={error ? "إعادة المحاولة" : "استلمي جائزتك"} testID="monthly-activity-claim" icon={Gift}
                sound={null} loading={busy} loadingIcon={<BrandLoading compact quiet size={20} />} onPress={claim} />
              <Button title={error ? "تحقّقي من الاستلام" : "لاحقاً"} variant="ghost" small sound={null} disabled={busy} onPress={error ? verify : close} />
            </>}
          </View>
        </Animated.View>
      </Animated.View>
      <ToastLayer />
    </ActionPressScope.Provider>
  </Modal>;
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  veil: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.scrim, paddingHorizontal: space.md },
  panel: { maxHeight: "90%", width: "100%", maxWidth: 388, borderRadius: corners.lg, backgroundColor: c.surface, overflow: "hidden" },
  scroll: { flexShrink: 1, flexGrow: 0 },
  copy: { gap: space.sm, alignItems: "center", paddingHorizontal: space.lg, paddingVertical: space.md },
  center: { textAlign: "center" },
  figure: { flexDirection: "row-reverse", gap: space.sm, alignItems: "center", justifyContent: "center", flexWrap: "wrap" },
  pressed: { opacity: 0.68 },
  close: { position: "absolute", right: space.sm, top: space.sm, width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: touch / 2, backgroundColor: c.scrim },
  mute: { position: "absolute", left: space.sm, top: space.sm },
  footer: { paddingHorizontal: space.lg, paddingBottom: space.md, paddingTop: space.xs, gap: space.xs },
}));
