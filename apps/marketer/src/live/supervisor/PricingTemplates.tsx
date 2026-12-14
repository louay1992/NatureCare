import React, { useState } from "react";
import { FlatList, ScrollView, StyleSheet, View } from "react-native";
import { BookMarked, BookmarkPlus, Check, ChevronLeft, Pencil, SlidersHorizontal, Trash2 } from "lucide-react-native";
import { StatePanel } from "@naturecare/ui";
import { Banner, Button, Card, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import type { PricingBook, PricingPlan, PricingPreference, PricingRule, PricingTemplate } from "./pricing";
import { PricingBandRates } from "./PricingBandRates";
import { categoryName, ruleText, templateChoice, templateDraft, templateRule } from "./pricingWorkspace";

type Props = {
  book: PricingBook; category: string; hidden: boolean; busy: boolean;
  onChange: (change: PricingPreference) => void; onBack: () => void;
};

export function SavePricingTemplate({ book, category, rule, initialName = "", hidden, busy, onChange, onBack }:
  Props & { rule: PricingRule; initialName?: string }) {
  const [name, setName] = useState(maskAmounts(initialName, hidden) === initialName ? initialName : "");
  const scope = category || null;
  const draft = templateDraft(book, scope, name);
  return (
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.list}
      testID="prices-template-editor">
      <Card>
        <Txt tone="brand" kind="small">نطاق القالب</Txt>
        <Txt kind="heading">{maskAmounts(categoryName(book, scope), hidden)}</Txt>
        <Txt style={styles.bold}>{ruleText(rule, hidden)}</Txt>
        {rule.kind === "bands" && <PricingBandRates rule={rule} hidden={hidden} />}
        <Txt kind="small" tone="soft">{category ? "يُحفظ لهذا الفريق والتصنيف فقط." : "يُحفظ لجميع منتجات هذا الفريق."} يمكنكِ معاينة الأسعار قبل تطبيقه.</Txt>
      </Card>
      <Field label="اسم القالب" placeholder="عروض نهاية الأسبوع" value={name} onChangeText={setName}
        editable={!busy} testID="prices-template-name" icon={BookmarkPlus}
        error={name && !draft.valid ? "اكتبي اسماً من حرف إلى 60 حرفاً في سطر واحد." : undefined} />
      {draft.existing && <Banner tone="warning"
        message={`سيحلّ هذا الإعداد محلّ «${ruleText(templateRule(book, draft.existing.rule), hidden)}» المحفوظ باسم «${maskAmounts(draft.existing.name, hidden)}» في هذا النطاق.`} />}
      <Button title={draft.existing ? "تحديث القالب" : "حفظ القالب"} icon={Check} testID="prices-template-confirm" loading={busy} disabled={!draft.valid}
        onPress={() => { if (draft.valid) onChange({ kind: "save", name: draft.name, category: scope, rule }); }} />
      <Button title="إلغاء" variant="ghost" disabled={busy} onPress={onBack} />
    </ScrollView>
  );
}

export function PricingTemplates({ book, category, hidden, busy, onChange, onBack, onReview, onEdit }: Props & {
  onReview: (plan: PricingPlan, template: PricingTemplate) => void; onEdit: (template?: PricingTemplate) => void;
}) {
  const c = usePalette();
  const [deleting, setDeleting] = useState("");
  const list = book.templates.filter(t => !category || t.category === category);
  const create = <Button title="قالب تحكّم ذكي جديد" testID="prices-template-new-bands" icon={SlidersHorizontal} disabled={busy} onPress={() => onEdit()} />;
  return (
    <FlatList data={list} keyExtractor={t => t.id} testID="prices-template-list" contentContainerStyle={styles.list}
      ListHeaderComponent={list.length ? <View style={{ gap: space.sm }}>
        <Txt kind="heading">{category ? maskAmounts(categoryName(book, category), hidden) : "قوالب الفريق"}</Txt>
        <Txt kind="small" tone="soft">يُطبّق كل قالب على نطاقه المحفوظ فقط. تبقى المنتجات المثبّتة دون تغيير.</Txt>
        {create}
      </View> : undefined}
      ListEmptyComponent={<StatePanel tone="gold" title={category ? "لا قوالب لهذا التصنيف بعد" : "لم تحفظي قالباً بعد"}
        icon={<BookMarked size={27} color={c.goldInk} aria-hidden />}
        body={category ? "حدّدي ربح كل شريحة لهذا التصنيف، أو احفظي نسبة سريعة أو اقتراحاً من «ساعدني»." : "أنشئي قالباً لجميع منتجات الفريق، أو اختاري تصنيفاً في المعرض لحفظ قالب خاص به."}
        action={<View style={{ gap: space.xs }}>{create}<Button title="العودة إلى المنتجات" variant="ghost" onPress={onBack} /></View>} />}
      renderItem={({ item }) => {
        const rule = templateRule(book, item.rule);
        const choice = templateChoice(book, item, category);
        const confirm = item.id === deleting;
        return (
          <Card style={{ gap: space.sm }}>
            <View style={[rtlRow, { gap: space.sm }]}>
              <BookMarked size={22} color={c.goldInk} aria-hidden />
              <Txt style={{ flex: 1, fontFamily: font.bold }}>{maskAmounts(item.name, hidden)}</Txt>
            </View>
            {!category && <Txt kind="small" tone="soft">{maskAmounts(categoryName(book, item.category), hidden)}</Txt>}
            <Txt kind="small" tone="brand">{ruleText(rule, hidden)}</Txt>
            {rule.kind === "bands" && <PricingBandRates rule={rule} hidden={hidden} />}
            {rule.kind === "bands" && rule.preset === "custom" &&
              <Txt kind="small" tone="soft">تبقى نسب هذا القالب كما حفظتِها حتى لو تغيّرت اقتراحات الإدارة.</Txt>}
            {"reason" in choice && <Txt kind="small" tone="warning">{choice.reason}</Txt>}
            {confirm && <Txt kind="small">هل تريدين حذف هذا القالب؟ تبقى أسعار الفريق كما هي.</Txt>}
            <View style={styles.actions}>
              {confirm ? <>
                <Button small title="تأكيد الحذف" variant="danger" loading={busy} style={styles.button} testID="prices-template-delete-confirm"
                  onPress={() => onChange({ kind: "delete", id: item.id })} />
                <Button small title="إلغاء" variant="ghost" disabled={busy} style={styles.button} onPress={() => setDeleting("")} />
              </> : <>
                {choice.plan && <Button small title="معاينة الأسعار" icon={ChevronLeft} variant="secondary" disabled={busy}
                  testID={`prices-template-review-${item.id}`} style={rule.kind === "bands" ? styles.whole : styles.button}
                  onPress={() => onReview(choice.plan, item)} />}
                {rule.kind === "bands" && <Button small title="تعديل" icon={Pencil} variant="ghost" disabled={busy}
                  testID={`prices-template-edit-${item.id}`} style={styles.half} onPress={() => onEdit(item)} />}
                <Button small title="حذف" icon={Trash2} variant="ghost" disabled={busy}
                  testID={`prices-template-delete-${item.id}`} style={rule.kind === "bands" ? styles.half : undefined}
                  onPress={() => setDeleting(item.id)} />
              </>}
            </View>
          </Card>
        );
      }} />
  );
}

const styles = StyleSheet.create({
  list: { padding: space.lg, paddingBottom: space.xxl, gap: space.md },
  bold: { fontFamily: font.bold },
  actions: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  button: { flexGrow: 1, flexBasis: 135 },
  whole: { flexBasis: "100%" },
  half: { flexGrow: 1, flexBasis: 108 },
});
