// Leaving the account: what this phone alone holds and loses, what stays with the administration, and an act that is held, not touched.
// The same question from the settings, from a stop and from the lock.
import React, { useRef, useState } from "react";
import { HoldButton, L, LeafButton, Note, Row, Rows, Section, useLeaf } from "@naturecare/ui";
import { countAr, ORDERS } from "../domain/arabic";
import { leaves } from "../domain/entry";
import { useInnerBack } from "./InnerPages";
import { Sheet } from "./primitives";

export type Held = { bags: number; notes: number; settings: number; cart: number };
export function SignOut({ held, round, online, password, onLeave, onClose }: {
  /** What stands only on this phone. */ held: Held;
  /** Orders he carries now. */ round: number; online: boolean;
  /** Asked from the lock: he leaves in order to come back with his password. */ password?: boolean;
  onLeave: () => Promise<void>; onClose: () => void;
}) {
  const c = useLeaf(), [busy, setBusy] = useState(false), [error, setError] = useState(""), closing = useRef<(() => void) | null>(null);
  useInnerBack(busy ? () => {} : () => (closing.current ?? onClose)());
  const go = async () => {
    setBusy(true);
    setError("");
    try { await onLeave(); } catch (e) { setError((e as Error)?.message || "تعذّر الخروج. أعد المحاولة."); setBusy(false); }
  };
  return (
    <Sheet testID="sign-out-sheet" title={password ? "الدخول بكلمة المرور" : "الخروج من هذا الحساب"} onClose={onClose} closeRef={closing} closeDisabled={busy}
      footer={<>
        <HoldButton testID="sign-out-hold" danger icon="logout" label={password ? "اخرج لأدخل بكلمة المرور" : "اخرج وامحُ ما على الهاتف"} busyLabel="جارٍ الخروج" busy={busy} onDone={() => void go()} />
        <LeafButton kind="second" label="ابقَ في حسابي" disabled={busy} onPress={() => (closing.current ?? onClose)()} />
      </>}>
      {!!error && <Note icon="unavailable" tone="bad" alert>{error}</Note>}
      {!online ? <Note icon="unavailable" tone="bad" title="لا يوجد اتصال، ولن تستطيع العودة الآن">الدخول يحتاج الإنترنت. ابقَ حتى تعود الشبكة.</Note>
        : round > 0 && <Note icon="motorcycle" tone="warn" title={"في جولتك " + countAr(round, ORDERS)}>لن ترى عناوينها حتى تدخل من جديد.</Note>}
      <Section title="يُمحى من هذا الهاتف" first={online && !round} />
      <Rows>{leaves(held).map((x) => <Row key={x.icon} icon={x.icon} title={x.title} note={x.note} />)}</Rows>
      <Section title="يبقى كما هو" tight />
      <Rows>
        <Row icon="bag" title="طلباتك وعهدتك وكل ما سُجّل" note="محفوظة عند الإدارة" />
        <Row icon="sliders" title="إعداداتك المحفوظة" note="تعود عند دخولك بالحساب نفسه" />
      </Rows>
      <L size={13} color={c.muted}>للعودة تحتاج رقمك وكلمة المرور واتصالاً بالإنترنت.</L>
    </Sheet>
  );
}
