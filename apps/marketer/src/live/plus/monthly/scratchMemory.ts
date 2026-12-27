// Session-only. No reward data or account details leave the process. A change
// of geometry always resets both the mask and its sample grid together.
type Scratch = {mask:string;cells:number[];count:number;percent:number};
const session=new Map<string,Scratch>();
export function saveMask(key:string|null,s:Scratch){
 if(!key||!s.count||s.mask.length>96000)return;
 session.delete(key);
 session.set(key,{...s,cells:[...s.cells]});
 if(session.size>12)session.delete(session.keys().next().value!);
}
export function readMask(key:string|null){
 const s=key?session.get(key):undefined;
 return s?{...s,cells:[...s.cells]}:null;
}
export function insideFoil(x:number,y:number,width:number,height:number){
 "worklet";
 return x>=0&&y>=0&&x<=width&&y<=height&&width>0&&height>0;
}
