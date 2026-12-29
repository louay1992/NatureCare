// The build takes the whole-line notes out of the console's scripts (scripts/console-notes.cjs). A line of a template literal
// that starts with // looks the same and is text of the page: the build must stop there instead of cutting it.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {withoutNotes}=require('../scripts/console-notes.cjs');

test('whole-line notes go, their lines stay, and what follows code stays',()=>{
 assert.deepEqual(withoutNotes({'console-a.js':'// one\nconst a=1; // two\n  // three\nexport {a};\n'}),{'console-a.js':'\nconst a=1; // two\n\nexport {a};\n'});
});
test('a line that starts with // inside a template literal stops the build, by its file and line',()=>{
 for(const text of ['const a=`\n//cdn.example/x.js\n`;\n','const a=`${1}\n  // ${2}\n`;\n','const a=\'b\\\n//c\';\n'])
  assert.throws(()=>withoutNotes({'console-ok.js':'// fine\n','console-bad.js':text}),/console-bad\.js:2/);
});
test('a note inside an expression of a template literal is a note',()=>{
 assert.deepEqual(withoutNotes({'console-a.js':'const a=`${\n // why\n 1}`;\n'}),{'console-a.js':'const a=`${\n\n 1}`;\n'});
});
