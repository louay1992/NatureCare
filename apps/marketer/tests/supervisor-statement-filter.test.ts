import assert from "node:assert/strict";
import test from "node:test";
import { PAGE, supervisorClient, type Rpc } from "../src/live/supervisor/client.ts";
import type { StatementEntry } from "../src/live/supervisor/data";
import { statementPage, statementText } from "../src/live/supervisor/statementFilter.ts";

test("statement sends the direction with each matching cursor and preserves the installed all-entries RPC", async () => {
  const calls: unknown[] = [];
  const rpc: Rpc = async <T,>(name: string, args?: Record<string,unknown>) => {
    calls.push([name,args]);
    return {} as T;
  };
  const all = supervisorClient(rpc).statement;
  await statementPage(all,rpc,"all");
  await statementPage(all,rpc,"out");
  await statementPage(all,rpc,"out",40);
  await statementPage(all,rpc,"in");
  await statementPage(all,rpc,"in",17);
  await statementPage(all,rpc,"all",10);
  assert.deepEqual(calls,[
    ["supervisor_statement",{p_limit:PAGE,p_before:null}],
    ["supervisor_statement_page",{p_limit:PAGE,p_direction:"out",p_before:null}],
    ["supervisor_statement_page",{p_limit:PAGE,p_direction:"out",p_before:40}],
    ["supervisor_statement_page",{p_limit:PAGE,p_direction:"in",p_before:null}],
    ["supervisor_statement_page",{p_limit:PAGE,p_direction:"in",p_before:17}],
    ["supervisor_statement",{p_limit:PAGE,p_before:10}],
  ]);
});

test("a failed filtered read cannot fall back to a partial page of unfiltered results", async () => {
  const fail: Rpc = async () => { throw new Error("offline"); };
  await assert.rejects(statementPage(async () => assert.fail("unexpected all-rows request"),fail,"out"), /offline/);
});

test("private statement hides free text amounts in references and reasons, keeping the server order number", () => {
  const row: StatementEntry = {
    id:8,at:"2026-12-14",kind:"admin_reward",role:"supervisor",section:"admin",direction:"in",amount:800,
    balance_before:0,balance_after:800,order_id:null,order_no:null,ref_id:null,reference:null,reason:"منحة ٨٠٠ ليرة",
  };
  assert.deepEqual(statementText(row,false),{title:"منحة ٨٠٠ ليرة",reason:null});
  assert.deepEqual(statementText(row,true),{title:"الإدارة",reason:null});
  const challenge = {...row,section:"challenge",reference:"تحدي 800 ل.س"};
  assert.deepEqual(statementText(challenge,false),{title:challenge.reference,reason:row.reason});
  assert.deepEqual(statementText(challenge,true),{title:"تحدّي الفريق",reason:null});
  assert.deepEqual(statementText({...row,section:"supervision",order_no:997,reference:"#997"},true),
    {title:"إشراف · #997",reason:null});
});
