// The one thing the web build takes from react-dom (Over.web.tsx), typed here instead of a package for it.
declare module "react-dom" {
  export function createPortal(children: import("react").ReactNode, container: Element): import("react").ReactPortal;
}
