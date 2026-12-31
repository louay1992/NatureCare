import { useLayoutEffect } from "react";
import { useJasmine, useThemeName } from "../Theme";
import { bindFeedback } from "./feedback.web";
import { surfaces } from "./surfaces.web";

export function useSalesMotion() {
  const jasmine = useJasmine(),
    theme = useThemeName();
  useLayoutEffect(() => {
    const sheet = document.createElement("style");
    sheet.textContent = surfaces;
    document.head.appendChild(sheet);
    const html = document.documentElement,
      body = document.body;
    const classes = ["nc104", "nc105", "nc106"];
    html.classList.add(...classes);
    const look = jasmine ? "j102" : "o102";
    // Leave custom dark palettes and their foreground contrast intact.
    const scope = theme === "night" ? [] : ["sales107", "refined102", look];
    body.classList.add(...scope);
    const stop = bindFeedback(!jasmine);
    return () => {
      stop();
      sheet.remove();
      html.classList.remove(...classes);
      body.classList.remove(...scope);
    };
  }, [jasmine, theme]);
}
