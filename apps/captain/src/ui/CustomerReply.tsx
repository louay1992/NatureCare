import { useTapGuard } from "./useTapGuard";
import React, { useContext, useState } from "react";
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import type { AnimatedRef } from "react-native-reanimated";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { whatsappBlock, type ReplyMode, type ReplySummary } from "../domain/customerReply";
import { Icon, Sheet, Text, UiContext, useTheme } from "./primitives";
import { ReplyStamp } from "./ReplyStamp";
import { ReplyPanel } from "./ReplyPanel";

const tools = {
  log: { icon: "replyHistory", label: "السجل", title: "سجل المتابعة" },
  whats: { icon: "wa", label: "واتساب", title: "تأكيد عبر واتساب" },
  page: { icon: "replyPage", label: "الصفحة", title: "صفحة الزبون" },
};
const modes: ReplyMode[] = ["log", "whats", "page"];

type Props = {
  order: string;
  reply: OrderReply;
  info: ReplySummary;
  disabled?: boolean;
  detail?: boolean;
  /** In the dense list only, share one action row with the eye, call and menu. */
  adjacent?: React.ReactNode;
  protect?: AnimatedRef<View>;
  due?: string;
  amountChanged?: boolean;
};

// No requests, timers or hidden sheets per card. A change of recipient or
// revision destroys all input (including consent) and any in-flight watch.
export function CustomerReply(props: Props) {
  const { order, reply, info } = props;
  return (
    <Controls
      key={JSON.stringify([
        order,
        reply.revision,
        info.order?.customer_phone,
        info.total,
        info.paid,
        !!props.disabled,
      ])}
      {...props}
    />
  );
}
function Controls({ order, reply, info, disabled, detail, adjacent, protect, due, amountChanged }: Props) {
  const { colors, s } = useTheme();
  const { prefs } = useContext(UiContext);
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState<ReplyMode | null>(null);
  const { events, isTap } = useTapGuard();
  const dense = !!adjacent;
  const frozen = !!disabled || !!whatsappBlock(reply, info.order);
  const primary = prefs.quickAction === "whatsapp" ? "whats" : prefs.quickAction || "log";
  const shortcuts: ReplyMode[] = [primary, ...modes.filter(item => item !== primary)];
  const left = prefs.hand === "left";
  const strip = (
    <View
      ref={protect}
      collapsable={false}
      {...events}
      style={[s.row, { gap: 0 }, dense && { flex: 1, justifyContent: "space-around" }]}
    >
      {(left ? shortcuts.reverse() : shortcuts).map((k) => {
        const tool = tools[k];
        const inactive = k === "whats" && frozen;
        const color = inactive ? colors.muted : k === "whats" ? colors.green : colors.primary;
        const bg = inactive ? colors.bg : k === "whats" ? colors.successFill : colors.soft;
        return (
          <Pressable
            key={k}
            testID={"reply-" + k + "-" + order}
            accessibilityRole="button"
            accessibilityLabel={tool.title + " للطلب " + info.number + (inactive ? "، عرض السبب" : "")}
            accessibilityHint="يفتح نافذة مستقلة"
            onPress={(e) => {
              if (!isTap(e)) return;
              setMode(k);
            }}
            style={({ pressed }) => [
              css.center,
              {
                width: dense && width <= 350 ? 44 : 48,
                minHeight: 48,
                opacity: pressed ? 0.72 : 1,
                transform: [{ scale: pressed ? 0.94 : 1 }],
              },
            ]}
          >
            <View
              style={[
                css.center,
                { width: dense ? 38 : 44, minHeight: dense ? 34 : 42, borderRadius: 11, backgroundColor: bg },
              ]}
            >
              <Icon name={tool.icon} size={21} color={color} />
              {!dense && (
                <Text
                  maxFontSizeMultiplier={1.08}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  numberOfLines={1}
                  style={{
                    color,
                    fontSize: prefs.font === "large" ? 9.5 : 10.6,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  {tool.label}
                </Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <View
      testID={"customer-reply-" + order}
      style={
        detail && {
          borderWidth: 1,
          borderRadius: 15,
          borderColor: colors.border,
          backgroundColor: colors.card,
          paddingVertical: 3,
          paddingRight: 8,
          paddingLeft: 4,
        }
      }
    >
      {dense ? (
        <>
          <View style={[s.row, { minHeight: 26 }]}>
            <ReplyStamp reply={reply} dense due={due} amountChanged={amountChanged} />
          </View>
          <View style={[s.row, { gap: 0 }, left && {flexDirection:"row"}]}>
            {adjacent}
            <View style={{ width: 1, height: 26, backgroundColor: colors.border }} />
            {strip}
          </View>
        </>
      ) : (
        <View style={[s.row, { minHeight: 48, gap: 4 }, left && {flexDirection:"row"}]}>
          <ReplyStamp reply={reply} detail={detail} amountChanged={amountChanged} />
          {strip}
        </View>
      )}
      {mode && (
        <Modal transparent animationType="none" visible onRequestClose={() => setMode(null)}>
          <Sheet
            edge
            steady
            testID={"reply-dialog-" + mode}
            title={tools[mode].title}
            onClose={() => setMode(null)}
          >
            <ReplyPanel
              mode={mode}
              select={setMode}
              order={order}
              reply={reply}
              disabled={disabled}
              info={info}
              icon={tools[mode].icon}
              close={() => setMode(null)}
            />
          </Sheet>
        </Modal>
      )}
    </View>
  );
}
const css = StyleSheet.create({ center: { alignItems: "center", justifyContent: "center" } });
