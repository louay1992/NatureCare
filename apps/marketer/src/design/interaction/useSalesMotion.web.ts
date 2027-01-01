import { useLayoutEffect } from "react";
import { useJasmine, usePalette, useTextScale, useThemeName } from "../Theme";
import { bindFeedback } from "./feedback.web";
import { surfaces } from "./surfaces.web";

export function useSalesMotion() {
  const jasmine = useJasmine(),
    theme = useThemeName(),
    palette = usePalette(),
    scale = useTextScale();
  useLayoutEffect(() => {
    const sheet = document.createElement("style");
    // The two interfaces share the same controls at every shade and text size.
    // Only use fixed art colours for the default NatureCare palette.
    const colors = theme === "nature" ? "" : `body.sales107.refined102{
      --gc:${palette.brand};--dark:${palette.brand};--ink102:${palette.ink};--muted102:${palette.inkSoft};
      --linen:${palette.ivory};--quiet102:${palette.brandSoft};--line102:${palette.line};--shine:${palette.heroAccent};
      --surface102:${palette.surface};--alt102:${palette.surfaceAlt};--pressed102:${palette.onBrand};
      --hero102:linear-gradient(125deg,${palette.heroTo},${palette.heroFrom});
      --highlight:var(--hero102);--ink107:${palette.ink};--deep107:${palette.ink};
      --mist107:transparent;--tint107:${palette.brandSoft};--thin107:${palette.lineStrong};
      --accent107:${palette.brand};--rim107:${palette.heroAccent};
    }`;
    sheet.textContent = surfaces + colors + `body.sales107{--text102:${scale}}`;
    document.head.appendChild(sheet);
    const html = document.documentElement,
      body = document.body;
    const classes = ["nc104", "nc105", "nc106"];
    html.classList.add(...classes);
    const look = jasmine ? "j102" : "o102";
    const scope = ["sales107", "refined102", look];
    if (theme !== "nature") scope.push("palette107");
    if (theme === "night") scope.push("night107");
    if (scale > 1) scope.push("large107");
    body.classList.add(...scope);
    const stop = bindFeedback(!jasmine);
    return () => {
      stop();
      sheet.remove();
      html.classList.remove(...classes);
      body.classList.remove(...scope);
    };
  }, [jasmine, theme, palette, scale]);
}
