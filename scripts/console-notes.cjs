// The console's scripts go out without their whole-line notes, a tenth of the first visit. The lines stay, empty, so an error
// still names the line of the source.
// A line of a template literal that starts with // looks the same, and would be cut from the page without a word. The parser
// of Node tells them apart: with «${)}» after its //, a note is still a note, and anything else no longer parses.
const {execFileSync}=require('node:child_process');

const NOTE=/^([ \t]*\/\/).*$/;
// Runs in a Node of its own: the parser of modules stands behind a flag. A file that does not parse is asked line by line.
const PARSE=`const {SourceTextModule}=require('node:vm'),wrong=[],NOTE=${NOTE};
const parses=lines=>{try{new SourceTextModule(lines.join('\\n'));return true;}catch{return false;}},probe=line=>line.replace(NOTE,'$1\${)}');
for(const [name,text] of JSON.parse(require('node:fs').readFileSync(0,'utf8'))){
 const lines=text.split('\\n');if(parses(lines.map(probe)))continue;
 if(!parses(lines)){wrong.push(name+' does not parse');continue;}
 lines.forEach((line,i)=>{if(NOTE.test(line)&&!parses(lines.with(i,probe(line))))wrong.push(name+':'+(i+1));});
}
process.stdout.write(JSON.stringify(wrong));`;

/** {name: text} → the same without whole-line notes. Throws, with file:line, where such a line is not a note. */
function withoutNotes(files){
 const wrong=JSON.parse(execFileSync(process.execPath,['--experimental-vm-modules','--no-warnings','-e',PARSE],{input:JSON.stringify(Object.entries(files)),encoding:'utf8',maxBuffer:1<<26}));
 if(wrong.length)throw new Error('A line that starts with // is not a note there, and the build would cut it from the page: '+wrong.join(', '));
 return Object.fromEntries(Object.entries(files).map(([name,text])=>[name,text.replace(new RegExp(NOTE,'gm'),'')]));
}
module.exports={withoutNotes};
