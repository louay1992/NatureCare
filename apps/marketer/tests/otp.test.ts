// The OTP field (packages/naturecare-ui/src/otp.ts, OtpField.tsx; owner's request of 9 December 2026, after the
// «code field that solves itself» reel): what she types or pastes becomes six ASCII digits, the 3×2 tiles are a sliding
// puzzle that is scrambled by a walk of the empty slot and solved by playing that walk backwards, and every server
// answer has one Arabic line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  OTP_COLS, OTP_LENGTH, OTP_ROWS, cleanCode, maskPhone, neighbours, nextCode, otpMessage, otpTimeline, readyTime, resendLabel, sentVia, scramble, slotOf, solveTime, SWEEP_LOOP,
} from "../../../packages/naturecare-ui/src/otp.ts";

test("typed, pasted and autofilled codes become at most six ASCII digits", () => {
  assert.equal(OTP_LENGTH, OTP_COLS * OTP_ROWS);
  assert.equal(cleanCode("123456"), "123456");
  assert.equal(cleanCode("١٢٣٤٥٦"), "123456", "Arabic-Indic digits");
  assert.equal(cleanCode("۱۲۳۴۵۶"), "123456", "Eastern Arabic-Indic digits");
  assert.equal(cleanCode("123 456"), "123456", "a pasted code with a space");
  assert.equal(cleanCode("رمزك: 123-456."), "123456", "a pasted message");
  assert.equal(cleanCode("12345678"), "123456", "never longer than the code");
  assert.equal(cleanCode(""), "");
});

test("the phone is shown with only its last three digits", () => {
  assert.equal(maskPhone("0933000111"), "09•• ••• 111");
  assert.equal(maskPhone("09•• ••• 111"), "09•• ••• 111", "an already masked phone is kept");
  assert.equal(maskPhone(""), "");
});

test("slots are a 3×2 grid read left to right, as the digits of a number", () => {
  assert.deepEqual(slotOf(0), { col: 0, row: 0 });
  assert.deepEqual(slotOf(4), { col: 1, row: 1 });
  assert.deepEqual(neighbours(0).sort(), [1, 3]);
  assert.deepEqual(neighbours(4).sort(), [1, 3, 5]);
  assert.deepEqual(neighbours(5).sort(), [2, 4]);
});

test("the scramble is a walk of the empty slot and its moves solve it back to the picture", () => {
  for (const seed of [1, 7, 42, 99, 2026]) {
    const { start, moves, hole } = scramble(seed, 8);
    assert.equal(moves.length, 8);
    // start[tile] = slot; a permutation of the six slots
    assert.deepEqual([...start].sort(), [0, 1, 2, 3, 4, 5]);
    assert.notDeepEqual(start, [0, 1, 2, 3, 4, 5], "never already solved");
    const place = [...start];
    let empty = place[hole];
    for (const move of moves) {
      assert.notEqual(move.tile, hole, "the hidden tile never slides");
      assert.equal(place[move.tile], move.from);
      assert.equal(move.to, empty, "a tile only slides into the empty slot");
      assert.ok(neighbours(move.from).includes(move.to), "one step at a time");
      place[move.tile] = move.to;
      place[hole] = move.from;
      empty = move.from;
    }
    assert.deepEqual(place, [0, 1, 2, 3, 4, 5], "solved");
    assert.equal(scramble(seed, 8).moves.length, moves.length, "the same seed gives the same puzzle");
  }
});

test("the solve takes about three seconds and every server answer has its own line", () => {
  const total = solveTime(8);
  assert.ok(total > 2400 && total < 4200, String(total));
  assert.ok(otpTimeline.slide >= 120 && otpTimeline.slide <= 220);
  assert.equal(resendLabel(29), "إعادة الإرسال بعد 0:29");
  assert.equal(resendLabel(65), "إعادة الإرسال بعد 1:05");
  assert.equal(resendLabel(0), "إعادة إرسال الرمز");
  assert.match(otpMessage("mismatch", 3), /3/);
  assert.match(otpMessage("mismatch", 1), /محاولة واحدة/);
  assert.match(otpMessage("expired"), /انتهت/);
  assert.match(otpMessage("locked"), /رمزًا جديدًا/);
  assert.match(otpMessage("connection"), /الإنترنت/);
  assert.ok(otpMessage("unexpected-code").length > 0);
});

test("«متابعة» arrives as the gaps start closing, not after the glow, and the checking ring loops around the grid", () => {
  // The solve plays at every sign-in, so its end never holds her back: the card forms while the action is already there.
  assert.equal(readyTime(8), solveTime(8) - otpTimeline.merge - otpTimeline.glow);
  assert.ok(readyTime(8) < solveTime(8) - 800);
  // The «checking» sweep visits every tile once per loop, one neighbour at a time, the last back next to the first.
  assert.deepEqual([...SWEEP_LOOP].sort(), [0, 1, 2, 3, 4, 5]);
  SWEEP_LOOP.forEach((slot, i) => assert.ok(neighbours(slot).includes(SWEEP_LOOP[(i + 1) % SWEEP_LOOP.length]), `${slot} → next`));
});

test("she is told where the code went: WhatsApp or SMS, and nothing for the demo code", () => {
  assert.equal(sentVia("whatsapp"), "عبر واتساب");
  assert.equal(sentVia("sms"), "برسالة SMS");
  assert.equal(sentVia("sms", "123456"), "", "the demo code arrives on the screen itself");
  assert.equal(sentVia("other"), "");
});

test("the sign-in card's faces turn forward along each journey and back the way they came", async () => {
  const { pageForward, registerPage } = await import("../src/live/authTurn.ts");
  assert.equal(pageForward("login", "register"), true);
  assert.equal(pageForward("register", "register-otp"), true);
  assert.equal(pageForward("register-otp", "register"), false);
  assert.equal(pageForward("login", "forgot"), true);
  assert.equal(pageForward("forgot", "forgot-otp"), true);
  assert.equal(pageForward("forgot-otp", "forgot-password"), true);
  assert.equal(pageForward("forgot-password", "login"), false);
  assert.equal(registerPage("register-otp"), true, "the code step of sign-up keeps the sign-up address");
  assert.equal(registerPage("forgot"), false);
});

// What the native field does with one key: the character goes in at its cursor, or replaces its selection.
function nativeKey(text: string, key: string, start: number, end = start): string {
  return text.slice(0, start) + key + text.slice(end);
}

test("typed digits stay in typing order wherever the native cursor was (the 213456 of a slow emulator)", () => {
  // CI, device (inbox, API 35), 21 December 2026: `adb input text 123456` became 213456 because a stale cursor at 0
  // was put back before the second key arrived. The tiles have no caret of their own, so every typed digit joins the end.
  let code = nextCode("", nativeKey("", "1", 0));
  assert.equal(code, "1");
  code = nextCode(code, nativeKey(code, "2", 0));
  assert.equal(code, "12", "the second digit, inserted before the first by a stale cursor");
  for (const digit of "3456") code = nextCode(code, nativeKey(code, digit, code.length));
  assert.equal(code, "123456");

  // Every cursor the native field could hold, for every key.
  let seed = 7;
  const rand = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % (n + 1); };
  for (let round = 0; round < 200; round++) {
    const typed = String(100000 + rand(899999));
    let now = "";
    for (const digit of typed) now = nextCode(now, nativeKey(now, digit, rand(now.length)));
    assert.equal(now, typed, `round ${round}`);
  }
});

test("a deletion takes the last digit, and a whole pasted or autofilled code replaces what was there", () => {
  assert.equal(nextCode("12345", "1234"), "1234", "backspace at the end");
  assert.equal(nextCode("12345", nativeKey("12345", "", 1, 2)), "1234", "backspace with a stale cursor in the middle");
  assert.equal(nextCode("123", ""), "", "everything cleared");
  assert.equal(nextCode("", "123456"), "123456", "autofill into an empty field");
  assert.equal(nextCode("12", nativeKey("12", "654321", 0)), "654321", "a whole code pasted before a partial one");
  assert.equal(nextCode("12", nativeKey("12", "654321", 2)), "654321", "a whole code pasted after a partial one");
  assert.equal(nextCode("12", "رمزك: 654-321."), "654321", "the keyboard's suggestion replaces the field with the message");
  assert.equal(nextCode("123", nativeKey("123", "7", 0, 3)), "7", "the whole field selected, then a digit");
  assert.equal(nextCode("12", nativeKey("12", "٣٤", 1)), "1234", "two Arabic-Indic digits in the middle join the end");
  assert.equal(nextCode("123456", nativeKey("123456", "7", 0)), "123456", "a full code takes no seventh digit");
  assert.equal(nextCode("12", nativeKey("12", "a", 1)), "12", "a letter changes nothing");
});

test("the code field never forces a cursor position on the native input", () => {
  const source = readFileSync(new URL("../../../packages/naturecare-ui/src/OtpField.tsx", import.meta.url), "utf8");
  // A controlled `selection` is re-applied on every render; on a slow phone a stale one lands between two keys.
  assert.doesNotMatch(source, /\bselection=\{/, "no controlled selection on the hidden input");
  assert.match(source, /nextCode\(/, "the change handler orders what the native field reports");
});
