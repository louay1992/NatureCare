// NC355-GOOGLE-01: the supervisor app links Google from her own «حسابي», the same row the marketer has in «الملف والأمان»
// (GoogleAccount.tsx): linked on the device and returned to the app, so a later sign-in with Google opens her account.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file: string) => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
const account = read("live/supervisor/AccountTab.tsx");

test("her account offers the Google row before sign-out, after her leader sections", () => {
  assert.match(account, /import \{ GoogleAccount \} from "\.\.\/screens\/GoogleAccount"/);
  const row = account.indexOf("<GoogleAccount"), leader = account.indexOf('testID="leader-entry"'), out = account.indexOf('testID="supervisor-logout"');
  assert.ok(row > 0, "the Google row is shown");
  assert.ok(leader < row && row < out, "between her leader sections and sign-out");
});

test("the leader shortcut stays with team actions, before even the first page of notices", () => {
  const actions = account.indexOf("<TeamActions ");
  const leader = account.indexOf('testID="leader-entry"');
  const feed = account.indexOf('title="إشعاراتي"');
  assert.ok(actions >= 0 && actions < leader && leader < feed);
  assert.match(account.slice(leader, feed), /onPress=\{openLeader\}/);
});
