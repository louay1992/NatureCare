import { useCallback, useEffect, useRef } from "react";
import {
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { SwipeConfirm } from "@naturecare/ui/src/SwipeConfirm";
import { ease, type HapticHandler } from "@naturecare/ui";
import { Button, Card, Icon, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { adminPayment, cashDue, money, prepaidPaid, walletPaid } from "../domain/model";
import { orderOfferLine, orderOfferWage } from "../domain/offers";
import { freeItemsLabel } from "../domain/operations";
import { WalletPaidNote } from "./WalletNote";
import type { Order } from "../domain/types";
import type { Preferences } from "../domain/preferences";

export function DeliveryConfirm({
  order,
  currency,
  prefs,
  pending,
  onConfirm,
  onCancel,
  error,
}: {
  order: Order;
  currency: string;
  prefs: Preferences;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  error: string;
}) {
  const { colors, s } = useTheme();
  const wallet = walletPaid(order);
  const gifts = freeItemsLabel(order);
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ backgroundColor: colors.soft, gap: 8 }}>
        <View style={s.row}>
          <Icon name="checkc" size={26} />
          <Text style={{ flex: 1, fontWeight: "700" }}>
            {order.customer_name} · #{order.order_no}
          </Text>
        </View>
        <Text style={s.muted}>المبلغ المحصّل</Text>
        <Text testID="confirm-delivery-amount" style={{ fontWeight: "700", fontSize: 24, lineHeight: 32 }}>
          {money(cashDue(order), currency)}
        </Text>
      </Card>
      <WalletPaidNote order={order} currency={currency} testID="confirm-delivery-wallet" />
      {!!gifts && (
        <View testID="confirm-delivery-gifts" style={[s.row, { backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 8 }]}>
          <Icon name="gift" size={20} color={colors.primary} />
          <Text style={{ flex: 1, fontWeight: "700" }}>سلّم الهدايا مع الطلب: {gifts}</Text>
        </View>
      )}
      {!!orderOfferLine(order, currency) && (
        <View testID="confirm-delivery-offer" style={{ backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 4 }}>
          <Text style={{ fontWeight: "700", color: colors.green }}>{orderOfferLine(order, currency)}</Text>
          <Text style={s.muted}>{orderOfferWage(order, currency)}</Text>
        </View>
      )}
      {adminPayment(order) && <View testID="confirm-delivery-admin" style={{ backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 4 }}>
        <Text style={{ fontWeight: "700" }}>مدفوع للإدارة · لا تحصيل عند الباب</Text>
        <Text style={s.muted}>لن تُضاف قيمة الطلب إلى عهدتك. أجرتك {money(order.delivery_fee, currency)} محفوظة.</Text>
      </View>}
      {!adminPayment(order) && prepaidPaid(order) && (
        <View testID="confirm-delivery-prepaid" style={{ backgroundColor: colors.soft, borderRadius: 12, padding: 10, gap: 4 }}>
          <Text style={{ fontWeight: "700" }}>مدفوع مسبقاً بشام كاش · لا تحصيل عند الباب</Text>
          <Text style={s.muted}>يبقى ثمن المنتجات على عهدتك للإدارة كالمعتاد، وأجرتك {money(order.delivery_fee, currency)} لك.</Text>
        </View>
      )}
      {!adminPayment(order) && order.payment_method === "shamcash_cod" && <Text testID="confirm-delivery-cod" style={{ fontWeight: "700", color: colors.primary }}>يُحصّل المبلغ بشام كاش عند التسليم.</Text>}
      <Text style={s.muted}>
        {wallet || adminPayment(order) || prepaidPaid(order)
          ? "أكّد بعد تسليم الطلب للمستلمة. بعدها تُسجّل العملية في كشف حسابك ويُحدّث الجرد."
          : "أكّد بعد تسليم الطلب واستلام المبلغ. بعدها تُسجّل العملية في كشف حسابك ويُحدّث الجرد."}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      <HoldToConfirm
        prefs={prefs}
        pending={pending}
        onConfirm={onConfirm}
        action="تأكيد التسليم"
        pendingLabel="جارٍ تسجيل التسليم…"
        testID="confirm-delivery-hold"
      />
      <Button label="إلغاء" outline onPress={onCancel} disabled={pending} />
    </View>
  );
}

/** A deliberate confirmation: hold for the captain's chosen 2/3/5 seconds, or a plain button when he chose "tap".
 *  TalkBack and keyboards confirm with the accessibility action. */
export function HoldToConfirm({
  prefs,
  pending,
  onConfirm,
  action,
  pendingLabel,
  label,
  disabled = false,
  testID,
  icon = "checkc",
}: {
  prefs: Preferences;
  pending: boolean;
  onConfirm: () => void;
  action: string;
  pendingLabel: string;
  /** What the hold button says it does; «اضغط مطوّلًا ل» + action when omitted. */
  label?: string;
  disabled?: boolean;
  testID?: string;
  /** The button's mark: the check for a hand-over; another meaning (cash coming in) names its own. */
  icon?: string;
}) {
  const { colors, s } = useTheme();
  const progress = useAnimatedValue(0);
  const holding = useRef(false);
  const ready = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const motion = useMotion();
  const holdSeconds =
    prefs.deliveryHold === "tap" ? 0 : Number(prefs.deliveryHold);
  // The swipe's haptics through the captain's own preference (the kit's HapticHandler contract): a click as the thumb
  // crosses the point of no return, a firm one on the confirm.
  const swipeHaptic = useCallback<HapticHandler>((kind) => {
    if (!prefs.haptics || Platform.OS === "web") return;
    void (kind === "selection" ? Haptics.selectionAsync() : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)).catch(() => {});
  }, [prefs.haptics]);
  // A confirmation that ends without leaving this screen (refused, or no answer) drains the fill quickly, so a full bar
  // never suggests it went through.
  const wasPending = useRef(pending);
  useEffect(() => {
    if (wasPending.current && !pending) {
      if (motion) Animated.timing(progress, { toValue: 0, duration: 180, easing: ease.out, useNativeDriver: Platform.OS !== "web" }).start();
      else progress.setValue(0);
    }
    wasPending.current = pending;
  }, [pending, motion, progress]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        holding.current = false;
        ready.current = false;
        if (timer.current) { clearTimeout(timer.current); timer.current = null; }
        progress.stopAnimation();
        progress.setValue(0);
      }
    });
    return () => {
      subscription.remove();
      if (timer.current) clearTimeout(timer.current);
      progress.stopAnimation();
    };
  }, [progress]);
  const off = pending || disabled;
  const dim = off && !pending && colors.dark;
  const ink = dim ? colors.muted : "#fff";
  const commit = () => {
    if (off) return;
    holding.current = false;
    progress.stopAnimation();
    progress.setValue(1);
    if (prefs.haptics && Platform.OS !== "web")
      void Haptics.selectionAsync().catch(() => {});
    onConfirm();
  };
  const holdLabel =
    holdSeconds === 2
      ? "اضغط مطوّلًا لثانيتين ثم ارفع إصبعك"
      : "اضغط مطوّلًا " + String(holdSeconds) + " ثوانٍ ثم ارفع إصبعك";
  // The button names what is confirmed; how long to hold is its quieter second line (it stays while the answer comes,
  // so the button never changes height).
  const holdCaption = pending ? "انتظر ردّ الخادم" : holdSeconds === 2 ? "ثانيتان ثم ارفع إصبعك" : String(holdSeconds) + " ثوانٍ ثم ارفع إصبعك";
  if (prefs.deliveryHold === "swipe")
    // An extra 8 points below keep a slipping thumb clear of «إلغاء» under it (16 in all with the parent's gap).
    return (
      <View style={{ marginBottom: 8 }}>
        <SwipeConfirm
          testID={testID}
          label={"اسحب ل" + action}
          pendingLabel={pendingLabel}
          pending={pending}
          disabled={disabled}
          onHaptic={swipeHaptic}
          onConfirm={onConfirm}
        />
      </View>
    );
  if (!holdSeconds)
    return (
      <Button
        label={pending ? pendingLabel : action}
        icon={icon}
        onPress={commit}
        disabled={off}
        testID={testID}
      />
    );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={action + " بالضغط المطوّل"}
      accessibilityHint={holdLabel}
      accessibilityState={{ disabled: off, busy: pending }}
      accessibilityActions={[{ name: "activate", label: action }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "activate") commit();
      }}
      disabled={off}
      pressRetentionOffset={0}
      onPressIn={() => {
        holding.current = true;
        ready.current = false;
        progress.stopAnimation();
        progress.setValue(0);
        Animated.timing(progress, {
          toValue: 1,
          duration: holdSeconds * 1000,
          easing: Easing.linear,
          useNativeDriver: Platform.OS !== "web",
          isInteraction: false,
        }).start();
        // Its own clock, not the long-press recogniser: that one gives up silently when the thumb drifts a little
        // while the fill still completes. The hold is complete when this fires: signal it and confirm on release.
        // Confirming while the finger is still down closes this sheet under the finger, and on Android the release
        // then lands in the next window and can leave its touches stuck, so the next tap is ignored.
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          timer.current = null;
          if (!holding.current || AppState.currentState !== "active") return;
          ready.current = true;
          if (prefs.haptics && Platform.OS !== "web")
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        }, holdSeconds * 1000);
      }}
      onPress={(event) => {
        if (Platform.OS === "web" && "key" in event.nativeEvent) commit();
      }}
      onPressOut={() => {
        if (timer.current) { clearTimeout(timer.current); timer.current = null; }
        if (ready.current) {
          ready.current = false;
          holding.current = false;
          if (AppState.currentState === "active") commit();
          return;
        }
        if (!holding.current) return;
        holding.current = false;
        // Let go early: the fill drains quickly instead of vanishing, so the release reads as «not confirmed».
        progress.stopAnimation();
        if (motion) Animated.timing(progress, { toValue: 0, duration: 180, easing: ease.out, useNativeDriver: Platform.OS !== "web" }).start();
        else progress.setValue(0);
      }}
      style={[
        s.button,
        {
          // Disabled on a dark theme: a dim surface with muted words, never the lightest thing on the screen.
          backgroundColor: off && !pending ? (colors.dark ? colors.soft : colors.muted) : colors.action,
          borderWidth: dim ? 1 : 0,
          borderColor: colors.border,
          minHeight: 58,
          overflow: "hidden",
        },
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          backgroundColor: "rgba(255,255,255,.23)",
          transformOrigin: "right center",
          transform: [{ scaleX: progress }],
        }}
      />
      <Icon name={icon} color={ink} size={20} />
      <View style={{ flexShrink: 1, alignItems: "center" }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[s.buttonText, { color: ink, fontSize: 16 }]}>
          {pending ? pendingLabel : label ?? "اضغط مطوّلًا ل" + action}
        </Text>
        <Text numberOfLines={1} style={{ color: dim ? colors.muted : "rgba(255,255,255,.84)", fontSize: 12, lineHeight: 20, textAlign: "center" }}>{holdCaption}</Text>
      </View>
    </Pressable>
  );
}
