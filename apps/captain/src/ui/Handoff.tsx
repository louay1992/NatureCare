// «أسنده إلى كابتن آخر»: he offers the order to a captain of the same governorate. He stays responsible, and may deliver it, until the other
// accepts (server rule); this window only shapes the choice. What is offered to him opens from the round (./RoundWindows).
import React, { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Field, Ground, L, LeafButton, Note, Row, SearchField, useLeaf } from "@naturecare/ui";
import { ascii } from "../domain/model";
import { candidateNote } from "../domain/order-windows";
import type { HandoffCandidate, Order } from "../domain/types";
import { api } from "../services/api";
import { ListLoading } from "./Loading";
import { Empty } from "./primitives";
import { Sheet } from "./Sheet";
import { Foot, ReadOnly, SaveButton, useSave, useSpots, who } from "./WindowParts";

export function HandoffSheet({ order, readonly, onSend, preselect, onClose }: {
  order: Order; readonly: boolean; /** «إسناد الطلب له» from a waiting product: the captain who has it, chosen when he is among the candidates. */ preselect?: string;
  onSend: (id: string, to: HandoffCandidate, note: string) => Promise<unknown>; onClose: () => void;
}) {
  const c = useLeaf(), save = useSave(), spots = useSpots(), [list, setList] = useState<HandoffCandidate[] | null>(null), [error, setError] = useState(""), [again, setAgain] = useState(0);
  // One key for the whole window: a second press after a lost answer offers the same order once.
  const [query, setQuery] = useState(""), [chosen, setChosen] = useState<string | null>(preselect ?? null), [note, setNote] = useState(""), [missed, setMissed] = useState(false), [key] = useState(() => randomUUID());
  useEffect(() => {
    if (readonly) return;
    let live = true;
    api.handoffCandidates(order.id).then((v) => { if (live) { setList(v); setError(""); } }).catch((e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [order.id, readonly, again]);
  const shown = useMemo(() => { const q = ascii(query.trim()).toLowerCase(); return (list || []).filter((x) => !q || x.name.toLowerCase().includes(q) || ascii(x.phone || "").includes(q)); }, [list, query]);
  const target = list?.find((x) => x.id === chosen) || null, none = !!list && !list.length;
  return (
    <Sheet title="أسنده إلى كابتن آخر" detail={who(order)} onClose={onClose} closeDisabled={!!save.run} scrollRef={spots.scroll} footer={
      <Foot error={save.error}>
        {none ? <LeafButton kind="second" label="حسناً" onPress={onClose} />
          : <SaveButton save={save} id="send" testID="handoff-send" icon="user" label={target ? `أسنده إلى ${target.name}` : "اختر كابتناً"} doneLabel="بانتظار قبوله" soft={!target} disabled={readonly} onMissing={() => { setMissed(true); spots.lead("who", "اختر كابتناً"); }} act={async () => { if (target) await onSend(key, target, note); }} />}
      </Foot>
    }>
      {readonly && <ReadOnly>بلا اتصال: الإسناد ينتظر عودته.</ReadOnly>}
      <L color={c.muted}>يبقى الطلب معك، وتستطيع تسليمه، حتى يقبله الكابتن الآخر.</L>
      {error ? <Note icon="info" tone="bad" alert action={<LeafButton kind="second" icon="refresh" label="حاول ثانية" onPress={() => { setError(""); setAgain((n) => n + 1); }} />}>{error}</Note>
        : readonly ? null
        : list === null ? <ListLoading label="نبحث عن الكباتن" count={3} lines={1} amount={false} />
        : none ? <Empty icon="user" title="لا كابتن آخر الآن" detail="لا يوجد كابتن فعّال آخر في المحافظة نفسها." />
        : <>
          {(list.length > 3 || !!query) && <SearchField value={query} onChange={setQuery} label="ابحث عن كابتن" placeholder="ابحث باسم الكابتن أو رقمه" />}
          <View onLayout={spots.spot("who")}>
            {missed && !target && <L weight={700} color={c.red} accessibilityRole="alert" style={{ marginBottom: 6 }}>اختر الكابتن الذي يستلمه</L>}
            {shown.length ? <Ground style={{ paddingVertical: 4 }}><View accessibilityRole="radiogroup" accessibilityLabel="الكابتن الذي يستلمه">
              {shown.map((x) => <Row key={x.id} testID={"candidate-" + x.id} title={x.name} label={x.name} note={candidateNote(x)} mark="radio" on={x.id === chosen} disabled={!!save.run} onPress={() => { save.clear(); setMissed(false); setChosen(x.id); }} />)}
            </View></Ground> : <L color={c.muted}>لا كابتن بهذا الاسم أو الرقم.</L>}
          </View>
          <Field label="ملاحظة لزميلك" optional name="ملاحظة الإسناد" placeholder="مثلاً: الزبون يفضّل الاتصال بعد الخامسة" value={note} onChangeText={setNote} maxLength={500} editable={!save.run} multiline />
          {!!target && !target.same_warehouse && <Note icon="store">إن قبله من مستودع آخر أُلغي حجز المنتجات من مستودعك، وحجزها هو من مستودعه عند بدء التوصيل.</Note>}
        </>}
    </Sheet>
  );
}
