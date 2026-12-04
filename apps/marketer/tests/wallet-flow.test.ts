import { test } from "node:test";
import assert from "node:assert/strict";
import { walletFlow } from "../src/live/storefront/walletFlow.ts";
import { pickupRecords, walletFilterKeys, walletRecords, type WalletStatement } from "../src/live/storefront/walletRecords.ts";
const withdrawal={id:"w1",amount:22000,status:"pending",requested_at:"2026-11-30T10:00:00Z"};
test("pending pickup is held, paid pickup is out, cancelled/rejected pickup releases the hold",()=>{
  for(const [status,cancelled_by_owner,direction] of [["pending",false,"held"],["paid",false,"out"],["rejected",false,"released"],["pending",true,"released"]] as const) {
    const [row]=pickupRecords([{...withdrawal,status,cancelled_by_owner}]);
    const flow=walletFlow(row);assert.equal(flow.direction,direction);
    assert.equal(flow.prefix,direction==="out"?"−":"");assert.equal(row.amount,22000);
  }
});
test("ledger sign determines direction including a negative team reward and a released hold",()=>{
  const statement={balance:10,held:0,settings:{enabled:true,min:0,note:""},withdrawals:[],entries:[
    {id:1,kind:"team_reward_out",amount:-100,at:"2026-11-30"},
    {id:2,kind:"order_profit",amount:2500,at:"2026-11-30"},
    {id:3,kind:"order_return",amount:-200,at:"2026-11-30"},
    {id:4,kind:"withdrawal_release",amount:500,at:"2026-11-30"},
    {id:5,kind:"deposit",amount:0,at:"2026-11-30"},
  ]} satisfies WalletStatement;
  const rows=walletRecords(statement,"all");
  assert.deepEqual(rows.map(r=>walletFlow(r).direction),["out","in","out","released","neutral"]);
  assert.deepEqual(rows.map(r=>r.amount),[-100,2500,-200,500,0]);
});

test("personal purchase holds, posted purchases and release are separate wallet flows",()=>{
 const statement:WalletStatement={balance:50,held:0,settings:{enabled:false,min:0,note:""},withdrawals:[],entries:[
  {id:1,kind:"personal_order_hold",amount:-105,at:"2026-12-01T10:00:00Z"},
  {id:2,kind:"personal_order_purchase",amount:-105,at:"2026-12-01T11:00:00Z"},
  {id:3,kind:"personal_order_release",amount:105,at:"2026-12-01T12:00:00Z"}]};
 const rows=walletRecords(statement,"purchases");
 assert.equal(walletFlow(rows.find(r=>r.id==="1")!).direction,"held");
 assert.equal(walletFlow(rows.find(r=>r.id==="2")!).direction,"out");
 assert.equal(walletFlow(rows.find(r=>r.id==="3")!).direction,"released");
});

test("transfers with the investment wallet are named in the financial statement and carry their receipt id",()=>{
  const statement={balance:70000,held:0,settings:{enabled:true,min:0,note:""},withdrawals:[],entries:[
    {id:1,kind:"invest_transfer_out",amount:-50000,at:"2026-12-04T09:00:00Z",invest_transfer_id:"11111111-1111-4111-8111-111111111111"},
    {id:2,kind:"invest_transfer_in",amount:20000,at:"2026-12-04T10:00:00Z",invest_transfer_id:"22222222-2222-4222-8222-222222222222"},
    {id:3,kind:"order_profit",amount:2500,at:"2026-12-04T11:00:00Z"},
  ]} satisfies WalletStatement;
  const rows=walletRecords(statement,"all");
  assert.deepEqual(rows.map(r=>[r.label,r.investTransfer??null]),[
    ["ربح طلب مسلّم",null],
    ["تحويل من محفظة استثماراتي","22222222-2222-4222-8222-222222222222"],
    ["تحويل إلى محفظة استثماراتي","11111111-1111-4111-8111-111111111111"],
  ]);
  // The sign of the ledger entry decides the direction, as for every other movement.
  assert.deepEqual(rows.map(r=>walletFlow(r).direction),["in","in","out"]);
  // No new filter chip: they sit under «الكل» only, so the statement's filters are as before the section existed.
  assert.equal(walletRecords(statement,"sales").length,1);
  assert.deepEqual(walletFilterKeys(statement),["all","sales","rewards","deductions","returns","purchases","withdrawals","deposits"]);
});

test("the team challenge's three ledger kinds are named in the statement, under rewards", () => {
  const statement: WalletStatement = { balance: 0, held: 0, settings: { enabled: false, min: 0, note: "" }, withdrawals: [], entries: [
    { id: 1, kind: "challenge_hold", amount: -500000, at: "2026-12-08T10:00:00Z" },
    { id: 2, kind: "challenge_release", amount: 500000, at: "2026-12-09T10:00:00Z" },
    { id: 3, kind: "challenge_share", amount: 200000, at: "2026-12-10T10:00:00Z" }] };
  const rows = walletRecords(statement, "rewards");
  assert.deepEqual(rows.map((r) => r.label), ["حصتكِ من جائزة تحدّي الفريق", "عودة جائزة تحدّي الفريق", "حجز جائزة تحدّي الفريق"]);
});


test("advertising wallet holds, capture and release preserve the campaign reference", () => {
  const ad_campaign_id = "12345678-1000-4000-8000-012345678900";
  const statement: WalletStatement = {
    balance: 68000, held: 0, settings: { enabled: false, min: 0, note: "" }, withdrawals: [],
    entries: [
      { id: 1, ad_campaign_id, kind: "ad_campaign_hold", amount: -100000, at: "2026-12-04T10:00:00Z" },
      { id: 2, ad_campaign_id, kind: "ad_campaign_release", amount: 100000, at: "2026-12-04T10:01:00Z" },
      { id: 3, ad_campaign_id, kind: "ad_campaign_capture", amount: -82000, at: "2026-12-04T10:02:00Z" },
    ]
  };
  assert.ok(walletFilterKeys(statement).includes("ads"));
  const rows = walletRecords(statement, "ads");
  assert.deepEqual(rows.map(row => walletFlow(row).direction), ["out", "released", "held"]);
  assert.ok(rows.every(row => row.reference === "حملة 12345678"));
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), -82000);
});
