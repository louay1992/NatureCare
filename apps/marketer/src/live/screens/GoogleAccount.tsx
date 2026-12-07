// «حساب Google» in the account settings: link Google so the marketer can sign in with it, or unlink it. Hidden until
// the server offers Google (docs/google-sign-in.ar.md). Linking opens the system browser and returns to the app.
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Link2, Link2Off } from "lucide-react-native";
import { Banner, Button, Txt } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { rtlRow, Sheet } from "../storefront/controls";
import { GoogleCancelled, googleAvailable, googleError, googleIdentity, googleLeavesPage, linkGoogle, unlinkGoogle } from "../google";
import { GOOGLE_ROUND_TRIP } from "../GoogleSignup";

type State = { email: string | null } | "loading" | "hidden";

export function GoogleAccount() {
  const color = usePalette();
  const styles = useStyles();
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const read = useCallback(async () => {
    if (!(await googleAvailable())) { setState("hidden"); return; }
    const linked = await googleIdentity().catch(() => null);
    setState({ email: linked ? linked.email || "مربوط" : null });
  }, []);
  useEffect(() => {
    void Promise.resolve().then(read);
  }, [read]);
  if (state === "hidden" || state === "loading") return null;
  const linked = state.email !== null;

  async function link() {
    setBusy(true); setError(""); setMessage("");
    try {
      // In the browser the page leaves for Google here; the result is shown when it comes back (App.tsx).
      await linkGoogle("account");
      await read();
      setMessage("رُبط حساب Google. يمكنك الدخول به من شاشة تسجيل الدخول.");
    } catch (e) {
      if (!(e instanceof GoogleCancelled)) setError(googleError((e as Error).message || ""));
    } finally { setBusy(false); }
  }
  async function unlink() {
    setBusy(true); setError(""); setMessage("");
    try {
      await unlinkGoogle();
      setConfirm(false);
      await read();
      setMessage("فُكّ ربط حساب Google. الدخول برقمك وكلمة المرور كما هو.");
    } catch (e) {
      setError(googleError((e as Error).message || ""));
    } finally { setBusy(false); }
  }
  const Icon = linked ? Link2 : Link2Off;
  return (
    <View style={{ gap: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={linked ? "حساب Google مربوط، فك الربط" : "ربط حساب Google"}
        accessibilityState={{ busy, disabled: busy }} disabled={busy}
        onPress={() => (linked ? setConfirm(true) : void link())} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <Icon size={21} color={color.brand} />
        <View style={styles.flex}>
          <Txt style={styles.bold}>{busy && !linked ? (googleLeavesPage ? "جارٍ فتح صفحة Google…" : "جارٍ الربط…") : "حساب Google"}</Txt>
          <Txt kind="caption" tone="soft">{linked ? state.email : "اربطيه لتدخلي به دون كلمة المرور"}</Txt>
        </View>
      </Pressable>
      {!linked && googleLeavesPage && <Txt kind="caption" tone="soft">{GOOGLE_ROUND_TRIP}</Txt>}
      {!!message && <Banner tone="success" message={message} />}
      {!!error && <Banner tone="danger" message={error} />}
      {confirm && (
        <Sheet title="فك ربط حساب Google" busy={busy} onClose={() => { if (!busy) setConfirm(false); }}>
          <Txt>لن تستطيعي الدخول بحساب Google بعد فك الربط. يبقى الدخول برقمك وكلمة المرور كما هو.</Txt>
          {!!error && <Banner tone="danger" message={error} />}
          <Button title="فك الربط" loading={busy} onPress={() => void unlink()} />
          <Button variant="ghost" title="إبقاء الربط" disabled={busy} onPress={() => setConfirm(false)} />
        </Sheet>
      )}
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  pressed: { opacity: 0.75 },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  row: { ...rtlRow, gap: space.md, minHeight: touch + 10, padding: space.md, backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: radius.md },
}));
