// «قوالبي»: the rates she saved, in her account on every device. A tap applies one after the server checks it; the rest
// (edit, copy, rename, delete) sits in one menu. Saving, editing or deleting a template never moves a price.
import React, { useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { BookMarked, ChevronDown, Copy, MoreHorizontal, Pencil, Plus, Sparkles, TextCursorInput, Trash2, type LucideIcon } from "lucide-react-native";
import { Landing, Toggle } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { ActionPressable } from "../../design/ActionPressable";
import { Banner, Button, Empty, Field, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow, Sheet, useSheetClose } from "../storefront/controls";
import { rateSummary, type Auto, type Card } from "./desk.ts";
import type { Notice } from "./PlanDesk";
import { agoText, autoReason, productsText } from "./words.ts";
import { PageHead } from "./Window";

export function TemplateLibrary({ title, cards, now, auto, scope, categoryName, busyId, busy, done, notice, nameLimit, nameProblem, onApply, onCreate, onEdit, onCopy, onRename, onDelete, onAuto, onBack, onNameChange }: {
  title: string; cards: Card[]; now: number; auto?: Auto;
  /** The scope a template of hers is applied to; a team's template carries its own. */
  scope?: React.ReactNode; categoryName?: (id: string) => string;
  busy: boolean; busyId?: string; done?: string; notice?: Notice; nameLimit: number; nameProblem?: string;
  onApply: (card: Card) => void; onCreate: () => void; onEdit: (card: Card) => void; onCopy: (card: Card) => void;
  /** True once it is renamed: the menu closes. */
  onRename: (card: Card, name: string) => Promise<boolean>; onDelete: (card: Card) => Promise<boolean>; onNameChange: () => void;
  onAuto?: (card: Card, on: boolean) => void; onBack: () => void;
}) {
  const c = usePalette();
  const [menu, setMenu] = useState<Card>();
  const [open, setOpen] = useState<string>();
  return (
    <View style={styles.fill} testID="pricing-library">
      <PageHead title="قوالبي" note={title} onBack={onBack} />
      <FlatList data={cards} keyExtractor={card => card.id} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={notice || scope || auto?.active || whyStopped[auto?.stopped ?? ""] ? <View style={{ gap: space.md }}>
          {notice && <Banner key={notice.message} tone={notice.tone} message={notice.message} action={notice.action} announce={notice.tone === "danger"} />}
          {auto && <AutoStatus auto={auto} now={now} />}
          {cards.length > 0 && scope}
        </View> : undefined}
        ListEmptyComponent={<Empty icon={<BookMarked size={26} color={c.brand} />} title="لا قوالب بعد" body="احفظي نسبكِ المفضّلة مرة، وطبّقيها بلمسة لاحقاً." action={{ title: "إنشاء أول قالب", onPress: onCreate }} />}
        renderItem={({ item }) => (
          <TemplateCard card={item} now={now} category={item.category === undefined || !categoryName ? undefined : item.category === null ? "كل المنتجات" : categoryName(item.category)}
            busy={busy} waiting={busyId === item.id} done={done === item.id} open={open === item.id} other={auto?.active && auto.template && auto.template.id !== item.id ? auto.template.name : undefined}
            onOpen={onAuto && (() => setOpen(id => id === item.id ? undefined : item.id))} onAuto={on => onAuto?.(item, on)} onApply={() => onApply(item)} onMenu={() => { onNameChange(); setMenu(item); }} />
        )}
        ListFooterComponent={cards.length ? <Button variant="ghost" title="قالب جديد" icon={Plus} testID="pricing-create" disabled={busy} onPress={onCreate} /> : undefined} />
      {menu && <TemplateMenu card={menu} busy={busy} limit={nameLimit} problem={nameProblem} notice={notice} onClose={() => setMenu(undefined)} onEdit={onEdit} onCopy={onCopy} onRename={onRename}
        onDelete={onDelete} onNameChange={onNameChange} />}
    </View>
  );
}

/** Stopped by something other than her own switch: she is told. */
const whyStopped: Record<string, string> = { deleted: "قالبه حُذف", scope: "التصنيف المختار له حُذف" };

function AutoStatus({ auto, now }: { auto: Auto; now: number }) {
  const c = usePalette(), corners = useCorners();
  if (!auto.active) return whyStopped[auto.stopped ?? ""] ? <Banner tone="info" message={`توقّف تسعير المنتجات الجديدة لأن ${whyStopped[auto.stopped!]}. أسعاركِ الحالية بقيت كما هي.`} /> : null;
  const shown = auto.issues.slice(0, 3), more = auto.issues.length - shown.length;
  return (
    <View testID="pricing-auto" style={[styles.auto, { backgroundColor: c.brandSoft, borderRadius: corners.lg }]}>
      <View style={[rtlRow, { gap: space.sm, alignItems: "flex-start" }]}>
        <Sparkles size={18} color={c.brand} aria-hidden style={{ marginTop: 3 }} />
        <View style={styles.fill}>
          <Txt tone="brand" style={styles.bold}>المنتجات الجديدة تُسعّر بقالب «{auto.template?.name}»</Txt>
          <Txt kind="small" tone="soft">{auto.pending ? `${productsText(auto.pending)} بانتظار التسعير الآن.`
            : auto.last ? `آخر مرة: ${productsText(auto.last.count)}، ${agoText(auto.last.at, now).replace("استُخدم ", "")}.` : "لم يصل منتج جديد منذ تفعيله."}</Txt>
        </View>
      </View>
      {shown.map(issue => <Txt key={issue.product_id} kind="small" tone="warning">«{issue.name}» لم يُسعّر: {autoReason[issue.reason] ?? autoReason.error}</Txt>)}
      {more > 0 && <Txt kind="small" tone="soft">و{productsText(more)} غيرها. تجدينها في «أسعاري».</Txt>}
      {auto.issues.some(issue => issue.reason === "limit" || issue.reason === "template") && <Txt kind="small" tone="soft">سعّريها من «ساعدني»، فيبقى ربحكِ ضمن المسموح.</Txt>}
    </View>
  );
}

function TemplateCard({ card, category, now, busy, waiting, done, open, other, onOpen, onAuto, onApply, onMenu }: {
  card: Card; category?: string; now: number; busy: boolean; waiting: boolean; done: boolean; open: boolean; other?: string;
  onOpen?: () => void; onAuto: (on: boolean) => void; onApply: () => void; onMenu: () => void;
}) {
  const c = usePalette(), corners = useCorners();
  const [asking, setAsking] = useState(false);
  const { name, legacy, auto, current } = card;
  return (
    <View testID={"pricing-template-" + card.id} style={[styles.card, { backgroundColor: c.surface, borderColor: current ? c.brand : c.line, borderRadius: corners.lg }]}>
      <View style={[rtlRow, { gap: space.sm, alignItems: "flex-start" }]}>
        <View style={[styles.fill, { gap: 2 }]}>
          <Txt style={styles.bold} accessibilityRole="header">{name}</Txt>
          {!!category && <Txt kind="caption" tone="soft">{category}</Txt>}
          {(current || auto) && <View style={[rtlRow, { gap: space.xs, flexWrap: "wrap", paddingVertical: 2 }]}>
            {current && <Tag text="مطبّق حالياً" ink={c.brand} fill={c.brandSoft} />}
            {auto && <Tag text="تلقائي للجديد" ink={c.goldInk} fill={c.goldSoft} />}
          </View>}
        </View>
        <ActionPressable testID={"pricing-menu-" + card.id} accessibilityRole="button" accessibilityLabel={`خيارات قالب ${name}`} disabled={busy} onPress={onMenu}
          style={({ pressed }) => [styles.more, { backgroundColor: pressed ? c.brandSoft : "transparent" }]}>
          <MoreHorizontal size={22} color={c.inkSoft} aria-hidden />
        </ActionPressable>
      </View>
      <Txt kind="small" tone="soft" numeric style={legacy ? undefined : styles.rates} accessibilityLabel={legacy ?? "نسب الشرائح: " + card.values.join("، ")}>{legacy ?? rateSummary(card.values)}</Txt>
      <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
        <View style={[styles.fill, { minWidth: 110 }]}>
          {onOpen ? <ActionPressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} testID={"pricing-more-" + card.id} onPress={onOpen} style={({ pressed }) => [styles.new, pressed && { opacity: 0.7 }]}>
            <Txt kind="small" tone="brand" style={styles.bold}>للمنتجات الجديدة</Txt>
            <ChevronDown size={18} color={c.brand} aria-hidden style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }} />
          </ActionPressable> : null}
          {(!auto || card.lastUsed) && <Txt kind="caption" tone="faint">{agoText(card.lastUsed, now)}</Txt>}
        </View>
        {legacy ? <Txt kind="caption" tone="soft">قالب قديم محفوظ لكِ</Txt>
          : <Button small title={current ? "إعادة التطبيق" : "تطبيق"} variant={current ? "secondary" : "primary"} testID={"pricing-use-" + card.id} loading={waiting} completed={done}
              disabled={busy} onPress={onApply} style={{ minWidth: 112 }} />}
      </View>
      {open && onOpen && <Landing from="above" ms={duration.feedback}>
        <View style={[styles.autoRow, { borderColor: c.line }]}>
          <View style={[rtlRow, { gap: space.md }]}>
            <Txt style={[styles.fill, styles.bold]}>استخدمي هذا القالب للمنتجات الجديدة</Txt>
            <Toggle value={auto} label="استخدمي هذا القالب للمنتجات الجديدة" testID={"pricing-auto-" + card.id} disabled={busy}
              onChange={on => on && other ? setAsking(true) : onAuto(on)} />
          </View>
          <Txt kind="small" tone="soft">ينطبق على المنتجات الجديدة فقط. أسعارك الحالية بتبقى متل ما هي</Txt>
          {asking && other && !auto && <Landing from="above" ms={duration.feedback} style={{ gap: space.sm, paddingTop: space.sm }}>
            <Txt kind="small" accessibilityLiveRegion="polite">يعمل الآن قالب «{other}». سيتوقف ويحلّ «{name}» محلّه.</Txt>
            <View style={[rtlRow, { gap: space.sm }]}>
              <Button small title="تبديل القالب" testID="pricing-auto-swap" disabled={busy} onPress={() => { setAsking(false); onAuto(true); }} style={styles.fill} />
              <Button small variant="ghost" title="إبقاء الحالي" onPress={() => setAsking(false)} style={styles.fill} />
            </View>
          </Landing>}
        </View>
      </Landing>}
    </View>
  );
}

const Tag = ({ text, ink, fill }: { text: string; ink: string; fill: string }) =>
  <View style={[styles.tag, { backgroundColor: fill }]}><Txt kind="caption" style={{ color: ink, fontFamily: font.bold }}>{text}</Txt></View>;

type MenuProps = { card: Card; busy: boolean; limit: number; problem?: string; notice?: Notice; onClose: () => void; onEdit: (card: Card) => void; onCopy: (card: Card) => void;
  onRename: (card: Card, name: string) => Promise<boolean>; onDelete: (card: Card) => Promise<boolean>; onNameChange: () => void };

function TemplateMenu(props: MenuProps) {
  const [step, setStep] = useState<"list" | "rename" | "delete">("list");
  return (
    <Sheet title={step === "rename" ? "إعادة تسمية القالب" : step === "delete" ? "حذف القالب؟" : props.card.name} onClose={props.onClose} busy={props.busy} focusKey={step}
      holdClose={via => { if (via === "back" && step !== "list") { setStep("list"); return true; } return false; }}>
      <MenuBody {...props} step={step} setStep={setStep} />
    </Sheet>
  );
}

function MenuBody({ card, busy, limit, problem, notice, onEdit, onCopy, onRename, onDelete, onNameChange, step, setStep }: MenuProps & { step: string; setStep: (s: "list" | "rename" | "delete") => void }) {
  const close = useSheetClose();
  const [name, setName] = useState(card.name);
  const failed = notice?.tone === "danger" ? <Banner tone="danger" message={notice.message} /> : null;
  if (step === "rename") return (
    <Landing from="fade" style={{ gap: space.md }}>
      <Field label="اسم القالب" testID="pricing-rename" value={name} maxLength={limit} autoFocus error={problem} editable={!busy} onChangeText={v => { onNameChange(); setName(v); }} />
      {failed}
      <Button title="حفظ الاسم" testID="pricing-rename-save" loading={busy} disabled={!name.trim() || name.trim() === card.name}
        onPress={() => { void onRename(card, name.trim()).then(ok => { if (ok) close(); }); }} />
    </Landing>
  );
  if (step === "delete") return (
    <Landing from="fade" style={{ gap: space.md }}>
      <Txt>{card.auto ? `يعمل «${card.name}» على تسعير المنتجات الجديدة. بحذفه يتوقف ذلك، وتبقى المنتجات الجديدة بلا سعر حتى تسعّريها.` : `يُحذف «${card.name}» من كل أجهزتكِ.`} أسعاركِ الحالية لا تتغيّر.</Txt>
      {failed}
      <Button variant="danger" title={card.auto ? "حذف وإيقاف التلقائي" : "حذف القالب"} icon={Trash2} testID="pricing-delete-confirm" loading={busy} onPress={() => { void onDelete(card).then(ok => { if (ok) close(); }); }} />
      <Button variant="ghost" title="إبقاء القالب" disabled={busy} onPress={() => setStep("list")} />
    </Landing>
  );
  return (
    <View style={{ gap: space.xs }}>
      {!card.legacy && <Action icon={Pencil} title="تعديل النسب" id="edit" onPress={() => { close(); onEdit(card); }} />}
      {!card.legacy && <Action icon={Copy} title="نسخ القالب" id="copy" onPress={() => { close(); onCopy(card); }} />}
      {!card.legacy && <Action icon={TextCursorInput} title="إعادة تسمية" id="rename" onPress={() => setStep("rename")} />}
      <Action icon={Trash2} title="حذف القالب" id="delete" danger onPress={() => setStep("delete")} />
    </View>
  );
}

function Action({ icon: Icon, title, id, danger, onPress }: { icon: LucideIcon; title: string; id: string; danger?: boolean; onPress: () => void }) {
  const c = usePalette(), ink = danger ? c.danger : c.brand;
  return (
    <ActionPressable testID={"pricing-action-" + id} accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: pressed ? (danger ? c.dangerSoft : c.brandSoft) : "transparent" }]}>
      <Icon size={20} color={ink} aria-hidden />
      <Txt style={[styles.bold, { color: danger ? c.danger : c.ink }]}>{title}</Txt>
    </ActionPressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bold: { fontFamily: font.bold },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.md },
  card: { borderWidth: 1, borderCurve: "continuous", padding: space.md, gap: space.sm },
  more: { width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill, marginTop: -6, marginLeft: -6 },
  rates: { writingDirection: "rtl", textAlign: "right" },
  tag: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill },
  new: { ...rtlRow, minHeight: touch, gap: space.xs },
  auto: { padding: space.md, gap: space.sm },
  autoRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md, gap: space.xs },
  action: { ...rtlRow, minHeight: touch + 4, gap: space.md, paddingHorizontal: space.md, borderRadius: radius.md },
});
