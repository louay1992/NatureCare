import test from "node:test";
import assert from "node:assert/strict";
import type { Notice } from "../src/live/storefront/activity.ts";
import { hasNoticeDestination, noticeActionLabel, noticeCategory, noticeTarget } from "../src/live/storefront/noticePresentation.ts";

test("one-way announcements stay in the shared team category and open that exact revision after mark-all", () => {
  const post: Notice = { id:"notice",kind:"system",title:"إعلان من مشرفة الفريق",body:"",created_at:"2026-12-14",
    team_announcement:"v2",read_at:"2026-12-14" };
  assert.equal(noticeCategory(post),"team");
  assert.ok(hasNoticeDestination(post));
  const target = noticeTarget(post);
  assert.deepEqual(target,{kind:"announcement",revision:"v2"});
  assert.equal(noticeActionLabel(target,post),"فتح إعلان الفريق");
  assert.equal(noticeTarget({...post,team_announcement:null}),undefined);
  assert.equal(noticeTarget({...post,team_announcement:null,chat_thread:"t"})?.kind,"chat");
});
