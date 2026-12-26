import React, { useEffect, useRef, useState } from "react";
import { productsText } from "../format";

// The light read already has every price. Reveal rows even offline. Only the images
// still need the network. A new search unmounts the sentinel and cancels its frame.
export function NextBatch({ remaining, reveal }: { remaining: number; reveal: () => void }) {
  const marker = useRef<HTMLDivElement>(null);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const node = marker.current!;
    const root = node.closest<HTMLElement>("dialog,[data-page]")!;
    let frame = 0;
    const update = () => setOffline(!navigator.onLine);
    const check = () => {
      if (!frame && root.clientHeight && node.getBoundingClientRect().top <= root.getBoundingClientRect().bottom + 262)
        frame = requestAnimationFrame(reveal);
    };
    const observer = typeof IntersectionObserver === "function"
      ? new IntersectionObserver(items => { if (items.some(i => i.isIntersecting)) check(); }, { root, rootMargin: "0px 0px 260px" })
      : null;
    observer?.observe(node);
    if (!observer) root.addEventListener("scroll", check, { passive: true });
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    check();
    return () => {
      observer?.disconnect();
      root.removeEventListener("scroll", check);
      cancelAnimationFrame(frame);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [reveal]);
  return <div ref={marker} className="nextBatch" role="status" data-testid="next-batch">
    <i aria-hidden="true" />{offline ? "انقطع الاتصال، نعرض المنتجات المحفوظة" : "جارٍ تحميل المنتجات"} · بقي {productsText(remaining)}
  </div>;
}
