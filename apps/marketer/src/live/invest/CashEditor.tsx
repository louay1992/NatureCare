import React, { useMemo, useRef, useState } from "react";
import { Keyboard, Pressable, TextInput, View } from "react-native";
import { Banknote, MapPin, Search } from "lucide-react-native";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import { localPhone } from "../model";
import { Sheet, useSheetClose } from "../storefront/controls";
import { fold } from "../storefront/catalogue";
import { channelName } from "./labels";
import { AmountInput, Divider, Line, money, Page, Panel, PressCard, rtl, TermLine } from "./parts";
import { cashProblems, parseAmount, rangeHint } from "./rules";
import type { DepositArea, DepositOptions } from "./types";

const cashOrder = ["amount", "area", "name", "phone", "note"] as const;
/** The first field that still needs her, in the order the form shows them. */
function firstCashProblem(problems: Partial<Record<(typeof cashOrder)[number], string>>) {
  return cashOrder.find((key) => !!problems[key]) ?? null;
}

type Fields = { raw: string; area: string; name: string; phone: string; note: string };
// The investment form owns the presentation for both entry points. The caller owns its
// destination, draft identity, outstanding request and the write/recovery protocol.
export function CashEditor({ fields, change, cash, currency, reviewing, setReviewing, write, submit, noBalanceYet, banner }: {
  fields: Fields; change: (patch: Partial<Fields>) => void; cash: DepositOptions["cash"]; currency: string;
  reviewing: boolean; setReviewing: (next: boolean) => void; submit: () => void;
  write: { busy: boolean; error: string; setError: (message: string) => void }; noBalanceYet: string; banner?: React.ReactNode;
}) {
  const color = usePalette();
  const { raw, area, name, phone, note } = fields;
  const setRaw = (raw: string) => change({ raw });
  const setArea = (area: string) => change({ area });
  const setName = (name: string) => change({ name });
  const setPhone = (phone: string) => change({ phone });
  const setNote = (note: string) => change({ note });
  // Each field says what is wrong once she has left it (or asked for the review), not while she is still typing it.
  const [shown, setShown] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const touch = (key: (typeof cashOrder)[number]) => setTouched((current) => (current.has(key) ? current : new Set(current).add(key)));
  const told = (key: (typeof cashOrder)[number]) => shown || touched.has(key);
  const amountInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const nameInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const phoneInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const noteInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [picking, setPicking] = useState(false);
  const amount = parseAmount(raw);
  const form = { amount, area, name, phone, note };
  const problems = cashProblems(form, cash, currency);
  const ready = !Object.keys(problems).length;
  const place = cash.areas.find((item) => item.id === area);
  return (
    <Page key={String(reviewing)} testID="invest-cash-form" footer={reviewing
      ? <Button send title="إرسال طلب الإيداع" loading={write.busy} onPress={() => submit()} />
      : <Button title="مراجعة الطلب" onPress={() => {
        setShown(true);
        if (ready) { Keyboard.dismiss(); setReviewing(true); return; }
        // Straight to the first problem: its field takes the focus (inside the tap, so Safari raises the keyboard), or
        // the area list opens.
        const first = firstCashProblem(problems);
        if (first === "area") { Keyboard.dismiss(); setPicking(true); return; }
        ({ amount: amountInput, name: nameInput, phone: phoneInput, note: noteInput } as const)[first ?? "amount"].current?.focus();
      }} />}>
      {banner}
      {!reviewing ? (
        <>
          <View style={[rtl, { gap: space.sm }]}><Banknote size={20} color={color.brand} strokeWidth={1.8} aria-hidden /><Txt kind="heading" accessibilityRole="header" style={{ flex: 1 }}>إيداع نقدي عبر الكابتن</Txt></View>
          <AmountInput testID="invest-cash-amount" label="مبلغ الإيداع" currency={currency} raw={raw} onRaw={setRaw} error={shown || raw ? problems.amount : undefined}
            hint={rangeHint(cash, currency) || undefined} inputRef={amountInput} />
          <View style={{ gap: space.xs }}>
            <Txt kind="small" tone="soft">منطقة التسليم</Txt>
            <PressCard testID="invest-cash-area" onPress={() => setPicking(true)} label={place ? `منطقة التسليم: ${place.name}، ${place.province}` : "اختيار منطقة التسليم"} hint="يفتح قائمة المناطق" style={{ padding: space.md }}>
              <View style={[rtl, { gap: space.sm }]}>
                <MapPin size={20} color={color.brand} strokeWidth={1.8} aria-hidden />
                <Txt style={{ flex: 1 }} tone={place ? "ink" : "soft"}>{place ? `${place.name} · ${place.province}` : "اختاري المنطقة"}</Txt>
                <Txt kind="small" tone="brand">{place ? "تغيير" : "اختيار"}</Txt>
              </View>
            </PressCard>
            {told("area") && !!problems.area && <Txt kind="caption" tone="danger" selectable accessibilityLiveRegion="polite">{problems.area}</Txt>}
          </View>
          <Field label="اسم من يسلّم المبلغ" value={name} onChangeText={setName} onBlur={() => touch("name")} error={told("name") ? problems.name : undefined} maxLength={80}
            inputRef={nameInput} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => phoneInput.current?.focus()} />
          <Field label="رقم الموبايل للتواصل" value={phone} onChangeText={setPhone} onBlur={() => touch("phone")} ltr keyboardType="phone-pad" inputMode="tel" error={told("phone") ? problems.phone : undefined} maxLength={20}
            inputRef={phoneInput} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => noteInput.current?.focus()} />
          <Field label="ملاحظة للكابتن (اختيارية)" value={note} onChangeText={setNote} onBlur={() => touch("note")} multiline maxLength={300} error={told("note") ? problems.note : undefined} hint="مثلاً: الوقت المناسب للاستلام."
            inputRef={noteInput} />
          <Panel tone="soft" style={{ padding: space.md }}><TermLine text={noBalanceYet} /></Panel>
        </>
      ) : (
        <>
          <Panel testID="invest-cash-review">
            <Txt kind="heading" accessibilityRole="header">راجعي طلب الإيداع</Txt>
            <Line label="المبلغ" value={money(amount, currency)} strong />
            <Line label="القناة" value={channelName("captain_cash")} />
            <Line label="المنطقة" value={place ? `${place.name} · ${place.province}` : "—"} />
            <Line label="المسلِّم" value={name.trim()} />
            <Line label="الموبايل" value={localPhone(phone)} ltr />
            {!!note.trim() && <Line label="ملاحظة" value={note.trim()} />}
            <Divider dashed />
            <TermLine text="يُسند الطلب إلى كابتن منطقتكِ، ويتواصل معكِ لاستلام المبلغ نقداً." />
            <TermLine text={noBalanceYet} />
          </Panel>
          {!!write.error && <Banner tone="danger" message={write.error} />}
          <Button variant="ghost" title="تعديل البيانات" disabled={write.busy} onPress={() => { setReviewing(false); write.setError(""); }} />
        </>
      )}
      {picking && <AreaSheet areas={cash.areas} value={area} onPick={setArea} onClose={() => { setPicking(false); touch("area"); }} />}
    </Page>
  );
}

// The sheet's body is already a scroll view, so a long list of areas is drawn a page at a time instead of nesting a
// virtualised list in it: the search narrows it first, and «عرض المزيد» draws the next page.
const AREA_PAGE = 60;

function AreaSheet({ areas, value, onPick, onClose }: { areas: DepositArea[]; value: string; onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(AREA_PAGE);
  // The wallet's search rules: «أ/إ/آ» find «ا», «ة» finds «ه», «ى» finds «ي», diacritics and Arabic digits ignored.
  const matches = useMemo(() => {
    const text = fold(query);
    return text ? areas.filter((area) => fold(area.name).includes(text) || fold(area.province).includes(text)) : areas;
  }, [areas, query]);
  // The chosen area is always drawn, even past the page.
  const shown = useMemo(() => {
    const page = matches.slice(0, limit);
    const chosen = matches.find((area) => area.id === value);
    return chosen && !page.includes(chosen) ? [chosen, ...page] : page;
  }, [matches, limit, value]);
  return (
    <Sheet title="منطقة التسليم" expanded onClose={onClose}>
      <Field label="بحث عن منطقة" hideLabel placeholder="اكتبي اسم المنطقة أو المحافظة" icon={Search} value={query} onChangeText={(text) => { setQuery(text); setLimit(AREA_PAGE); }} />
      {!matches.length && <Txt tone="soft" style={{ textAlign: "center", paddingVertical: space.lg }}>لا توجد منطقة بهذا الاسم.</Txt>}
      <View accessibilityRole="radiogroup" accessibilityLabel="المناطق" style={{ gap: space.xs }}>
        {shown.map((area) => <AreaRow key={area.id} area={area} active={area.id === value} onPick={onPick} />)}
      </View>
      {matches.length > limit && <Button variant="ghost" small title={`عرض المزيد من المناطق (${matches.length - limit})`} onPress={() => setLimit((current) => current + AREA_PAGE)} />}
    </Sheet>
  );
}
function AreaRow({ area, active, onPick }: { area: DepositArea; active: boolean; onPick: (id: string) => void }) {
  const color = usePalette();
  const close = useSheetClose();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: active, checked: active }} accessibilityLabel={`${area.name}، ${area.province}`}
      onPress={() => { onPick(area.id); close(); }}
      style={({ pressed }) => [rtl, { gap: space.sm, minHeight: touch, paddingHorizontal: space.md, borderRadius: 12, backgroundColor: active ? color.brandSoft : pressed ? color.surfaceAlt : "transparent" }]}>
      <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: active ? color.brand : color.lineStrong, alignItems: "center", justifyContent: "center" }}>
        {active && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.brand }} />}
      </View>
      <Txt style={{ flex: 1 }}>{area.name}</Txt>
      <Txt kind="caption" tone="soft">{area.province}</Txt>
    </Pressable>
  );
}
