// What every shipping screen shares: the row of a parcel, a page that lies over the place he came from (the shipment, the hand-over, the
// parcels at the companies), and the shape of a list that is still coming.
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DewButton, Field, L, LeafIcon, Lit, Name, PageFrameProvider, Rise, RoundButton, Row, SkeletonBlock, SkeletonRegion, Stub, airUnder, leaf, useGutter, useLeaf, useLetters, usePageFrame, useRise, useThumbRow, widthOf, useRoom, type FieldProps, type Frame, pictureOr, selectWritten } from "@naturecare/ui";
import { parseAmount } from "../domain/invest-deposits";
import { figureParts, type RowTone, type RowWords } from "../domain/shipping-desk";
import { usePageOver } from "./beside";
import { familyPicture } from "./familyPicture";
import { Sheet } from "./primitives";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
/** Ink of a line by what it says. */
export const useInk = () => { const c = useLeaf(); return (tone: RowTone) => (tone === "bad" ? c.red : tone === "warn" ? c.warn : tone === "info" ? c.info : tone === "quiet" ? c.muted : c.text); };

/** A small line whose figures, the number of a slip or an amount, are read first. */
export function Figures({ children, color, weight = 400, size = 14, lines }: { children: string; color: string; weight?: 400 | 600; size?: number; lines?: number }) {
  const parts = figureParts(children);
  return <L size={size} weight={weight} color={color} numberOfLines={lines} style={{ flex: 1 }}>{parts.length < 2 ? children : parts.map((part, i) => (i % 2 ? <L key={i} size={size} weight={700} color={color}>{part}</L> : part))}</L>;
}

export type ParcelRowProps = {
  no: number; name: string;
  /** Province, then area and company. */ place?: string[]; words: RowWords; /** What is in it: only the roomy list says it. */ items?: string;
  dense?: boolean; testID?: string; label: string;
  onPress: () => void; onLongPress?: () => void; onHeld?: () => void; onCall?: () => void; /** The rest of what he does with it, where there is nobody to call. */ onMore?: () => void;
  /** Keys under the words, in place of the one at the side. */ acts?: React.ReactNode;
  /** Another order can take the parcel, or a parcel at the company is already his: a way of its own under the words. */ onMatch?: () => void; match?: string; matchID?: string;
};
/** One parcel, one line of the page: its number, who and where, what to do with it, and why. */
export function ParcelRow({ no, name, place, words, items, dense, testID, label, onPress, onLongPress, onHeld, onCall, onMore, acts, onMatch, match, matchID }: ParcelRowProps) {
  const rise = useRise(), c = useLeaf(), ink = useInk(), flexDirection = useThumbRow(), { width } = useRoom(), gap = width <= 345 ? 8 : width <= 374 ? 11 : 14, under = 58 + gap;
  const [first, rest] = words.say.text.startsWith("اتصل به، ") ? ["اتصل به، ", words.say.text.slice(9)] : [words.say.text, ""];
  // The round key beside the words already says «phone».
  const calls = !dense && !acts && !!onCall, icon = calls && words.say.icon === "phone" ? "" : words.say.icon;
  return (
    <Rise by={rise}>
      <View style={[row, { gap: 6 }]}>
        <Lit testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={onLongPress ? "اضغط مطولاً لبقية ما تفعله به" : undefined} onPress={onPress} onLongPress={onLongPress} onHeld={onHeld} rise={rise} delayLongPress={400} past={8}
          style={[row, { flex: 1, minWidth: 0, alignItems: dense ? "center" : "flex-start", gap, minHeight: dense ? 58 : 72, paddingVertical: dense ? 6 : 11 }]}>
          <Stub no={no} tone={words.stub} dense={dense} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Name parts={name} size={17} color={words.stub === "done" ? c.muted : c.text} lines={dense ? 1 : undefined} />
            {!dense && !!place?.[0] && <L size={14} color={c.muted}><L size={14} weight={600}>{place[0]}</L>{place[1] ? "، " + place[1] : ""}</L>}
            <View style={[row, { gap: 7, alignItems: "flex-start", marginTop: 1 }]}>
              {!!icon && <View style={{ paddingTop: 5 }}><LeafIcon name={icon} size={17} color={ink(words.say.tone)} /></View>}
              <L size={15} weight={words.say.tone === "quiet" ? 400 : 700} color={ink(words.say.tone)} style={{ flex: 1 }}>{first}{!!rest && <L size={15} color={c.muted}>{rest}</L>}</L>
            </View>
            {!dense && !!words.why && (
              <View style={[row, { gap: 7, alignItems: "flex-start", marginTop: 1 }]}>
                <View style={{ paddingTop: 4 }}><LeafIcon name={words.why.icon} size={16} color={ink(words.why.tone)} /></View>
                <Figures weight={words.why.tone === "warn" || words.why.tone === "info" ? 600 : 400} color={ink(words.why.tone)}>{words.why.text}</Figures>
              </View>
            )}
            {!dense && !!items && <L size={14} color={c.muted} numberOfLines={2} style={{ marginTop: 1 }}>{items}</L>}
          </View>
        </Lit>
        {calls ? <RoundButton icon="phone" label={`اتصل بـ${name}`} onPress={onCall} box /> : !dense && !acts && !!onMore && <RoundButton icon="more" label={`إجراءات الطلب ${no}`} onPress={onMore} quiet />}
      </View>
      {!dense && !!acts && <View style={[row, { flexDirection, gap: 8, marginRight: under, marginTop: -3, marginBottom: 11 }]}>{acts}</View>}
      {!!onMatch && (
        <Lit testID={matchID} accessibilityRole="button" accessibilityLabel="شحنة مطابقة متاحة، اضغط لاستبدال المستلم" onPress={onMatch} style={[row, { gap: 7, minHeight: 48, marginTop: acts ? -10 : -12, marginRight: under }]}>
          <LeafIcon name="swap" size={17} color={c.info} /><L size={14} weight={600} color={c.info} style={{ flex: 1 }}>{match}</L>
        </Lit>
      )}
    </Rise>
  );
}

/** The list in the shape it will have, while its dates are on their way. */
export function ParcelsLoading({ label, rows = 4, testID }: { label: string; rows?: number; testID?: string }) {
  return (
    <SkeletonRegion label={label} testID={testID}>
      <View style={{ gap: 40, paddingTop: 22 }}>
        {Array.from({ length: rows }, (_, i) => (
          <View key={i} style={[row, { gap: 14 }]}>
            <View style={[leaf("key"), { overflow: "hidden" }]}><SkeletonBlock width={58} height={50} radius={0} /></View>
            <View style={{ flex: 1, gap: 14, alignItems: "flex-end" }}><SkeletonBlock width={i % 2 ? "48%" : "58%"} height={12} /><SkeletonBlock width={i % 2 ? "76%" : "68%"} height={11} /><SkeletonBlock width="44%" height={11} /></View>
          </View>
        ))}
      </View>
    </SkeletonRegion>
  );
}

type Backs = (() => void)[];
/** Something of the app stands over these pages: the phone's back button is for that, not for them. */
export const Covered = createContext(false);
/** Inside a system window the phone's back button reaches only that window: it asks the last thing opened in it. */
const BackStack = createContext<Backs | null>(null);
/** The phone's own back button, while something of ours stands on top: the last one opened answers first. */
export function useBackButton(on: boolean, back: () => void) {
  const latest = useRef(back), stack = useContext(BackStack), covered = useContext(Covered);
  useLayoutEffect(() => { latest.current = back; });
  useEffect(() => {
    if (!on || covered) return;
    const run = () => { latest.current(); return true; };
    if (stack) { stack.push(run); return () => { stack.splice(stack.indexOf(run), 1); }; }
    const sub = BackHandler.addEventListener("hardwareBackPress", run);
    return () => sub.remove();
  }, [on, stack, covered]);
}
/** The pages and windows of one screen, asked by the app's own back listener: the last of them first. */
export function BackSteps({ backRef, children }: { backRef?: React.MutableRefObject<(() => boolean) | null>; children: React.ReactNode }) {
  const [stack] = useState<Backs>(() => []);
  useEffect(() => {
    if (!backRef) return;
    const step = () => { stack[stack.length - 1]?.(); return stack.length > 0; };
    backRef.current = step;
    return () => { if (backRef.current === step) backRef.current = null; };
  }, [backRef, stack]);
  return <BackStack.Provider value={backRef ? stack : null}>{children}</BackStack.Provider>;
}
/** Over a place of the bottom bar a window needs a layer of its own; over a page without the bar it stands on the page. */
function Layer({ children }: { children: React.ReactNode }) {
  const { bar } = usePageFrame(), inside = useContext(BackStack);
  return !bar || inside ? children : <Above>{children}</Above>;
}
/** A layer of its own over the whole phone, for pages and windows opened from a part of somebody else's page. */
export function Above({ children }: { children: React.ReactNode }) {
  const [stack] = useState<Backs>(() => []);
  return <Modal visible transparent onRequestClose={() => stack[stack.length - 1]?.()}><BackStack.Provider value={stack}>{children}</BackStack.Provider></Modal>;
}

type WindowProps = React.ComponentProps<typeof Sheet> & { /** One step back inside the window; true when it did. */ back?: () => boolean };
/** A window over a shipping page: the phone's back button closes it, and nothing under it. */
export const ShippingWindow = (props: WindowProps) => <Layer><Rising {...props} /></Layer>;
function Rising({ closeRef, back, ...props }: WindowProps) {
  const own = useRef<(() => void) | null>(null), close = closeRef ?? own;
  useBackButton(true, () => { if (props.closeDisabled || back?.() || props.holdClose?.()) return; close.current?.(); });
  return <Sheet {...props} closeRef={close} />;
}

type PageProps = {
  /** Said to a screen reader; the page draws its own head. */ title: string; children: React.ReactNode; onClose: () => void;
  closeRef?: React.MutableRefObject<(() => void) | null>; holdClose?: () => boolean; closeDisabled?: boolean; testID?: string;
  /** He pressed back while something is on its way to the server. */ onWait?: () => void;
  /** Goes one step back inside the page; true when it did, so the page stays. */ back?: () => boolean; backLabel?: string;
};
/** A page of its own over the place he came from: it comes in from the side and goes back to it. What is inside draws its own head with the
 *  kit's page parts, and finds the way back there. */
export const ShippingPage = (props: PageProps) => <Layer><Arriving {...props} /></Layer>;
function Arriving({ title, children, onClose, closeRef, holdClose, closeDisabled, testID, onWait, back, backLabel = "رجوع" }: PageProps) {
  const insets = useSafeAreaInsets(), over = usePageOver(), own = useRef<(() => void) | null>(null), close = closeRef ?? own;
  const latest = useRef({ back, holdClose, closeDisabled, onWait });
  useLayoutEffect(() => { latest.current = { back, holdClose, closeDisabled, onWait }; });
  const leave = useCallback(() => { const now = latest.current; if (now.closeDisabled) { now.onWait?.(); return; } if (now.back?.() || now.holdClose?.()) return; close.current?.(); }, [close]);
  useBackButton(true, leave);
  const frame = useMemo<Frame>(() => ({ top: insets.top, bottom: insets.bottom, root: false, bar: false, ...over.frame, back: leave, backLabel }), [insets.top, insets.bottom, over, leave, backLabel]);
  return (
    <Sheet title={title} edge="details" ownFrame onClose={onClose} closeRef={close} holdClose={holdClose} closeDisabled={closeDisabled} testID={testID}>
      <View style={{ flex: 1, marginTop: -insets.top, marginBottom: -insets.bottom }}><PageFrameProvider value={frame}>{children}</PageFrameProvider></View>
    </Sheet>
  );
}

/** One small line in the middle of the page's margins: what the list below is. */
export function Lead({ children, testID }: { children: string; testID?: string }) {
  const c = useLeaf();
  return <L testID={testID} size={14} color={c.muted}>{children}</L>;
}
/** Large letters on this phone. */
export const useBig = () => useLetters() >= 1.25;

/** On the green leaf: the parcel's number, who it is for and where it goes. */
export function ParcelHead({ no, name, place, line }: { no: number; name: string; /** Province, and the area after it. */ place: string[]; line?: string }) {
  const { width } = useRoom(), gutter = useGutter(), letters = useLetters(), text = String(no), size = (text.length > 5 ? 38 : text.length > 4 ? 46 : text.length > 3 ? 56 : 64) * (width <= 345 ? 0.86 : 1);
  // Beside the number only where a name of two or three words does not fall into a column of single words.
  const big = Math.min(width, 760) - gutter * 2 - 14 - widthOf(text) * size * letters < 128 * letters;
  return (
    <View style={[row, { alignItems: "flex-start", gap: 14, flexWrap: big ? "wrap" : "nowrap" }]}>
      <L weight={800} size={size} color="#FFFFFF" maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ writingDirection: "ltr", flexShrink: 0, lineHeight: size * 1.16 }}>{text}</L>
      <View style={{ flex: 1, minWidth: big ? "70%" : 0, paddingTop: 4 }}>
        <Name parts={name} size={22} color="#FFFFFF" />
        {!!place[0] && <L color="#FFFFFF" style={{ opacity: 0.92, marginTop: airUnder(name, 22) }}><L weight={700} color="#FFFFFF">{place[0]}</L>{place[1] ? "، " + place[1] : ""}</L>}
        {!!line && <L size={14} color="#FFFFFF" style={{ opacity: 0.86 }}>{line}</L>}
      </View>
    </View>
  );
}
/** On the green leaf: the one thing to do or know now, and one sentence about it. */
export function LeafSay({ icon, title, say, calm, testID }: { icon: string; title: string; say?: string; /** It has ended: nothing waits for him, so its picture is not gold. */ calm?: boolean; testID?: string }) {
  const c = useLeaf();
  return (
    <View testID={testID} accessible accessibilityLiveRegion="polite" accessibilityLabel={title + (say ? "، " + say : "")} style={{ marginTop: 14 }}>
      <View style={[row, { alignItems: "flex-start", gap: 10 }]}>
        <View style={{ paddingTop: 9 }}><LeafIcon name={icon} size={25} color={calm ? "#FFFFFF" : c.gold} /></View>
        <L weight={700} size={24} color="#FFFFFF" style={{ flex: 1 }}>{title}</L>
      </View>
      {!!say && <L color="#FFFFFF" style={{ opacity: 0.92, marginTop: 2 }}>{say}</L>}
    </View>
  );
}
/** The round glass keys of a parcel, each with its word under it. */
export function DewKeys({ items }: { items: ({ icon: string; label: string; name?: string; onPress: () => void; testID?: string } | false)[] }) {
  const shown = items.filter(Boolean) as Exclude<(typeof items)[number], false>[];
  if (!shown.length) return null;
  return (
    <View style={[row, { justifyContent: "space-around", marginTop: 10, marginBottom: 4 }]}>
      {shown.map((k) => (
        <View key={k.label} style={{ alignItems: "center", gap: 6, minWidth: 74 }}>
          <DewButton icon={k.icon} label={k.name ?? k.label} onPress={k.onPress} size={52} testID={k.testID} />
          <L size={13} weight={600} center color="#FFFFFF" accessible={false} importantForAccessibility="no">{k.label}</L>
        </View>
      ))}
    </View>
  );
}

/** One product of a parcel: its picture, or the picture of its family. */
export function ProductRow({ name, note, image, qty, mark, on, onPress, chevron, expanded, testID, label }: { name: string; note?: string; image?: string | null; qty: number; mark?: "check"; on?: boolean; onPress?: () => void; chevron?: boolean; expanded?: boolean; testID?: string; label?: string }) {
  return <Row title={name} note={note} image={pictureOr(image, familyPicture(name))} end={<L weight={700} style={{ writingDirection: "rtl" }}>{"×" + qty}</L>} mark={mark} on={on} onPress={onPress} chevron={chevron} expanded={expanded} testID={testID} label={label} />;
}

const bare = (text: string) => text.replace(/[\s,٬،]/g, "");
const spaced = (text: string) => { const n = parseAmount(text); return n == null ? text : n.toLocaleString("en-US", { maximumFractionDigits: 2 }); };
/** An amount he types: figures only, and the thousands stand apart once he leaves the field. The text never changes when he comes back to it,
 *  so what the phone selected for him stays selected. */
export function MoneyField({ value, onChangeText, onFocus, onBlur, ...props }: FieldProps & { value: string }) {
  const [on, setOn] = useState(false), [text, setText] = useState(() => spaced(value)), shown = bare(text) === bare(value) ? text : on ? value : spaced(value);
  return <Field figures keyboardType="decimal-pad" inputMode="decimal" maxLength={15} {...props} value={shown}
    onChangeText={(next) => { setText(next); onChangeText?.(bare(next)); }} {...selectWritten((e) => { setOn(true); setText(shown); onFocus?.(e); })} onBlur={(e) => { setOn(false); setText(spaced(value)); onBlur?.(e); }} />;
}
/** What matters about a line, said first and strongly, then the rest of it. */
export function Said({ strong, rest, color }: { strong?: string | null; rest: string; color: string }) {
  const c = useLeaf();
  return <L size={14} color={c.muted}>{strong ? <L size={14} weight={700} color={color}>{strong}</L> : null}{strong && rest ? "، " : ""}{rest}</L>;
}
