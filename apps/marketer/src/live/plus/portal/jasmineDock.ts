import type { TeamLayout } from "../../storefront/teamAccess.ts";

export type Anchor = { x: number; y: number };
export type JasmineDock = { flow?: import("./rowFlow").RowFlow; page: "account" | "orders" | "home" | "team"; plus: Anchor; team: Anchor; away?: boolean };

const HOME_TOP = 98, HOME_FLOOR = 16;
/** The home flower sits in a row that scrolls. While its place is under the header or below the screen it leaves with
 *  it: held at the edge, it covered the button that stood there (a phone on its side, 740x410). */
export const homeSeat = (y: number, height: number) => ({
  y: Math.max(HOME_TOP, Math.min(height - HOME_FLOOR, y)), away: y < HOME_TOP || y > height - HOME_FLOOR,
});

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
