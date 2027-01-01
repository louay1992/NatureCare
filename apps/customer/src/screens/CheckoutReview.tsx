// The web review of a confirmed saved address. Prices, gifts and delivery are exclusively from the quote.
// The caller owns contact validation, changed prices, cross-tab guards and the one-shot submission.
import { visibleImage } from "../v3/imageLoading";
import React, { useEffect, useRef } from "react";
import type { Area, QuoteReply } from "../account";
import type { CheckoutDelivery } from "../cartDelivery";
import { nameParts } from "../catalog";
import { GIFT_NOTE, NOTE_LIMIT, quoteSaving, type ContactForm, type ServerItem } from "../checkout";
import { testOrders } from "../config";
import { arDigits, money, piecesText } from "../format";
import { pictureOf, type OpenStore } from "../model";
import { RETURN_POLICY } from "../orders";
import { THRESHOLD_EXCLUDED, thresholdNextText } from "../threshold";
import { I } from "../v3/I";
import { Page } from "../v3/Page";

type Quote = Extract<QuoteReply, { status: "ok" }>;
type Props = {
  store: OpenStore; items: ServerItem[]; delivery: CheckoutDelivery; area: Area | null; placesError: string | null; retryPlaces: () => void;
  needsAddress: boolean; back: () => void; edit: () => void; form: ContactForm; invalid: boolean;
  gift: boolean; toggleGift: (gift:boolean)=>void; recipient: React.ReactNode; account: React.ReactNode; warnings: React.ReactNode;
  invoice: React.ReactNode; quote: Quote | null; priceChange: React.ReactNode;
  showChange: () => void; sending: boolean; quoting: boolean; enabled: boolean; confirm: () => void;
};

export function CheckoutReview(props: Props) {
  const { delivery, area, placesError, back, form, invalid, recipient, account, warnings, invoice, quote,
    needsAddress, priceChange, showChange, sending, quoting, enabled, confirm } = props;
  const x = delivery.selected, trial = testOrders();
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (invalid && details.current) {
      details.current.open = true;
      details.current.scrollIntoView({ block: "start" });
    }
  }, [invalid]);
  const method = area?.fulfillment === "shipping" ? (area.shipping_company || "شحن") + " · الاستلام من الفرع"
    : delivery.door ? "إلى باب المنزل" : "التوصيل";
  const detail = x && [x.detail, x.building && "بناء " + x.building, x.floor && "الطابق " + x.floor,
    x.apartment && "شقة " + x.apartment].filter(Boolean).join("، ");
  return <div dir="rtl" className="nc-cartPanel nc-confirmPanel">
    <Page name="checkout" testID="checkout" className="nc-filled">
      <div className="sticky"><div className="bar">
        <button className="ico" data-testid="checkout-back" onClick={back} aria-label="رجوع"><I name="right" /></button>
        <h1>مراجعة الطلب</h1>
      </div></div>
      <div className="nc-review">
        {account}
        {trial && <div className="nc-trial" data-testid="checkout-test">
          <I name="info" size={19} />طلب تجريبي، لن تُسلّم المنتجات.
        </div>}
        <div className="nc-check" data-testid={quote ? "checkout-summary" : undefined} aria-busy={quoting}>
          <div>
            <h2>عنوان التوصيل</h2>
            <section className="nc-where ad-where" data-testid="checkout-place">
              <button className="nc-dest" onClick={delivery.choose} disabled={sending} data-testid="checkout-select-address">
                <span className="nc-mark"><I name={x?.kind === "home" ? "home" : "pin"} size={21} /></span>
                <span className="grow">
                  <b>{x?.label || "عنوان التوصيل"}</b>
                  <small>{x ? x.provinceName + "، " + x.areaName : "اختر عنواناً محفوظاً أو أضف عنواناً"}</small>
                  {detail && <span className="ad-detail" data-testid="checkout-address-detail">{detail}</span>}
                  {area?.served && <span className="ad-fee">{method}{quote && !quoting && " · " + (quote.delivery.fee ? money(quote.delivery.fee) : "مجاني")}</span>}
                  {placesError && <span className="ad-warn">{placesError}</span>}
                  {needsAddress && x && <span className="ad-warn">تحقّق من العنوان وإمكانية التوصيل إليه.</span>}
                </span>
                <span className="nc-edit">{x ? "تغيير" : "اختيار"}</span>
              </button>
              {placesError && <button type="button" className="textlink" onClick={props.retryPlaces}>أعد المحاولة</button>}
            </section>
            <label className="ad-main"><input type="checkbox" data-testid="checkout-gift" checked={props.gift}
              disabled={sending || (!props.gift && form.note.length > NOTE_LIMIT-GIFT_NOTE.length)}
              onChange={e=>{ props.toggleGift(e.target.checked); if(e.target.checked && details.current)details.current.open=true; }}/>
              إرسال الطلب هدية</label>
            {props.gift && <div className="nc-trial" role="note">أدخل اسم المستلم ورقمه. تظهر رسالة الإهداء في ملاحظة الطلب للمتجر. يدفع المستلم عند الاستلام.</div>}
            <details className="nc-address" ref={details}>
              <summary className="split">
                <span>{form.name || "المستلم"} · <bdi dir="ltr">{form.phone || "رقم الموبايل"}</bdi></span>
                <span className="nc-edit">تعديل <I name="down" size={15} /></span>
              </summary>
              <div className="nc-recipient">{recipient}</div>
            </details>
            {props.gift ? <section className="gift-card5" data-testid="checkout-gift-card">
              <I name="gift" size={22}/><div><b>هدية إلى {form.name || "المستلم"}</b>
              {!!form.note.slice(GIFT_NOTE.length).trim() && <p>{form.note.slice(GIFT_NOTE.length)}</p>}</div></section>
              : form.note && <small>{form.note}</small>}
            <div className="title">
              <h2>المنتجات</h2>
              <button className="textlink" disabled={sending} onClick={props.edit}>تعديل السلّة</button>
            </div>
            <Products {...props} />
          </div>
          <div>
            <section className="nc-bill">
              <h2>ملخّص الطلب</h2>
              {quote ? <Bill quote={quote} /> : invoice}
            </section>
            {priceChange}
          </div>
        </div>
      </div>
    </Page>
    <div className="v3 nc-cartFootWrap" dir="rtl">
      <div id="foot">
        <div className="nc-warnings">{warnings}</div>
        {quote && <small data-testid="checkout-validity" className="nc-validity">نتحقق من السعر حين تؤكّد ولا نغيّره دون موافقتك.</small>}
        {priceChange ? <div className="row nc-foot">
          {quote && <div className="cartCost"><small>الإجمالي الجديد</small><div className="price">{money(quote.total)}</div></div>}
          <button className="primary wide" data-testid="checkout-see-change" onClick={showChange}>راجع السعر الجديد</button>
        </div> : needsAddress ? <button className="primary wide" data-testid="checkout-choose-area" disabled={sending} onClick={delivery.choose}>
          {x ? "تغيير العنوان" : "اختيار العنوان"}
        </button> : <button className="row nc-foot nc-submit" data-testid="checkout-confirm" aria-disabled={!enabled} disabled={!enabled} onClick={confirm}>
          {quote && <span className="cartCost"><small>{quoting ? "نراجع المجموع…" : "الإجمالي · الدفع عند الاستلام"}</small>
            <span className="price" aria-live="polite" key={quote.total}>{money(quote.total)}</span>
          </span>}
          <span className="primary">{sending ? "نرسل طلبك…" : trial ? "تأكيد تجريبي" : "تأكيد الطلب"}</span>
        </button>}
      </div>
    </div>
  </div>;
}

function Products({ quote, store, items }: Props) {
  if (!quote) return null;
  return <div className="nc-previewLines">{quote.lines.map((line, i) => {
    const product = store.products.find((p) => p.id === line.product_id);
    const matches = items.filter((item) => item.product_id === line.product_id);
    // Older quotes name the selected colour in the line title, but do not return option_id.
    const option = !line.free && product ? product.options.find((o) => line.name.endsWith(" · " + o.value))
      ?? (matches.length === 1 ? product.options.find((o) => o.id === matches[0].option_id) : undefined) : undefined;
    const picture = product && pictureOf(product, option);
    const parts = nameParts(product?.name || line.name);
    const original = line.regular_unit_price;
    return <div className="row" key={line.product_id + "-" + i}>
      <img ref={visibleImage} loading="lazy" decoding="async" width={50} height={53} src={picture || "/v3/logo0.webp"} alt="" onError={(e) => {
        if (!e.currentTarget.src.endsWith("/v3/logo0.webp")) e.currentTarget.src = "/v3/logo0.webp";
      }} />
      <div className="grow">
        <b>{arDigits(option || !product ? parts.short : line.name)}</b>
        <small>{[option?.value, parts.size, piecesText(line.qty)].filter(Boolean).join(" · ")}</small>
        {!!line.offer?.title && <span className="nc-offer">{line.free ? "هدية من " : ""}{line.offer.title}{line.company_offer?.title && " + " + line.company_offer.title}</span>}
      </div>
      <div>
        {original && original > line.unit_price ? <small><s>{money(original * line.qty)}</s></small> : null}
        <b>{line.free ? "مجاناً" : money(line.line_total)}</b>
      </div>
    </div>;
  })}</div>;
}

function Bill({ quote }: { quote: Quote }) {
  const d = quote.delivery, saved = quoteSaving(quote);
  const row = (label: string, value: number, testID?: string) =>
    <div className={"split" + (value < 0 ? " offer" : "")} data-testid={testID}>
      {label}<b className="money">{value < 0 && "− "}{money(Math.abs(value))}</b>
    </div>;
  return <div className="invoice">
    {row("قيمة المنتجات", quote.items_total, "checkout-items-total")}
    {row(d.fulfillment === "shipping" ? "أجرة الشحن" : "أجرة المنطقة", d.area_fee + d.officer_fee, "checkout-area-fee")}
    {d.door_fee > 0 && row("إلى باب المنزل", d.door_fee, "checkout-door-fee")}
    {d.collection_fee > 0 && row("رسم التحصيل", d.collection_fee)}
    {d.discount > 0 && row(quote.delivery_offer?.title ?? (quote.offer?.delivery_discount ? quote.offer.title : "خصم التوصيل"), -d.discount, "checkout-delivery-discount")}
    {quote.discount > 0 && row(quote.offer?.title ?? "الخصم", -quote.discount, "checkout-discount")}
    <div className="split bill" data-testid="checkout-total"><b>الإجمالي</b><span className="money">{money(quote.total)}</span></div>
    {saved > 0 && <small className="nc-offer" data-testid="checkout-saving">وفّرت بالعروض {money(saved)}</small>}
    <small data-testid="checkout-return-policy">{RETURN_POLICY}</small>
    {!!quote.offer_next?.missing && <small data-testid="checkout-threshold-next">
      {thresholdNextText({ threshold: quote.offer_next, missing: quote.offer_next.missing })} {THRESHOLD_EXCLUDED}
    </small>}
    {quote.availability.filter((a) => a.state !== "immediate").map((a) =>
      <small key={a.product_id} className="ad-warn">{a.name} · {a.state === "unavailable"
        ? "الكمية غير متوفرة في منطقتك" : "يُجلب من المستودع الرئيسي، فيتأخر قليلاً."}</small>)}
  </div>;
}

export function GuestCheckout({ back, signIn, count, total, notice }: {
  back: () => void; signIn: () => void; count: number; total: number; notice: React.ReactNode;
}) {
  return <Page name="checkout" testID="checkout" className="nc-guestCheckout">
    <div className="sticky"><div className="bar">
      <button className="ico" data-testid="checkout-back" onClick={back} aria-label="رجوع"><I name="right" /></button>
      <h1>متابعة الطلب</h1>
    </div></div>
    {testOrders() && <div className="nc-trial" data-testid="checkout-test"><I name="info" size={19} />طلب تجريبي، لن تُسلّم المنتجات.</div>}
    <section className="zero" data-testid="checkout-sign-in">
      <div><I name="bag" size={40} /></div>
      <h2>سلّتك محفوظة</h2>
      <p>ادخل برقم موبايلك لاختيار عنوان التوصيل ومراجعة طلبك. تجد سلّتك على أي جهاز تدخل منه.</p>
      {count > 0 && <div className="nc-where nc-guestSummary" data-testid="checkout-guest-cart">
        <div className="split"><b>{piecesText(count)}</b><strong className="price">{money(total)}</strong></div>
        <small>المجموع التقديري قبل التوصيل</small>
      </div>}
      <button className="primary wide" data-testid="checkout-open-sign-in" onClick={signIn}>
        الدخول برقم الموبايل<I name="left" size={18} />
      </button>
      {notice}
    </section>
  </Page>;
}
