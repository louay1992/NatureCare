import test from "node:test";
import assert from "node:assert/strict";
import { additionalTeam, parseMargin, teamSettings, type Limits } from "../src/live/supervisor/teamSettings.ts";

const catalog: Limits = { team_id: "team", team: "فريق", margin: 10, min: 5, max: 15 };

test("Arabic and Persian decimals are validated as typed, with no silent rounding or defaulting", () => {
  for (const [value, expected] of [["٥", 5], ["١٢٫٥٠", 12.5], ["۱۲,۷۵", 12.75], [" 15 ", 15]] as const) {
    assert.equal(parseMargin(value, catalog), expected);
  }
  for (const value of ["", " ", "10%", "1e1", "12,7,5", "12.123", "4.99", "15.01", "-10", "0x0a", "1 0"]) {
    assert.equal(parseMargin(value, catalog), null);
  }
  assert.equal(parseMargin("٠", { ...catalog, min: 0 }), 0);
});

test("a team draft preserves six digits with leading zeros, folds spaces and respects the limits", () => {
  const valid = { name: "فريق دمشق", code: "001024", margin: 9.5 };
  assert.deepEqual(additionalTeam("   فريق  دمشق  ", "٠٠١ ۰۲۴", "۹,٥", catalog), valid);
  for (const code of ["00001", "1234567", "١٢A٤٥٦"]) assert.equal(additionalTeam("دمشق", code, "10", catalog), null);
  assert.equal(additionalTeam(" أ ", "000001", "10", catalog), null);
  assert.equal(additionalTeam("دمشق", "000001", "20", catalog), null);
});

test("a team request retries with its original server id and only acknowledges that request", async () => {
  const draft = { name: "فريق", code: "001024", margin: 10 };
  const writes: unknown[] = [];
  const settings = teamSettings(async <T>(name: string, args?: Record<string, unknown>) => {
    if (name === "supervisor_team_code_check") return { code: draft.code, ok: true } as T;
    writes.push({ name, args });
    if (writes.length === 1) throw Error("offline");
    return { pending_team_requests: [{ id: "request", name: draft.name, join_code: draft.code, status: "pending" }] } as T;
  });
  await settings.checkCode("team", draft.code);
  await assert.rejects(settings.checkCode("team", "000001"));
  await assert.rejects(settings.submit("request", draft), /offline/);
  assert.equal((await settings.submit("request", draft)).status, "pending");
  assert.deepEqual(writes[0], writes[1]);
  await assert.rejects(settings.submit("other", draft));
  await assert.rejects(settings.submit("request", { ...draft, code: "000001" }));
});
