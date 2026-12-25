import React from "react";
import { ChevronLeft, MessageCircleMore } from "lucide-react-native";
import { ActionPressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { waitingText } from "./inbox";

/** On her home, while a customer waits: one line that leads to the conversations. */
export function ChatsNote({ unread, open }: { unread: number; open: () => void }) {
  const palette = usePalette();
  const corners = useCorners();
  return (
    <ActionPressable onPress={open} accessibilityRole="button" accessibilityLabel={waitingText(unread)} accessibilityHint="يفتح محادثات الزبائن" testID="home-chats-open"
      style={({ pressed }) => [rtlRow, { gap: space.sm, minHeight: 48, paddingHorizontal: space.md, marginBottom: space.sm, borderRadius: corners.md, backgroundColor: palette.brandSoft, opacity: pressed ? 0.8 : 1 }]}>
      <MessageCircleMore size={20} color={palette.brand} aria-hidden />
      <Txt kind="small" tone="brand" style={{ flex: 1, fontFamily: font.bold }}>{waitingText(unread)}</Txt>
      <ChevronLeft size={18} color={palette.brand} aria-hidden />
    </ActionPressable>
  );
}
