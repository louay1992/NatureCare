import React, { useRef, useLayoutEffect } from "react";
import type { ChoiceProps } from "./Choice";
export function Choice<K extends string>({ value, options, onChange, disabled, prefix, title }: ChoiceProps<K>) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const marker = root.firstElementChild as HTMLElement;
    let frame = 0;
    function align() {
      const node = root?.querySelector<HTMLElement>("[aria-pressed=true]");
      if (!node?.offsetWidth) return;
      marker.style.transform = "translate3d(" + node.offsetLeft + "px," + node.offsetTop + "px,0)";
      marker.style.width = node.offsetWidth + "px";
      marker.style.height = node.offsetHeight + "px";
      if (!marker.dataset.ready)
        frame = requestAnimationFrame(() => {
          marker.dataset.ready = "1";
        });
    }
    align();
    const observer = new ResizeObserver(align);
    observer.observe(root);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, options.length]);
  return (
    <div
      className={"rail102 " + prefix}
      ref={ref}
      dir="rtl"
      role="group"
      aria-label={title}
      data-testid={prefix + "-controls"}
    >
      <div className="selected102" aria-hidden="true" />
      {options.map(({ key, label }) => (
        <button
          type="button"
          key={key}
          aria-pressed={key === value}
          disabled={disabled}
          data-testid={prefix + "-" + key}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
