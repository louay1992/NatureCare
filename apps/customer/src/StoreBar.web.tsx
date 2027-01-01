import React, { useEffect, useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import { useReduceMotion } from "@naturecare/ui/src/theme";
import { useWebKeyboard } from "@naturecare/ui/src/webKeyboard";
import { arDigits, piecesText } from "./format";
import type { ViewNode } from "./identity";
import { useLandedCount, usePetal } from "./Petal";
import type { Tab } from "./route";
import { I } from "./v3/I";

const tabs = [
  ["home", "الرئيسية", "home"], ["sections", "الأقسام", "grid"], ["cart", "السلة", "bag"],
  ["orders", "طلباتي", "orders"], ["account", "حسابي", "user"],
] as const;

// Follow one circle under the flower. Both shoulders share a tangent with it.
// Shorten the outer shoulder near either end before it reaches the corner.
function glassRim(w: number, x: number){
 const radius=23.5,angle=Math.PI*40/180,h=1.5;
 const dx=radius*Math.sin(angle),y=radius*Math.cos(angle)-9.5;
 const controlY=y-5*Math.tan(angle);
 const left=Math.max(13,x-39),right=Math.min(w-13,x+39);
 const start=Math.min(left,25),end=Math.max(right,w-25);
 return `M 0 26 C 0 12 ${start*.42} ${h} ${start} ${h}
 H ${left} C ${(left+x-dx-5)/2} ${h} ${x-dx-5} ${controlY} ${x-dx} ${y}
 A ${radius} ${radius} 0 0 0 ${x+dx} ${y}
 C ${x+dx+5} ${controlY} ${(right+x+dx+5)/2} ${h} ${right} ${h}
 H ${end} C ${w-(w-end)*.42} ${h} ${w} 12 ${w} 26`.replace(/\s+/g,' ');
}

// Keep the live position during interrupted moves. No React renders per frame.
function useGlass(active: number, reduced: boolean) {
  const ref = useRef<HTMLElement>(null);
  const last = useRef(-1);
  useLayoutEffect(() => {
    const dock = ref.current!;
    const prev = last.current;
    last.current = active;
    if (active < 0) return;
    const items = dock.querySelectorAll<HTMLButtonElement>(".item");
    const current = items[active];
    const rim = dock.querySelector("#rim")!, shine = dock.querySelector("#silk")!;
    const halo = dock.querySelector<HTMLElement>(".halo")!, flower = halo.querySelector("img")!;
    const surface = dock.querySelector<HTMLElement>(".surface")!;
    let timeline: gsap.core.Timeline | undefined;
    let width = 0;
    function draw(fresh: boolean) {
      const bounds = dock.getBoundingClientRect(), target = current.getBoundingClientRect();
      width = bounds.width;
      const dest = target.left + target.width / 2 - bounds.left;
      const pen = { x: fresh || reduced ? dest : Number(halo.dataset.position) || dest };
      const delta = dest - pen.x, sign = Math.sign(delta) || 1;
      const travel = fresh || reduced ? 0 : .42 + Math.min(.18, Math.abs(delta) / 1400);
      function trace() {
        const x = pen.x, shape = glassRim(width, x);
        halo.dataset.position = String(x);
        rim.setAttribute("d", shape);
        surface.style.clipPath = 'path("' + shape + ' V 90 H 0 Z")';
        shine.setAttribute("gradientTransform", "translate(" + x + " 0)");
        halo.style.transform = "translate3d(" + (x - 20.5) + "px,0,0)";
      }
      trace();
      timeline?.kill();
      gsap.set(dock, { y: 0, opacity: 1 });
      gsap.set(dock.querySelectorAll(".mark"), { scale: 1, rotation: 0, y: 0 });
      gsap.set(dock.querySelectorAll(".mark path"), { strokeDashoffset: 0 });
      if (reduced) {
        gsap.set(flower, { scale: 1, rotation: 0 });
        surface.style.backgroundPosition = "-45% 0";
        return;
      }
      timeline = gsap.timeline({ defaults: { overwrite: "auto" } });
      if (travel) {
        timeline.to(pen, { x: dest, duration: travel, ease: "power2.inOut", onUpdate: trace }, 0)
          .to(flower, { scale: .92, rotation: sign * 13, duration: travel * .42, ease: "power2.inOut" }, 0)
          .to(flower, { scale: 1, rotation: 0, duration: travel * .58 + .12, ease: "back.out(1.45)" }, travel * .42);
      } else {
        timeline.fromTo(flower, { scale: .83, rotation: -12 }, { scale: 1, rotation: 0, duration: .48, ease: "back.out(1.4)" }, 0);
      }
      timeline.fromTo(surface, { backgroundPosition: "145% 0" }, { backgroundPosition: "-45% 0", duration: .95, ease: "sine.inOut" }, 0);
      const mark = current.querySelector(".mark")!, path = mark.querySelector("path")!, length = path.getTotalLength();
      timeline.fromTo(mark, { y: 2, scale: .76, rotation: prev > active ? -12 : 12 },
        { scale: 1, y: 0, rotation: 0, duration: .52, ease: "elastic.out(1,.58)" }, fresh ? .06 : .28);
      timeline.fromTo(path, { strokeDasharray: length, strokeDashoffset: length }, { strokeDashoffset: 0, duration: .5, ease: "power2.out" }, .04);
      if (fresh) timeline.fromTo(dock, { y: 16, opacity: .5 }, { y: 0, opacity: 1, duration: .39, ease: "power3.out" }, 0);
    }
    draw(prev < 0);
    const resize = new ResizeObserver(() => { if (dock.getBoundingClientRect().width !== width) draw(true); });
    resize.observe(dock);
    return () => { resize.disconnect(); timeline?.kill(); };
  }, [active, reduced]);
  return ref;
}

// Track contact light independently of navigation. The frame stays on the same
// page while content is replaced or scrolled inside the customer/seller shell.
function useChromeLight(ref: React.RefObject<HTMLElement | null>, active: number, reduced: boolean) {
  useEffect(() => {
    const dock = ref.current;
    if (!dock || active < 0 || reduced) return;
    const solid = matchMedia("(prefers-reduced-transparency: reduce)");
    let frame = 0;
    const sample = () => {
      frame = 0;
      const r = dock.getBoundingClientRect();
      const photo = !solid.matches && document.elementsFromPoint(r.left + r.width / 2, r.bottom - 36)
        .some(el => el.closest(".photoWrap,.posters,.setTile,.studioRail .photo,.cat .art,.gallery"));
      dock.classList.toggle("overArt", photo);
    };
    const refresh = () => { if (!frame) frame = requestAnimationFrame(sample); };
    const light = (e: PointerEvent) => {
      if (solid.matches || !(e.target instanceof Element)) return;
      const lens = e.target.closest<HTMLElement>(".storeHead5 .actions,.searchrow .searchbox,.searchrow .place,.poster,#dock");
      if (!lens) return;
      const r = lens.getBoundingClientRect();
      lens.style.setProperty("--gx", e.clientX - r.left + "px");
      lens.style.setProperty("--gy", e.clientY - r.top + "px");
    };
    refresh();
    window.addEventListener("resize", refresh);
    solid.addEventListener("change", refresh);
    document.addEventListener("scroll", refresh, { capture: true, passive: true });
    document.addEventListener("pointermove", light, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", refresh);
      solid.removeEventListener("change", refresh);
      document.removeEventListener("scroll", refresh, true);
      document.removeEventListener("pointermove", light);
      dock.classList.remove("overArt");
      dock.style.removeProperty("--gx");
      dock.style.removeProperty("--gy");
    };
  }, [active, reduced, ref]);
}

function land(mark: HTMLElement) {
  const timeline = gsap.timeline();
  for (let j = 0; j < 7; ++j) {
    const angle = j * 2 * Math.PI / 7, x = Math.cos(angle), y = Math.sin(angle);
    const dot = document.createElement("i");
    dot.className = "dust";
    mark.parentElement!.appendChild(dot);
    timeline.fromTo(dot, { x: x * 10, y: y * 10, scale: 0 }, { keyframes: [
      { scale: 1, x: x * 22, y: y * 22, duration: .26 },
      { scale: 0, x: x * 28, y: y * 28, duration: .3 },
    ], onComplete: () => dot.remove() }, .1);
  }
  timeline.fromTo(mark, { scale: .72, rotation: -15 }, { scale: 1, rotation: 0, ease: "elastic.out(1.15,.42)", duration: .68 }, 0);
  return () => { timeline.kill(); gsap.set(mark,{ clearProps:"transform" }); mark.parentElement?.querySelectorAll(".dust").forEach(dot => dot.remove()); };
}

export function BottomBar({ tab, open, count, news = 0 }: { tab: Tab | null; open: (tab: Tab) => void; count: number; news?: number }) {
  const { open: typing } = useWebKeyboard();
  const reduced = useReduceMotion();
  const active = typing ? -1 : tabs.findIndex(([key]) => key === tab);
  const ref = useGlass(active, reduced);
  useChromeLight(ref, active, reduced);
  const { bag } = usePetal();
  const mark = useRef<HTMLSpanElement>(null);
  const shown = useLandedCount(count);
  const here = active >= 0;
  useEffect(() => here ? bag(mark as unknown as React.RefObject<ViewNode | null>) : undefined, [here, bag]);
  useEffect(() => {
    const node = mark.current;
    if (!here || reduced || !node) return;
    // Only a completed flight pulses the mark. Restores and remote count changes are silent.
    const pulse = (event: Event) => {
      const register = (event as CustomEvent<(cancel: () => void) => void>).detail;
      register(land(node));
    };
    node.addEventListener("nc:land", pulse);
    return () => node.removeEventListener("nc:land",pulse);
  }, [here,reduced]);
  const swipe = useRef<{ x: number; id: number; icon: Element } | null>(null);
  const suppress = useRef(0);
  const choose = (index: number) => {
    if (index === active && !reduced) gsap.fromTo(ref.current!.querySelectorAll(".mark")[index], { y: 0 }, { y: -5, repeat: 1, yoyo: true, duration: .14 });
    open(tabs[index][0]);
  };
  function end(e: React.PointerEvent) {
    const start = swipe.current;
    if (!start || e.pointerId !== start.id) return;
    swipe.current = null;
    if (!reduced) gsap.to(start.icon, { scale: 1, duration: .35, ease: "back.out(2)", overwrite: "auto" });
    if (e.type !== "pointerup" || Math.abs(e.clientX - start.x) <= 22) return;
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>("#dock button");
    suppress.current = e.timeStamp + 380;
    if (target) choose(Number(target.dataset.index));
  }
  return <nav id="dock" className="v3" aria-label="التنقل" ref={ref} data-testid="bottom-bar" role="tablist"
    aria-hidden={!here} inert={!here} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} dir="rtl">
    <div className="surface" />
    <div className="halo" data-testid="tab-flower" aria-hidden="true"><div className="gleam">
      <img src="/v3/bloom-3d.webp" width={38} height={38} draggable={false} alt="" />
    </div></div>
    <svg className="thread" width="100%" height="30" aria-hidden="true">
 <defs>
 <linearGradient id="jade"><stop stopColor="#23785d" stopOpacity="0"/><stop offset=".045" stopColor="#238259"/><stop offset=".32" stopColor="#119064"/><stop offset=".7" stopColor="#09744b"/><stop offset=".955" stopColor="#1b895b"/><stop offset="1" stopColor="#23785d" stopOpacity="0"/></linearGradient>
 <linearGradient id="silk" gradientUnits="userSpaceOnUse" x1="-44" x2="44"><stop stopColor="#46af6c" stopOpacity="0"/><stop offset=".31" stopColor="#75c67c" stopOpacity=".85"/><stop offset=".54" stopColor="#0b774a"/><stop offset=".8" stopColor="#3eac68" stopOpacity=".74"/><stop offset="1" stopColor="#2aa16e" stopOpacity="0"/></linearGradient>
 <path data-testid="tab-shape" id="rim" fill="none"/>
 </defs>
 <g fill="none" strokeLinecap="round" strokeLinejoin="round"><use href="#rim" stroke="#fafff9" strokeWidth="4"/><use href="#rim" stroke="url(#jade)" strokeWidth="2"/><use href="#rim" stroke="url(#silk)" strokeWidth="1.85"/></g></svg>
    {tabs.map(([key, label, icon], index) => {
      const badge = key === "cart" ? shown : key === "account" ? news : 0;
      return <button key={key} type="button" className="item" role="tab" data-index={index} data-testid={"tab-" + key}
        aria-selected={active === index} aria-current={active === index ? "page" : undefined}
        aria-label={key === "cart" ? (count ? "السلة، " + piecesText(count) : "السلة فارغة") : key === "account" && news ? "حسابي، رسائل جديدة" : label}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          suppress.current = 0;
          const icon = e.currentTarget.querySelector(".mark")!;
          swipe.current = { x: e.clientX, id: e.pointerId, icon };
          e.currentTarget.setPointerCapture(e.pointerId);
          if (!reduced) gsap.to(icon, { scale: .82, duration: .11, overwrite: "auto" });
        }}
        onClick={e => { if (!e.detail || e.timeStamp >= suppress.current) choose(index); }}>
        <span className="mark" ref={key === "cart" ? mark : undefined}><I name={icon} size={23} />
          {!!badge && <i className="badge" data-testid={key === "cart" ? "tab-cart-count" : "tab-account-news"}>{arDigits(badge > 99 ? "99+" : String(badge))}</i>}
        </span><b>{label}</b>
      </button>;
    })}
  </nav>;
}
