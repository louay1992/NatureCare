// Home sections can be reordered, hidden, horizontal or repeated. Their first
// two cards are not necessarily on screen. Group the layout reads after React
// commits, before paint. The browser handles all subsequent scrolling.
const pending = new Set<HTMLImageElement>();
function prioritizeVisible() {
  const visible = [];
  for (const image of pending) {
    if (!image.isConnected || image.loading !== "lazy") continue;
    const { top, bottom, left, right, width, height } = image.getBoundingClientRect();
    if (width && height && bottom > 0 && top < window.innerHeight && right > 0 && left < window.innerWidth)
      visible.push(image);
  }
  pending.clear();
  for (const image of visible) image.loading = "eager";
}

export function visibleImage(image: HTMLImageElement | null) {
  if (!image || image.loading !== "lazy") return;
  if (!pending.size) queueMicrotask(prioritizeVisible);
  pending.add(image);
}
