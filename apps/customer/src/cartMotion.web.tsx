import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { arDigits } from "./format";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const animate = (el: Element | null, frames: Keyframe[], duration = 300) =>
  !reduced() && el?.animate ? el.animate(frames, { duration, easing: "cubic-bezier(.18,.75,.22,1)" }) : null;

function play(stage: HTMLButtonElement) {
  if (reduced() || !stage.animate) return;
  for (const animation of stage.getAnimations?.({ subtree: true }) ?? []) {
    if ("animationName" in animation) {
      animation.currentTime = 0;
      animation.play();
    }
  }
  stage.querySelectorAll(".burst").forEach((el) => el.remove());
  for (let i = 0; i < 8; i++) {
    const n = document.createElement("span");
    n.className = "nc-petal burst";
    n.append(document.createElement("i"));
    stage.append(n);
    const x = Math.cos(i * Math.PI / 4) * stage.clientWidth * .44, y = Math.sin(i * Math.PI / 4) * stage.clientHeight * .39;
    const a = n.animate([
      { opacity: 0, transform: "translate(0,0) scale(.25)" }, { opacity: 1, offset: .35 },
      { opacity: .9, transform: "translate(" + x + "px," + (y - 32) + "px) rotate(" + (i * 60) + "deg)", offset: .7 },
      { opacity: 0, transform: "translate(" + (x * 1.12) + "px," + (y + 14) + "px) rotate(" + (i * 60 + 90) + "deg) scale(.65)" },
    ], { duration: 930 + i * 40, easing: "cubic-bezier(.18,.74,.35,1)" });
    a.onfinish = a.oncancel = () => n.remove();
  }
}

const leaf = (n: number) => <span aria-hidden="true" className={"nc-petal p" + n}><i /></span>;
const sparkle = (n: number) => <svg aria-hidden="true" className={"nc-glint g" + n} viewBox="0 0 30 30">
  <path d="M15 0 Q16.2 13.8 30 15 Q16.2 16.2 15 30 Q13.8 16.2 0 15 Q13.8 13.8 15 0Z" fill="currentColor" />
</svg>;

export function EmptyBasket() {
  return <button type="button" className="nc-stage" data-testid="cart-empty-scene" aria-label="أعد حركة السلّة" onClick={(event) => play(event.currentTarget)}>
    <span className="nc-shadow" />
    {leaf(1)}{leaf(2)}{leaf(3)}{sparkle(1)}{sparkle(2)}{sparkle(3)}
    <span className="nc-flight"><span className="nc-bob">
      <img width="220" height="220" src="/v3/basket.webp" fetchPriority="high" alt="" />
      <span className="nc-inside">{leaf(5)}</span>
      {sparkle(4)}{sparkle(5)}
    </span></span>{leaf(4)}
  </button>;
}

/** Each DOM node stays mounted across quantity edits, including the pressed button and its focus. */
export function useLineMotion(qty: number, price: number) {
  const ref = useRef<HTMLElement>(null), last = useRef({ qty, price });
  useLayoutEffect(() => {
    const root = ref.current;
    if (root && last.current.qty !== qty) {
      animate(root.querySelector(".qty b"), [
        { opacity: 0, transform: qty > last.current.qty ? "translateY(12px)" : "translateY(-12px)" },
        { opacity: 1, transform: "translateY(0)" },
      ], 220);
    }
    if (root && last.current.price !== price) {
      animate(root.querySelector("strong.price"), [{ transform: "scale(.93)" }, { transform: "scale(1.06)" }, { transform: "none" }], 340);
    }
    last.current = { qty, price };
  }, [qty, price]);
  return ref;
}

/** Record the surviving rows before a removal. Move only those rows that changed position after React's commit. */
export function useRemovalMotion() {
  const from = useRef<[Element, number][]>([]);
  useLayoutEffect(() => {
    for (const [el, top] of from.current) {
      if (!el.isConnected) continue;
      const diff = top - el.getBoundingClientRect().top;
      if (diff) animate(el, [{ transform: "translateY(" + diff + "px)" }, { transform: "none" }], 340);
    }
    from.current = [];
  });
  return (row: HTMLElement | null) => {
    if (reduced() || !row?.animate || !row.parentElement) return;
    from.current = [...row.parentElement.querySelectorAll(".nc-line")].map((el) => [el, el.getBoundingClientRect().top]);
    const rect = row.getBoundingClientRect(), ghost = row.cloneNode(true) as HTMLElement;
    const wrapper = document.createElement("div");
    wrapper.inert = true;
    wrapper.setAttribute("aria-hidden", "true");
    wrapper.className = "v3";
    wrapper.dir = "rtl";
    Object.assign(wrapper.style, { position: "fixed", zIndex: "4", top: rect.top + "px", left: rect.left + "px",
      width: rect.width + "px", height: rect.height + "px", minHeight: "0", background: "transparent", pointerEvents: "none" });
    ghost.classList.add("nc-ready");
    ghost.removeAttribute("data-key");
    for (const el of [ghost, ...ghost.querySelectorAll("[data-testid], [id]")]) {
      el.removeAttribute("data-testid");
      el.removeAttribute("id");
    }
    ghost.style.paddingTop = getComputedStyle(row).paddingTop;
    ghost.style.background = "white";
    wrapper.append(ghost);
    document.body.append(wrapper);
    const exit = animate(ghost, [{ opacity: 1 }, { opacity: 0, transform: "translateX(-56px) scale(.93)" }], 220);
    if (exit) exit.onfinish = exit.oncancel = () => wrapper.remove();
    else wrapper.remove();
  };
}

export function Money({ value, testID }: { value: number; testID?: string }) {
  return <span className="money" data-testid={testID}><bdi>{arDigits(Math.round(value).toLocaleString("en-US")).replace(/,/g, "٬")}</bdi> <small>ل.س</small></span>;
}

/** The amount remains readable with motion disabled. Text explains even a fee-only change. */
export function CartCost({ total, feeKnown }: { total: number; feeKnown: boolean }) {
  const [change, setChange] = useState({ value: total, delta: 0 });
  const price = useRef<HTMLDivElement>(null);
  if (change.value !== total) setChange({ value: total, delta: Math.round(total) - Math.round(change.value) });
  useEffect(() => {
    if (!change.delta) return;
    animate(price.current, [{ opacity: .4, transform: "translateY(5px)" }, { opacity: 1, transform: "translateY(0)" }]);
    const timeout = setTimeout(() => setChange({ value: change.value, delta: 0 }), 2500);
    return () => clearTimeout(timeout);
  }, [change]);
  return <div className="cartCost" aria-live="polite" aria-atomic="true">
    <small>{change.delta ? <span className="nc-difference" data-testid="cart-price-difference">
      {change.delta > 0 ? "زاد " : "انخفض "}<Money value={Math.abs(change.delta)} />
    </span> : feeKnown ? "الإجمالي" : "قبل التوصيل"}</small>
    <div ref={price} className="price"><Money value={total} testID={feeKnown ? "cart-total-delivery" : "cart-total"} /></div>
  </div>;
}
