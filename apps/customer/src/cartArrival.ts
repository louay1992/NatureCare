// Web companion to Petal. The live cart owns all quantities. Animations never perform a cart mutation.
export type Arrival = { key: string; qty: number; image?: string };
type Rect = Pick<DOMRect, "left" | "top" | "width" | "height">;
const centre = (a: Rect) => ({ x: a.left + a.width / 2, y: a.top + a.height / 2 });
const visible = (r: Rect) => r.width > 0 && r.height > 0 && r.left + r.width > 0 && r.left < innerWidth &&
  r.top + r.height > 0 && r.top < innerHeight;

// Sample the approved cubic-bezier(.22,.82,.22,1) once at each of the 36 trajectory points.
const bezier = (t: number, a: number, b: number) => 3*t*(1-t)*((1-t)*a + t*b) + t*t*t;
const samples = Array.from({length:36},(_, i) => {
  const t = i / 35;
  let lo = 0, hi = 1;
  for (let n = 0; n < 18; n++) {
    const mid = (lo+hi)/2;
    if (bezier(mid,.22,.22) < t) lo = mid;
    else hi = mid;
  }
  const z = t === 0 || t === 1 ? t : .2*bezier((lo+hi)/2,.82,1) + .8*t*t;
  return { t, z, wave: Math.sin(z*Math.PI) };
});

export function trajectory(a: Rect, b: Rect, quantity: number) {
  const start = centre(a), end = centre(b);
  const m = Math.min(6, Math.max(1, quantity)), u = end.x-start.x, v = end.y-start.y;
  const x = start.x-24, y = start.y-24;
  const arc = Math.max(0, Math.min(120, Math.abs(v)*.24+26+m*4, y+8, y+v+12));
  const side = Math.min(48, Math.abs(v)*.12)*(u >= 0 ? 1 : -1);
  const frames = samples.map(({t,z,wave}) => ({
    transform: "translate3d(" + (u*z + side*wave) + "px," + (v*z - arc*wave) + "px,0) rotate(" +
      (-18*wave) + "deg) scale(" + (1+.18*Math.sin(t*Math.PI)-z*.86) + ")",
    opacity: Math.min(1,9*(1-z)),
  }));
  return { x, y, frames, duration:410+12*m };
}

export type Journey = {
  key: string;
  destination: Element;
  update: (value: Arrival) => boolean;
  cancel: () => void;
};

export function travel(control: Element, destination: Element, value: Arrival | undefined, settle: () => void,
  dispose: () => void): Journey | undefined {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  const live = () => !media.matches && !document.hidden && destination.isConnected &&
    !destination.closest('[inert],[aria-hidden="true"]') && visible(destination.getBoundingClientRect());
  if (!control.animate || !live()) return;
  const page = control.closest("[data-page]");
  const scope = control.closest("article,.wideItem,.nc4pairs>div") ?? page;
  const candidates = scope?.querySelectorAll<HTMLImageElement>(".photo img,.mainline img,.nc4photo img,.galleryBox .frame img");
  const photo = Array.from(candidates ?? []).find(node => visible(node.getBoundingClientRect()));
  const src = value?.image || photo?.currentSrc || photo?.src;
  if (!src) return;
  const area = photo?.getBoundingClientRect();
  const origin = area && centre(area).y >= 48 ? area : control.getBoundingClientRect();
  if (!visible(origin)) return;
  const target = destination.getBoundingClientRect(), {x,y,frames,duration} = trajectory(origin,target,value?.qty || 1);
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.setAttribute("aria-hidden","true");
  img.dataset.testid = "petal";
  img.dataset.qty = String(value?.qty || 1);
  img.style.cssText = "position:fixed;z-index:2147483000;pointer-events:none;object-fit:contain;" +
    "box-sizing:border-box;width:48px;height:48px;padding:5px;will-change:transform;border-radius:100%;" +
    "background:white;box-shadow:0 4px 16px #112e1b29;left:" + x + "px;top:" + y + "px";
  document.body.append(img);
  const start = performance.now();
  const motion = img.animate(frames,{duration,fill:"forwards"});
  let stopped = false, landed = false, stopPulse: (() => void) | undefined;
  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    motion.onfinish = motion.oncancel = null;
    motion.cancel();
    img.remove();
    stopPulse?.();
    observer.disconnect();
    media.removeEventListener("change",cleanup);
    document.removeEventListener("visibilitychange",cleanup);
    for (const name of changes) window.removeEventListener(name,cleanup);
    if (!landed) settle();
    dispose();
  };
  const changes = ["popstate","hashchange","resize","pagehide"];
  const url = location.href;
  const valid = () => live() && location.href === url && (!page || page.isConnected && !page.closest("[inert]"));
  const observer = new MutationObserver(() => { if (!valid()) cleanup(); });
  observer.observe(document.body,{ subtree:true,childList:true,attributes:true,attributeFilter:["inert","aria-hidden","data-page"] });
  media.addEventListener("change",cleanup);
  document.addEventListener("visibilitychange",cleanup);
  for (const name of changes) window.addEventListener(name,cleanup);
  let timer = setTimeout(cleanup,duration+300);
  motion.oncancel = cleanup;
  motion.onfinish = () => {
    if (stopped || !valid()) return cleanup();
    const rect = destination.getBoundingClientRect();
    if (Math.hypot(centre(rect).x-centre(target).x,centre(rect).y-centre(target).y) > 16) return cleanup();
    landed = true;
    clearTimeout(timer);
    motion.oncancel = null;
    motion.cancel();
    img.remove();
    settle();
    if (destination.matches("#dock .mark")) {
      destination.dispatchEvent(new CustomEvent("nc:land",{detail:(cancel: () => void) => { stopPulse = cancel; }}));
    } else {
      const pulse = destination.animate([{scale:"1"},{scale:"1.08 .89",offset:.21},
        {translate:"0 -3px",scale:".95 1.07",offset:.51},{translate:"0 0",scale:"1"}],{duration:288,easing:"ease-out"});
      stopPulse = () => pulse.cancel();
    }
    timer = setTimeout(cleanup,710);
  };
  return { key:value?.key || "", destination, cancel:cleanup, update(next) {
    if (stopped || landed || next.key !== value?.key || performance.now()-start >= 422) return false;
    img.dataset.qty = String(next.qty);
    return true;
  }};
}
