import { test } from "node:test";
import assert from "node:assert/strict";
import { assignedFile, destination, versionCode } from "../src/live/AccountDownloadPolicy.ts";

const member = { role: "marketer", membership: "approved", sales_title: null, must_change_password: false };
const chief = { ...member, role:"supervisor", membership:null, supervision:{ state:"active", teams:[{ id:"one" }] } };

test("only the verified current assignment can open her existing Android release", () => {
  assert.equal(destination(member),"marketer");
  assert.equal(destination(chief),"supervisor");
  for (const role of ["marketer","supervisor"] as const) {
    const profile = role === "marketer" ? member : chief;
    const item = assignedFile(role,profile);
    assert.equal(item?.url, "https://github.com/louay1992/NatureCare/releases/download/" + (role === "marketer"
      ? "marketer-v1.9.3/NatureCare-Marketer-1.9.3.apk"
      : "supervisor-v1.1.2/NatureCare-Supervisor-1.1.2.apk"));
    assert.equal(assignedFile(role,role === "marketer" ? chief : member),null);
    for (const bad of [null, {...profile,must_change_password:true},{...profile,must_change_password:undefined},
      {...profile,sales_title:"team"},{...profile,sales_title:undefined},{...profile,role:"unknown"}]) {
      assert.equal(assignedFile(role,bad),null);
    }
  }
  for(const membership of ["pending","blocked",null])assert.equal(destination({...member,membership}),null);
  for(const info of [undefined,{state:"idle",teams:[{id:"1"}]},{state:"active",teams:[]},{state:"active",teams:[{id:" "}]}])
    assert.equal(destination({...chief,supervision:info}),null);
});

test("Arabic, Persian and Latin versions compare by component, not lexical order",()=>{
  assert.equal(versionCode("١٫٩٫٣"),10903);
  assert.equal(versionCode("۱.۱.۲"),10102);
  assert.equal(versionCode("1.10.0"),11000);
  for (const text of ["", "1.01.0", "0.0.1", "1.1", "1.9.3-test", "1.1.200"]) assert.equal(versionCode(text),null);
});
