import React from "react";
import { View, useWindowDimensions } from "react-native";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { replyStamp } from "../domain/customerReply";
import { Icon, Text, toneColors, useTheme } from "./primitives";

export function ReplyStamp({
  reply,
  panel = false,
  dense = false,
  detail = false,
  due,
  amountChanged,
}: {
  reply: OrderReply;
  panel?: boolean;
  dense?: boolean;
  detail?: boolean;
  due?: string;
  amountChanged?: boolean;
}) {
  const { colors, s } = useTheme();
  const { width } = useWindowDimensions();
  const { icon, title, sub: description, tone } = replyStamp(reply);
  const sub =
    dense && due && tone !== "danger"
      ? due
      : amountChanged && !reply.review && !reply.first_opened && !reply.last_opened && reply.approval === "pending"
        ? "تغيّر المبلغ"
        : description;
  const { ink: statusInk, fill } = toneColors(colors, tone);
  const ink = tone === "info" ? colors.muted : statusInk;
  const small = width <= 363 && !panel;
  const bubble = panel ? 34 : dense || small ? 16 : 29;
  return (
    <View
      style={[
        s.row,
        { gap: panel ? 10 : small ? 4 : 7 },
        panel
          ? { paddingHorizontal: 10, paddingVertical: 7, backgroundColor: fill, borderRadius: 13 }
          : { flex: 1, minWidth: 0 },
      ]}
      accessible
      accessibilityLabel={title + "، " + sub}
      accessibilityLiveRegion={tone === "danger" ? "polite" : "none"}
    >
      {(panel || width > 338 || dense) && (
        <View
          style={[
            { alignItems: "center", justifyContent: "center" },
            {
              backgroundColor: panel ? colors.paper : small || dense ? "transparent" : fill,
              width: bubble,
              height: bubble,
              borderRadius: bubble / 2,
            },
          ]}
        >
          <Icon name={icon} color={ink} size={panel ? 19 : small ? 15 : 17} />
        </View>
      )}
      <View style={[{ flex: 1, minWidth: 0 }, dense && [s.row, { flexWrap: "wrap", gap: 4 }]]}>
        <Text
          style={{ fontWeight: "700", color: ink, fontSize: panel ? 15.1 : small ? 12.8 : detail ? 14.4 : 13.84 }}
        >
          {title}
        </Text>
        <Text
          style={{
            fontSize: panel ? 13.1 : small ? 11.5 : 11.95,
            color: panel || tone === "danger" ? ink : colors.muted,
          }}
        >
          {dense ? "· " : ""}
          {sub}
        </Text>
      </View>
    </View>
  );
}
