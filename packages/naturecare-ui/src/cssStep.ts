/** A keyframe's transform written as CSS: react-native-web turns a transform array into CSS for a view's own style but
 *  not inside `animationKeyframes`, where it dropped it, so every entrance in the browser was a plain fade (no slide,
 *  rise or scale). Translations are in px; other values are written as given. A style with no transform array is
 *  returned unchanged. Pure, with no React Native import, so the node tests load it. */
export function cssStep<T extends object>(style: T): T {
  const steps = (style as { transform?: unknown }).transform;
  if (!Array.isArray(steps)) return style;
  const transform = (steps as Record<string, number | string>[]).map((step) => {
    const [name, value] = Object.entries(step)[0];
    return `${name}(${name.startsWith("translate") && typeof value === "number" ? `${value}px` : value})`;
  }).join(" ");
  return { ...style, transform } as T;
}
