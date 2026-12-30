// Who holds the cash of an operation, and what it does to what he owes.
import React from "react";
import { View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { L, LeafGround, LeafIcon, SkeletonBlock, isBig, leaf, useDew, useLeaf, useLetters } from "@naturecare/ui";
import { useOnLeaf } from "@naturecare/ui/src/leaf/onLeaf";
import { money } from "../../domain/model";

const said = { in: { me: ["تستلم", "استلمت"], he: ["يدفع", "دفع"] }, out: { me: ["تدفع", "دفعت"], he: ["يستردّ", "استردّ"] } } as const;
/** Two hands and the way the cash goes between them. The one that holds it now is the leaf, or the ivory one where the leaf is all around. */
export function Hands({ way, done }: { way: "in" | "out"; done?: boolean }) {
  const c = useLeaf(), dew = useDew(), onLeaf = useOnLeaf(), { width } = useWindowDimensions(), big = isBig(useLetters()), mine = (way === "out") !== !!done, n = done ? 1 : 0, me = said[way].me[n], he = said[way].he[n];
  const hand = (name: string, word: string, has: boolean, last: boolean) => {
    const corners = { borderRadius: 26, ...(last ? { borderBottomRightRadius: 9 } : { borderBottomLeftRadius: 9 }) }, ink = has ? (onLeaf ? c.onIvory : "#FFFFFF") : onLeaf ? "#FFFFFF" : c.text;
    return (
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" }, corners, has ? (onLeaf ? { backgroundColor: c.ivory, boxShadow: "0px 10px 20px -12px rgba(0,0,0,0.6)" } : { backgroundColor: c.leaf }) : onLeaf ? dew.face : { backgroundColor: c.wash }]}>{has && !onLeaf && <LeafGround tone="" />}</View>
        <View style={{ minHeight: onLeaf ? 60 : 68, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: big ? 6 : 10 }}>
          <L center size={16} weight={700} color={ink}>{name}</L>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 5 }}>{has && <LeafIcon name="cash" size={16} color={ink} />}<L center size={13} color={has ? ink : onLeaf ? dew.soft : c.muted}>{word}</L></View>
        </View>
      </View>
    );
  };
  const line = onLeaf ? c.ivory : way === "in" ? c.primary : c.info;
  return (
    <View accessible accessibilityLabel={`أنت ${me}، صاحب الخط ${he}`} style={{ flexDirection: "row-reverse", alignItems: "stretch", gap: 8, maxWidth: 480, alignSelf: "stretch" }}>
      {hand("أنت", me, mine, false)}
      <View style={{ width: width <= 345 ? (big ? 26 : 38) : 60, justifyContent: "center", transform: [{ scaleX: way === "in" ? -1 : 1 }] }}>
        <Svg width="100%" height={24} viewBox="0 0 60 24"><Path d="M57 12H4M13 3.5L4 12l9 8.5" fill="none" stroke={line} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" /></Svg>
      </View>
      {hand("صاحب الخط", he, !mine, true)}
    </View>
  );
}

/** What he owes the administration, before this and with it. */
export function CustodyFlow({ before, after, done, hidden, say, good }: { before: number; /** Not read yet: its place waits. */ after: number | null; done?: boolean; hidden: boolean; say: string; /** What it became stands in green. */ good?: boolean }) {
  const c = useLeaf(), { width } = useWindowDimensions(), letters = useLetters(), text = (n: number) => (hidden ? "•••••" : n ? money(n, "") : "لا شيء");
  const size = Math.max(text(before).length, text(after ?? before).length) * 15.5 * letters > (Math.min(width, 600) - 116) / 2 ? 18 : 24;
  const side = (label: string, n: number | null, color?: string) => (
    <View style={{ flex: 1, minWidth: 0 }}>
      <L center size={14} color={c.muted}>{label}</L>
      {n === null ? <View style={{ height: size * 1.6 * letters, alignItems: "center", justifyContent: "center" }}><SkeletonBlock width={92} height={18} /></View> : <L center size={size} weight={800} color={color} numberOfLines={1} adjustsFontSizeToFit>{text(n)}</L>}
    </View>
  );
  return (
    <View accessible accessibilityLabel={`عهدتك ${done ? "كانت" : "الآن"} ${hidden ? "مخفية" : text(before)}، ${done ? "صارت" : "تصير"} ${after === null ? "تُحسب الآن" : hidden ? "مخفية" : text(after)}. ${say}`} style={[{ backgroundColor: c.wash, paddingVertical: 14, paddingHorizontal: 14 }, leaf("body")]}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>
        {side(`عهدتك ${done ? "كانت" : "الآن"}`, before)}
        <LeafIcon name="leftArrow" size={20} color={c.field} />
        {side(done ? "صارت" : "تصير", after, good && after !== null && after > before ? c.green : undefined)}
      </View>
      <L center size={13} color={c.muted} style={{ marginTop: 8, paddingHorizontal: 6 }}>{hidden ? "المبالغ مخفية" : say || " "}</L>
    </View>
  );
}
