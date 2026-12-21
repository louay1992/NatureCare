const {test}=require('node:test');
const assert=require('node:assert/strict');
const settings=require('../.claude/settings.json');

test('the project settings run Probity, the guard and the type check, and keep both Supabase connectors',()=>{
 const covers=(event,script,tools)=>{
  const entry=(settings.hooks[event]??[]).find(x=>x.hooks.some(h=>h.command.includes(script)));
  assert.ok(entry,script);for(const tool of tools)assert.match(tool,new RegExp('^(?:'+entry.matcher+')$'),script);
 };
 covers('PreToolUse','@nizos/probity',['Bash','Write','Edit']);
 covers('PreToolUse','scripts/claude/hook-guard.cjs',['Bash','Write','Edit','mcp__github__merge_pull_request']);
 covers('PostToolUse','scripts/claude/hook-typecheck.cjs',['Write','Edit']);
 // One is production and the other the preview (docs/project-map.ar.md): neither is a duplicate.
 assert.ok(!(settings.permissions?.deny??[]).some(rule=>/supabase/i.test(rule)));
});
