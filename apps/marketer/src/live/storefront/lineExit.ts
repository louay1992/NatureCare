// A cart line on its way out (Cart.tsx). Reanimated plays a removed line's exit on a copy of its last render (on the web
// a clone of its DOM node that takes the line's children), and «تراجع» inside that window brings the line back beside
// the copy. So a line turns inert for one render before it leaves the cart: no touches, hidden from screen readers. The
// copy that fades out is then inert too, and only the restored line can be pressed or read (journeys (icons), #515).
export type LeavingProps = {
  pointerEvents?: "none";
  "aria-hidden"?: true;
  importantForAccessibility?: "no-hide-descendants";
  accessibilityElementsHidden?: true;
};

export function leavingLine(leaving: boolean): LeavingProps {
  return leaving
    ? { pointerEvents: "none", "aria-hidden": true, importantForAccessibility: "no-hide-descendants", accessibilityElementsHidden: true }
    : {};
}
