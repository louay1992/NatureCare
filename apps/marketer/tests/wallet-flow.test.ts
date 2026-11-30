import { test } from "node:test";
import assert from "node:assert/strict";
import { walletFlow } from "../src/live/storefront/walletFlow.ts";
import { pickupRecords, walletRecords, type WalletStatement } from "../src/live/storefront/walletRecords.ts";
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
