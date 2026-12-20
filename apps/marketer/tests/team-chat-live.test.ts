// Team chat on Realtime (spec C1.5): the room's reads go through team_chat with the delta read (p_after), own sends
// are merged by client_key, Presence carries the peer's online and typing state under a role label, and the 6 s poll is
// gone (an older server without p_after keeps polling every 6 s through the sync scheduler, never a fixed interval).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CHAT_LIVE, LEASE_MS, chatRead, connectionNote, mergeChat, missingFunction, pendingRow, presenceKind, presenceRole, receivedFrom,
  type ChatMessage, type ChatPage,
} from "../src/live/storefront/chatModel.ts";

const message = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage =>
  ({ id, at: "2026-12-20T10:00:0" + id + "Z", mine: true, body: "نص " + id, read: false, ...extra });
const page = (ids: string[], extra: Partial<ChatPage> = {}): ChatPage =>
  ({ thread: "room", name: "ليلى", online: false, messages: ids.map((id) => message(id)), seq: 9, topic: "team:" + "a".repeat(32), ...extra });

test("a delta page updates messages by id and adds the new ones on top, without dropping the rest of the window", () => {
  const before = page(["5", "4", "3", "2", "1"]);
  const delta = page([], { delta: true, seq: 12, messages: [message("6", { mine: false }), message("3", { read: true, readAt: "2026-12-20T10:01:00Z" })] });
  const merged = mergeChat(before, delta);
  assert.equal(merged.reset, false);
  assert.deepEqual(merged.page.messages.map((m) => m.id), ["6", "5", "4", "3", "2", "1"]);
  assert.equal(merged.page.messages.find((m) => m.id === "3")?.read, true, "the read mark arrives with the delta");
  assert.equal(merged.page.seq, 12);
  // An empty delta (only a receipt, or nothing) keeps the window as it was.
  const quiet = mergeChat(merged.page, page([], { delta: true, seq: 12, messages: [] }));
  assert.deepEqual(quiet.page.messages.map((m) => m.id), ["6", "5", "4", "3", "2", "1"]);
  // A delta for another room (a transfer moved her) starts over.
  assert.equal(mergeChat(before, { ...delta, thread: "other" }).reset, true);
  // A full page (more than 50 changes: delta false) keeps the old rule.
  assert.equal(mergeChat(before, page(["99", "98"], { delta: false })).reset, true);
});

test("a supervisor change: the read after `access` answers the new room, the window starts over and the room moves (C1-R2)", () => {
  const old = page(["3", "2", "1"], { thread: "old", topic: "team:" + "a".repeat(32), seq: 30 });
  // The server answers the read sent with the old room as a full page of her current room (20261220100100).
  const moved = page(["9"], { thread: "new", topic: "team:" + "b".repeat(32), seq: 4, delta: false });
  const merged = mergeChat(old, moved);
  assert.equal(merged.reset, true, "no message of the old room is kept");
  assert.deepEqual(merged.page.messages.map((m) => m.id), ["9"]);
  assert.deepEqual(chatRead(merged.page), { seq: 4, topic: "team:" + "b".repeat(32), live: true },
    "the room is told the new topic: it leaves the old channel and joins the new one");
  // The sheet keeps the thread the server named, so her next send goes to the room she now sees.
  assert.match(chat, /s\.thread = result\.thread;/);
});

test("a send in flight shows as a pending bubble until the page holds its client key", () => {
  const attempt = { body: "مرحبا", key: "k1" };
  const row = pendingRow(attempt, page(["1"]), "2026-12-20T10:05:00Z");
  assert.equal(row?.id, "pending:k1");
  assert.equal(row?.mine, true);
  assert.equal(row?.pending, true);
  assert.equal(row?.body, "مرحبا");
  const landed = page(["1"]);
  landed.messages.unshift(message("2", { key: "k1" }));
  assert.equal(pendingRow(attempt, landed, "2026-12-20T10:05:00Z"), undefined, "merged by client_key");
  assert.equal(pendingRow(undefined, landed, "x"), undefined);
});

test("a read answers the room with the sequence, the topic and the team switch", () => {
  assert.deepEqual(chatRead(page([], { seq: 7, live: { team: true, chat: false, group: false, seller: true } })),
    { seq: 7, topic: "team:" + "a".repeat(32), live: true });
  assert.deepEqual(chatRead(page([], { seq: 7, live: { team: false, chat: false, group: false, seller: true } })).live, false);
  // An older server: no sequence and no topic → the room polls (legacy).
  assert.deepEqual(chatRead({ thread: "room", name: "", online: false, messages: [] }), { legacy: true });
  assert.equal(missingFunction({ code: "PGRST202" }), true);
  assert.equal(missingFunction({ status: 404 }), true);
  assert.equal(missingFunction({ code: "P0001", status: 400 }), false);
  assert.equal(missingFunction(null), false);
});

test("Presence uses a role label, and the peer's line says typing, online, last seen or away", () => {
  assert.equal(presenceRole(undefined), "marketer");
  assert.equal(presenceRole("member-1"), "supervisor");
  const p = page([]);
  assert.equal(presenceKind({ problem: true, page: p, peers: [] }), "unknown");
  assert.equal(presenceKind({ problem: false, page: p, peers: [{ key: "supervisor", online: true, typing: true }] }), "typing");
  assert.equal(presenceKind({ problem: false, page: p, peers: [{ key: "supervisor", online: true, typing: false }] }), "online");
  assert.equal(presenceKind({ problem: false, page: { ...p, online: true }, peers: [], live: false, leaseFresh: true }), "online",
    "not live: the 45 s lease of the page just read");
  assert.equal(presenceKind({ problem: false, page: { ...p, lastSeen: "2026-12-20T09:00:00Z" }, peers: [] }), "seen");
  assert.equal(presenceKind({ problem: false, page: p, peers: [] }), "away");
  // Review C1-R3: while the room is live, Presence alone says online; a page read up to 2 minutes ago does not.
  const leased = { ...p, online: true, lastSeen: "2026-12-20T09:00:00Z" };
  assert.equal(presenceKind({ problem: false, page: leased, peers: [], live: true, leaseFresh: true }), "seen",
    "she closed the sheet (Presence leave): no longer online, whatever the last read said");
  // Not live: the lease counts only while the page that carried it is younger than 45 s.
  assert.equal(presenceKind({ problem: false, page: leased, peers: [], live: false, leaseFresh: false }), "seen");
  assert.equal(presenceKind({ problem: false, page: leased, peers: [], live: false, leaseFresh: true }), "online");
  assert.equal(LEASE_MS, 45_000);
  // A new message from the peer hides her dots at once.
  const before = page(["1"]);
  assert.equal(receivedFrom(before, page(["2", "1"], { messages: [message("2", { mine: false }), message("1")] })), true);
  assert.equal(receivedFrom(before, page(["2", "1"])), false, "only her own message");
  assert.equal(receivedFrom(undefined, page(["1"])), false, "the first page is no arrival");
});

test("the connection strip speaks only when the room is not live", () => {
  assert.equal(connectionNote("live"), null);
  assert.equal(connectionNote("joining"), null);
  assert.equal(connectionNote("legacy"), null);
  assert.equal(connectionNote("off"), null);
  assert.equal(connectionNote("fallback"), "اتصال بطيء — نحدّث كل ٣٠ ثانية");
  assert.equal(connectionNote("paused"), "لا يوجد اتصال — نحدّث فور عودته");
  assert.deepEqual(CHAT_LIVE, { fallbackMs: 30_000, safetyMs: 120_000, legacyMs: 6_000 });
});

const chat = readFileSync(new URL("../src/live/storefront/TeamChat.tsx", import.meta.url), "utf8");

test("TeamChat runs on the live channel: no fixed 6 s poll, delta reads, own echoes expected, leave when paused", () => {
  assert.doesNotMatch(chat, /setInterval/, "no fixed poll is left");
  assert.match(chat, /useLiveChannel\(/);
  assert.match(chat, /presence: \{ key: role \}/);
  assert.match(chat, /p_after/);
  assert.match(chat, /live\.expect\(/, "own send and read marks are expected");
  // C1-R9: the own write holds the room's signal reads until its page (expect, seen) is applied.
  assert.match(chat, /const release = send \|\| seen\.length \? hooks\.current\?\.hold\(\) : undefined;/);
  assert.match(chat, /finally \{\s*release\?\.\(\);/);
  assert.match(chat, /live\.seen\(/);
  assert.match(chat, /live\.typing\(/);
  assert.match(chat, /live\.peerSpoke\(/);
  assert.match(chat, /team_chat_leave/);
  assert.match(chat, /=== "paused"/, "the lease is released once the room pauses (15 s after the background)");
  // An older server without p_after polls every 6 s through the shared scheduler.
  assert.match(chat, /createSyncScheduler\(/);
  assert.match(chat, /CHAT_LIVE\.legacyMs/);
  // The kit's chat parts, with motion from the kit.
  for (const part of ["TypingDots", "PresenceDot", "ConnectionStrip", "ReadTicks"]) assert.match(chat, new RegExp("<" + part + "\\b"), part);
  assert.match(chat, /liveTransport/);
  assert.match(chat, /liveNetwork/);
  // Review C1-R3: online from Presence while live; the page's lease only while not live and younger than 45 s.
  assert.match(chat, /presenceKind\(\{[^}]*live: live\.state === "live"[^}]*leaseFresh[^}]*\}\)/);
  assert.match(chat, /setTimeout\(\(\) => setLeaseFresh\(false\), LEASE_MS/);
});
