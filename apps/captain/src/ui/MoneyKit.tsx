// What the money pages share (the approved design, 29 December 2026): a window over a page, amounts that are shown on one page only while he
// hides them everywhere, a button that waits for its own request, what a page says when it could not fetch, and the lines of the log.
import React, { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Modal, View, type ScrollView } from "react-native";
import { L, LeafButton, MoneyRow, Note, PageTool, Section, SkeletonBlock, WordLink, useLeaf, useOnLeaf, type LeafButtonProps } from "@naturecare/ui";
import { clock, when, type CustodyRow } from "../domain/operations34";
import { dayWords, groupDays, movementAbout, movementTitle } from "../domain/money-view";
import { money } from "../domain/model";
import { Sheet } from "./primitives";

/** «+100,000 ل.س»: a left-to-right mark first, so a signed amount reads sign, digits, currency. Zero carries no direction. */
export function signedText(sign: string, text: string) { return /^0(\D|$)/.test(text) ? "\u200e" + text : "\u200e" + sign + text; }
export const signed = (n: number, m: (n: number) => string) => signedText(Number(n) > 0 ? "+" : "−", m(Math.abs(Number(n))));

/** A moment inside a line: «3:32 م» never breaks between its hour and its half of the day. */
const whole = (text: string) => text.replace(/ (ص|م)(?=\s|$)/g, "\u00a0$1");
export const moment = (at: string | number) => whole(when(at));
export const hour = (at: string | number) => whole(clock(at));

export type Say = {
  /** An amount with its currency, or dots. */ m: (n: number) => string;
  /** The same without the currency: in a list it is said once, above. */ bare: (n: number) => string;
  hidden: boolean; currency: string;
};
export function useSay(currency: string, hidden: boolean): Say {
  const m = useCallback((n: number) => (hidden ? "••••" : money(n, currency)), [hidden, currency]);
  const bare = useCallback((n: number) => (hidden ? "••••" : money(n, "").trim()), [hidden]);
  return React.useMemo(() => ({ m, bare, hidden, currency }), [m, bare, hidden, currency]);
}

/** While he hides the amounts everywhere, this page alone may show its own. */
export function useShown(hidden: boolean) {
  const [shown, show] = useState(false), hide = hidden && !shown;
  const eye = (brief?: boolean) => hidden ? <WordLink testID="show-here" icon={shown ? "eyeoff" : "eye"} label={shown ? "أخفِ" : brief ? "أظهره" : "أظهره هنا فقط"} name={shown ? "أخفِ المبلغ" : "أظهر المبلغ هنا فقط"} onPress={() => show(!shown)} /> : null;
  return { hide, eye, show: () => show(true) };
}

/** What did not arrive while the phone was offline is read again when the connection is back. It only reads. */
export function useBackOnline(readonly: boolean, missed: boolean, read: () => void) {
  const again = useEffectEvent(() => { if (missed) read(); });
  useEffect(() => { if (!readonly) again(); }, [readonly]);
}

/** The eye that hides the amounts on every screen, in the head of a money page. */
export function EyeTool({ hidden, onPress }: { hidden: boolean; onPress: () => void }) {
  return <PageTool key="eye" testID="toggle-amounts" icon={hidden ? "eye" : "eyeoff"} label={hidden ? "إظهار المبالغ" : "إخفاء المبالغ"} hint={hidden ? "المبالغ مخفية في كل الشاشات" : undefined} onPress={onPress} />;
}

/** A window over the page it was asked from. */
export function MoneyWindow({ onClose, ...sheet }: React.ComponentProps<typeof Sheet>) {
  return <Modal visible transparent onRequestClose={() => { if (!sheet.closeDisabled) onClose(); }}><Sheet {...sheet} onClose={onClose} /></Modal>;
}

/** A button whose request runs under it: it cannot be pressed twice, and what went wrong is said by the page. */
export function RunButton({ onPress, ...props }: Omit<LeafButtonProps, "onPress" | "busy"> & { onPress: () => Promise<unknown> | void }) {
  const [busy, setBusy] = useState(false), alive = useRef(true), flight = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return <LeafButton {...props} busy={busy} onPress={() => {
    if (flight.current) return;
    const run = onPress();
    if (!run) return;
    flight.current = true; setBusy(true);
    void run.catch(() => {}).finally(() => { flight.current = false; if (alive.current) setBusy(false); });
  }} />;
}

/** What could not be fetched, where it would have stood, and the way to try again. */
export function Failure({ children, onRetry, retry = "أعد المحاولة", testID, title }: { children: string; title?: string; onRetry?: () => Promise<unknown> | void; retry?: string; testID?: string }) {
  return <Note icon="unavailable" tone="bad" title={title} alert testID={testID} action={onRetry && <RunButton label={retry} icon="refresh" size="small" kind="dangerQuiet" onPress={onRetry} />}>{children}</Note>;
}

/** Lines that are coming, in their own shape. */
export function LinesLoading({ count = 3, label, testID = "list-loading" }: { count?: number; label: string; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 13, minHeight: 64 }}>
          <View style={{ flex: 1, alignItems: "flex-end", gap: 8 }}><SkeletonBlock width={i % 2 ? "52%" : "64%"} height={15} radius={7} /><SkeletonBlock width="38%" height={11} radius={6} /></View>
          <SkeletonBlock width={74} height={16} radius={7} />
        </View>
      ))}
    </View>
  );
}
/** The figure of the leaf while it is fetched for the first time. */
export function FigureLoading({ label }: { label: string }) {
  const onLeaf = useOnLeaf(), c = useLeaf();
  return (
    <View testID="summary-loading" accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} accessibilityLiveRegion="polite" style={{ alignItems: "flex-end", gap: 12, paddingTop: 14, paddingBottom: 12, opacity: onLeaf ? 0.22 : 1 }}>
      <View style={{ width: 148, height: 15, borderRadius: 7, backgroundColor: onLeaf ? "#FFFFFF" : c.wash }} /><View style={{ width: 236, height: 46, borderRadius: 14, backgroundColor: onLeaf ? "#FFFFFF" : c.wash }} />
    </View>
  );
}

/** One movement of the custody: what it was, with whom, when, and where it left his custody. */
export function MovementRow({ r, say, onPress, testID, brief }: { r: CustodyRow; say: Say; onPress: () => void; testID?: string; /** On a page where only the last ones stand. */ brief?: string }) {
  const up = Number(r.amount) > 0, title = movementTitle(r), about = movementAbout(r);
  return (
    <MoneyRow testID={testID} title={title} amount={signed(r.amount, say.bare)} onPress={onPress}
      lines={brief ? [brief] : [about, `${clock(r.at)}، ${up ? "زادت" : "نقصت"}${say.hidden ? " العهدة" : " إلى " + say.m(r.after)}${r.source === "backfill" ? "، من السجل السابق" : ""}`]}
      label={`${title}${about ? "، " + about : ""}، ${up ? "زيادة" : "نقص"} ${say.m(Math.abs(r.amount))}، ${clock(r.at)}، الرصيد قبلها ${say.m(r.before)} وبعدها ${say.m(r.after)}`} />
  );
}

/** Movements under their days, and what each whole day did to the custody. */
export function MovementDays({ rows, say, today, onOpen, whole = true, partial, prefix = "ledger-row-" }: {
  rows: CustodyRow[]; say: Say; today: string; onOpen: (seq: number) => void; /** All the movements of these days are here: a day may say its sum. */ whole?: boolean; /** The oldest day may go on past what was fetched. */ partial?: boolean; prefix?: string;
}) {
  const days = groupDays(rows);
  return <>{days.map((g, i) => (
    <View key={g.day} testID={"day-" + g.day}>
      <Section title={dayWords(g.day, today)} tight={i > 0} first={i === 0}
        end={!whole || (partial && i === days.length - 1) || say.hidden ? undefined : g.net ? `${g.net > 0 ? "زادت" : "نقصت"} ${say.m(Math.abs(g.net))}` : "بلا تغيّر في المجموع"} />
      {g.rows.map((r) => <MovementRow key={r.seq} r={r} say={say} testID={prefix + r.seq} onPress={() => onOpen(r.seq)} />)}
    </View>
  ))}</>;
}

type Spot = React.ElementRef<typeof View>;
/** The way from the main button to what is still missing on the page: `Part` marks a place, `lead` brings it into sight. */
export function usePlaces() {
  const page = useRef<React.ElementRef<typeof ScrollView>>(null), y = useRef(0), [parts] = useState(() => new Map<string, Spot>());
  const onScroll = useCallback((at: number) => { y.current = at; }, []);
  const lead = useCallback((name: string) => {
    const part = parts.get(name);
    if (part) part.measureInWindow((_x, top) => page.current?.scrollTo({ y: Math.max(0, y.current + top - 190), animated: true }));
  }, [parts]);
  const top = useCallback(() => page.current?.scrollTo({ y: 0, animated: true }), []);
  return { page, onScroll, lead, top, parts };
}
export function Part({ of, name, title, error, children }: { of: Map<string, Spot>; name: string; /** What it asks him. */ title?: string; error?: string; children: React.ReactNode }) {
  const c = useLeaf(), node = useRef<Spot>(null);
  useEffect(() => { const view = node.current; if (view) of.set(name, view); return () => { of.delete(name); }; }, [of, name]);
  return (
    <View ref={node} collapsable={false}>
      {!!title && <L weight={700} style={{ marginBottom: 8 }}>{title}</L>}
      {children}
      {!!error && <L accessibilityRole="alert" size={13} weight={700} color={c.red} style={{ marginTop: 6 }}>{error}</L>}
    </View>
  );
}
