'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Versioned owner decision: defer Android packages without suppressing server or web acceptance.
const policy = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/app-build-policy.json'), 'utf8'));
if (typeof policy.marketerAndroidBuildsEnabled !== 'boolean') throw Error('Invalid marketer Android build policy');
// A web-only delivery is scoped to one PR and its merge title. It never
// suppresses device acceptance, other deliveries or an explicit dispatch.
function webOnlyCandidate(env) {
  const number = policy.webOnlyCandidatePR;
  if (!Number.isSafeInteger(number) || number <= 0 || env.GITHUB_WORKFLOW !== 'Build connected marketer APK') return false;
  if (env.GITHUB_EVENT_NAME === 'pull_request') return env.GITHUB_REF === 'refs/pull/' + number + '/merge';
  if (env.GITHUB_EVENT_NAME !== 'push' || env.GITHUB_REF !== 'refs/heads/main') return false;
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const title = (event.head_commit?.message || '').split('\n', 1)[0].trim();
  return title.endsWith(' (#' + number + ')');
}
const webOnly = webOnlyCandidate(process.env);
const enabled = policy.marketerAndroidBuildsEnabled && !webOnly;
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `enabled=${enabled}\n`);
const message = webOnly ? 'Web-only delivery. No Android release candidate for this PR or its merge.' : enabled ? 'Marketer Android package builds are enabled.' : 'Marketer Android package builds are deferred by the owner; web and server checks remain enabled.';
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n');
console.log(message);
