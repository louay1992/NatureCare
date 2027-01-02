import { useLayoutEffect, useRef, type ReactNode } from "react";
import { follow } from "./homeTimeline.web";
import type { RowFlow } from "./rowFlow";

export function RowLayer({
  flow,
  free,
  reduced,
  children,
}: {
  flow?: RowFlow;
  free: boolean;
  reduced: boolean;
  children: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null),
    content = useRef<HTMLDivElement>(null);
  const previous = useRef(false);
  useLayoutEffect(() => follow(frame.current, content.current, flow), [flow]);
  useLayoutEffect(() => {
    const wasFree = previous.current;
    previous.current = free;
    if (!wasFree || free || !flow?.sc || reduced || !content.current?.animate) return;
    const gap = flow.sc.scrollTop - flow.base;
    if (Math.abs(gap) < 1) return;
    const landing = content.current.animate([{ transform: "translateY(" + gap + "px)" }, { transform: "translateY(0px)" }], {
      duration: 285,
      easing: "cubic-bezier(.22,.62,.18,1)",
    });
    return () => landing.cancel();
  }, [free, flow, reduced]);
  return (
    <div className={"frame106" + (free ? " air106" : "")} ref={frame}>
      <div className="frame106" ref={content}>
        {children}
      </div>
    </div>
  );
}
