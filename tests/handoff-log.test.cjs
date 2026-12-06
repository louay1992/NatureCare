const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

// The project log is one file per entry in docs/handoff/ from 6 December 2026 (owner's decision on PR #202): every
// agent used to add its entry at the top of docs/agent-handoff.ar.md, so each merge into main conflicted with every open
// pull request on that one place, and a conflicting pull request runs no checks. Separate files never collide.

const root=path.join(__dirname,'..');
const dir=path.join(root,'docs/handoff');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');
const entries=()=>fs.readdirSync(dir).filter((name)=>name!=='README.ar.md');

test('each entry is its own file, named so that the newest sorts last', () => {
  assert.ok(fs.existsSync(path.join(dir,'README.ar.md')),'the rules of the log sit beside it');
  const names=entries();
  assert.ok(names.length>0);
  for (const name of names) {
    const m=/^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})-(claude|chatgpt|owner)-[a-z0-9]+(?:-[a-z0-9]+)*\.ar\.md$/.exec(name);
    assert.ok(m,name+': YYYY-MM-DD-HHMM-<agent>-<slug>.ar.md, in UTC');
    const [,y,mo,d,h,mi]=m;
    const when=new Date(Date.UTC(+y,+mo-1,+d,+h,+mi));
    assert.equal(when.getUTCMonth()+1,+mo,name+': a real date');
    assert.ok(+h<24&&+mi<60,name+': a real time');
    const text=read(`docs/handoff/${name}`);
    assert.match(text,new RegExp(`^# ${y}-${mo}-${d} · (Claude|ChatGPT|المالك) · `),name+': the title line says the date and the agent');
    for (const part of ['**ما تغيّر:**','**ما مسّ الإنتاج:**','**ما بقي:**']) assert.ok(text.includes(part),`${name}: ${part}`);
  }
});

test('the old single log is the archive and points to the new one', () => {
  const head=read('docs/agent-handoff.ar.md').split('\n').slice(0,12).join('\n');
  assert.match(head,/أرشيف/);
  assert.ok(head.includes('docs/handoff/'),'the archive sends new entries to docs/handoff/');
});

test('the rules every agent reads name the new place', () => {
  for (const file of ['AGENTS.md','CLAUDE.md','docs/working-rules.ar.md','docs/project-map.ar.md']) {
    assert.ok(read(file).includes('docs/handoff/'),file);
  }
  assert.doesNotMatch(read('AGENTS.md'),/entry at the top of `docs\/agent-handoff\.ar\.md`/);
  assert.doesNotMatch(read('docs/working-rules.ar.md'),/مدخلاً في أعلى `docs\/agent-handoff\.ar\.md`/);
});
