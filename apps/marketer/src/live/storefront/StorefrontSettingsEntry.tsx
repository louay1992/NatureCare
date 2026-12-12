import React, { useEffect, useState } from "react";
import { Button, Txt } from "../../design/kit";
import { Sheet } from "./controls";

type Display = typeof import("./StorefrontSettings");
let ready: Display | undefined;

// Keep the optional Plus layouts and preference editor out of the initial web payload.
// Never mount a late editor over another screen after closing the loading sheet.
export function StorefrontSettings(props: React.ComponentProps<Display["StorefrontSettings"]>) {
  const [editor, setEditor] = useState<Display | undefined>(() => ready);
  const [attempt, retry] = useState(0);
  const [failed, fail] = useState(false);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (editor || closing) return;
    let current = true;
    import("./StorefrontSettings").then(module => {
      ready = module;
      if (current) setEditor(module);
    }, () => { if (current) fail(true); });
    return () => { current = false; };
  }, [attempt, closing, editor]);
  if (editor && !closing) return <editor.StorefrontSettings {...props} />;
  return <Sheet title="تفضيلات العرض" onClose={props.close} holdClose={() => { setClosing(true); return false; }}>
    <Txt accessibilityLiveRegion="polite">{failed ? "تعذّر فتح تفضيلات العرض." : "جارٍ فتح تفضيلات العرض…"}</Txt>
    {failed && <Button title="إعادة المحاولة" onPress={() => { fail(false); retry(n => n + 1); }} />}
  </Sheet>;
}
