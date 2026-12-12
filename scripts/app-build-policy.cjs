'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Versioned owner decision: defer Android packages without suppressing server or web acceptance.
const policy = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/app-build-policy.json'), 'utf8'));
if (typeof policy.marketerAndroidBuildsEnabled !== 'boolean') throw Error('Invalid marketer Android build policy');
const enabled = policy.marketerAndroidBuildsEnabled;
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `enabled=${enabled}\n`);
const message = enabled ? 'Marketer Android package builds are enabled.' : 'Marketer Android package builds are deferred by the owner; web and server checks remain enabled.';
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n');
console.log(message);
