import React from "react";
import { lineKey } from "../cart";
import { arDigits, money } from "../format";
import { Picture } from "../v3/Catalog";
import { I } from "../v3/I";
import type { Comparison } from "./CompareFlow";
import { giftText, resolve, sizeLabel, type Candidate, type Proposal } from "./ComparePricing";

function Row({ item, qty }: { item:Candidate; qty:number }) {
  return <span className="budProd5"><Picture uri={item.image}/>
    <span><b>{item.label}</b><small>{[sizeLabel(item),arDigits(String(qty)) + " × " + money(item.price ?? 0)].filter(Boolean).join(" · ")}</small></span>
  </span>;
}

function Impact({ c, plan }: { c:Comparison; plan:Proposal }) {
  const quote = plan.quote;
  return <div className="budBill5">
    <div className="between"><span>{c.seller ? "قبل التوصيل" : "مع التوصيل"}</span><b>{money(quote.total)}</b></div>
    {c.ceiling > 0 && <small>{c.ceiling >= quote.total ? "يتبقّى من الميزانية " + money(c.ceiling - quote.total)
      : "فوق الميزانية بـ " + money(quote.total - c.ceiling)}</small>}
    {!c.seller && c.origin.delivery !== quote.delivery && <small>التوصيل بعد التعديل · {money(quote.delivery)}</small>}
    {(c.origin.gifts.length > 0 || quote.gifts.length > 0) && <div className={"budGift5"+(plan.sameGifts ? "" : " changed")}>
      <I name="tag" size={17}/>{plan.sameGifts ? "تبقى هديّتك · " + giftText(quote)
        : "الهدايا قبل التعديل · " + giftText(c.origin) + "، بعده · " + giftText(quote)}
    </div>}
  </div>;
}

export function BudgetPanel({ c }: { c:Comparison }) {
  const { context, origin, ceiling, held, focus, ready, offers } = c;
  const { cart, store } = context;
  const budget = c.req.view === "budget";
  const category = focus?.entry.product.category_id;
  const warning = !ready ? "" : !budget
    ? (!focus ? "لم يعد هذا المنتج في المعرض." : !offers.length ? "لا يوجد بديل قريب متاح حالياً." : "")
    : !cart.lines.length ? "أضف منتجات إلى السلّة لتجربة البدائل."
    : !origin.valid || (origin.pending && !c.seller) ? "راجع توفّر القطع والكميات في سلّتك أولاً."
    : !ceiling ? "أدخل ميزانيتك لاقتراح بدائل تناسبها."
    : ceiling >= origin.total ? "سلّتك ضمن الميزانية بالفعل."
    : cart.lines.every(l => held.includes(lineKey(l))) ? "كلّ القطع مثبّتة. اضغط على قطعة للسماح بتبديلها."
    : !offers.length ? "لا يوجد تبديل واحد يحقّق الميزانية. جرّب تغيير السقف أو القطع المثبّتة." : "";
  return <div className="budBody5">
    {!budget && focus && <div><h3>{focus.label}</h3>
      <p>{[sizeLabel(focus),focus.option?.value,focus.price != null && money(focus.price)].filter(Boolean).join(" · ")}</p>
      <small>خيارات من القسم نفسه. راجع حجم العبوة والنوع قبل الاختيار.</small>
    </div>}
    <section className="budHero5">
      <div className="between"><span>{c.seller ? "سلّتي قبل التوصيل" : "سلّتي مع التوصيل"}</span>
        <b>{!cart.lines.length ? money(0) : ready && origin.valid ? money(origin.total) : "—"}</b></div>
      <label>ميزانيتي بالليرة السورية
        <input value={c.budget} inputMode="numeric" maxLength={15} onFocus={e => e.target.select()}
          onChange={e => c.setBudget(e.target.value)} placeholder="أدخل المبلغ" />
      </label>
      <div className="between">
        <button disabled={c.seller || !c.location} onClick={c.location}><I name="pin" size={16}/>{c.destination}{!c.seller && <I name="down" size={14}/>}</button>
        <span aria-live="polite">{ready && ceiling > 0 && origin.valid && (origin.total > ceiling
          ? "نحتاج توفير " + money(origin.total - ceiling) : "ضمن الميزانية")}</span>
      </div>
    </section>
    {budget && cart.lines.length > 0 && <section className="budKeep5">
      <h3>شو بدّك تحتفظ فيه؟</h3><small>اضغط لتثبيت أي قطعة وكميتها. كل اقتراح يغيّر صنفاً واحداً.</small>
      {cart.lines.map(line => {
        const key = lineKey(line), checked = held.includes(key);
        return <button key={key} aria-pressed={checked} onClick={() => c.toggleHold(key)}>
          <Picture uri={line.image}/><span>{resolve(store,line)?.label ?? line.name}
            <small>{arDigits(String(line.qty))} × {money(line.price)}</small></span><b>{checked ? "مثبّت ✓" : "تثبيت"}</b>
        </button>;
      })}
    </section>}
    {warning && <div className="budKeep5 budEmpty5" role="status">{warning}
      {budget ? <button className="link" onClick={c.cart}>راجع سلّتك</button> : focus && <>
        {category && c.props.openCategory && <button onClick={() => { c.close(); c.props.openCategory?.(category); }}>تصفّح القسم</button>}
        {c.props.notify && !focus.limit && <button onClick={() => { c.close(); c.props.notify?.(focus.product_id,focus.option_id ?? undefined); }}>
          نبّهني عند التوفّر</button>}
        <button onClick={() => c.detail(focus)}>تفاصيل المنتج والتوفّر</button>
      </>}
    </div>}
    {ready && !warning && <>
      <h3>{budget ? "بدائل ضمن ميزانيتك" : "بدائل من منتجات أخرى"}</h3>
      {budget && <small>راجع الحجم والنوع قبل التبديل. الأولوية للبدائل التي تحافظ على الهدايا.</small>}
      {offers.slice(0,c.shown).map(({ source, plan, reason }) => {
        const item = plan.target;
        const confirm = c.reviewing?.signature === plan.signature && c.reviewing.before === cart;
        return <section key={source.key+"|"+item.key} className={"budPick5"+(confirm ? " chosen" : "")}>
          <div className="between">
            {budget ? <span className="budGain5">وفّر {money(plan.gain)}</span> :
              <span className="budGain5">{c.seller ? "متاح" : "متاح إلى " + c.destination}</span>}
            <small>{reason}</small>
          </div>
          <div className="budPair5"><Row item={source} qty={plan.quantity}/>
            <span className="swapIcon5"><I name="left" size={17}/></span><Row item={item} qty={plan.quantity}/></div>
          {!budget && <small>{[item.entry.brand, sizeLabel(item) && (sizeLabel(item) === sizeLabel(source) ? "نفس الحجم" : "العبوة " + sizeLabel(item)),item.option?.value].filter(Boolean).join(" · ")}</small>}
          <Impact c={c} plan={plan}/>
          {confirm ? <div className="budFinal5">
            <p role="status">{plan.from ? "ستُستبدل " + source.label + " بـ" + item.label + " مع بقاء بقية السلّة."
              : "ستُضاف " + item.label + " إلى السلّة من دون حذف أيّ قطعة."}</p>
            <div className="budActions5">
              <button className="budApply5" onClick={e => c.reviewing && c.apply(c.reviewing,e.currentTarget)}>
                {plan.from ? "تأكيد التبديل" : "تأكيد الإضافة"}</button><button onClick={() => c.review(null)}>إلغاء</button>
            </div>
          </div> : <button className="budReview5" onClick={() => c.review(plan)}>
            {plan.from ? "مراجعة التبديل" : "مراجعة الإضافة"}<I name="left" size={16}/></button>}
          {!budget && <button onClick={() => c.detail(item)}>تفاصيل البديل</button>}
        </section>;
      })}
      {offers.length > c.shown && <button className="link" onClick={() => c.show(c.shown + 4)}>عرض المزيد</button>}
    </>}
  </div>;
}
