// The window of the store's four desks (her identity, offers, collections, routines). One full-screen window over the
// gallery; inside it a list opens an editor and an editor opens the product picker, each a page over the one before,
// which stays mounted and hidden: her words, choices and place in the list are there when she comes back. Nothing here
// opens a window over a window.
//
// Back (the system's, the browser's, the arrow, a screen reader's escape) asks the newest page first: an editor with
// unsaved words asks before it goes, then the page under it, then the window closes into the card it came from.
//
// Motion (docs/motion-map.ar.md, «إدارة المتجر»): the window as in pricing (280 in from its card, 200 out); a page slides
// 25 points from the left as it opens and the one under it from the right as it returns, 280 ms, both from 30 % so no
// frame between them is empty; reduced motion shows it
// at once.
import React, { createContext, useCallback, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Landing, ScreenTransition } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { Button, Txt } from "../../design/kit";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { useReducedMotionSetting } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { PageHead, PricingWindow, type Origin, type WindowHandle } from "../pricing/Window";
import { useStableCallback } from "../stable";
import { rtlRow } from "../storefront/controls";
import { parkedGallery, parkedProps } from "../storefront/galleryVisibility";
import { useKeyboardReveal } from "../storefront/useKeyboardReveal";

type List = React.ComponentRef<typeof ScrollView>;
/** True: it answered Back. */
type Back = () => boolean;
const Pages = createContext<{ add: (back: Back) => () => void; back: () => void }>({ add: () => () => {}, back: () => {} });
export const useStoreBack = () => useContext(Pages).back;

/** A page's own answer to Back (an open question, unsaved words), asked before the pages under it. */
export function useAnswerBack(back: Back) {
  const { add } = useContext(Pages), run = useStableCallback(back);
  useEffect(() => add(run), [add, run]);
}

export function StoreWindow({ label, origin, onClosed, ref, children }: { label: string; origin?: Origin | null; onClosed: () => void; ref?: React.Ref<WindowHandle>; children: React.ReactNode }) {
  const page = useRef<WindowHandle>(null);
  const [stack] = useState<Back[]>(() => []);
  const back = useCallback(() => {
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i]()) return;
    page.current?.close();
  }, [stack]);
  const add = useCallback((one: Back) => { stack.push(one); return () => { const i = stack.lastIndexOf(one); if (i >= 0) stack.splice(i, 1); }; }, [stack]);
  useImperativeHandle(ref, () => ({ close: () => page.current?.close() }), []);
  const value = useMemo(() => ({ add, back }), [add, back]);
  return (
    <PricingWindow ref={page} label={label} testID="store-window" origin={origin} onBack={back} onClosed={onClosed}>
      <Pages.Provider value={value}>{children}</Pages.Provider>
    </PricingWindow>
  );
}

/** A page, and the page over it while there is one. `over.key` names it, so another one replaces it whole. */
export function PageLayers({ over, onBack, children }: { over?: { key: string; node: React.ReactNode } | null; onBack: () => void; children: React.ReactNode }) {
  const { add } = useContext(Pages);
  const open = !!over;
  // The second tap of a fast pair belongs to the page she left, not to the button that takes its place. No longer than
  // that: the first press she means on the new page (a long press to drag, too) is always heard.
  const at = over?.key ?? "", [settled, setSettled] = useState(at);
  useEffect(() => { const timer = setTimeout(() => setSettled(at), 150); return () => clearTimeout(timer); }, [at]);
  const close = useStableCallback(() => { onBack(); return true; });
  const opener = useRef<HTMLElement | null>(null);
  // Before the effects of the page that opens (useAnswerBack), so that page is asked first.
  useLayoutEffect(() => {
    if (!open) return;
    Keyboard.dismiss();
    if (Platform.OS === "web") opener.current = document.activeElement as HTMLElement | null;
    const remove = add(close);
    return () => {
      remove();
      // The keyboard's place comes back to the button that opened the page, once this one is drawn again.
      if (Platform.OS === "web") setTimeout(() => { if (opener.current?.isConnected) opener.current.focus({ preventScroll: true }); }, 0);
    };
  }, [open, add, close]);
  return (
    <View style={styles.fill} pointerEvents={settled === at ? undefined : "none"}>
      <View {...(open && parkedProps)} style={open ? parkedGallery : styles.fill}>
        <ScreenTransition kind="slideBack" transitionKey={open ? 1 : 0} initial={false} duration={duration.enter}>{children}</ScreenTransition>
      </View>
      {over && <ScreenTransition key={over.key} kind="slideIn" duration={duration.enter}>{over.node}</ScreenTransition>}
    </View>
  );
}

/** A page's frame: the head with Back, what scrolls, and the action under it in the flow, so it never covers a row. On the
 *  phones the page ends on the keyboard, with the field she writes in and the action both above it (on the web the
 *  window's KeyboardRoom does it). */
export function StorePage({ title, note, trailing, footer, scroll = true, scrollRef, onScroll, testID, children }: {
  title: string; note?: string; trailing?: React.ReactNode; footer?: React.ReactNode; testID?: string; children: React.ReactNode;
  /** Off when the page brings a list of its own. */
  scroll?: boolean; scrollRef?: React.Ref<List>; onScroll?: React.ComponentProps<typeof ScrollView>["onScroll"];
}) {
  const c = usePalette(), back = useStoreBack(), keyboard = useKeyboardReveal(useReducedMotionSetting());
  const { frame, scroll: list, inset, reveal, settle } = keyboard;
  useImperativeHandle(scrollRef, () => list.current!, [list]);
  const moved = useStableCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => { keyboard.onScroll(event); onScroll?.(event); });
  return (
    <KeyboardFocus.Provider value={reveal}>
    <View ref={frame} style={[styles.fill, { paddingBottom: inset }]} testID={testID}>
      <PageHead title={title} note={note} onBack={back} trailing={trailing} testID="store-back" />
      {scroll ? <ScrollView ref={list} onScroll={moved} onScrollEndDrag={moved} onMomentumScrollEnd={moved} scrollEventThrottle={16} onLayout={e => settle(e.nativeEvent.layout.height)}
        style={styles.fill} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">{children}</ScrollView> : children}
      {!!footer && <View style={[styles.foot, { borderColor: c.line, backgroundColor: c.ivory }]}>{footer}</View>}
    </View>
    </KeyboardFocus.Provider>
  );
}

/** Asks before unsaved words are lost: Back opens the question in the page's own footer, a second Back takes it away. */
export function useLeaveAsk(dirty: boolean) {
  const [asking, setAsking] = useState(false);
  useAnswerBack(() => {
    if (asking) { setAsking(false); return true; }
    if (!dirty) return false;
    Keyboard.dismiss();
    setAsking(true);
    return true;
  });
  return { asking: asking && dirty, stay: () => setAsking(false) };
}

export function LeaveAsk({ title, problem, onSave, onDraft, onLeave, onStay }: {
  title: string; onSave: () => void; onLeave: () => void; onStay: () => void;
  /** What is not complete can still be kept aside. */
  onDraft?: () => void;
  /** Why it cannot be saved yet: then the way on is to finish it. */
  problem?: string;
}) {
  return (
    <Landing from="below" ms={duration.feedback} gentle style={{ gap: space.sm }} testID="store-leave">
      <Txt style={styles.bold} accessibilityLiveRegion="polite">{problem ? "لم يكتمل بعد. تخرجين دون حفظه؟" : "عندكِ تعديل لم يُحفظ"}</Txt>
      {!!problem && <Txt kind="small" tone="soft">{problem}</Txt>}
      {problem ? <Button title="إكماله الآن" onPress={onStay} testID="store-leave-stay" /> : <Button title={title} onPress={onSave} testID="store-leave-save" />}
      <View style={[rtlRow, { gap: space.sm }]}>
        {!!problem && onDraft && <Button small variant="ghost" title="حفظ مسوّدة" onPress={onDraft} style={styles.fill} testID="store-leave-draft" />}
        {!problem && <Button small variant="ghost" title="متابعة التعديل" onPress={onStay} style={styles.fill} testID="store-leave-stay" />}
        <Button small variant="ghost" title="خروج دون حفظ" onPress={onLeave} style={styles.fill} testID="store-leave-go" />
      </View>
    </Landing>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  body: { padding: space.lg, paddingBottom: space.xl, gap: space.lg },
  foot: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, borderTopWidth: StyleSheet.hairlineWidth, gap: space.sm },
});
