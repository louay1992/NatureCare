// The console's letter shortcuts whatever the keyboard writes (console-shell.js pressed).
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');

test('a shortcut answers to its letter, and to its place under another alphabet',async()=>{
 const {pressed}=await import(pathToFileURL(path.join(__dirname,'..','console-shell.js')).href);
 const press=(key,code)=>({key,code});
 assert.equal(pressed(press('k','KeyK'),'k'),true);
 assert.equal(pressed(press('K','KeyK'),'k'),true);
 // The Arabic layout writes «ن» and «ت» where K and J are.
 assert.equal(pressed(press('ن','KeyK'),'k'),true);
 assert.equal(pressed(press('ت','KeyJ'),'j'),true);
 assert.equal(pressed(press('ت','KeyJ'),'k'),false);
 // Dvorak keeps K elsewhere and has T in its place: the letter decides.
 assert.equal(pressed(press('k','KeyV'),'k'),true);
 assert.equal(pressed(press('t','KeyK'),'k'),false);
 assert.equal(pressed(press('Enter','Enter'),'k'),false);
 assert.equal(pressed({key:undefined,code:''},'k'),false);
});
