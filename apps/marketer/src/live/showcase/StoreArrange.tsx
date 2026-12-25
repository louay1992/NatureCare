// «ترتيب المعرض»: the order of what her customers see. Every move saves the draft at once.
import React from "react";
import { useWindowDimensions, View } from "react-native";
import { SortableList } from "@naturecare/ui/src/SortableList";
import { moveItem } from "@naturecare/ui/src/sortable";
import { PINS_TITLE, SECTION_TITLES, orderedCategories, pinsOf, type ShowcaseDraft } from "@naturecare/ui/src/showcase";
import { useKitHaptics } from "../../design/Feedback";
import { Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { Sheet } from "../storefront/controls";

/** The order of what her customers see, each list dragged into place (or moved with its arrows): her pinned products,
 *  her picks, her sections and her categories. Every move saves the draft at once. */
export function ArrangeSheet({ draft, categories, name, onClose, onChange }: {
  draft: ShowcaseDraft; categories: { id: string; name: string }[]; name: (id: string) => string; onClose: () => void;
  onChange: (draft: ShowcaseDraft) => void;
}) {
  const ordered = orderedCategories(categories, draft.category_order);
  const pins = pinsOf(draft);
  const haptic = useKitHaptics();
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.round(64 * Math.min(fontScale, 1.3));
  const heading = (title: string, body: string, first = false) => (
    <View style={{ gap: 2, marginTop: first ? 0 : space.lg }}>
      <Txt kind="heading" accessibilityRole="header">{title}</Txt>
      <Txt kind="small" tone="soft">{body}</Txt>
    </View>
  );
  return (
    <Sheet title="ترتيب المعرض" onClose={onClose} expanded>
      <View style={{ gap: space.sm }}>
        <Txt kind="small" tone="soft">اضغطي مطوّلاً على صفّ ثم اسحبيه، أو استعملي سهميه. يُحفظ كل ترتيب في المسودة فوراً.</Txt>
        {pins.length > 1 && <>
          {heading(PINS_TITLE, "منتجاتكِ المثبّتة أول ما يراه الزبون.", true)}
          <SortableList haptic={haptic} testID="arrange-pins" rowHeight={rowHeight} accessibilityLabel="ترتيب المنتجات المثبّتة"
            rows={pins.map((p) => ({ key: p.id, title: name(p.id), sub: p.note ? `«${p.note}»` : undefined }))}
            onMove={(from, to) => onChange({ ...draft, pins: moveItem(pins, from, to) })} />
        </>}
        {heading("الأقسام", "يرى الزبون شرائط «مختاراتي» ومجموعاتكِ بهذا الترتيب فوق المنتجات.", pins.length < 2)}
        <SortableList haptic={haptic} testID="arrange-sections" rowHeight={rowHeight} accessibilityLabel="ترتيب الأقسام"
          rows={draft.sections.map((key) => ({ key, title: SECTION_TITLES[key] }))}
          onMove={(from, to) => onChange({ ...draft, sections: moveItem(draft.sections, from, to) })} />
        {draft.picks.length > 1 && <>
          {heading(SECTION_TITLES.picks, "بهذا الترتيب تظهر في شريط «مختاراتي».")}
          <SortableList haptic={haptic} testID="arrange-picks" rowHeight={rowHeight} accessibilityLabel="ترتيب مختاراتي"
            rows={draft.picks.map((id) => ({ key: id, title: name(id) }))}
            onMove={(from, to) => onChange({ ...draft, picks: moveItem(draft.picks, from, to) })} />
        </>}
        {ordered.length > 1 && <>
          {heading("التصنيفات", "بهذا الترتيب تظهر دوائر التصنيفات ودليلها لزبائنكِ.")}
          <SortableList haptic={haptic} testID="arrange-categories" rowHeight={rowHeight} accessibilityLabel="ترتيب التصنيفات"
            rows={ordered.map((c) => ({ key: c.id, title: c.name }))}
            onMove={(from, to) => onChange({ ...draft, category_order: moveItem(ordered.map((c) => c.id), from, to) })} />
        </>}
      </View>
    </Sheet>
  );
}
