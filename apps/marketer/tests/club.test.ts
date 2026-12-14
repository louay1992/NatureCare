import assert from "node:assert/strict";
import test from "node:test";
import {clubRewards,clubLevel,goalClaimAction,offerBadge,offerBadges,rewardProgress,stockLine,validRecipient} from "../src/live/storefront/club.ts";
import type {Goal,Programme,Reward} from "../src/live/programme.ts";
const reward:Reward={id:"one",name:"حقيبة",description:"أدوات عرض",kind:"gift",category:"sales",points:100,cash:0,quantity:1};
const programme:Programme={available:50,expiring:0,debt:0,goals:[],lots:[],claims:[],rewards:[reward,{...reward,id:"small",points:20},{...reward,id:"sold",points:10,quantity:0}],favourites:["one"],level_points:600,tiers:[{id:1,title:"بداية",threshold:0,benefits:""},{id:2,title:"متألقة",threshold:500,benefits:""},{id:3,title:"محترفة",threshold:1500,benefits:""}]};
test("club filters treat availability, proximity, categories, favourites and search independently",()=>{assert.deepEqual(clubRewards(programme,"available").map(r=>r.id),["small"]);assert.deepEqual(clubRewards(programme,"near").map(r=>r.id),["one"]);assert.equal(clubRewards(programme,"sales").length,3);assert.equal(clubRewards(programme,"product").length,0);assert.deepEqual(clubRewards(programme,"favourites").map(r=>r.id),["one"]);assert.equal(clubRewards(programme,"all","غير موجود").length,0);});
test("level uses net earned progress independently of remaining redemption balance",()=>{const before=clubLevel(programme),after=clubLevel({...programme,available:0});assert.equal(before.current?.title,"متألقة");assert.equal(before.next?.title,"محترفة");assert.equal(before.progress,.1);assert.deepEqual(before,after);assert.equal(clubLevel({...programme,level_points:2000}).progress,1);assert.equal(clubLevel({...programme,tiers:[]}).current,undefined);assert.equal(rewardProgress(300,reward),1);assert.equal(rewardProgress(-1,reward),0);});
test("gift recipient requires valid contact digits and a real address",()=>{assert.equal(validRecipient("Mira","0933000000","Test street"),true);assert.equal(validRecipient("Mira","+963933000000","Test street"),true);assert.equal(validRecipient("Mira","abc","Test street"),false);assert.equal(validRecipient("Mira","0933000000",""),false);});

test("clearing a rejected/cancelled challenge claim restores the claim action within its 14-day window", () => {
  const end = Date.parse("2026-12-01T12:00:00+03:00");
  const goal: Goal = { id: "goal", title: "إنجاز الشهر", reward: "حقيبة", target: 5, progress: 5,
    ends_at: new Date(end).toISOString(), eligible: true, prize: reward, claim_id: "previous-claim" };
  assert.equal(goalClaimAction(goal, end), "track");
  const refreshed = { ...goal, claim_id: null };
  assert.equal(goalClaimAction(refreshed, end + 14 * 86400000 - 1), "claim");
  assert.equal(goalClaimAction(refreshed, end + 14 * 86400000), null);
  assert.equal(goalClaimAction({ ...refreshed, eligible: false }, end), null);
  assert.equal(goalClaimAction({ ...refreshed, winner_available: false }, end), null);
  assert.equal(goalClaimAction({ ...goal, winner_available: false }, end), "track");
  assert.equal(goalClaimAction({ ...refreshed, progress: 4 }, end), null);
  assert.equal(goalClaimAction({ ...refreshed, prize: null }, end), null);
  assert.equal(goalClaimAction({ ...refreshed, ends_at: "invalid" }, end), null);
  assert.equal(goalClaimAction(undefined, end), null, "a goal removed by the server cannot be claimed from an open sheet");
});

test("the public club response needs none of the removed administration fields", () => {
  const publicData: Programme = { ...programme, target: reward,
    claims: [{ id: "rejected", reward_name: reward.name, cost: 0, state: "rejected", stage: "rejected",
      created_at: "2026-12-01T00:00:00Z", events: [{ stage: "rejected", at: "2026-12-01T01:00:00Z" }] }],
    goals: [{ id: "goal", title: "هدف", reward: reward.name, progress: 5, target: 5,
      ends_at: "2026-12-01T00:00:00Z", prize: reward, claim_id: null }],
  };
  assert.equal(clubRewards(publicData, "all").length, 3);
  assert.equal(goalClaimAction(publicData.goals[0], Date.parse("2026-12-02T00:00:00Z")), "claim");
  // Refresh replaces the server list; the old rejected claim is retained only in history.
  const refreshed = { ...publicData, goals: [] };
  assert.equal(refreshed.goals.length, 0);
  assert.equal(refreshed.claims[0].events?.[0].stage, "rejected");
});

test("store tags: only known badges, and the stock line is the real remaining quantity", () => {
  assert.equal(offerBadge({ badge: "featured" }), "featured");
  assert.equal(offerBadge({ badge: "sale" as never }), null, "an unknown badge from a newer server is ignored");
  assert.equal(offerBadge({}), null);
  assert.deepEqual(Object.values(offerBadges).map((b) => b.label), ["مميّز", "جديد", "كمية محدودة"]);
  assert.deepEqual([0, 1, 2, 3, 10, 11].map(stockLine), ["نفدت الكمية حالياً", "بقيت قطعة واحدة فقط", "بقيت قطعتان فقط", "بقيت 3 قطع فقط", "بقيت 10 قطع فقط", "بقيت 11 قطعة"]);
  assert.deepEqual(clubRewards({ ...programme, rewards: [{ ...reward, id: "b", sort_order: 20 }, { ...reward, id: "a", sort_order: 10 }] }, "all").map((r) => r.id), ["b", "a"], "the server order is kept");
});
