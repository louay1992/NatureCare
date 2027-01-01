import React, { useRef, useState } from "react";
import { newKey } from "../account";
import { money } from "../format";
import type { ViewNode } from "../identity";
import { Over } from "../Over";
import { useDialogFocus } from "../useDialogFocus";
import { describe, locate, type Address, type BookApi } from "./book";
import { I } from "./I";
import { Page } from "./Page";

const labels = { home: "المنزل", work: "العمل", other: "آخر" };
const blank = (): Address => ({ id: newKey(), kind: "home", label: labels.home, detail: "", building: "", floor: "",
  apartment: "", province: "", provinceName: "", area: "", areaName: "" });
export type AddressMode = "manage" | "select" | "order" | "change";
export function Addresses({ mode, book, close, confirm, estimate, previous, first }: {
  first?: boolean;
  mode: AddressMode; book: BookApi; close: () => void; confirm: (x: Address, door: boolean) => void;
  estimate: (x: Address) => { total: number; free: boolean; blocked: number }; previous?: number | null;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [managing, manage] = useState(false);
  const [edit, change] = useState<Address | undefined>(() => first?book.draft || {...blank(),...book.coarse}:undefined);
  const [main, setMain] = useState(!!first);
  const [deleting, remove] = useState<string>();
  const [pick, choose] = useState(book.selected?.id);
  const [door, setDoor] = useState(book.door);
  const [validation, warn] = useState("");
  const { entries, zones, error, busy, ready } = book;
  const choosing = !managing && mode !== "manage";
  const ordering = choosing && (mode === "order" || mode === "change");
  const existing = edit && entries.find(x => x.id === edit.id);
  const selected = entries.find(x => x.id === pick) ?? book.selected;
  const place = locate(zones, selected);
  const useDoor = !!place?.door && door;
  const formZone = locate(zones, edit);
  const province = zones?.provinces.find(p => p.id === edit?.province);
  const amount = selected && ordering ? estimate(selected) : null;
  const fee = !book.coverageFailed && place?.served ? (amount?.free ? 0 : place.fee) + (useDoor ? zones!.door_fee : 0) : null;
  const delta = fee != null && previous != null ? fee - previous : 0;
  const back = () => {
    if (busy) return;
    if (first) { book.remember(edit); close(); return; }
    if (edit) { change(undefined); warn(""); }
    else if (deleting) remove(undefined);
    else if (managing) manage(false);
    else close();
  };
  useDialogFocus(true, back, panel as unknown as React.RefObject<ViewNode | null>);
  const start = (item?: Address) => {
    setMain(!entries.length || entries[0] === item); remove(undefined); warn(""); change(item ?? blank());
  };
  const submit = async () => {
    if (!edit || busy || book.coverageFailed) return;
    const label = edit.label.trim(), detail = edit.detail.trim();
    const problem = !label ? "أدخل تسمية العنوان" : !province ? "اختر المحافظة" : !formZone?.served ? "اختر منطقة مخدّمة"
      : detail.length < 3 ? "اكتب عنواناً تفصيلياً من ٣ أحرف على الأقل"
        : ordering && door && formZone.door && (!edit.building.trim() || !edit.floor.trim()) ? "أدخل البناء والطابق للتوصيل إلى الباب" : "";
    if (problem) { warn(problem); return; }
    const saved = { ...edit, label, detail };
    const rest = entries.filter(x => x.id !== edit.id);
    const next = main ? [saved, ...rest] : existing ? entries.map(x => x === existing ? saved : x) : [...rest, saved];
    if (await book.commit(next)) {
      if(first){book.remember(undefined);confirm(saved,Boolean(formZone?.door && door));return;}
      choose(saved.id); change(undefined); warn("");
    }
  };
  const title = first ? "عنوان التوصيل" : edit ? existing ? "تعديل العنوان" : "إضافة عنوان" : choosing ? "اختيار عنوان التوصيل" : "عناويني";
  const add = (solid = false) => <button className={solid ? "primary wide" : "ad-add wide"} data-testid="address-add"
    disabled={entries.length >= 30 || busy} onClick={() => start()}><I name="plus" size={19}/>إضافة عنوان جديد</button>;
  const update = (patch: Partial<Address>) => { if(edit){const next={...edit,...patch}; if(first)book.remember(next);change(next);} warn(""); };
  const action = () => {
    if (book.coverageFailed || !selected || !place?.served) return;
    if (useDoor && (!selected.building.trim() || !selected.floor.trim())) { start(selected); return; }
    confirm(selected, useDoor);
  };
  const field = (key: "building" | "floor" | "apartment" | "label", text: string, placeholder: string) =>
    <label className="ad-control">{text}<input className="ad-input" maxLength={["floor", "apartment"].includes(key) ? 24 : 40}
      data-testid={"address-" + key} value={edit?.[key]} placeholder={placeholder} onChange={e => update({ [key]: e.target.value })}/></label>;
  const foot = edit ? <button className="primary wide" onClick={() => void submit()} disabled={busy || book.coverageFailed} data-testid="address-save">
    <I name="tick" size={19}/>{busy ? "جارٍ الحفظ…" : first ? "تأكيد العنوان والمراجعة" : existing ? "حفظ التعديلات" : "حفظ العنوان"}</button> :
    !choosing || !entries.length ? add(true) : <div className="row ad-foot">
      <div className="cartCost" aria-live="polite">
        {fee != null && <><small>{amount && !amount.blocked ? "المجموع التقديري" : "أجرة التوصيل"}</small>
          <div className="price" key={fee}>{money(fee + (amount && !amount.blocked ? amount.total : 0))}</div></>}
      </div>
      <button className="primary" data-testid="address-confirm" onClick={action} disabled={busy || book.coverageFailed || !place?.served}>
        {amount?.blocked ? "تعديل السلة" : "تأكيد العنوان"}<I name="left" size={17}/></button>
    </div>;
  return <Over><div className="nc-book" dir="rtl" ref={panel} tabIndex={-1} role="dialog" aria-modal aria-label={title}>
    <Page key={edit?.id || title} name={edit ? "newAddress" : "addresses"} foot={ready && zones ? foot : null}>
      <section className={"ad-page" + (edit ? " ad-edit" : "")}>
        <div className="sticky"><div className="bar"><button className="ico" aria-label="رجوع" onClick={back}><I name="right"/></button>
          <h1>{title}</h1>{choosing && !edit && entries.length > 0 && <button className="textlink" onClick={() => manage(true)}>إدارة</button>}</div></div>
        {error && <div className="ad-warn" role="alert">{error} <button onClick={() => { void book.reload(); }}>تحديث</button></div>}
        {!ready || !zones ? !error && <p role="status">نحمّل عناوينك ومناطق التوصيل…</p> : edit ?
          <div className="ad-form" id="ad-form">
            <div className="ad-control">اسم العنوان<div className="ad-kinds">
              {(["home", "work", "other"] as const).map(kind => <button className="ad-type" key={kind} aria-pressed={edit.kind === kind}
                onClick={() => update({ kind, label: kind === "other" ? "" : labels[kind] })}>
                <I name={kind === "other" ? "pin" : kind} size={19}/>{labels[kind]}</button>)}
            </div></div>
            {edit.kind === "other" && field("label", "تسمية العنوان", "مثلاً منزل العائلة")}
            <div className="ad-zones">
              <label className="ad-control">المحافظة<select className="ad-input" data-testid="address-province" value={edit.province}
                onChange={e => update({ province: e.target.value, provinceName: e.target.selectedOptions[0].text, area: "", areaName: "" })}>
                <option value="">اختر المحافظة</option>{zones.provinces.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <label className="ad-control">المنطقة<select className="ad-input" data-testid="address-area" disabled={!province} value={edit.area}
                onChange={e => update({ area: e.target.value, areaName: e.target.selectedOptions[0].text })}>
                <option value="">اختر المنطقة</option>{province?.areas.map(a => <option key={a.id} value={a.id} disabled={!a.served}>{a.name}{a.served ? "" : " · غير مخدّمة"}</option>)}</select></label>
              {!book.coverageFailed && formZone?.served && <div className="ad-rate"><I name="truck" size={19}/><span className="grow">
                {formZone.fulfillment === "shipping" ? "شحن عبر " + (formZone.shipping_company || "شركة الشحن") : "أجرة التوصيل"}</span>{money(formZone.fee)}</div>}
            </div>
            <label className="ad-control">العنوان التفصيلي<textarea className="ad-input" id="ad-text" data-testid="address-detail" rows={3}
              maxLength={300} value={edit.detail} onChange={e => update({ detail: e.target.value })} placeholder="الشارع، البناء، الطابق، وأقرب نقطة دالّة"/></label>
            {first && !book.coverageFailed && formZone?.door && zones && <label className="ad-main"><input type="checkbox" checked={door}
              onChange={e => setDoor(e.target.checked)}/>إلى الباب +{money(zones.door_fee)}</label>}
            {formZone?.door && <details className="ad-extra" open={(ordering && door) || !!edit.building || undefined}>
              <summary>تفاصيل المبنى <I name="down" size={16}/></summary><p>البناء والطابق مطلوبان عند اختيار التوصيل إلى الباب.</p>
              <div className="ad-columns">{field("building", "البناء", "رقم أو اسم")}{field("floor", "الطابق", "الثاني")}{field("apartment", "الشقة", "اختياري")}</div>
            </details>}
            {entries.length > 0 && existing !== entries[0] && <label className="ad-main"><input type="checkbox" checked={main}
              onChange={e => setMain(e.target.checked)}/>اجعله عنواني الافتراضي</label>}
            {(validation || error) && <div className="ad-error" role="alert">{validation || error}</div>}
          </div> : <>
          {(!choosing || !entries.length) ? <section className="ad-banner"><div><h2>{entries.length ? "عناوين التوصيل" : "أضف عنوانك الأول"}</h2>
            <p>{entries.length ? "نقترح عنوانك الافتراضي عند كل طلب، والاختيار لك." : "اختر المحافظة والمنطقة واكتب تفاصيل الوصول."}</p></div>
            <div className="ad-graphic"><img src="/v3/map.svg" className="ncRouteArt" alt=""/></div></section> :
            <p className="ad-subhead">{ordering ? "اختر عنواناً لهذا الطلب وتحقّق من الأجرة." : "اختر العنوان الذي تريد التسوّق له."}</p>}
          <div className="ad-cards">{entries.map((x, i) => {
            const a = locate(zones, x), on = choosing && selected === x;
            const content = <><span className="ad-symbol"><I name={x.kind === "other" ? "pin" : x.kind}/></span><span className="grow">
              <span className="ad-top"><b>{x.label}</b>{!i && <em>الافتراضي</em>}</span><span className="ad-line">{x.provinceName}، {x.areaName}</span>
              <span className="ad-detail">{describe(x).split("، ").slice(2).join("، ")}</span>
              <span className={a?.served ? "ad-fee" : "ad-warn"}>{book.coverageFailed ? "بانتظار التحقق" : a?.served ? (a.fulfillment === "shipping" ? "شحن " : "توصيل ") +
                money(on && fee != null ? fee : a.fee) : "غير متاح حالياً"}</span>
            </span>{choosing && <span className="ad-radio"><I name="tick" size={16}/></span>}</>;
            return <article key={x.id} className={"ad-card" + (on ? " ad-picked" : "")} style={{ "--ad-i": Math.min(i, 4) } as React.CSSProperties}>
              {choosing ? <button className="ad-head" aria-pressed={on} disabled={!a?.served || busy} onClick={() => choose(x.id)}>{content}</button> :
                <div className="ad-head">{content}</div>}
              <div className="ad-tools">
                {deleting === x.id ? <><b>حذف هذا العنوان؟</b><button className="ad-btn" onClick={() => remove(undefined)}>إلغاء</button>
                  <button className="ad-btn ad-danger" disabled={busy} onClick={async () => { if (await book.commit(entries.filter(e => e.id !== x.id))) remove(undefined); }}>تأكيد الحذف</button></> :
                <><button className="ad-btn" onClick={() => start(x)}><I name="pen" size={17}/>تعديل</button>
                {!choosing && i > 0 && a?.served && <button className="ad-btn" disabled={busy} onClick={() => void book.commit([x, ...entries.filter(e => e !== x)])}><I name="star" size={17}/>تعيين كافتراضي</button>}
                {!choosing && <button className="ad-btn ad-danger" onClick={() => remove(x.id)}><I name="remove" size={17}/>حذف</button>}</>}
              </div></article>;
          })}</div>
          {ordering && !book.coverageFailed && place?.door && <label className="ad-main"><input type="checkbox" checked={door} onChange={e => setDoor(e.target.checked)}/>إلى الباب +{money(zones.door_fee)}</label>}
          {!!delta && <div className="ad-rate" aria-live="polite" data-testid="address-delta">أجرة التوصيل {delta > 0 ? "زادت" : "انخفضت"} {money(Math.abs(delta))}</div>}
          {!!amount?.blocked && <p className="ad-warn">بعض القطع لا تصل إلى هذا العنوان. يمكنك تعديل السلة أو اختيار عنوان آخر.</p>}
          {choosing && entries.length > 0 && add()}
          </>}
        <p className="ad-private"><I name="info" size={16}/>العناوين خاصة بحسابك. تأكيد العنوان لا يرسل الطلب.</p>
      </section>
    </Page>
  </div></Over>;
}
