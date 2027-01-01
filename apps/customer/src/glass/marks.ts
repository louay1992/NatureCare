/** Keep pre-Glass saved IDs readable, and never let a shade change erase another shade. */
export type SavedChoices = { saved: string[]; options?: Record<string,string>; variants?: Record<string,string[]> };
export function choicesFor(m:SavedChoices,id:string):string[] {
  const a=m.variants?.[id];
  return a?.length?a:m.options?.[id]?[m.options[id]]:[];
}
export function marked(m:SavedChoices,id:string,option?:string) {
  const choices=choicesFor(m,id);
  return m.saved.includes(id) && (!option || !choices.length || choices.includes(option));
}
export function changeMark<T extends SavedChoices>(m:T,id:string,option?:string,max=200):T {
  const before=choicesFor(m,id);
  const next=option && before.includes(option)?before.filter(x=>x!==option):option?[option,...before]:[];
  const keep=option ? next.length>0 : !m.saved.includes(id);
  const saved=keep ? m.saved.includes(id)?m.saved:[id,...m.saved].slice(0,max) : m.saved.filter(k=>k!==id);
  const variants=Object.fromEntries(saved.flatMap(k=>{
    const list=k===id?next:choicesFor(m,k);return list.length>1?[[k,list]]:[];
  }));
  const options=Object.fromEntries(saved.flatMap(k=>{
    const v=k===id?next[0]:choicesFor(m,k)[0];return v?[[k,v]]:[];
  }));
  const result={...m,saved,variants,options};
  if(!Object.keys(options).length)delete (result as SavedChoices).options;
  if(!Object.keys(variants).length)delete (result as SavedChoices).variants;
  return result;
}
