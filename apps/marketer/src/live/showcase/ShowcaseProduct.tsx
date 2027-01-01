// One product of her store: as her customer opens it, and in the edit mode its place (pinned, among her picks, hidden) and
// its link. Its price is only read here; it is set in the products gallery, one tap away.
import React, { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { Eye, EyeOff, Heart, Link2, Pin, PinOff, Tag } from "lucide-react-native";
import { Landing, MeaningBadge } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { PINS_TITLE, SHOWCASE_LIMITS, lineBadge, pinsOf, setPinNote, toggleHidden, togglePick, togglePin, type ShowcaseDraft, type ShowcaseLine, type ShowcaseOffer } from "@naturecare/ui/src/showcase";
import { useNotify } from "../../design/Feedback";
import { Button, Chip, Field, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import type { Product } from "../model";
import { textShareNotice, shareText } from "../share/shareText";
import { rtlRow, Sheet } from "../storefront/controls";
import { Gallery } from "../storefront/Gallery";
import { familyOptions } from "../storefront/options";
import { displayOptions, selectedPrice } from "./customerDisplay";
import { needsPrice } from "./showcaseGalleryModel";
import type { Say } from "./storeDesk";

export function ProductSheet({ line, offer, card, draft, editing, readOnly, link, money, onClose, commit, say, onPrice }: {
  line: ShowcaseLine; offer?: ShowcaseOffer; card?: Product; draft: ShowcaseDraft; editing: boolean; readOnly?: boolean; link: string | null; money: (n: number) => string;
  onClose: () => void; commit: (draft: ShowcaseDraft) => void; say: (said: Say) => void; onPrice?: () => void;
}) {
  const notify = useNotify();
  const options = displayOptions(card ? familyOptions(card) : [], line, editing);
  const [chosen, setOptionId] = useState(options[0]?.id ?? line.id);
  const option = options.find(o => o.id === chosen) ?? options[0];
  const optionId = option?.id ?? line.id;
  const badge = lineBadge(line), unpriced = needsPrice(line);
  const picked = draft.picks.includes(line.id), hidden = draft.hidden.includes(line.id);
  const pin = pinsOf(draft).find(p => p.id === line.id);
  const [note, setNote] = useState(pin?.note ?? "");
  // Pinned again, or her line changed elsewhere: the field starts from the saved line.
  const [noteOf, setNoteOf] = useState(pin?.note);
  if (pin?.note !== noteOf) { setNoteOf(pin?.note); setNote(pin?.note ?? ""); }
  const short = useWindowDimensions().height < 640;
  const change = (result: { draft: ShowcaseDraft; refused?: string }, full: string) => {
    if (result.refused) { say({ ok: false, title: full, message: result.refused }); return; }
    notify(true);
    commit(result.draft);
  };
  // Her line is saved when she leaves the field (one save, not one per letter), or the sheet.
  const saveNote = () => { if (pin && note.trim() !== pin.note.trim()) commit(setPinNote(draft, line.id, note.trim())); };
  const shareLink = async () => {
    if (!link) return;
    const notice = textShareNotice(await shareText(`${card?.name ?? ""}\n${link}`, card?.name));
    if (notice) say({ ok: true, title: notice });
  };
  const price = selectedPrice(line, optionId, editing ? undefined : offer);
  return (
    <Sheet title={card?.name ?? "منتج"} onClose={() => { saveNote(); onClose(); }}
      footer={editing && onPrice && (unpriced || line.status === "partial") ? <Button title="تسعيره في معرض المنتجات" icon={Tag} onPress={onPrice} testID="showcase-price" /> : undefined}>
      <View style={{ gap: space.md }}>
        {/* The product as her customer opens it: its photos and videos, swiped and zoomed as on the product page. */}
        {card && (option?.media.length || card.media.length) > 0 && <Gallery key={optionId} product={option?.media.length ? option : card} height={short || editing ? 180 : 260} />}
        {(editing || readOnly) && <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
          <MeaningBadge label={badge.label} meaning={badge.meaning} icon />
          {!!pin && <MeaningBadge label={`مثبّت في «${PINS_TITLE}»`} meaning="done" />}
          {picked && <MeaningBadge label="في مختاراتي" meaning="done" />}
        </View>}
        {editing && <Txt tone="soft" kind="small">{badge.hint}</Txt>}
        <View style={{ gap: 2 }}>
          <Txt kind="small" tone="soft">{editing || readOnly ? "سعره لزبائنكِ" : "السعر"}</Txt>
          <Txt kind="heading" tone={price == null ? "soft" : "brand"} numeric testID="showcase-product-price">{price == null ? "بلا سعر بعد" : money(price)}</Txt>
        </View>
        {options.length > 0 && <View style={{ gap: space.xs }}>
          <Txt kind="small" tone="soft">{card?.family?.option_name ?? "الخيار"}</Txt>
          <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
            {options.map(o => {
              const s = line.skus.find(x => x.id === o.id);
              return <Chip key={o.id} radio title={o.option_value + (s && !s.ok ? "، بلا سعر" : "")} active={o.id === optionId} onPress={() => setOptionId(o.id)} />;
            })}
          </View>
        </View>}
        {editing && <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
          <Button small variant="secondary" icon={hidden ? Eye : EyeOff} title={hidden ? "إظهاره للزبائن" : "إخفاؤه عن الزبائن"} onPress={() => commit(toggleHidden(draft, line.id))} testID="showcase-hide" />
          <Button small variant="secondary" icon={Heart} title={picked ? "إزالة من مختاراتي" : "إضافة إلى مختاراتي"} onPress={() => change(togglePick(draft, line.id), "اكتملت «مختاراتي»")} testID="showcase-pick" />
          <Button small variant="secondary" icon={pin ? PinOff : Pin} title={pin ? "إلغاء التثبيت" : "تثبيت في الأعلى"} onPress={() => change(togglePin(draft, line.id), "اكتملت المنتجات المثبّتة")}
            hint={pin ? undefined : `يظهر في بداية متجركِ في «${PINS_TITLE}»، ${SHOWCASE_LIMITS.pins} منتجات على الأكثر`} testID="showcase-pin" />
        </View>}
        {editing && pin && <Landing from="below" ms={duration.feedback}>
          <Field label="سطركِ تحت المنتج" value={note} onChangeText={t => setNote(t.slice(0, SHOWCASE_LIMITS.pinNote))} onBlur={saveNote} onSubmitEditing={saveNote} returnKeyType="done" maxLength={SHOWCASE_LIMITS.pinNote}
            placeholder="مثل: أستعمله كل صباح" hint={`${note.length} من ${SHOWCASE_LIMITS.pinNote}. يقرؤه الزبون على البطاقة. تجنّبي وعود العلاج والشفاء.`} testID="showcase-pin-note" />
        </Landing>}
        {editing && onPrice && !unpriced && line.status !== "partial" && <Button small variant="ghost" icon={Tag} title="فتحه في معرض المنتجات" onPress={onPrice} testID="showcase-price" />}
        {link && line.live && <Button small variant="ghost" icon={Link2} title="مشاركة رابط المنتج" onPress={() => void shareLink()} />}
        {!!(card?.summary || card?.description) && <View style={{ gap: space.xs }}>
          <Txt kind="small" tone="soft">عن المنتج</Txt>
          <Txt numberOfLines={editing ? 4 : undefined}>{(card?.summary || card?.description || "").trim()}</Txt>
        </View>}
      </View>
    </Sheet>
  );
}
