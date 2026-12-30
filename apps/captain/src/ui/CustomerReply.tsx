// The customer's answer as one line under his order: what he said, and the way to his answer's page (./ReplyPage), to the link that is sent to
// him, or to how an objection was settled. No request, timer or hidden window per line.
import React, { useContext, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import type { AnimatedRef } from "react-native-reanimated";
import { L, LeafButton, LeafIcon, useLeaf } from "@naturecare/ui";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { replyStamp, whatsappBlock, type ReplySummary } from "../domain/customerReply";
import { UiContext } from "./primitives";
import { ReplyOver, type ReplyStart } from "./ReplyPage";
import { useTapGuard } from "./useTapGuard";

type Props = {
  order: string; reply: OrderReply; info: ReplySummary; disabled?: boolean; detail?: boolean; foldable?: boolean;
  /** In the dense list only: the card's own tools, on the same line. */
  adjacent?: React.ReactNode;
  protect?: AnimatedRef<View>; due?: string; amountChanged?: boolean;
};

// Another recipient, another revision or another amount closes what is open, with everything written in it.
export function CustomerReply(props: Props) {
  const { order, reply, info } = props;
  return <Line key={JSON.stringify([order, reply.revision, reply.approval, info.order?.customer_phone, info.total, info.paid, !!props.disabled])} {...props} />;
}
function Line({ order, reply, info, disabled, adjacent, protect, due, amountChanged }: Props) {
  const c = useLeaf(), { prefs } = useContext(UiContext), { width } = useWindowDimensions(), { events, isTap } = useTapGuard(), [open, setOpen] = useState<ReplyStart | "">("");
  const stamp = replyStamp(reply), stopped = stamp.tone === "danger" || reply.review, ink = stamp.tone === "danger" ? c.red : stamp.tone === "warning" ? c.warn : stamp.tone === "success" ? c.green : c.muted;
  const more = amountChanged && !stopped ? "تغيّر المبلغ" : adjacent && due && stamp.tone !== "danger" ? due : stamp.sub.replace(/ · /g, "، ");
  // What he chose to come first («أول اختصار للتأكيد»), unless his answer stops the order: that is read before anything else.
  const first: ReplyStart = stopped ? "page" : prefs.quickAction === "whatsapp" && !disabled && !whatsappBlock(reply, info.order) ? "whats" : prefs.quickAction === "log" ? "log" : "page";
  const line = (
    <Pressable testID={"reply-open-" + order} accessibilityRole="button" accessibilityLabel={`رد الزبون للطلب ${info.number}: ${[stamp.title, more].filter(Boolean).join("، ")}`} accessibilityHint="يفتح رده وما يراه وما حدث"
      onPress={(e) => { if (isTap(e)) setOpen(first); }} style={({ pressed }) => ({ flexGrow: 1, flexShrink: 1, flexDirection: "row-reverse", alignItems: "center", gap: 10, minHeight: 48, paddingVertical: 6, opacity: pressed ? 0.7 : 1 })}>
      <LeafIcon name={stamp.icon} size={20} color={ink} />
      <L size={14} color={c.muted} style={{ flex: 1 }}><L size={14} weight={700} color={ink}>{stamp.title}</L>{more ? "، " + more : ""}</L>
      <LeafIcon name="leftArrow" size={18} color={c.muted} />
    </Pressable>
  );
  return (
    <View testID={"customer-reply-" + order}>
      <View ref={protect} collapsable={false} {...events} style={adjacent ? { flexDirection: width < 380 ? "column" : prefs.hand === "left" ? "row" : "row-reverse", alignItems: width < 380 ? "stretch" : "center", gap: width < 380 ? 0 : 8 } : undefined}>{line}{adjacent}</View>
      {reply.approval === "dispute" && reply.can_settle && !disabled && <LeafButton testID={"reply-settle-" + order} size="small" kind="second" icon="check" label="سجّل كيف حُلّ الاعتراض" onPress={() => setOpen("settle")} />}
      {!!open && <ReplyOver order={order} reply={reply} info={info} disabled={disabled} hidden={prefs.hideBalance} start={open} onClose={() => setOpen("")} />}
    </View>
  );
}
