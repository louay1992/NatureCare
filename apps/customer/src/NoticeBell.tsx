// The bell at the head of the store, «طلباتي» and «حسابي»: the family's own bell (the kit's NoticeBellMark, the marketer's
// drawing and rules), its count of what she has not read, and the way into the centre, which grows out of it. It greets or
// rings once a visit, whichever page shows it first; a new notice rings it again, once for a burst.
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { CountBadge } from "@naturecare/ui/src/CountBadge";
import { NoticeBellMark, useNoticeBell } from "@naturecare/ui/src/NoticeBellMark";
import { useUITheme } from "@naturecare/ui/src/theme";
import { leaf, type ViewNode } from "./identity";
import { useNotices } from "./noticeStore";
import { bellName } from "./notices";

/** Where the centre grows from: the middle of what was touched, in the window. */
export type Origin = { x: number; y: number };
export const NoticeDoor = createContext<(from?: Origin) => void>(() => undefined);
/** Opens the centre from a control of the page. */
export function useNoticeDoor() {
  const open = useContext(NoticeDoor);
  return (node?: unknown) => {
    if (Platform.OS === "web" && node instanceof HTMLElement) { const b = node.getBoundingClientRect(); open({ x: b.left + b.width / 2, y: b.top + b.height / 2 }); }
    else open();
  };
}

let greeted = false;

export function NoticeBell() {
  const theme = useUITheme();
  const { phase, list, unread } = useNotices();
  const door = useNoticeDoor();
  const node = useRef<ViewNode>(null);
  const [first] = useState(() => !greeted);
  // A guest has nothing waiting: the list is known, and empty.
  const bell = useNoticeBell(phase === "guest" ? NONE : list, unread, first);
  useEffect(() => { if (bell.seq) greeted = true; }, [bell.seq]);
  const [pressed, setPressed] = useState(false);
  if (phase === "off") return null;
  return (
    <Pressable ref={node} onPress={() => door(node.current)} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} hitSlop={2}
      accessibilityRole="button" accessibilityLabel={bellName(unread)} testID="open-notices"
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: theme.surfaceAlt, ...leaf(16) }}>
      <NoticeBellMark motion={bell.motion} seq={bell.seq} pressed={pressed} color={theme.brand} size={24} />
      <View key={bell.motion === "arrive" ? bell.seq : 0}><CountBadge count={unread} tone="danger" numerals="arabic" testID="notices-count" style={{ top: -30, left: -26 }} /></View>
    </Pressable>
  );
}
const NONE: never[] = [];
