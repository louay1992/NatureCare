// Every invocation is a review location. This only inventories source, never
// presumes that a screen has actually been exercised or approved visually.
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const root=path.resolve(__dirname,"../../src");
const locations=[];
const sources=fs.readdirSync(root,{recursive:true}).filter(n=>n.endsWith(".tsx")).sort();
for(const file of sources){
 const tree=ts.createSourceFile(file,fs.readFileSync(path.join(root,file),"utf8"),ts.ScriptTarget.Latest,false,ts.ScriptKind.TSX);
 function visit(node){
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   const name=node.tagName.getText(tree);
   if(/(Sheet|Modal|Room|Window|Overlay|Dialog|Drawer|Popover|Viewer|Panel|Lightbox|Menu|Screen|Transition|ScreenSwap|Landing|TabPane|LayerArrival|Stack|Wizard|Toast|Backdrop|Portal)$/.test(name)){
    locations.push({name,source:file.split(path.sep).join("/"),line:tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1});
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);
}
if(!locations.length) throw Error("empty motion audit");
process.stdout.write(JSON.stringify({files:sources.length,locations},null,2)+"\n");
