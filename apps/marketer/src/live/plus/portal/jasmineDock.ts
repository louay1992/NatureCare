import type { TeamLayout } from "../../storefront/teamAccess.ts";

export type Anchor = { x: number; y: number };
export type JasmineDock = { page: "account" | "orders" | "home" | "team"; plus: Anchor; team: Anchor };

export function dockLayout({ team: { x, y } }: JasmineDock, width: number, height: number): TeamLayout {
  const d = Math.max(0, Math.min(108, (width - 112) / 2));
  const mid = Math.min(width - 53 - d, Math.max(53 + d, x));
  const sign = y > height/2 ? -1 : 1;
  const offset = (u: number, v: number) => ({ x: u - x, y: sign * v });
  return { x, y, sign: x > width/2 ? -1 : 1, offsets: d < 68 || height < 204 ? [] :
    [offset(mid+d,84),offset(mid,118),offset(mid-d,84)], besideInset:0,
    zone:{x:x-23,y:y-23,width:46,height:46} };
}

export function returnToDock(point: Anchor, dock: JasmineDock) {
  return dock.page === "home" ? Math.hypot(point.x-dock.plus.x,point.y-dock.plus.y)<60 : point.y<=dock.plus.y+51;
}
