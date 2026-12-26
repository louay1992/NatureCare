// «مجموعاتي» and «روتيناتي»: a list of hers, and the editor over it. Both hold products in an order she sets: each one is a
// row with its photo, dragged by a long press or moved with the arrows of the open row, and taken out with its cross (and
// put back with «تراجع»). Products come from the one picker, several at a time. A routine's rows are its numbered steps;
// one opens at a time to name it, replace its product or move it, and its word travels with its product.
import React, { useMemo, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View, type ScrollView } from "react-native";
import { ArrowDown, ArrowUp, ImageIcon, Layers, ListOrdered, Plus, RefreshCw, Trash2, Undo2, type LucideIcon } from "lucide-react-native";
import { Landing } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { CollectionCover } from "@naturecare/ui/src/Showcase";
import { SortableList, type SortableRow } from "@naturecare/ui/src/SortableList";
import { moveItem } from "@naturecare/ui/src/sortable";
import {
  SHOWCASE_LIMITS, collectionId, collectionNameProblem, productsCount, removeCollection, removeRoutine, routineId, routineNameProblem, routineProblem, routinesCount, routinesOf,
  saveCollection, saveRoutine, setsCount, stepsCount, type ShowcaseCollection, type ShowcaseRoutine, type ShowcaseRoutineStep,
} from "@naturecare/ui/src/showcase";
import { ActionPressable } from "../../design/ActionPressable";
import { useKitHaptics } from "../../design/Feedback";
import { Button, Empty, Field, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import { IconButton, rtlRow } from "../storefront/controls";
import { cardImage } from "../storefront/productsHome";
import { Group } from "./OfferEditor";
import { placeRow } from "./pickerModel";
import { PickPhoto, ProductPicker } from "./ProductPicker";
import { cardIn, nameOf, placeNote, type StoreDesk } from "./storeDesk";
import { LeaveAsk, PageLayers, StorePage, useLeaveAsk } from "./StoreWindow";

/** The list of one kind: a card opens it, the button at the foot makes a new one. */
function SetList({ desk, title, limit, count, sets, empty, icon: Icon, create, testID, onOpen }: {
  desk: StoreDesk; title: string; limit: number; count: (n: number) => string; sets: { id: string; name: string; note: string; ids: string[]; lost: number }[]; empty: [string, string]; icon: LucideIcon; create: string; testID: string;
  onOpen: (id: string) => void;
}) {
  const c = usePalette(), corners = useCorners(), full = sets.length >= limit;
  return (
    <StorePage title={title} note={sets.length ? `${count(sets.length)}، والحد ${limit}` : undefined} testID={testID}
      footer={sets.length > 0 && <>
        {full && <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>{limit} على الأكثر. احذفي واحدة لتضيفي غيرها.</Txt>}
        <Button title={create} icon={Plus} disabled={full} testID={testID + "-new"} onPress={() => onOpen("new")} />
      </>}>
      {!sets.length && <Empty icon={<Icon size={26} color={c.brand} />} title={empty[0]} body={empty[1]} action={{ title: create, onPress: () => onOpen("new") }} />}
      {sets.map(s => (
        <ActionPressable key={s.id} testID={`${testID}-${s.id}`} accessibilityRole="button" accessibilityLabel={`${s.name}، ${s.note}`} accessibilityHint="يفتح التعديل" onPress={() => onOpen(s.id)}
          style={({ pressed }) => [styles.set, { backgroundColor: c.surface, borderColor: c.line, borderRadius: corners.lg, opacity: pressed ? 0.75 : 1 }]}>
          <View style={[rtlRow, { gap: space.xs }]}>
            {s.ids.slice(0, 4).map(id => <PickPhoto key={id} card={cardIn(desk, id)} size={58} />)}
            {s.ids.length > 4 && <View style={[styles.rest, { backgroundColor: c.surfaceAlt }]}><Txt kind="small" tone="soft" numeric>+{s.ids.length - 4}</Txt></View>}
          </View>
          <View style={{ gap: 2 }}>
            <Txt style={styles.bold} numberOfLines={2}>{s.name}</Txt>
            <Txt kind="small" tone="soft" numberOfLines={2}>{s.note}</Txt>
            {s.lost > 0 && <Txt kind="small" tone="warning">{productsCount(s.lost)} لا {s.lost === 1 ? "يراه" : "يراها"} زبائنكِ الآن</Txt>}
          </View>
        </ActionPressable>
      ))}
    </StorePage>
  );
}

/** The page keeps the row under her finger when a panel above it closes. */
function useHold() {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null), at = useRef(0);
  return { scrollRef: ref, onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => { at.current = e.nativeEvent.contentOffset.y; },
    shift: (dy: number) => ref.current?.scrollTo({ y: Math.max(0, at.current + dy), animated: false }) };
}

/** «أُزيل … تراجع», under the list it left. */
function Undone({ name, onUndo }: { name: string; onUndo: () => void }) {
  const c = usePalette(), corners = useCorners();
  return (
    <Landing from="above" ms={duration.feedback} gentle style={[styles.undone, { backgroundColor: c.surfaceAlt, borderRadius: corners.md }]}>
      <Txt kind="small" style={styles.fill} numberOfLines={2} accessibilityLiveRegion="polite">أُزيل «{name}»</Txt>
      <Button small variant="ghost" icon={Undo2} title="تراجع" onPress={onUndo} testID="store-undo" />
    </Landing>
  );
}

function Move({ at, count, onMove }: { at: number; count: number; onMove: (to: number) => void }) {
  return <>
    <Button small variant="secondary" icon={ArrowUp} title="أعلى" disabled={at === 0} onPress={() => onMove(at - 1)} testID="store-move-up" />
    <Button small variant="secondary" icon={ArrowDown} title="أسفل" disabled={at === count - 1} onPress={() => onMove(at + 1)} testID="store-move-down" />
  </>;
}

const useWide = () => useWindowDimensions().width >= 600;

export function StoreCollections({ desk, start }: { desk: StoreDesk; start?: string }) {
  const [open, setOpen] = useState(start);
  const all = desk.draft.collections;
  return (
    <PageLayers onBack={() => setOpen(undefined)} over={open ? { key: open, node: <CollectionEditor desk={desk} given={all.find(x => x.id === open)} onClose={() => setOpen(undefined)} /> } : null}>
      <SetList desk={desk} title="مجموعاتي" limit={SHOWCASE_LIMITS.collections} count={setsCount} testID="store-collections" create="مجموعة جديدة" icon={Layers} onOpen={setOpen}
        empty={["لا مجموعات بعد", "اجمعي منتجات تناسب بعضها تحت اسم واحد، مثل «هدايا العيد»."]}
        sets={all.map(x => ({ id: x.id, name: x.name, note: productsCount(x.product_ids.length), ids: x.product_ids, lost: x.product_ids.filter(id => placeNote(desk, id)).length }))} />
    </PageLayers>
  );
}

function CollectionEditor({ desk, given, onClose }: { desk: StoreDesk; given?: ShowcaseCollection; onClose: () => void }) {
  const haptic = useKitHaptics(), wide = useWide(), hold = useHold();
  const [id] = useState(() => given?.id ?? collectionId(desk.draft.collections.map(x => x.id)));
  const [name, setName] = useState(given?.name ?? ""), [ids, setIds] = useState(given?.product_ids ?? []), [cover, setCover] = useState(given?.cover ?? "");
  const [picking, setPicking] = useState(false), [open, setOpen] = useState<string | null>(null), [tried, setTried] = useState(false);
  const [gone, setGone] = useState<{ id: string; at: number }>();
  const already = useMemo(() => new Set(ids), [ids]);
  const nameBad = collectionNameProblem(name), idsBad = ids.length ? "" : "أضيفي منتجاً واحداً على الأقل.";
  const dirty = name !== (given?.name ?? "") || ids.join() !== (given?.product_ids ?? []).join() || (cover || null) !== (given?.cover ?? null);
  const room = SHOWCASE_LIMITS.collectionProducts - ids.length;
  const leave = useLeaveAsk(dirty && !picking);
  const save = () => {
    if (nameBad || idsBad) { setTried(true); if (nameBad) hold.scrollRef.current?.scrollTo({ y: 0, animated: true }); return; }
    const result = saveCollection(desk.draft, { id, name: name.trim(), product_ids: ids, cover: cover || null });
    if (result.refused) { desk.say({ ok: false, title: "لم تُحفظ المجموعة", message: result.refused }); return; }
    desk.commit(result.draft);
    desk.say({ ok: true, title: "حُفظت المجموعة", message: "يراها زبائنكِ بعد «نشر التغييرات»." });
    onClose();
  };
  const remove = () => {
    const at = desk.draft.collections.findIndex(x => x.id === id), old = given!;
    desk.commit(now => removeCollection(now, id));
    desk.say({ ok: true, title: `حُذفت «${given!.name}»`, message: "تختفي عن زبائنكِ بعد «نشر التغييرات».",
      undo: () => desk.commit(now => now.collections.some(x => x.id === id) ? now : { ...now, collections: [...now.collections.slice(0, at), old, ...now.collections.slice(at)] }) });
    onClose();
  };
  const image = cover && already.has(cover) ? cardIn(desk, cover) : undefined;
  const rows: SortableRow[] = ids.map(x => { const bad = placeNote(desk, x); return { key: x, title: nameOf(desk, x), lines: 2, leading: <PickPhoto card={cardIn(desk, x)} size={52} />,
    sub: bad || (x === cover ? "غلاف المجموعة" : undefined), alert: !!bad }; });
  return (
    <PageLayers onBack={() => setPicking(false)} over={picking ? { key: "pick", node: (
      <ProductPicker title="إضافة منتجات" note={room === 1 ? "بقي مكان واحد" : `بقي ${productsCount(room)}`} rows={desk.rows} categories={desk.categories} stateOf={placeRow}
        many={{ already, room, onAdd: more => { setIds(now => [...now, ...more.filter(x => !now.includes(x))]); setGone(undefined); setPicking(false); } }} />) } : null}>
      <StorePage title={given ? "تعديل المجموعة" : "مجموعة جديدة"} testID="store-collection-editor" scrollRef={hold.scrollRef} onScroll={hold.onScroll}
        trailing={given && !leave.asking && <IconButton icon={Trash2} label="حذف المجموعة" onPress={remove} />}
        footer={leave.asking ? <LeaveAsk title="حفظ المجموعة" problem={nameBad || idsBad || undefined} onSave={save} onLeave={onClose} onStay={leave.stay} />
          : <Button title="حفظ المجموعة" disabled={!dirty} onPress={save} testID="showcase-collection-save" hint={dirty ? undefined : "لا تعديل بعد"} />}>
        <Field label="اسم المجموعة" value={name} onChangeText={setName} maxLength={SHOWCASE_LIMITS.collectionName} placeholder="مثل: هدايا العيد" error={tried && nameBad ? nameBad : undefined} testID="showcase-collection-name" />
        {!!image && <View style={{ gap: space.xs }}>
          <CollectionCover title={name.trim() || "اسم المجموعة"} note={productsCount(ids.length)} image={cardImage(image)} testID="store-collection-cover" />
          <Button small variant="ghost" title="إزالة الغلاف" onPress={() => setCover("")} testID="store-collection-cover-remove" style={{ alignSelf: "flex-end" }} />
        </View>}
        <Group label={`المنتجات ${ids.length} من ${SHOWCASE_LIMITS.collectionProducts}`} note={ids.length > 1 ? "اضغطي مطوّلاً واسحبي للترتيب، أو افتحي المنتج." : undefined}>
          {ids.length > 0 && <SortableList testID="store-collection-row" haptic={haptic} rowHeight={76} arrows={wide} accessibilityLabel="منتجات المجموعة" rows={rows}
            onMove={(from, to) => setIds(x => moveItem(x, from, to))} openKey={open} onToggle={k => setOpen(o => o === k ? null : k)} onShift={hold.shift}
            onRemove={x => { setGone({ id: x, at: ids.indexOf(x) }); setIds(now => now.filter(i => i !== x)); setOpen(null); }}
            panel={x => <Panel><Move at={ids.indexOf(x)} count={ids.length} onMove={to => setIds(now => moveItem(now, now.indexOf(x), to))} />
              {cover !== x && <Button small variant="secondary" icon={ImageIcon} title="اجعليه الغلاف" testID="store-collection-make-cover" onPress={() => setCover(x)} />}</Panel>} />}
          {gone && !already.has(gone.id) && room > 0 && <Undone key={gone.id} name={nameOf(desk, gone.id)} onUndo={() => { setIds(now => [...now.slice(0, gone.at), gone.id, ...now.slice(gone.at)]); setGone(undefined); }} />}
          {tried && !!idsBad && <Txt kind="small" tone="danger" accessibilityLiveRegion="polite">{idsBad}</Txt>}
          <Button variant="secondary" icon={Plus} title={ids.length ? "إضافة منتجات أخرى" : "إضافة منتجات"} disabled={room < 1} onPress={() => setPicking(true)} testID="store-collection-add"
            hint={room < 1 ? `${SHOWCASE_LIMITS.collectionProducts} منتجاً على الأكثر` : undefined} />
          {room < 1 && <Txt kind="small" tone="soft">وصلتِ إلى الحد. أزيلي منتجاً لتضيفي غيره.</Txt>}
        </Group>
      </StorePage>
    </PageLayers>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <View style={[rtlRow, styles.panel]}>{children}</View>;
}

export function StoreRoutines({ desk, start }: { desk: StoreDesk; start?: string }) {
  const [open, setOpen] = useState(start);
  const all = routinesOf(desk.draft);
  return (
    <PageLayers onBack={() => setOpen(undefined)} over={open ? { key: open, node: <RoutineEditor desk={desk} given={all.find(x => x.id === open)} onClose={() => setOpen(undefined)} /> } : null}>
      <SetList desk={desk} title="روتيناتي" limit={SHOWCASE_LIMITS.routines} count={routinesCount} testID="store-routines" create="روتين جديد" icon={ListOrdered} onOpen={setOpen}
        empty={["لا روتينات بعد", "رتّبي منتجات تُستعمل واحداً بعد الآخر، ويضيفها الزبون كلها بضغطة."]}
        sets={all.map(x => { const ids = x.steps.map(s => s.product_id); return { id: x.id, name: x.name, note: [stepsCount(ids.length), x.note].filter(Boolean).join("، "), ids, lost: ids.filter(id => placeNote(desk, id)).length }; })} />
    </PageLayers>
  );
}

function RoutineEditor({ desk, given, onClose }: { desk: StoreDesk; given?: ShowcaseRoutine; onClose: () => void }) {
  const haptic = useKitHaptics(), wide = useWide(), hold = useHold(), c = usePalette();
  const [id] = useState(() => given?.id ?? routineId(routinesOf(desk.draft).map(x => x.id)));
  const [name, setName] = useState(given?.name ?? ""), [note, setNote] = useState(given?.note ?? ""), [steps, setSteps] = useState<ShowcaseRoutineStep[]>(given?.steps ?? []);
  // The picker adds steps, or replaces the product of one.
  const [picking, setPicking] = useState<"add" | { replace: string }>(), [open, setOpen] = useState<string | null>(null), [tried, setTried] = useState(false);
  const [gone, setGone] = useState<{ step: ShowcaseRoutineStep; at: number }>();
  const already = useMemo(() => new Set(steps.map(s => s.product_id)), [steps]);
  const nameBad = routineNameProblem(name);
  const stepsBad = routineProblem({ id, name: "صحيح", note: "", steps }) ?? "";
  const dirty = JSON.stringify([name, note, steps]) !== JSON.stringify([given?.name ?? "", given?.note ?? "", given?.steps ?? []]);
  const room = SHOWCASE_LIMITS.routineSteps - steps.length;
  const leave = useLeaveAsk(dirty && !picking);
  const save = () => {
    if (nameBad || stepsBad) { setTried(true); if (nameBad) hold.scrollRef.current?.scrollTo({ y: 0, animated: true }); return; }
    const result = saveRoutine(desk.draft, { id, name: name.trim(), note: note.trim(), steps: steps.map(s => ({ product_id: s.product_id, label: s.label.trim() })) });
    if (result.refused) { desk.say({ ok: false, title: "لم يُحفظ الروتين", message: result.refused }); return; }
    desk.commit(result.draft);
    desk.say({ ok: true, title: "حُفظ الروتين", message: "يراه زبائنكِ بعد «نشر التغييرات»." });
    onClose();
  };
  const remove = () => {
    const at = routinesOf(desk.draft).findIndex(x => x.id === id), old = given!;
    desk.commit(now => removeRoutine(now, id));
    desk.say({ ok: true, title: `حُذف «${given!.name}»`, message: "يختفي عن زبائنكِ بعد «نشر التغييرات».",
      undo: () => desk.commit(now => { const all = routinesOf(now); return all.some(x => x.id === id) ? now : { ...now, routines: [...all.slice(0, at), old, ...all.slice(at)] }; }) });
    onClose();
  };
  const take = (x: string) => { setGone({ step: steps.find(s => s.product_id === x)!, at: steps.findIndex(s => s.product_id === x) }); setSteps(now => now.filter(s => s.product_id !== x)); setOpen(null); };
  const picker = !picking ? null : picking === "add" ? (
    <ProductPicker title="إضافة خطوات" note={room === 1 ? "بقيت خطوة واحدة" : `بقي ${stepsCount(room)}`} rows={desk.rows} categories={desk.categories} stateOf={placeRow}
      many={{ already, room, onAdd: more => {
        setSteps(now => [...now, ...more.filter(x => !now.some(s => s.product_id === x)).map(x => ({ product_id: x, label: "" }))]);
        setGone(undefined); setPicking(undefined);
      } }} />
  ) : (
    <ProductPicker title="استبدال المنتج" rows={desk.rows} categories={desk.categories} chosen={picking.replace} stateOf={r => r.id !== picking.replace && already.has(r.id) ? { note: "في خطوة أخرى", off: true } : placeRow(r)}
      onChoose={x => { setSteps(now => now.map(s => s.product_id === picking.replace ? { ...s, product_id: x } : s)); setOpen(x); setPicking(undefined); }} />
  );
  return (
    <PageLayers onBack={() => setPicking(undefined)} over={picker ? { key: "pick", node: picker } : null}>
      <StorePage title={given ? "تعديل الروتين" : "روتين جديد"} testID="store-routine-editor" scrollRef={hold.scrollRef} onScroll={hold.onScroll}
        trailing={given && !leave.asking && <IconButton icon={Trash2} label="حذف الروتين" onPress={remove} />}
        footer={leave.asking ? <LeaveAsk title="حفظ الروتين" problem={nameBad || stepsBad || undefined} onSave={save} onLeave={onClose} onStay={leave.stay} />
          : <Button title="حفظ الروتين" disabled={!dirty} onPress={save} testID="showcase-routine-save" hint={dirty ? undefined : "لا تعديل بعد"} />}>
        <Field label="اسم الروتين" value={name} onChangeText={setName} maxLength={SHOWCASE_LIMITS.routineName} placeholder="مثل: روتين الصباح" error={tried && nameBad ? nameBad : undefined} testID="showcase-routine-name" />
        <Field label="لمن يناسب؟ (اختياري)" value={note} onChangeText={setNote} maxLength={SHOWCASE_LIMITS.routineNote} placeholder="مثل: للبشرة الجافة" testID="showcase-routine-note" />
        <Group label={`الخطوات ${steps.length} من ${SHOWCASE_LIMITS.routineSteps}`} note={steps.length ? "افتحي خطوة لتسميتها أو استبدالها، واضغطي مطوّلاً واسحبي للترتيب." : "أضيفي المنتجات بالترتيب الذي تُستعمل به."}>
          {steps.length > 0 && <SortableList testID="showcase-routine-step" haptic={haptic} rowHeight={80} arrows={wide} accessibilityLabel="خطوات الروتين" openKey={open} onToggle={k => setOpen(o => o === k ? null : k)} onShift={hold.shift}
            rows={steps.map((s, i) => { const bad = placeNote(desk, s.product_id); return { key: s.product_id, title: s.label.trim() || nameOf(desk, s.product_id), lines: s.label.trim() && !bad ? 1 : 2, sub: bad || (s.label.trim() ? nameOf(desk, s.product_id) : undefined), alert: !!bad,
              leading: <StepMark at={i} count={steps.length} open={steps.findIndex(x => x.product_id === open)} card={<PickPhoto card={cardIn(desk, s.product_id)} size={52} />} /> }; })}
            onMove={(from, to) => setSteps(x => moveItem(x, from, to))} onRemove={take}
            panel={x => { const at = steps.findIndex(s => s.product_id === x); return (
              <View style={[styles.stepPanel, { borderColor: c.line }]}>
                <Field label="اسم الخطوة (اختياري)" value={steps[at]?.label ?? ""} maxLength={SHOWCASE_LIMITS.stepLabel} placeholder="مثل: غسول" testID="showcase-routine-label"
                  onChangeText={v => setSteps(now => now.map(s => s.product_id === x ? { ...s, label: v } : s))} />
                <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
                  <Move at={at} count={steps.length} onMove={to => setSteps(now => moveItem(now, now.findIndex(s => s.product_id === x), to))} />
                  <Button small variant="secondary" icon={RefreshCw} title="استبدال المنتج" onPress={() => setPicking({ replace: x })} testID="showcase-routine-replace" />
                </View>
              </View>); }} />}
          {gone && !already.has(gone.step.product_id) && room > 0 && <Undone key={gone.step.product_id} name={gone.step.label || nameOf(desk, gone.step.product_id)}
            onUndo={() => { setSteps(now => [...now.slice(0, gone.at), gone.step, ...now.slice(gone.at)]); setGone(undefined); }} />}
          {tried && !!stepsBad && <Txt kind="small" tone="danger" accessibilityLiveRegion="polite" testID="showcase-routine-problem">{stepsBad}</Txt>}
          <Button variant="secondary" icon={Plus} title={steps.length ? "إضافة خطوة" : "إضافة خطوات"} disabled={room < 1} onPress={() => { setOpen(null); setPicking("add"); }} testID="showcase-routine-add" />
          {room < 1 && <Txt kind="small" tone="soft">{SHOWCASE_LIMITS.routineSteps} خطوات على الأكثر. أزيلي خطوة لتضيفي غيرها.</Txt>}
        </Group>
      </StorePage>
    </PageLayers>
  );
}

/** The step's number on the line that joins the steps; the line rests where an open step's own fields stand between them. */
function StepMark({ at, count, open, card }: { at: number; count: number; open: number; card: React.ReactNode }) {
  const c = usePalette();
  return (
    <View style={[rtlRow, { gap: space.sm, alignSelf: "stretch", alignItems: "center" }]}>
      <View style={styles.rail}>
        <View style={[styles.link, { marginTop: -4, backgroundColor: at && open !== at - 1 ? c.brand : "transparent" }]} />
        <View style={[styles.number, { backgroundColor: c.brand }]}><Txt kind="small" numeric style={{ color: c.onBrand, fontFamily: font.bold }}>{at + 1}</Txt></View>
        <View style={[styles.link, { marginBottom: -4, backgroundColor: at < count - 1 && open !== at ? c.brand : "transparent" }]} />
      </View>
      {card}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  set: { padding: space.md, gap: space.sm, borderWidth: 1, borderCurve: "continuous" },
  rest: { width: 58, height: 58, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  undone: { ...rtlRow, gap: space.sm, paddingRight: space.md, borderCurve: "continuous" },
  panel: { gap: space.sm, flexWrap: "wrap", paddingHorizontal: space.sm, paddingBottom: space.md },
  stepPanel: { gap: space.sm, paddingHorizontal: space.sm, paddingBottom: space.md },
  rail: { width: 28, alignSelf: "stretch", alignItems: "center" },
  link: { flex: 1, width: 2 },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
