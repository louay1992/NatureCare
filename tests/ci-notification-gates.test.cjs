const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const text=fs.readFileSync(path.join(__dirname,'../.github/workflows/notifications.yml'),'utf8');
function job(name) {
  const marker=`\n  ${name}:\n`;
  assert.ok(text.includes(marker));
  return text.split(marker)[1].split(/\n  [a-z][a-z-]+:\n/)[0];
}
function runGate(name,env) {
  const block=job(name);
  assert.match(block,/if: always\(\)/,'the required check must report even after dependency failure or cancellation');
  const command=block.match(/        run: (.+)/)[1];
  const result=spawnSync('bash',['-c',command],{encoding:'utf8',env:{...process.env,...env}});
  return result.status;
}

test('the existing notifications check requires both the project check and all test shards to succeed',()=>{
  assert.match(job('notifications'),/needs: \[project-check, node-tests, partner-tests\]/);
  const results=(project,tests)=>({RESULTS:JSON.stringify({'project-check':{result:project},'node-tests':{result:tests}})});
  assert.equal(runGate('notifications',results('success','success')),0);
  for(const state of ['failure','cancelled','skipped']) {
    assert.notEqual(runGate('notifications',results(state,'success')),0);
    assert.notEqual(runGate('notifications',results('success',state)),0);
  }
});

test('the existing browser check rejects failed, skipped or cancelled journey groups',()=>{
  assert.match(job('browser'),/needs: browser-journeys/);
  assert.equal(runGate('browser',{RESULT:'success'}),0);
  for(const RESULT of ['failure','cancelled','skipped','']) assert.notEqual(runGate('browser',{RESULT}),0);
});

test('the slowest test file runs in a job of its own, which the required check waits for',()=>{
  assert.ok(job('partner-tests').includes('run: node --test --test-concurrency=1 tests/ads-partner-funding.test.cjs'));
});

test('Node shards retain the complete npm test file glob and serial execution within each shard',()=>{
  const block=job('node-tests');
  assert.match(block,/fail-fast: false/);
  // Every group from 1 to the last, and the same count in the name, the list and the command: a gap would leave tests out.
  const shards=block.match(/shard: \[([\d, ]+)\]/)[1].split(', ').map(Number);
  assert.deepEqual(shards,Array.from({length:32},(_,i)=>i+1));
  assert.ok(block.includes('name: notification tests (${{ matrix.shard }}/32)'));
  // Every test file except the catalogue suites, which run in short groups of their own in the `catalogue` job of
  // «Commerce foundation validation» and would push a shard past its eight minutes.
  assert.ok(block.includes("node --test --test-concurrency=1 --test-shard=${{ matrix.shard }}/32 $(ls tests/*.test.cjs | grep -vE '^tests/(catalogue-|ads-partner-funding)')"));
  assert.doesNotMatch(block,/continue-on-error/);
  assert.match(job('browser-journeys'),/fail-fast: false/);
});
