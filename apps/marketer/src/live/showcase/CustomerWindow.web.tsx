import React, { useEffect, useRef } from "react";
import { Button, Txt } from "../../design/kit";
import { isTool, type PreviewProps } from "./customerPreview";

export function CustomerWindow({ build, edit, action }: PreviewProps) {
  const child = useRef<Window | null>(null);
  const [failed, fail] = React.useState(false);
  const origin = location.origin === "https://web.nature-care.net" ? "https://shop.nature-care.net" : location.origin;
  const close = () => { child.current?.close(); child.current = null; };
  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (!child.current || e.source !== child.current || e.origin !== origin) return;
      if (e.data === "shop-ready") child.current.postMessage(build(), origin);
      else if (e.data === "close") close();
      else if (edit && isTool(e.data)) { close(); action(e.data); }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [origin, build, edit, action]);
  useEffect(() => () => close(), []);
  return <>
    <Button small variant="ghost" title={edit ? "تحرير بواجهة الزبون" : "فتح معاينة الزبون التفاعلية"} testID="showcase-v3"
      onPress={() => {
        close();
        child.current = window.open(origin + "/s/preview/draft", "_blank");
        fail(!child.current);
      }} />
    {failed && <Txt>اسمحي بفتح نافذة المعاينة ثم أعيدي المحاولة.</Txt>}
  </>;
}
