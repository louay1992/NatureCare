// The picture that travels: from a card into its product's page, and back to the card. The leaving screen says where its
// picture is; once the arriving picture is laid out, a copy of it flies from the old place to the new one on top of the
// page (one transform, on the compositor) and the real one takes over where it lands. Nothing waits for it: a page with
// no picture to take over simply appears, and a touch on the way ends it at once.
import { Platform } from "react-native";
import { curve } from "@naturecare/ui/src/motion";
import { motion } from "./identity";

type Box = { x: number; y: number; width: number; height: number };
let left: { id: string; box: Box; at: number } | null = null;
const boxOf = (node: unknown): Box | null => {
  if (Platform.OS !== "web" || !(node instanceof Element)) return null;
  const r = node.getBoundingClientRect();
  return r.width > 0 && r.bottom > 40 && r.top < window.innerHeight - 40 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
};

/** Called as a picture's screen is left: for the product's page, or the page for the list. */
export function leavePicture(id: string, node: unknown) {
  const box = boxOf(node);
  left = box ? { id, box, at: Date.now() } : null;
}
/** A move whose picture travels is a cross-fade: a page that slid too would pull the picture off its line. */
export const hasPicture = (id: string) => left?.id === id && Date.now() - left.at < 700;

/** Called once the arriving picture is in place. `uri`: what both show. */
export function arrivePicture(id: string, node: unknown, uri: string | undefined, reduced: boolean) {
  if (!hasPicture(id)) return;
  const from = left!.box;
  left = null;
  if (reduced || !uri || !(node instanceof HTMLElement) || !document.body.animate) return;
  // A page she comes back to is put at her place just after it is drawn: the picture's own place is read then. Until it
  // is known the real one stays out of sight under the cross-fade.
  node.style.visibility = "hidden";
  requestAnimationFrame(() => requestAnimationFrame(() => travel(node, uri, from)));
}
function travel(node: HTMLElement, uri: string, from: Box) {
  const to = boxOf(node);
  if (!to) { node.style.visibility = ""; return; }
  const ghost = document.createElement("img");
  ghost.src = uri;
  ghost.alt = "";
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, { position: "fixed", left: `${to.x}px`, top: `${to.y}px`, width: `${to.width}px`, height: `${to.height}px`, objectFit: "contain", background: "#fff",
    borderRadius: getComputedStyle(node).borderRadius, transformOrigin: "0 0", pointerEvents: "none", zIndex: "30" });
  document.body.appendChild(ghost);
  const run = ghost.animate([{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width})` }, { transform: "none" }],
    { duration: motion.screen, easing: `cubic-bezier(${curve.out.join(",")})`, fill: "both" });
  let over = false;
  const land = () => {
    if (over) return;
    over = true;
    node.style.visibility = "";
    ghost.remove();
    window.removeEventListener("pointerdown", land, true);
    clearTimeout(timer);
  };
  const timer = setTimeout(land, motion.screen + 200);
  window.addEventListener("pointerdown", land, true);
  run.onfinish = land;
}
