import { useEffect } from "react";
import { Platform } from "react-native";
import { releasePinnedLayer, type LayerFlags } from "./layerPinRule";

/**
 * Web: keeps the shell's screens (testID «shell-layer») following the window: whenever Reanimated pins one at the end of
 * its entrance (layerPinRule.ts), the pin is cleared, so Android Chrome's keyboard shortens the screen and closing it
 * gives the height back. Watches only the screens' own style attribute, again whenever the top screen changes
 * (`count`, `top`). The phones are untouched (their entrances never pin anything).
 */
export function useLayersFollowWindow(count: number, top: unknown) {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined" || typeof MutationObserver === "undefined") return;
    const observers = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="shell-layer"]')).map((node) => {
      const release = () => releasePinnedLayer(node.style, node as unknown as LayerFlags);
      release();
      const observer = new MutationObserver(release);
      observer.observe(node, { attributes: true, attributeFilter: ["style"] });
      return observer;
    });
    return () => observers.forEach((observer) => observer.disconnect());
  }, [count, top]);
}
