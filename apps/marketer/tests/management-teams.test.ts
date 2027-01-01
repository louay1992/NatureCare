import test from "node:test";
import assert from "node:assert/strict";
import { activity, bands, countLabel, defaultFilter, deltas, inArea, matchesTeam, measure, normalized, productOptions,
  resolveOrderSearch, ruleText, select, teamTitle, valueText } from "../src/live/management/teams/directory.ts";
import { interpret } from "../src/live/management/teams/questions.ts";
import type { ScopeTeam } from "../src/live/management/scopeData.ts";

const teams:ScopeTeam[]=Array.from({length:100},(_,i)=>{
  const members=i<94?10:0, sales=i<73?(73-i)*10000:0, n=1470+i;
  const current={sales,personal:i*2000,active:i<73?5:0,delivered:i<73?6:0,orders:i<79?6:0,contests:i%4,
    privateDelivered:i%3===0?0:1,
    products:[{id:"p30",name:"سيروم فيتامين سي ٣٠ مل",quantity:i===5?12:0,sales:i===5?6000:0,personalSales:i*5,personalQuantity:i},
      {id:"p50",name:"سيروم فيتامين سي ٥٠ مل",quantity:i===2?30:0,sales:i===2?15000:0,personalSales:15,personalQuantity:3}]};
  return {id:"t"+i,name:i===5?"الفريق ألف وأربع مائة وخمس وسبعون":"الفريق "+n,number:n,
    kind:i===0?"own":i<20?"direct":"via",supervisorId:"s"+i,supervisorName:i===5?"ليان حمزة":"المشرفة "+n,
    managerId:i<20?"g":i<80?"r":"n",managerName:i<20?"هديل":i<80?"رنا":"نور",
    members,open:i>=73&&i<79?1:0,late:i===76?1:0,lastDelivery:null,current,
    previous:{...current,sales:i===12?980000:0,active:3,products:[]}};
});
const q=defaultFilter();
const options=productOptions(teams);
test("100 permitted teams split into disjoint activity groups independent of private turnover",()=>{
  assert.deepEqual(bands[0].map(a=>select(teams,{...q,activity:a,include:true}).length),[73,6,15,6]);
  assert.equal(bands[1].map(a=>select(teams,{...q,activity:a}).length).reduce((n,v)=>n+v),100);
  assert.equal(activity(teams[0],true),"teamOnly");
  assert.equal(activity(teams[4],true),"both");
  assert.equal(activity(teams[76],true),"ownOnly");
  assert.equal(activity(teams[96],true),"neither");
  assert.equal(countLabel(100,false),"١٠٠ فريق");
  assert.equal(countLabel(2,true),"مشرفتان");
});
test("Arabic, Persian, Latin, long names and managers all use the same scoped search",()=>{
  for(const text of ["١٤٧٥","رقم الفريق 1475","الفريق رقم ۱۴۷۵","الفريق الف و أربع مائة و خمس و سبعون",
      "الفريق ألف وأربعمئة وخمسة وسبعين","ليان حمزه"]) {
    assert.deepEqual(select(teams,{...q,text}).map(x=>x.team.id),["t5"],text);
  }
  assert.equal(matchesTeam(teams[5],"١٤٧"),false);
  assert.equal(teamTitle(teams[5]),"الفريق ١٤٧٥");
  assert.equal(normalized("رَنَا"),"رنا");
  assert.equal(select(teams,{...q,text:"رنا"}).length,60);
  assert.deepEqual(select(teams.slice(40),{...q,text:"1475"}),[]);
});
test("subordinate scope counts once, comparison does not widen assignments and missing rates rank last",()=>{
  const via=select(teams,{...q,area:"via",manager:"r"});
  assert.equal(via.length,60);
  assert.equal(new Set(via.map(row=>row.team.id)).size,60);
  assert.equal(inArea(teams[21],{...q,area:"direct",manager:"r"}),false);
  assert.equal(select(teams,{...q,asc:true,sort:"rate"}).at(-1)?.data.rate,null);
  assert.equal(select(teams,{...q,sort:"growth",asc:true})[0].team.id,"t12");
  assert.equal(select(teams,defaultFilter(true))[0].team.id,"t99");
  const cases=select(teams,{...q,conditions:[{metric:"late",op:"gt",value:0},{metric:"sales",op:"eq",value:0}]});
  assert.deepEqual(cases.map(x=>x.team.id),["t76"]);
  const changes=deltas(teams,cases,["t5","revoked"]);
  assert.deepEqual(changes.entered.map(t=>t.id),["t76"]);
  assert.deepEqual(changes.left.map(t=>t.id),["t5"]);
});
test("selected product, total and supervisor data remain independent, including the previous period",()=>{
  const chosen=measure(teams[5],{...q,products:["p30"],include:true});
  assert.equal(chosen.current.sales,teams[5].current.sales+teams[5].current.personal);
  assert.equal(chosen.current.quantity,12);
  assert.equal(chosen.current.personalQuantity,5);
  assert.equal(chosen.current.productSales,6000);
  assert.equal(chosen.current.personalSales,25);
  assert.equal(chosen.previous.productSales,0);
  assert.equal(select(teams,{...q,products:["p30"],sort:"quantity"})[0].team.id,"t5");
  assert.equal(select(teams,{...q,products:["p50"],sort:"quantity"})[0].team.id,"t2");
  assert.equal(valueText("sales",700,true),"••••");
  assert.doesNotMatch(ruleText({metric:"personalSales",op:"gt",value:50000},true),/50/);
});
test("Warda confirms the target, package and threshold and refuses ambiguous or unavailable sizes",()=>{
  const branch={...q,manager:"r"};
  const reply=interpret("الفرق التي تجاوزت ١٠ قطع سيروم ٣٠ مل",branch,false,options);
  assert.ok("filter" in reply);
  assert.equal(reply.filter.manager,"r");
  assert.deepEqual(reply.filter.products,["p30"]);
  assert.deepEqual(reply.filter.conditions,[{metric:"quantity",op:"gt",value:10}]);
  assert.equal(select(teams,reply.filter).length,0);
  assert.equal(select(teams,{...reply.filter,manager:undefined}).length,1);
  const person=interpret("المشرفات اللواتي بعن سيروم ٣٠ مل دون فريقهن",q,false,options);
  assert.ok("filter" in person);
  assert.equal(person.people,true);
  assert.deepEqual(person.filter.conditions,[{metric:"personalQuantity",op:"gt",value:0},{metric:"quantity",op:"eq",value:0}]);
  for(const text of ["الفرق التي باعت سيروم ١٠٠ مل","الفرق التي باعت سيروم","ما هو الطقس"]) {
    assert.ok("error" in interpret(text,q,false,options),text);
  }
});

test("order search distinguishes an explicit order, a named team and a scoped query",()=>{
  assert.deepEqual(resolveOrderSearch(teams,"١٤٧٥"),{teamId:"t5",search:""});
  assert.deepEqual(resolveOrderSearch(teams,"الفريق ألف وأربعمئة وخمسة وسبعين"),{teamId:"t5",search:""});
  assert.deepEqual(resolveOrderSearch(teams,"طلب رقم ١٤٧٥"),{teamId:undefined,search:"طلب رقم 1475"});
  assert.deepEqual(resolveOrderSearch(teams,"١٤٧٥","t2"),{teamId:"t2",search:"1475"});
});
