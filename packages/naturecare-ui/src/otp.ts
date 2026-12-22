// The one-time code field's rules (OtpField.tsx; owner's request of 9 December 2026, after the reel of a 3×2 code field
// that solves itself like a sliding puzzle and lands on a check). Pure, so the apps' node tests read it directly.
//
// The six tiles are read left to right, top row first, like the digits of a number, in both directions of the app.
// Once the server accepts the code the tiles turn over to show pieces of the success picture, one tile hides, and the
// puzzle solves itself: it plays a walk of the empty slot backwards, one slide at a time, then the gaps close and the
// pieces become one card.

export const OTP_COLS = 3;
export const OTP_ROWS = 2;
export const OTP_LENGTH = OTP_COLS * OTP_ROWS;

/** The pace of the solve (ms). One place, so the field, its sounds and the tests agree. */
export const otpTimeline = {
  /** A digit landing in its tile. */
  digit: 160,
  /** The active ring moving to the next tile. */
  ring: 180,
  /** One tile of the «checking» sweep. */
  sweep: 120,
  /** The wrong-code shake, then the digits leaving one by one. */
  shake: 420,
  clearStep: 45,
  /** Tiles turning over, one after another. */
  flipStagger: 70,
  flip: 280,
  /** A beat after the last flip, then the hidden tile fades. */
  settle: 120,
  holeOut: 200,
  /** One slide of the puzzle and the pause after it. */
  slide: 150,
  slideGap: 40,
  holeIn: 200,
  /** The gaps closing into one card, then its glow. */
  merge: 360,
  glow: 520,
} as const;

/** The whole solve, from the first flip to the glowing card. */
export function solveTime(moves: number): number {
  const t = otpTimeline;
  return t.flipStagger * (OTP_LENGTH - 1) + t.flip + t.settle + t.holeOut + moves * (t.slide + t.slideGap) + t.holeIn + t.merge + t.glow;
}

/**
 * When «متابعة» appears: as the gaps start closing. The solve plays at every sign-in, so the card forms and glows while
 * the action is already there, and a tap on the tiles skips to the card (motion audit, 9 December 2026).
 */
export function readyTime(moves: number): number {
  return solveTime(moves) - otpTimeline.merge - otpTimeline.glow;
}

/** The «checking» ring's loop: around the grid one neighbour at a time (top row, then the bottom row back), never across it. */
export const SWEEP_LOOP = [0, 1, 2, 5, 4, 3] as const;

const DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

/** What she typed, pasted or the keyboard filled in, as at most six ASCII digits (Arabic-Indic digits included). */
export function cleanCode(text: string, length = OTP_LENGTH): string {
  let out = "";
  for (const ch of text) {
    const d = DIGITS[ch] ?? ch;
    if (d >= "0" && d <= "9") out += d;
    if (out.length === length) break;
  }
  return out;
}

/**
 * The code after one change of the field's hidden input, always in typing order. The tiles draw no caret of their own,
 * so where the native cursor stood never matters: a typed digit joins the end, a deletion takes the last digits, and a
 * whole code pasted or filled in by the keyboard replaces what was there. A slow Android emulator once turned
 * `adb input text 123456` into 213456: a stale cursor at 0 was put back between two keys (CI, 21 December 2026).
 */
export function nextCode(prev: string, text: string, length = OTP_LENGTH): string {
  const before = cleanCode(prev, length);
  const now = cleanCode(text, Infinity);
  // The change sits between the part both share at the start and the part both share at the end.
  let head = 0;
  while (head < before.length && head < now.length && before[head] === now[head]) head++;
  let tail = 0;
  while (tail < before.length - head && tail < now.length - head
    && before[before.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
  const added = now.slice(head, now.length - tail);
  const removed = before.length - head - tail;
  if (added.length >= length) return added.slice(0, length);
  return (before.slice(0, before.length - removed) + added).slice(0, length);
}

/** «09•• ••• 111»: the destination with only its last three digits. A phone the server already masked is kept. */
export function maskPhone(phone: string): string {
  if (!phone) return "";
  if (phone.includes("•")) return phone;
  const digits = cleanCode(phone, 15);
  if (digits.length < 6) return phone;
  return digits.slice(0, 2) + "•• ••• " + digits.slice(-3);
}

export function slotOf(slot: number): { col: number; row: number } {
  return { col: slot % OTP_COLS, row: Math.floor(slot / OTP_COLS) };
}

/** The slots a tile in `slot` can slide to: left, right, up, down. */
export function neighbours(slot: number): number[] {
  const { col, row } = slotOf(slot);
  const out: number[] = [];
  if (col > 0) out.push(slot - 1);
  if (col < OTP_COLS - 1) out.push(slot + 1);
  if (row > 0) out.push(slot - OTP_COLS);
  if (row < OTP_ROWS - 1) out.push(slot + OTP_COLS);
  return out;
}

export type OtpMove = { tile: number; from: number; to: number };
export type OtpScramble = {
  /** start[tile] = the slot it starts in (tile i belongs in slot i). */
  start: number[];
  /** The tile that hides while the puzzle plays (its slot is the empty one). */
  hole: number;
  /** The slides that solve it, in order. */
  moves: OtpMove[];
};

function random(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A puzzle that is solvable by construction: from the solved picture the empty slot walks `count` steps (never straight
 * back), and the solve is that walk played backwards. The hidden tile is the last one (bottom right), like the reel.
 */
export function scramble(seed: number, count = 8, hole = OTP_LENGTH - 1): OtpScramble {
  const next = random(seed);
  const place = Array.from({ length: OTP_LENGTH }, (_, i) => i);
  const tileAt = (slot: number) => place.indexOf(slot);
  const forward: OtpMove[] = [];
  let empty = place[hole];
  let previous = -1;
  while (forward.length < count || place.every((slot, tile) => slot === tile)) {
    const options = neighbours(empty).filter((slot) => slot !== previous);
    const from = options[Math.floor(next() * options.length)];
    const tile = tileAt(from);
    place[tile] = empty;
    place[hole] = from;
    forward.push({ tile, from, to: empty });
    previous = empty;
    empty = from;
  }
  const moves = forward.reverse().map(({ tile, from, to }) => ({ tile, from: to, to: from }));
  return { start: [...place], hole, moves };
}

/** Where the code went, for the line above the tiles: «عبر واتساب» or «برسالة SMS»; nothing for the demo code. */
export function sentVia(channel: string, demoCode?: string | null): string {
  if (demoCode) return "";
  return channel === "whatsapp" ? "عبر واتساب" : channel === "sms" ? "برسالة SMS" : "";
}

/** The resend button's words: the countdown, then the action. */
export function resendLabel(seconds: number): string {
  if (seconds <= 0) return "إعادة إرسال الرمز";
  const s = Math.ceil(seconds);
  return `إعادة الإرسال بعد ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** One Arabic line for each answer of the server (marketer-otp codes) and for a lost connection. */
export function otpMessage(code: string, left?: number): string {
  switch (code) {
    case "mismatch":
      if (left === 1) return "الرمز غير صحيح. بقيت محاولة واحدة.";
      return left !== undefined && left > 1 ? `الرمز غير صحيح. بقيت ${left} محاولات.` : "الرمز غير صحيح. أعيدي المحاولة.";
    case "expired": return "انتهت صلاحية الرمز. اطلبي رمزًا جديدًا.";
    case "locked": return "تجاوزتِ عدد المحاولات. اطلبي رمزًا جديدًا.";
    case "wait": return "انتظري قليلًا قبل طلب رمز جديد.";
    case "limit": return "طلبتِ رموزًا كثيرة. أعيدي المحاولة بعد ساعة.";
    case "connection": return "تعذّر الاتصال. تحققي من الإنترنت وأعيدي المحاولة.";
    default: return "تعذّر التحقق من الرمز الآن. أعيدي المحاولة.";
  }
}
