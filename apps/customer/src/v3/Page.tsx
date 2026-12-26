import React, { useImperativeHandle, useLayoutEffect, useRef } from "react";
import type { ScrollHandle } from "../scroll";

const places = new Map<string, number>();
export function Page({ children, name, page, restore, scrollKey = name, foot, className, testID = name }: {
  children: React.ReactNode; name: string; page?: React.Ref<ScrollHandle>; restore?: boolean; scrollKey?: string;
  foot?: React.ReactNode; className?: string; testID?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(page, () => ({ top: (animated = true) => box.current?.scrollTo({
    top: 0, behavior: animated && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto",
  }) }), []);
  const returnTo = useRef(restore);
  useLayoutEffect(() => { returnTo.current = restore; }, [restore]);
  useLayoutEffect(() => {
    const node = box.current!;
    const to = returnTo.current ? places.get(scrollKey) || 0 : 0;
    node.scrollTop = to;
    if (!to || node.scrollTop >= to - 1) return;
    const watch = new ResizeObserver(() => {
      node.scrollTop = to;
      if (node.scrollTop >= to - 1) watch.disconnect();
    });
    const cancel = () => watch.disconnect();
    watch.observe(node.firstElementChild!);
    node.addEventListener("pointerdown", cancel);
    node.addEventListener("wheel", cancel);
    return () => { cancel(); node.removeEventListener("pointerdown", cancel); node.removeEventListener("wheel", cancel); };
  }, [scrollKey]);
  return <div ref={box} className="v3" data-page={name} data-testid={testID} dir="rtl"
    onScroll={event => { if (event.currentTarget.clientHeight) places.set(scrollKey, event.currentTarget.scrollTop); }}>
    <main id="screen" className={className}>{children}</main>
    {foot && <div id="foot">{foot}</div>}
  </div>;
}
