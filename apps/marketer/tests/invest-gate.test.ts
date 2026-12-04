import assert from "node:assert/strict";
import test from "node:test";
import { failedGate, gateView, investGateKey, leaderEntry, limitedHome, missingFunction, readGate, stoppedHome } from "../src/live/invest/gate.ts";

const wallet = { available: 0, held: 0, active_principal: 0, recovered_principal: 0, realized_profit: 0, withdrawable: 0, pending_deposits: 0, pending_deposit_count: 0 };
const features = { selected: true, collective: true, baskets: false, transfers: true, cash_deposit: true, shamcash: false };
const open = { enabled: true, eligible: true, reason: null, role: "marketer", currency: "ل.س", features, wallet, financial: { available: 0 } };

test("«استثماري» stays exactly as before while the server has no section or keeps it off", () => {
  assert.equal(missingFunction({ code: "PGRST202", status: 404 }), true);
  assert.equal(missingFunction({ code: "42883", status: 400 }), true);
  assert.deepEqual(failedGate({ code: "PGRST202", status: 404 }), { k: "off" });
  assert.deepEqual(failedGate({ status: 404 }), { k: "off" });
  assert.deepEqual(failedGate({ code: "NC403", status: 400, message: "القسم متوقف" }), { k: "off" });
  assert.deepEqual(readGate({ enabled: false, eligible: false, reason: null, role: "marketer", currency: "ل.س" }), { k: "off" });
  assert.deepEqual(readGate(null), { k: "off" });
  assert.deepEqual(readGate("x"), { k: "off" });
  // An enabled answer without the wallet is not drawn on a guess.
  assert.deepEqual(readGate({ enabled: true, eligible: true }), { k: "off" });
  assert.equal(gateView({ k: "off" }, true, true), "intro", "switched off again: the introduction, even if it was open before");
});

test("an open section is drawn from the server's answer, and an ineligible account reads the server's reason", () => {
  const gate = readGate(open);
  assert.equal(gate.k, "open");
  assert.equal(gateView(gate, false, false), "hub");
  const refused = readGate({ ...open, eligible: false, reason: "الاستثمار متاح للمسوّقات المفعّلات فقط." });
  assert.deepEqual(refused, { k: "ineligible", reason: "الاستثمار متاح للمسوّقات المفعّلات فقط." });
  assert.equal(gateView(refused, true, false), "ineligible");
  assert.equal(readGate({ ...open, eligible: false, reason: " " }).k, "ineligible");
});

test("an account that is no longer eligible but still holds a wallet keeps a limited way in to its own money", () => {
  const reason = "يتاح الاستثمار بعد تفعيل عضويتك في الفريق.";
  const holding = readGate({ ...open, eligible: false, reason, wallet: { ...wallet, available: 25000 } });
  assert.equal(holding.k, "open", "the server keeps transfers to the financial balance open to anyone holding a wallet");
  assert.equal(holding.k === "open" && limitedHome(holding.home), true);
  assert.equal(readGate({ ...open, eligible: false, reason, wallet: { ...wallet, active_principal: 100000 } }).k, "open");
  assert.equal(readGate({ ...open, eligible: false, reason, wallet: { ...wallet, held: 5000 } }).k, "open");
  assert.equal(readGate({ ...open, eligible: false, reason, wallet: { ...wallet, pending_deposits: 5000 } }).k, "open");
  assert.equal(readGate({ ...open, eligible: false, reason, wallet: { ...wallet, realized_profit: 900 } }).k, "ineligible", "history alone opens nothing");
  assert.equal(limitedHome(open), false);
  // Switched off without the server's «stopped» answer: nothing of the section shows, whatever else the answer carries.
  assert.deepEqual(readGate({ ...open, enabled: false, eligible: false, wallet: { ...wallet, available: 25000 } }), { k: "off" });
});

test("a stopped section still opens, limited, for a person the server says has money in it", () => {
  const features = { selected: false, collective: false, baskets: false, transfers: true, cash_deposit: false, shamcash: false };
  const answer = { enabled: false, stopped: true, eligible: true, reason: null, role: "marketer", currency: "ل.س", features,
    wallet: { ...wallet, available: 0, active_principal: 40000 }, financial: { available: 1000 }, as_of: "2026-12-04T09:00:00Z" };
  const gate = readGate(answer);
  assert.equal(gate.k, "open", "her figures, statement, participations and the transfer back stay reachable");
  assert.equal(gate.k === "open" && stoppedHome(gate.home), true);
  assert.equal(gate.k === "open" && limitedHome(gate.home), true, "nothing that brings new money in is offered");
  assert.equal(leaderEntry(gate, false), true, "a supervisor keeps her entry");
  assert.equal(gateView(gate, false, false), "hub");
  // The server decides who gets it: an open deposit request alone is enough, and the app does not second-guess the wallet.
  assert.equal(readGate({ ...answer, wallet: { ...wallet } }).k, "open");
  // The bare answer (nobody's money here) and an answer without the wallet stay off, as before.
  assert.deepEqual(readGate({ enabled: false, eligible: true, reason: null, role: "marketer", currency: "ل.س" }), { k: "off" });
  assert.deepEqual(readGate({ ...answer, wallet: undefined }), { k: "off" });
  assert.deepEqual(readGate({ ...answer, stopped: false }), { k: "off" });
  assert.equal(stoppedHome(open), false);
});

test("while the first answer is on its way the tab shows what this account last saw, never a guess", () => {
  assert.equal(gateView(undefined, false, false), "intro", "never seen open: the introduction, as today");
  assert.equal(gateView(undefined, true, false), "skeleton", "seen open before: the hub's skeleton");
  assert.equal(gateView(undefined, true, true), "hub", "read in this session: its content, refreshed quietly");
  const lost = failedGate({ connection: true });
  assert.equal(lost.k, "error");
  assert.equal(gateView(lost, false, false), "intro", "an unreachable server never invents the section");
  assert.equal(gateView(lost, true, false), "error");
  assert.equal(gateView(lost, true, true), "hub", "content is kept when a refresh fails");
  assert.equal(failedGate({ status: 400, message: "رسالة الخادم" }).k, "error");
  assert.equal((failedGate({ status: 400, message: "رسالة الخادم" }) as { message: string }).message, "رسالة الخادم");
});

test("a supervisor's entry appears only once the server says the section is open, per account", () => {
  assert.equal(leaderEntry(undefined, false), false);
  assert.equal(leaderEntry({ k: "off" }, false), false);
  assert.equal(leaderEntry({ k: "ineligible", reason: "x" }, false), false, "managers and deputies see nothing new");
  assert.equal(leaderEntry(readGate(open), false), true);
  assert.equal(leaderEntry(failedGate({ connection: true }), true), true);
  assert.equal(leaderEntry(failedGate({ connection: true }), false), false);
  assert.notEqual(investGateKey("a"), investGateKey("b"));
});
