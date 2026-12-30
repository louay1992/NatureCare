// The windows of the shipping list: how it is ordered and what it shows, what else he does with one parcel, and the reminders he sends
// one after the other. Nothing is ever sent by itself: WhatsApp opens with the words, and he says whether he sent them.
import React, { useState } from "react";
import { Linking, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Chip, Ground, Keys, L, LeafButton, LeafIcon, Progress, Row, Rows, Section, Segments, useLeaf } from "@naturecare/ui";
import { countAr } from "../domain/arabic";
import { deskSorts, forName, type DeskFilter, type DeskSort, type NextStep, type StepAct, type deskOptions } from "../domain/shipping-desk";
import type { Order } from "../domain/types";
import { DirectionalSwap } from "./ShippingSwitcher";
import { ShippingWindow } from "./ShippingParts";
import { buzz } from "./ShippingKit";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
export type CardDensity = "comfortable" | "compact" | "dense";

const wrap = { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 } as const;
type Choices = { key: string; label: string; count: number }[];
function Choice({ title, items, value, onChange, testID }: { title: string; items: Choices; value?: string; onChange: (key?: string) => void; testID: string }) {
  if (!items.length) return null;
  const pick = (key?: string) => { buzz("select"); onChange(key); };
  return (
    <View>
      <Section title={title} />
      <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={title} style={wrap}>
        <Chip role="radio" label="الكل" on={!value} onPress={() => pick(undefined)} testID={testID + "-all"} name={title + ": الكل"} />
        {items.map((x) => <Chip key={x.key} role="radio" label={x.label} count={x.count} on={value === x.key} onPress={() => pick(value === x.key ? undefined : x.key)} testID={testID + "-" + x.key} name={`${title}: ${x.label}، ${x.count}`} />)}
      </View>
    </View>
  );
}

/** «العرض والتصفية»: what he chooses is on the list at once; the button only shows it to him. */
export function ShippingLens({ options, filter, onFilter, density, onDensity, onStock, onAccounts, onSettings, onClose }: {
  options: ReturnType<typeof deskOptions>; filter: DeskFilter; onFilter: (next: DeskFilter) => void; density: CardDensity; onDensity: (key: CardDensity) => void;
  onStock: () => void; onAccounts: () => void; onSettings: () => void; onClose: () => void;
}) {
  const c = useLeaf(), closeRef = React.useRef<(() => void) | null>(null), set = (patch: DeskFilter) => onFilter({ ...filter, ...patch });
  const some = !!(filter.company || filter.province || filter.area || filter.state);
  return (
    <ShippingWindow title="العرض والتصفية" detail="لقائمة الشحن فقط" testID="shipping-lens" onClose={onClose} closeRef={closeRef}
      footer={<View style={{ gap: 4 }}><LeafButton size="large" kind="second" label="اعرض القائمة" onPress={() => closeRef.current?.()} />{some && <LeafButton kind="text" size="small" label="امسح التصفية" onPress={() => onFilter({ sort: filter.sort })} />}</View>}>
      <View>
        <Section title="الترتيب" first />
        <View accessibilityRole="radiogroup" accessibilityLabel="الترتيب" style={wrap}>
          {deskSorts.map((x) => <Chip key={x.key} role="radio" label={x.label} on={(filter.sort ?? "old") === x.key} testID={"shipping-sort-" + x.key} onPress={() => { buzz("select"); set({ sort: x.key as DeskSort }); }} />)}
        </View>
        <Choice title="الشركة" testID="shipping-filter-company" items={options.companies} value={filter.company} onChange={(company) => set({ company })} />
        <Choice title="المحافظة" testID="shipping-filter-province" items={options.provinces} value={filter.province} onChange={(province) => set({ province, area: undefined })} />
        <Choice title={"المنطقة في " + (filter.province ?? "")} testID="shipping-filter-area" items={options.areas} value={filter.area} onChange={(area) => set({ area })} />
        <Choice title="حالة الطرد" testID="shipping-filter-state" items={options.states} value={filter.state} onChange={(state) => set({ state })} />
        <Section title="كثافة البطاقات" end={<L size={13} color={c.muted}>لكل القوائم</L>} />
        <Segments role="radio" label="كثافة البطاقات" value={density} onChange={onDensity}
          items={[{ key: "comfortable", label: "مريح", testID: "shipping-density-comfortable" }, { key: "compact", label: "متوازن", testID: "shipping-density-compact" }, { key: "dense", label: "كشف", testID: "shipping-density-dense" }]} />
        <Rows style={{ marginTop: 18 }}>
          <Row icon="boxes" title="قطعك عند الشركات" note="كل صنف، وعند أي شركة، ولأي طلب" onPress={onStock} testID="open-shipping-stock" label="جرد الشحن: القطع عند شركات الشحن" />
          <Row icon="wallet" title="حساب شركات الشحن" note="ما تدفعه لك كل شركة، وما قبضته منها" onPress={onAccounts} testID="open-shipping-accounts" />
          <Row icon="calendar" title="مواعيد الشحن ورسومه ورسالة التذكير" onPress={onSettings} testID="open-shipping-settings" />
        </Rows>
      </View>
    </ShippingWindow>
  );
}

const stepIcon: Record<StepAct, string> = { call: "phone", confirm: "check", handoff: "truck", payment: "hourglass", receipt: "camera", receive_return: "unpack", remind: "wa", events: "flag", restore: "undo", account: "wallet", paid: "receipt", given: "box" };
export const iconOfStep = (act: StepAct) => stepIcon[act];

export type ParcelMenuProps = {
  order: Order; step: NextStep | null; phone: string; waUrl: string | null; trackUrl: string | null; address: string; readonly: boolean;
  /** Written only when he does not hide amounts and the customer pays the company. */ amount: string | null;
  onStep: (act: StepAct) => void; onCall: () => void; onEvents?: () => void; onRemind?: () => void; onReassign?: () => void; onDetails: () => void; onHandoff?: () => void; onDecision?: () => void;
  onLink: (url: string) => void; onError: (m: string) => void; onClose: () => void;
  /** Asked for on the page of the parcel itself. */ here?: boolean; /** The window of messages, in place of a plain WhatsApp link. */ onMessage?: () => void;
};
/** What else he does with a parcel, from the list (long press) and from its page («⋯»). */
export function ParcelMenu({ order: o, step, phone, waUrl, trackUrl, address, readonly, amount, onStep, onCall, onEvents, onRemind, onReassign, onDetails, onHandoff, onDecision, onLink, onError, onClose, here, onMessage }: ParcelMenuProps) {
  const closeRef = React.useRef<(() => void) | null>(null), [copied, setCopied] = useState(""), c = useLeaf();
  // What he chose opens after this window has gone: two never stand on each other.
  const next = React.useRef<(() => void) | null>(null);
  const go = (run: () => void) => { next.current = run; closeRef.current?.(); };
  const copy = (key: string, value: string, what: string) => void Clipboard.setStringAsync(value).then(() => { setCopied(key); buzz("select"); }).catch(() => onError("تعذّر نسخ " + what));
  const parts = [["phone", "الهاتف", o.customer_phone ?? "", "رقم الزبون"], ["waybill", "البوليصة", o.waybill_no ?? "", "رقم البوليصة"], ["amount", "المبلغ", amount ?? "", "المبلغ"], ["address", "العنوان", address, "العنوان"]].filter((x) => x[2]);
  return (
    <ShippingWindow title={"طلب الشحن " + o.order_no} detail={o.customer_name + (phone ? "، " + phone : "")} testID="shipping-menu" closeRef={closeRef}
      onClose={() => { onClose(); next.current?.(); }}
      footer={step && !readonly ? <LeafButton size="large" icon={iconOfStep(step.act)} label={step.label} onPress={() => go(() => onStep(step.act))} testID="shipping-menu-step" /> : undefined}>
      <Keys items={[!!phone && { icon: "phone", label: "اتصال", onPress: () => go(onCall) }, (!!onMessage || !!waUrl) && { icon: "wa", label: "واتساب", onPress: () => go(onMessage ?? (() => onLink(waUrl!))) }, !!trackUrl && { icon: "pin", label: "التتبّع", name: "تتبّع الشحنة", onPress: () => go(() => onLink(trackUrl!)) },
        !!onEvents && { icon: "flag", label: "ما حدث", onPress: () => go(onEvents) }]} />
      {parts.length > 0 && (
        <View style={[row, { gap: 8, flexWrap: "wrap", marginTop: 4 }]}>
          <View style={[row, { gap: 8, minHeight: 48, paddingLeft: 4 }]}><LeafIcon name="copy" size={20} color={c.muted} /><L weight={700}>انسخ</L></View>
          {parts.map(([key, label, value, what]) => <Chip key={key} label={copied === key ? "نُسخ" : label} on={copied === key} name={"نسخ " + what} onPress={() => copy(key, value, what)} testID={"shipping-copy-" + key} />)}
        </View>
      )}
      <Rows style={{ marginTop: 4 }}>
        {!here && <Row icon="receipt" title="افتح طلب الشحن" note="أين الطرد، وما يدفعه الزبون، وإشعار الشركة" onPress={() => go(() => onStep("events"))} testID="shipping-menu-open" />}
        {!!onRemind && <Row icon="bell" title={step?.act === "remind" ? "ذكّر الزبون باستلامه" : "ذكّر الزبون مجدداً"} note="تفتح رسالة واتساب جاهزة، وأنت ترسلها" onPress={() => go(onRemind)} testID="shipping-menu-remind" />}
        {!!onReassign && <Row icon="tag" title="استبدال المستلم" note="الطرد نفسه عند الشركة لزبون آخر" onPress={() => go(onReassign)} testID="shipping-menu-reassign" />}
        <Row icon="box" title="تفاصيل الطلب" note="المنتجات والعنوان والملاحظات وسجل الطلب" onPress={() => go(onDetails)} testID="shipping-menu-details" />
        {!!onHandoff && <Row icon="user" title="أسند الطلب إلى كابتن آخر" onPress={() => go(onHandoff)} />}
        {!!onDecision && <Row icon="msg" title="اطلب قراراً من الإدارة" onPress={() => go(onDecision)} />}
      </Rows>
    </ShippingWindow>
  );
}

/** Reminds one customer, or several one after the other. A customer counts as reminded when he says that he sent it. */
export function RemindFlow({ queue, asked: start = false, row: rowOf, textFor, linkFor, onMark, onCall, onClose, onError }: {
  /** WhatsApp has just been opened with the words: it asks at once whether he sent them. */ asked?: boolean;
  queue: Order[]; /** The parcel as it stands in the list. */ row: (o: Order) => React.ReactNode; textFor: (o: Order) => string; linkFor: (o: Order) => string | null;
  onMark: (o: Order) => void; onCall: (o: Order) => void; onClose: () => void; onError: (m: string) => void;
}) {
  const c = useLeaf(), closeRef = React.useRef<(() => void) | null>(null), [index, setIndex] = useState(0), [sent, setSent] = useState(0), [asked, setAsked] = useState(start);
  const many = queue.length > 1, o = queue[index], first = (o?.customer_name ?? "").trim().split(/\s+/)[0];
  const next = () => { setAsked(false); if (index + 1 < queue.length) setIndex(index + 1); else if (many) setIndex(queue.length); else closeRef.current?.(); };
  const open = () => {
    const url = o && linkFor(o);
    if (!o || !url) { onError("لا رقم واتساب صالح لهذا الزبون"); return; }
    void Linking.openURL(url).then(() => setAsked(true)).catch(() => onError("تعذّر فتح واتساب"));
  };
  const said = (yes: boolean) => { if (yes && o) { onMark(o); setSent((n) => n + 1); } if (yes) next(); else setAsked(false); };
  const footer = !o ? <LeafButton size="large" label="عد إلى القائمة" onPress={() => closeRef.current?.()} /> : asked ? (
    <View style={{ gap: 8 }}>
      <L center weight={700}>هل أرسلت الرسالة؟</L>
      <LeafButton size="large" icon="check" label="أرسلتها" onPress={() => said(true)} testID="remind-sent" />
      <LeafButton kind="second" label="لم أرسلها" onPress={() => said(false)} testID="remind-not-sent" />
    </View>
  ) : (
    <View style={{ gap: 8 }}>
      <LeafButton size="large" icon="wa" label={"افتح واتساب " + forName(first)} name="افتح واتساب" onPress={open} testID="remind-open" />
      <View style={[row, { gap: 10 }]}>
        <LeafButton style={{ flex: 1 }} kind="second" icon="phone" label="اتصال" onPress={() => onCall(o)} />
        {many && <LeafButton style={{ flex: 1 }} kind="second" label="تخطَّه" onPress={next} testID="remind-skip" />}
      </View>
    </View>
  );
  return (
    <ShippingWindow title={many ? "ذكّرهم بالتتابع" : "ذكّر الزبون باستلام طرده"} detail={many ? (o ? `الزبون ${index + 1} من ${queue.length}` : "انتهت القائمة") : undefined} testID="remind-flow" closeRef={closeRef} onClose={onClose} footer={footer} steady>
      {many && <Progress value={index / queue.length} label={o ? `الزبون ${index + 1} من ${queue.length}` : "انتهت التذكيرات"} />}
      <DirectionalSwap index={index}>
        {o ? (
          <View style={{ gap: 12 }}>
            {rowOf(o)}
            <Ground style={{ paddingVertical: 15, paddingHorizontal: 18 }}><L testID="remind-preview" selectable>{textFor(o)}</L></Ground>
            <L size={14} color={c.muted}>الرسالة لا تُرسل وحدها. تعدّل نصها من إعدادات الشحن.</L>
          </View>
        ) : (
          <View style={{ paddingVertical: 20, gap: 6 }}>
            <L center size={20} weight={700}>{sent ? "ذكّرت " + countAr(sent, { one: "زبوناً واحداً", two: "زبونين", few: "زبائن", many: "زبوناً" }) : "لم تُرسل أي تذكير"}</L>
            <L center color={c.muted}>{sent ? "تجدهم الآن في «عند الشركات»، ومع كل واحد «ذكّرته اليوم»." : "يبقون في «عليك» حتى تذكّرهم أو يستلموا."}</L>
          </View>
        )}
      </DirectionalSwap>
    </ShippingWindow>
  );
}
