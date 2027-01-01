// «حساب Google» in the account settings: link Google so the marketer can sign in with it, or unlink it. Hidden until
// the server offers Google (docs/google-sign-in.ar.md). Linking opens the system browser and returns to the app.
// While the link is being read the row keeps its place (a placeholder of its size); a read that fails says so, with a
// retry, and is never shown as «not linked» (a tap would start a second link for an account already linked).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Link2, Link2Off, RefreshCw } from "lucide-react-native";
import { Banner, Button, Skeleton, Txt } from "../../design/kit";
import { continuous, font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { useNotify } from "../../design/Feedback";
import { useReducedMotionSetting } from "../../design/motion";
import { rtlRow, Sheet, useSheetClose } from "../storefront/controls";
import { GoogleCancelled, googleAvailable, googleError, googleIdentity, googleLeavesPage, linkGoogle, takeGoogleLinkResult, unlinkGoogle } from "../google";
import { GOOGLE_ROUND_TRIP } from "../GoogleSignup";

/** "checking": not yet known whether the server offers Google (nothing drawn, so a server without it shows no flash);
 *  "loading": offered, the link being read (a placeholder of the row's size); "failed": the read did not answer. */
type State = { email: string | null } | "checking" | "loading" | "failed" | "hidden";

/** «إبقاء الربط»: the sheet closes with its own exit (never pressed while busy). */
function KeepLink({ disabled }: { disabled: boolean }) {
  const close = useSheetClose();
  return <Button variant="ghost" title="إبقاء الربط" disabled={disabled} onPress={close} />;
}

export function GoogleAccount() {
  const color = usePalette();
  const styles = useStyles();
  const notify = useNotify();
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [unlinked, setUnlinked] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  // Back from Google's page in the browser (App.tsx opens «الأمان» again): the result is shown on this row, which
  // is brought into view, the email of the linked account in its caption.
  const [returned, setReturned] = useState(false);
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  const reduced = useReducedMotionSetting();
  // The row leaves its linked form (a read that failed, or Google no longer offered): no unlink sheet waits behind it,
  // so a retry that brings the row back never brings the sheet back with it.
  const leaveRow = (next: "failed" | "hidden") => { setConfirm(false); setUnlinked(false); setState(next); };
  const read = useCallback(async () => {
    const offered = await googleAvailable();
    if (!offered) { leaveRow(offered === false ? "hidden" : "failed"); return; }
    setState((now) => (now === "checking" || now === "failed" ? "loading" : now));
    try {
      const linked = await googleIdentity();
      setState({ email: linked ? linked.email || "مربوط" : null });
    } catch {
      leaveRow("failed");
    }
    const result = takeGoogleLinkResult();
    if (result) {
      setReturned(true);
      if (result.tone === "success") setMessage(result.message); else setError(result.message);
    }
  }, []);
  // After a link or an unlink that the server has done: the row says so at once, and this reads the account behind it
  // without ever taking the row over (a read that fails then keeps what is shown, so the success message and the
  // sheet's own exit stay; a failed re-read never unmounts the sheet in one frame).
  const refresh = useCallback(async () => {
    try {
      const linked = await googleIdentity();
      setState({ email: linked ? linked.email || "مربوط" : null });
    } catch { /* keep what is shown: the server already answered the change itself */ }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(read);
  }, [read]);
  useEffect(() => {
    if (!returned || Platform.OS !== "web") return;
    revealInScroller(frame.current as unknown as HTMLElement | null, reduced);
  }, [returned, reduced]);
  // Unlinked: the sheet leaves with its exit once busy has cleared (it refuses to close while busy).
  const closeRef = useRef<(() => void) | null>(null);
  useEffect(() => { if (unlinked && !busy) closeRef.current?.(); }, [unlinked, busy]);
  if (state === "hidden" || state === "checking") return null;
  if (state === "loading") return <View style={styles.placeholder} testID="google-account-loading"><Skeleton height={touch + 10} /></View>;
  if (state === "failed") return (
    <View ref={frame} testID="google-account">
      <Pressable accessibilityRole="button" accessibilityLabel="تعذّر التحقق من ربط Google، إعادة المحاولة"
        onPress={() => { setState("loading"); void read(); }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <Link2 size={21} color={color.inkSoft} />
        <View style={styles.flex}>
          <Txt style={styles.bold}>حساب Google</Txt>
          <Txt kind="caption" tone="danger" selectable={false}>تعذّر التحقق من ربط Google. اضغطي لإعادة المحاولة.</Txt>
        </View>
        <RefreshCw size={18} color={color.brand} aria-hidden />
      </Pressable>
    </View>
  );
  const linked = state.email !== null;

  async function link() {
    setBusy(true); setError(""); setMessage("");
    try {
      // In the browser the page leaves for Google here; the result is shown when it comes back (App.tsx).
      await linkGoogle("account");
      setState({ email: "مربوط" });
      void refresh();
      notify(true);
      setMessage("رُبط حساب Google. يمكنك الدخول به من شاشة تسجيل الدخول.");
    } catch (e) {
      if (!(e instanceof GoogleCancelled)) { notify(false); setError(googleError((e as Error).message || "")); }
    } finally { setBusy(false); }
  }
  async function unlink() {
    setBusy(true); setError(""); setMessage("");
    try {
      await unlinkGoogle();
      setState({ email: null });
      void refresh();
      notify(true);
      setUnlinked(true);
      setMessage("فُكّ ربط حساب Google. الدخول برقمك وكلمة المرور كما هو.");
    } catch (e) {
      notify(false);
      setError(googleError((e as Error).message || ""));
    } finally { setBusy(false); }
  }
  // The sheet has left (unlinked, kept, Back or the scrim): a refusal shown inside it does not stay behind on the row.
  const sheetGone = () => { if (!unlinked) setError(""); setUnlinked(false); setConfirm(false); };
  const Icon = linked ? Link2 : Link2Off;
  return (
    <View ref={frame} style={{ gap: space.sm }} testID="google-account">
      <Pressable accessibilityRole="button" accessibilityLabel={linked ? "حساب Google مربوط، فك الربط" : "ربط حساب Google"}
        accessibilityState={{ busy, disabled: busy }} aria-busy={busy} aria-disabled={busy} disabled={busy}
        onPress={() => (linked ? setConfirm(true) : void link())} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <Icon size={21} color={color.brand} />
        <View style={styles.flex}>
          <Txt style={styles.bold}>{busy && !linked ? (googleLeavesPage ? "جارٍ فتح صفحة Google…" : "جارٍ الربط…") : "حساب Google"}</Txt>
          <Txt kind="caption" tone="soft">{linked ? state.email : "اربطيه لتدخلي به دون كلمة المرور"}</Txt>
        </View>
      </Pressable>
      {!linked && googleLeavesPage && <Txt kind="caption" tone="soft">{GOOGLE_ROUND_TRIP}</Txt>}
      {!!message && <Banner tone="success" message={message} />}
      {!!error && !confirm && <Banner tone="danger" message={error} />}
      {confirm && (
        <Sheet title="فك ربط حساب Google" busy={busy} closeRef={closeRef} onClose={sheetGone}>
          <Txt>لن تستطيعي الدخول بحساب Google بعد فك الربط. يبقى الدخول برقمك وكلمة المرور كما هو.</Txt>
          {!!error && <Banner tone="danger" message={error} />}
          <Button title={unlinked ? "فُكّ الربط" : "فك الربط"} loading={busy} completed={unlinked} onPress={() => void unlink()} />
          <KeepLink disabled={busy || unlinked} />
        </Sheet>
      )}
    </View>
  );
}

/** Brings the row into view inside the screen's own scroller only (never the page itself, which would move the whole
 *  app under the browser's bars, as Element.scrollIntoView does). */
function revealInScroller(node: HTMLElement | null, reduced: boolean) {
  let scroller = node?.parentElement ?? null;
  while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight))
    scroller = scroller.parentElement;
  if (!node || !scroller) return;
  const box = node.getBoundingClientRect(), view = scroller.getBoundingClientRect();
  if (box.top >= view.top && box.bottom <= view.bottom) return;
  const top = scroller.scrollTop + box.top - view.top - (view.height - Math.min(box.height, view.height)) / 2;
  scroller.scrollTo({ top: Math.max(0, top), behavior: reduced ? "auto" : "smooth" });
}

const useStyles = themedStyles((color) => StyleSheet.create({
  pressed: { opacity: 0.75 },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  placeholder: { minHeight: touch + 10 },
  row: { ...rtlRow, gap: space.md, minHeight: touch + 10, padding: space.md, backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: radius.md, ...continuous },
}));
