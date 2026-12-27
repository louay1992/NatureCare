import React, { useEffect, useRef, useState } from "react";
import type { StudioProps } from "./studioModel";
import { callbacks, readEditor } from "./studioController";
const mount = require("../../../studio/editor.js") as (
  root: ShadowRoot,
  input: Awaited<ReturnType<typeof readEditor>>,
  actions: ReturnType<typeof callbacks>,
  theme: unknown,
) => { dispose: () => void };
const theme = require("../../../node_modules/.naturecare/studio-theme.js");

// The editor stays in the sales document. Its shadow tree scopes the approved
// stylesheet, and does not have access to the customer frame's document.
export function Studio(props: StudioProps) {
  const node = useRef<HTMLDivElement>(null);
  const current = useRef(props);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    current.current = props;
  });
  const store = props.state.store.id;
  const name = props.state.draft.identity.display_name;
  useEffect(() => {
    let active = true,
      instance: ReturnType<typeof mount> | undefined;
    const box = node.current!;
    const root = box.shadowRoot ?? box.attachShadow({ mode: "open" });
    const surface = document.createElement("section");
    surface.style.cssText = "height:100%;display:flex;flex-direction:column;position:relative";
    root.replaceChildren(surface);
    void readEditor(current.current)
      .then((input) => {
        if (!active) return;
        // Bind listeners to this mount only (including React's development re-mount).
        const inner = document.createElement("div");
        inner.style.cssText = "display:flex;flex:1;min-height:0";
        surface.append(inner);
        instance = mount(
          inner.attachShadow({ mode: "open" }),
          input,
          callbacks(() => current.current),
          theme,
        );
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      instance?.dispose();
      root.replaceChildren();
    };
  }, [store, attempt, name]);
  return (
    <>
      {failed && (
        <button
          onClick={() => {
            setFailed(false);
            retry((i) => i + 1);
          }}
        >
          تعذّر فتح أدوات المتجر. أعيدي المحاولة
        </button>
      )}
      <div ref={node} data-testid="studio" dir="rtl" style={{ minHeight: 0, flex: 1, overflow: "hidden", background: "white" }} />
    </>
  );
}
