import { test } from "node:test";
import assert from "node:assert/strict";
import { walletFlow } from "../src/live/storefront/walletFlow.ts";
import { walletFilterKeys, walletRecords, type TelecomStatementDetail, type WalletStatement } from "../src/live/storefront/walletRecords.ts";
import { heldParts } from "../src/live/supervisor/earningsView.ts";
import { statementText } from "../src/live/supervisor/statementFilter.ts";
import type { StatementEntry } from "../src/live/supervisor/data";

const detail: TelecomStatementDetail = {ref:"#347",status:"wait",service:"mtn_cash",phone:"09••••1234",
  state:"معلّقة",title:"تعبئة MTN Cash",movement:"حجز",price:110000,face:100000};
test("wallet keeps a reservation separate from an expense or income and links both movements by reference",()=>{
  const snapshot: WalletStatement={balance:90000,held:0,settings:{enabled:false,min:0,note:""},withdrawals:[],entries:[
    {id:1,at:"2026-12-14T21:00:00Z",amount:-110000,kind:"telecom_hold",balance_before:200000,balance_after:90000,telecom:detail},
    {id:2,at:"2026-12-14T20:00:00Z",amount:200000,kind:"admin_reward"},
  ]};
  assert.ok(walletFilterKeys(snapshot).includes("telecom"));
  assert.ok(walletFilterKeys({...snapshot,entries:[],telecom_cursor:{at:"2026-12-14T21:00:00Z",id:"7"}}).includes("telecom"));
  const rows=walletRecords(snapshot,"telecom");
  assert.equal(rows.length,1);
  assert.deepEqual([rows[0].reference,rows[0].label,rows[0].before,rows[0].after],["#347","تعبئة MTN Cash",200000,90000]);
  assert.equal(walletFlow(rows[0]).direction,"held");
  for(const [status,kind,flows] of [["reject","telecom_release",["released","held"]],["refunded","telecom_refund",["in","out"]]] as const){
    const telecom={...detail,status};
    const entries=[{...snapshot.entries[0],telecom},{id:3,kind,at:"2026-12-14T21:01:00Z",amount:110000,telecom}];
    const pair=walletRecords({...snapshot,entries},"telecom");
    assert.deepEqual(pair.map(x=>walletFlow(x).direction),flows);
    assert.deepEqual(pair.map(x=>x.reference),["#347","#347"]);
  }
});
test("supervisor sees her pending telecom breakdown and private mode hides recipient and amounts",()=>{
  const h=heldParts({total:110000,telecom:110000,ads:0,purchases:0,challenges:0,vouchers:0,withdrawals:0});
  assert.equal(h.total,110000);assert.equal(h.parts[0].label,"خدمات الاتصالات");
  const row:StatementEntry={id:4,at:"2026-12-14",kind:"telecom_hold",role:"supervisor",section:"telecom",direction:"reservation",
    amount:-110000,balance_before:200000,balance_after:90000,order_id:null,order_no:null,ref_id:null,reference:detail.ref,reason:null,telecom:detail};
  assert.match(statementText(row,false).reason!,/09••••1234/);
  assert.deepEqual(statementText(row,true),{title:"حجز · تعبئة MTN Cash · #347",reason:"معلّقة"});
});
