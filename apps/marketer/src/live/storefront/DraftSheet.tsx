import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { Landing, ChangeRow, ChangesBar, changesCount, useToast, type Change, type Draft } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { themedStyles } from "../../design/Theme";
import { useNotify } from "../../design/Feedback";
import { EASE_IN_OUT, EASE_OUT } from "../../design/motion";
import { Sheet, useSheetClose } from "./controls";
import { preferenceSaves } from "../../design/icons/signals";

// One pattern for every setting that waits for her confirmation (owner, 2 December 2026): while her choices differ
// from what is applied, the «N تغييرات · تجاهل · مراجعة» bar holds the foot of the sheet; «مراجعة» lists each change
// as before → after with its own undo, then applies or discards them all. Closing with changes not applied asks first.
// After a save the toast «اعتُمدت التغييرات» confirms and the sheet closes; a failure keeps the draft and its message.
//
// Motion: the bar and the idle line share one slot (see ChangesBar in @naturecare/ui); the leave question rises in
// (220ms) and fades out (150ms) as the bar fades back; the sheet's frame carries every change of height (controls.tsx).
// A row undone fades out in place (150ms) while the rows under it glide up (200ms, ease in-out). Everything eases out;
// under reduced motion only the fades stay.

/** A fade of 150ms that still plays under reduced motion (opacity only). */
const quietOut = FadeOut.duration(150).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
/** Something on screen moving to its new place (200ms, ease in-out); skipped under reduced motion. */
const glide = LinearTransition.duration(200).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System);

type Visual = (change: Change, side: "before" | "after") => React.ReactNode;

/** Toast after a save: what was applied, in her words. */
function useApplied() {
  const toast = useToast();
  return (count: number) => toast.show({ title: "اعتُمدت التغييرات", message: changesCount(count), meaning: "done", durationMs: 2600 });
}

export function DraftSheet<T>({ title, draft, onClose, applyTitle, idle, note, visual, expanded, children, footerTop, onLeaving, waiting }: {
  title: string;
  draft: Draft<T>;
  onClose: () => void;
  /** The review's main button: «اعتماد المظهر». */
  applyTitle: string;
  /** A short line in the bar's place while nothing has changed. */
  idle: string;
  /** The review's opening line (e.g. that the preview is not saved yet). */
  note?: string;
  visual?: Visual;
  expanded?: boolean;
  children: React.ReactNode;
  /** Shown above the bar (a running total). */
  footerTop?: React.ReactNode;
  /** «الخروج دون حفظ» was pressed: a live preview goes back to what is applied under the closing scrim. */
  onLeaving?: () => void;
  /** Shown in the choices' place, without the bar, while what is applied is not known yet (being read, or unread). */
  waiting?: React.ReactNode;
}) {
  const styles = useStyles();
  const applied = useApplied();
  const notify = useNotify();
  const [reviewing, setReviewing] = useState(false);
  // The draft she tried to leave with: any new choice answers «اعتماديها قبل الخروج؟» by staying.
  const [leftWith, setLeftWith] = useState<T | null>(null);
  const leaving = leftWith !== null && leftWith === draft.draft;
  const [done, setDone] = useState(false);
  const close = useRef<(() => void) | null>(null);
  // The sheet closes itself once the save has finished and it is no longer busy.
  useEffect(() => { if (done && !draft.busy) close.current?.(); }, [done, draft.busy]);
  // The animated settings gear turns one tooth for each new choice (nothing is saved yet).
  // What arrives while the sheet waits is not a choice of hers.
  const choice = useRef(draft.draft);
  const held = !!waiting;
  const wasHeld = useRef(held);
  useEffect(() => {
    const arrived = wasHeld.current;
    wasHeld.current = held;
    if (choice.current === draft.draft) return;
    choice.current = draft.draft;
    if (!arrived) preferenceSaves.adjusted.emit(Date.now());
  }, [draft.draft, held]);
  async function apply() {
    const count = draft.count;
    if (!count || draft.busy) return false;
    // The gears follow this real save: the loading path while it runs, the check only if it succeeds.
    const save = preferenceSaves.start();
    const ok = await draft.apply();
    preferenceSaves.end(save, ok);
    notify(ok);
    if (ok) { applied(count); setDone(true); }
    return ok;
  }
  const holdClose = () => { if (!draft.changed) return false; setReviewing(false); setLeftWith(draft.draft); return true; };
  return (
    <>
      {/* «الخروج دون حفظ» closes first; the draft is dropped once the sheet is gone, so its footer never snaps to idle. */}
      <Sheet title={title} busy={draft.busy} onClose={() => { if (draft.changed) draft.discard(); onClose(); }} holdClose={holdClose} closeRef={close}
        expanded={expanded} footer={waiting ? undefined : <>
        {!!draft.error && !reviewing && <Banner tone="danger" message={draft.error} action={draft.busy ? undefined : { title: "إعادة محاولة الحفظ", onPress: () => void apply() }} />}
        {footerTop}
        {leaving && draft.changed
          ? <LeavePrompt busy={draft.busy} count={draft.count} apply={apply} stay={() => setLeftWith(null)} leave={onLeaving} />
          // On the way into the question the bar fades out (150ms) instead of vanishing.
          : <Animated.View exiting={quietOut} layout={glide}>
            <ChangesBar count={draft.count} changes={draft.changes} onUndo={draft.undo} disabled={draft.busy} onDiscard={draft.discard} onReview={() => { draft.clearError(); setReviewing(true); }}
              idle={<Txt kind="caption" tone="soft" style={styles.idle}>{idle}</Txt>} />
          </Animated.View>}
      </>}>
        {waiting ?? children}
      </Sheet>
      {reviewing && <ChangesReview draft={draft} applyTitle={applyTitle} note={note} visual={visual} apply={apply} close={() => setReviewing(false)} />}
    </>
  );
}

/** Asked when she closes with changes not applied: apply them on the way out, leave without them, or keep editing. */
export function LeavePrompt({ busy, count, apply, stay, leave, applyTitle = "اعتماد والخروج", question = "اعتماديها قبل الخروج؟" }: {
  busy: boolean; count: number; apply: () => Promise<boolean> | void; stay: () => void; leave?: () => void;
  /** The way forward: apply on the way out, or (for an order edit) review before saving. */
  applyTitle?: string; question?: string;
}) {
  const styles = useStyles();
  const closeNow = useSheetClose();
  return (
    <Animated.View exiting={quietOut} layout={glide}><Landing from="below" ms={220} gentle style={styles.leaving} testID="changes-leave">
      <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">{`لم تُعتمد تغييراتك بعد (${changesCount(count)}). ${question}`}</Txt>
      <Button title={applyTitle} loading={busy} onPress={() => void apply()} />
      <Button title="الخروج دون حفظ" variant="ghost" disabled={busy} onPress={() => { leave?.(); closeNow(); }} />
      <Pressable accessibilityRole="button" accessibilityLabel="متابعة التعديل" disabled={busy} onPress={stay}
        style={({ pressed }) => [styles.stay, pressed && { opacity: 0.6 }]}>
        <Txt kind="small" tone="brand" style={styles.stayText}>متابعة التعديل</Txt>
      </Pressable>
    </Landing></Animated.View>
  );
}

/** The review sheet: every pending change as before → after, each with its own undo, then apply or discard all. */
export function ChangesReview<T>({ draft, applyTitle, note, visual, apply, close }: {
  draft: Draft<T>;
  applyTitle: string;
  note?: string;
  visual?: Visual;
  apply: () => Promise<boolean>;
  close: () => void;
}) {
  const styles = useStyles();
  const shut = useRef<(() => void) | null>(null);
  // Nothing left to review (the last change undone, all discarded or applied): the review closes itself.
  useEffect(() => { if (!draft.changed && !draft.busy) shut.current?.(); }, [draft.changed, draft.busy]);
  return (
    <Sheet title="مراجعة التغييرات" busy={draft.busy} onClose={close} closeRef={shut} holdHeight footer={<>
      {/* A failed save keeps her changes and says so; the retry is offered right on the message. */}
      {!!draft.error && <Banner tone="danger" message={draft.error} action={draft.busy ? undefined : { title: "إعادة محاولة الحفظ", onPress: () => void apply() }} />}
      {/* An error above the buttons pushes them down with a glide, not a jump. */}
      <Animated.View layout={glide} style={styles.buttons}>
        <Button title={applyTitle} loading={draft.busy} disabled={!draft.changed} onPress={() => void apply()} />
        <Button title="تجاهل التغييرات" variant="ghost" disabled={draft.busy} onPress={draft.discard} />
      </Animated.View>
    </>}>
      <Txt kind="small" tone="soft">{note ?? "لم يُعتمد شيء بعد. راجعي كل تغيير قبل الاعتماد، أو تراجعي عن أي واحد منها."}</Txt>
      <ChangeList changes={draft.changes} undo={draft.undo} busy={draft.busy} visual={visual} />
    </Sheet>
  );
}

/** The rows of a review; an undone row fades out in place while the rest close the gap. */
export function ChangeList({ changes, undo, busy, visual }: { changes: Change[]; undo: (key: string) => void; busy: boolean; visual?: Visual }) {
  const styles = useStyles();
  return (
    <View style={styles.list}>
      {changes.map((change, index) => (
        <Animated.View key={change.key} exiting={quietOut} layout={glide}>
          <ChangeRow change={change} index={index} onUndo={undo} disabled={busy} before={visual?.(change, "before")} after={visual?.(change, "after")} />
        </Animated.View>
      ))}
    </View>
  );
}

const useStyles = themedStyles(() => StyleSheet.create({
  idle: { textAlign: "center", paddingVertical: space.xs },
  leaving: { gap: space.sm },
  list: { gap: space.md },
  buttons: { gap: space.sm },
  stay: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: space.md },
  stayText: { fontFamily: font.bold, textDecorationLine: "underline" },
}));
