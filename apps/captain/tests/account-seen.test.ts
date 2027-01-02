import assert from "node:assert/strict";
import { test } from "node:test";
import { accountSeen, keepAccount } from "../src/domain/account-seen.ts";

const log = { rows: [] } as never, overview = { balance: 5 } as never;

test("coming back to «حسابي» finds what it last showed, each part as it arrived", () => {
  assert.deepEqual(accountSeen("u1:c1", "2026-12-31"), {});
  keepAccount("u1:c1", "2026-12-31", { log });
  keepAccount("u1:c1", "2026-12-31", { o: overview });
  assert.deepEqual(accountSeen("u1:c1", "2026-12-31"), { log, o: overview });
});

test("another captain on this phone, or another day, never sees it", () => {
  keepAccount("u1:c1", "2026-12-31", { o: overview });
  assert.deepEqual(accountSeen("u2:c2", "2026-12-31"), {});
  assert.deepEqual(accountSeen("u1:c1", "2026-12-31"), {}, "what the first one saw is gone once the second one came");
  keepAccount("u1:c1", "2026-12-31", { o: overview });
  assert.deepEqual(accountSeen("u1:c1", "2027-01-01"), {});
});

test("an answer that arrives for the captain who left is not kept for the one who came", () => {
  accountSeen("u2:c2", "2026-12-31");
  keepAccount("u1:c1", "2026-12-31", { o: overview });
  assert.deepEqual(accountSeen("u2:c2", "2026-12-31"), {});
});
