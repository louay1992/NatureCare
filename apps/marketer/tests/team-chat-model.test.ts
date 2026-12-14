import { test } from "node:test";
import assert from "node:assert/strict";
import { chatAttempt, mergeChat, type ChatPage } from "../src/live/storefront/chatModel.ts";

const page = (...ids: string[]): ChatPage => ({
  thread: "room", name: "ليلى", online: false,
  messages: ids.map(id => ({ id, at: id, mine: id !== "0", body: id, read: false })),
});

test("chat retries never change an attachment under the same request key", () => {
  const attachment = { id: "a", no: 42, customer: "ريم", status: "new" };
  let count = 0;
  const key = () => String(++count);
  assert.equal(chatAttempt(undefined, " ", undefined, key), undefined);
  const attempt = chatAttempt(undefined, "", attachment, key);
  assert.ok(attempt?.body.includes("42"));
  assert.equal(chatAttempt(attempt, " ", attachment, key), attempt);
  assert.notEqual(chatAttempt(attempt, "", { ...attachment, id: "b" }, key)?.key, attempt?.key);
  assert.notEqual(chatAttempt(attempt, "سؤال", attachment, key)?.key, attempt?.key);
});

test("a missing overlap restarts pagination, while old outgoing receipts stay tied to their bubble", () => {
  const older = mergeChat(page("3", "2"), page("1", "0"), "2");
  assert.deepEqual(older.page.messages.map(m => m.id), ["3", "2", "1", "0"]);
  const changed = mergeChat(older.page, { ...page("4", "3"), receipts: { "1": "read", "0": "not-mine" } });
  assert.equal(changed.reset, false);
  assert.deepEqual(changed.page.messages.map(m => m.id), ["4", "3", "2", "1", "0"]);
  assert.deepEqual(changed.page.messages.filter(m => m.read).map(m => m.id), ["1"]);
  const fresh = mergeChat(changed.page, page("9", "8"));
  assert.equal(fresh.reset, true);
  assert.deepEqual(fresh.page.messages.map(m => m.id), ["9", "8"]);
  assert.equal(mergeChat(page("1"), { ...page("1"), thread: "other" }).reset, true);
});
