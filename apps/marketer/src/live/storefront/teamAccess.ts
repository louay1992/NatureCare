// Device preferences only. These values never grant access, select an owner or carry a team id.
export type TeamAccess = { mode: "orbit" | "leaf" | "flip"; side: "left" | "right" };
export type TeamShortcut = "requests" | "members" | "finance";
export const teamModes = { orbit: "مدار الفريق", leaf: "ورقة الفريق", flip: "الوجهان" };
export function readTeamAccess(value?: unknown): TeamAccess {
  const item = value as Partial<TeamAccess> | null;
  return {
    mode: item?.mode === "leaf" || item?.mode === "flip" ? item.mode : "orbit",
    side: item?.side === "left" ? "left" : "right",
  };
}

export const teamSize = 64;
export const satelliteWidth = 92;
export const satelliteScale = 1.08;
// Adjacent targets are separated by radius / √2 on their wider axis.
const minOrbitRadius = Math.ceil(satelliteWidth * satelliteScale * Math.SQRT2);
type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
export function teamLayout(area: { width: number; height: number }, side: TeamAccess["side"],
  flower: Point, reserved: readonly Rect[]) {
  const { width, height } = area;
  const sign = side === "right" ? -1 : 1;
  const x = sign === -1 ? width - 56 : 56;
  if (width < 204 || height < 92) return null;
  // Keep both controls stationary when the Plus introduction expires or a notice arrives.
  // A shared row needs space for the flower (30), a two-line message (178) and the dock (46).
  const shareRow = Math.abs(x - flower.x) >= 254;
  const free = (y: number) => {
    if (!shareRow && y > flower.y - 92 && y < flower.y + 86) return false;
    return !reserved.some(r => x + 40 > r.x && x - 40 < r.x + r.width && y + 40 > r.y && y - 40 < r.y + r.height);
  };
  const candidates = [height - 48, flower.y - 94, flower.y + 88, ...reserved.flatMap(r => [r.y - 42, r.y + r.height + 42]), 42];
  const y = candidates.filter(c => c >= 42 && c <= height - 42 && free(c)).sort((a, b) => b - a)[0];
  if (y == null) return null;
  const vertical = y >= height / 2 ? -1 : 1;
  const room = Math.min(144, Math.max(x, width - x) - Math.ceil(satelliteWidth * satelliteScale / 2) - 6);
  const radius = Math.min(room, Math.max(y, height - y) - 41);
  // Keep the handle and use the sheet if the expanded targets cannot fit.
  const offsets = radius < minOrbitRadius ? [] : [
    { x: 0, y: vertical * radius },
    { x: sign * radius * Math.SQRT1_2, y: vertical * radius * Math.SQRT1_2 },
    { x: sign * radius, y: 0 },
  ];
  const besideInset = Math.abs(y - flower.y) < 86 ? Math.min(x, width - x) + 46 : 0;
  return { x, y, sign, offsets, besideInset, zone: { x: x - 46, y: y - 46, width: 92, height: 92 } };
}
export type TeamLayout = NonNullable<ReturnType<typeof teamLayout>>;
export function orbitHit(offsets: Point[], dx: number, dy: number) {
  let index = -1, distance = Infinity;
  for (let i = 0; i < offsets.length; i++) {
    const x = Math.abs(offsets[i].x - dx);
    const y = offsets[i].y - dy;
    const d = Math.hypot(x, y);
    // Keep the original vertical tolerance and include both rounded ends even when highlighted.
    const end = (satelliteWidth - teamSize) * satelliteScale / 2;
    const overPill = Math.hypot(Math.max(0, x - end), y) <= teamSize * satelliteScale / 2;
    if (d < distance && (d < 44 || overPill)) { index = i; distance = d; }
  }
  return index;
}
export function leafAction(inward: number, vertical: number, width: number) {
  if (Math.hypot(inward, vertical) < 10) return "preview";
  if (inward < 24 || Math.abs(vertical) > inward * 0.85) return "cancel";
  return inward >= Math.min(124, width * 0.34) ? "open" : "preview";
}
export function secondTap(previous: number | null, now: number) {
  return previous !== null && now >= previous && now - previous <= 350;
}
