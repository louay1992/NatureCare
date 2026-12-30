// What he writes for the customer to read on the page of the order. It stands apart from his own note, and says so where he writes it.
import React, { useState } from "react";
import { View } from "react-native";
import { Field, Note, Row } from "@naturecare/ui";
import { countAr } from "../domain/arabic";
import type { Order } from "../domain/types";
import { Sheet } from "./Sheet";
import { Foot, SaveButton, useSave, who } from "./WindowParts";

const MOST = 200, letters = { one: "حرف واحد", two: "حرفان", few: "أحرف", many: "حرفاً" };
/** At most 200 letters, with what is left counted as he writes. Empty clears it. */
export function PublicNoteField({ value, onChange, disabled, label = "ملاحظة يراها الزبون في صفحته", help }: { value: string; onChange: (v: string) => void; disabled?: boolean; label?: string; help?: string }) {
  const left = MOST - value.length, count = left < 0 ? `زاد ${countAr(-left, letters)} على الحد` : left === 0 ? "بلغت الحد" : `بقي ${countAr(left, letters)}`;
  return <Field label={label} accessibilityLabel="ملاحظة يراها الزبون على طلبه" testID="public-note" value={value} editable={!disabled} multiline onChangeText={onChange}
    placeholder="مثلاً: وصلت ولم أجد أحداً، أعود بعد العصر" error={left < 0 ? count : undefined} help={left < 0 ? undefined : [help, count].filter(Boolean).join(" ")} />;
}

/** The line of the note on the order's page; it opens the window where he writes it. */
export function PublicNoteCard({ order, onOpen }: { order: Order; onOpen?: () => void }) {
  return <View testID="public-note-card">
    <Row icon="eye" title="ملاحظة يراها الزبون" note={order.public_note || "لم تكتب له ملاحظة. يراها في صفحة طلبه إن كتبتها."} numberOfLines={3}
      label={order.public_note ? "تعديل الملاحظة التي يراها الزبون" : "كتابة ملاحظة يراها الزبون"} onPress={onOpen} testID="public-note-edit" />
  </View>;
}
export function PublicNoteSheet({ order, onSave, onClose }: { order: Order; onSave: (note: string) => Promise<void>; onClose: () => void }) {
  const save = useSave(), was = order.public_note || "", [text, setText] = useState(was), same = text.trim() === was.trim(), over = text.trim().length > MOST;
  return (
    <Sheet title="ملاحظة يراها الزبون" detail={who(order)} onClose={onClose} closeDisabled={!!save.run} footer={
      <Foot error={save.error}>
        <SaveButton save={save} id="save" testID="public-note-save" icon={same || over ? undefined : text.trim() ? "eye" : "trash"} soft={same || over} doneLabel={text.trim() ? "يراها الزبون الآن" : "مُسحت"}
          label={over ? "200 حرف على الأكثر" : same ? (was ? "لم تغيّرها بعد" : "اكتب الملاحظة") : text.trim() ? "انشرها للزبون" : "امسح الملاحظة"} act={async () => { await onSave(text); setTimeout(onClose, 500); }} />
      </Foot>
    }>
      <Note icon="eye" tone="warn">تظهر للزبون في صفحة طلبه. لا تكتب فيها ما هو لك.</Note>
      <PublicNoteField label="نص الملاحظة" value={text} onChange={(v) => { save.clear(); setText(v); }} disabled={!!save.run} />
    </Sheet>
  );
}
