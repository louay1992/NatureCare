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
type Point = { x: number; y: number };
type Rect = Point & { width: number; height: number };
export function teamLayout(area: { width: number; height: number }, side: TeamAccess["side"],
  flower: Point, reserved: readonly Rect[]) {
  const { width, height } = area;
  const sign = side === "right" ? -1 : 1;
  const x = sign === -1 ? width - 56 : 56;
  const room = Math.min(144, width - 100);
  if (room < 104 || height < 92) return null;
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
  const radius = Math.min(room, Math.max(y, height - y) - 41);
  // The sheet is also the accessible fallback for a short landscape viewport.
  const offsets = radius < 106 ? [] : [
    { x: 0, y: vertical * radius },
    { x: sign * radius * Math.SQRT1_2, y: vertical * radius * Math.SQRT1_2 },
    { x: sign * radius, y: 0 },
  ];
  const besideInset = Math.abs(y - flower.y) < 86 ? Math.min(x, width - x) + 46 : 0;
  return { x, y, sign, offsets, besideInset, zone: { x: x - 46, y: y - 46, width: 92, height: 92 } };
}
export type TeamLayout = NonNullable<ReturnType<typeof teamLayout>>;
export function orbitHit(offsets: Point[], dx: number, dy: number) {
  let index = -1, distance = 44;
  for (let i = 0; i < offsets.length; i++) {
    const d = Math.hypot(offsets[i].x - dx, offsets[i].y - dy);
    if (d < distance) { index = i; distance = d; }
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
