// «PLUS» of NatureCare Plus as drawings, one per letter (owner, 4 December 2026: the word on an arc over the floating
// flower, «تحسين كلمة plus واختيار خط مناسب لموضعها وجعلها ثلاثية الابعاد ومتناغمة مع اللوغو»). The capitals are the
// outlines of Cinzel Black (SIL Open Font License 1.1, apps/marketer/assets/fonts/LICENSE-Cinzel.txt): Roman inscription
// capitals, cut to be carved, so they take relief, curve round a mark like the lettering of a seal and keep the serifs of
// the NatureCare wordmark (Playfair Display). Set with 0.12 em between letters. As drawings they look the same on every
// phone and never reflow with the phone's text size.
//
// Units: font units (1000 per em), y down. Each letter is drawn centred: the middle of its ink at x 0, the middle of the
// capitals at y 0 (baseline at +PLUS_CAP_UNITS / 2), so it can be placed and turned about its own centre.

/** The capitals' height in font units. */
export const PLUS_CAP_UNITS = 700;
/** The word's ink, first letter's left edge to the last one's right, and its height with the S's overshoot. */
export const PLUS_INK = { width: 3134.7, height: 728 } as const;

/** The four letters in reading order: each one's drawing, the centre of its ink along the word (from the word's left
 * edge) and its ink width. */
export const PLUS_LETTERS: ReadonlyArray<{ char: string; x: number; width: number; d: string }> = [
  { char: "P", x: 328.7, width: 657.4,
    d: "M-251.7 277L-251.7-277Q-251.7-303-270.7-321.5Q-289.7-340-315.7-340L-327.7-340L-328.7-350L52.3-350Q152.3-350 211.3-323.5Q270.3-297 297.8-254Q325.3-211 328.3-159Q331.3-104 311.8-59Q292.3-14 256.8 16Q221.3 46 176.3 58.5Q131.3 71 82.3 62.5Q33.3 54-12.7 21L-12.7 11L-2.7 9Q6.3 8 21.3 2Q36.3-4 52.8-16Q69.3-28 84.3-50.5Q99.3-73 107.3-107Q111.3-122 112.8-138Q114.3-154 113.3-167Q111.3-228 78.8-264Q46.3-300-11.7-300L-46.7-300L-46.7 277Q-45.7 303-27.2 321.5Q-8.7 340 17.3 340L30.3 340L30.3 350L-328.7 350L-328.7 340L-315.7 340Q-289.7 340-271.2 321.5Q-252.7 303-251.7 277" },
  { char: "L", x: 1133.5, width: 623,
    d: "M301.5 118L311.5 118L273.5 350L-311.5 350L-311.5 340L-298.5 340Q-272.5 340-254 321.5Q-235.5 303-234.5 277L-234.5-277Q-235.5-303-254-321.5Q-272.5-340-298.5-340L-311.5-340L-311.5-350L47.5-350L47.5-340L34.5-340Q8.5-340-10-321.5Q-28.5-303-29.5-277L-29.5 299L93.5 299Q141.5 299 183 277.5Q224.5 256 255.5 215.5Q286.5 175 301.5 118" },
  { char: "U", x: 1991.5, width: 795,
    d: "M-397.5-350L-54.5-350L-54.5-340L-70.5-340Q-92.5-340-108-326Q-123.5-312-123.5-290L-123.5 90Q-123.5 160-101.5 210Q-79.5 260-39 286.5Q1.5 313 58.5 313Q116.5 313 157 288Q197.5 263 219.5 216Q241.5 169 241.5 103L241.5-290Q241.5-312 226-326Q210.5-340 188.5-340L172.5-340L172.5-350L397.5-350L397.5-340L381.5-340Q359.5-340 344-326Q328.5-312 328.5-290L328.5 93Q328.5 177 293.5 238Q258.5 299 191.5 331.5Q124.5 364 28.5 364Q-93.5 364-173 331.5Q-252.5 299-290.5 238.5Q-328.5 178-328.5 94L-328.5-290Q-328.5-312-344-326Q-359.5-340-381.5-340L-397.5-340" },
  { char: "S", x: 2854.2, width: 561,
    d: "M-31.2-364Q-9.2-364 27.8-362Q64.8-360 104.8-357Q118.8-355 131.8-354L215.8-354L212.8-333L193.8-191L183.8-191Q183.8-246 141.3-280Q98.8-314 24.8-314Q-36.2-314-72.2-290.5Q-108.2-267-111.2-230Q-114.2-194-86.7-174Q-59.2-154-22.2-137L164.8-50Q220.8-25 252.8 23Q284.8 71 279.8 144Q272.8 251 190.3 307.5Q107.8 364-34.2 364Q-92.2 364-139.2 355Q-186.2 346-219.7 331.5Q-253.2 317-271.2 299Q-282.2 274-280.2 238Q-278.2 202-266.7 166.5Q-255.2 131-239.2 110L-230.2 110Q-233.2 162-208.2 209Q-183.2 256-133.2 285Q-83.2 314-13.2 314Q58.8 314 93.3 284Q127.8 254 127.8 216Q127.8 184 103.3 158Q78.8 132 21.8 106L-141.2 30Q-210.2-2-241.7-58Q-273.2-114-264.2-185Q-257.2-243-227.2-283Q-197.2-323-147.7-343.5Q-98.2-364-31.2-364" },
];

/** The letters' centres along the word, as plain numbers for worklets (they need not carry the drawings). */
const CENTRES = [328.7, 1133.5, 1991.5, 2854.2];
const MIDDLE = PLUS_INK.width / 2;

export type LetterPose = { x: number; y: number; rotate: number };

/**
 * Where each letter sits, in dp from the word's middle (x right, y down; `rotate` in degrees, clockwise), for capitals
 * `cap` dp high. `bend` 0 lays the word on a straight line (the Plus header); 1 lays it on an arc of `radius` dp whose
 * centre is `radius` below the word's middle (the floating flower's centre), each letter upright to the circle and as far
 * from its neighbours along it as on the line. In between the poses blend, so a flight can straighten the word.
 */
export function plusLayout(cap: number, bend: number, radius: number): LetterPose[] {
  "worklet";
  const s = cap / PLUS_CAP_UNITS;
  const out: LetterPose[] = [];
  for (let i = 0; i < CENTRES.length; i++) {
    const along = (CENTRES[i] - MIDDLE) * s;
    const a = radius > 0 ? along / radius : 0;
    const ax = radius > 0 ? radius * Math.sin(a) : along;
    const ay = radius > 0 ? radius * (1 - Math.cos(a)) : 0;
    out.push({ x: along + (ax - along) * bend, y: ay * bend, rotate: ((a * 180) / Math.PI) * bend });
  }
  return out;
}
