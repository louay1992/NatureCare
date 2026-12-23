// Device-only draft data. Never retain bag numbers, prices, phone numbers, order
// objects or a queued action. Rebuild the preview from this captain's current rows.
import type { Order, Snapshot } from "./types.ts";
import type { Prepared } from "./picking.ts";
import { numberBags, packingLines, type PackingDraft } from "./packing.ts";
import { DRAFT_DURATION, freshDraft, keepPlanDraft, planDraftKey, type Notes } from "./plan-draft.ts";

type Context = Pick<Snapshot, "owner"|"captain"|"orders">;
type Piece = {id:string; product:string; key:string; qty:number; checked:number};
export type FieldArchive = {
  scope:string;
  notes:[string,{text:string; expires:number}][];
  pieces:Piece[];
  until:number;
};
export function fieldScope(s: Context, signedIn?: string) {
  return JSON.stringify([1,s.owner,s.captain.id,s.captain.warehouse_id,signedIn||null]);
}
export const fieldKey=(owner:string)=>"private:"+owner+":field-drafts";
const empty:PackingDraft={};

function validKeys(orders:Order[],captain:string) {
  return new Map(orders.filter(o=>o.captain_id===captain &&
    !["delivered","cancelled","returned"].includes(o.status)).map(o=>[o.id,planDraftKey(o)]));
}

export function createFieldDrafts(write:(owner:string,value:FieldArchive|null)=>Promise<void>) {
  let scope="", owner="", revision=0, until=0;
  const notes:Notes = new Map();
  let pieces:Piece[]=[];
  let state={packing:empty, error:false};
  const listeners = new Set<()=>void>();
  function publish(packing:PackingDraft,error=state.error){
    state={packing,error};
    listeners.forEach(f=>f());
  }
  function save() {
    if (!scope) return;
    const seq=++revision;
    const value=(notes.size || pieces.length) ? {scope,notes:[...notes],pieces,until}:null;
    void write(owner,value).then(()=>{
      if(seq===revision && state.error)publish(state.packing,false);
    }).catch(()=>{
      if(seq===revision)publish(state.packing,true);
    });
  }
  function clear(){
    ++revision;
    scope=""; owner=""; until=0; pieces=[]; notes.clear();
    if(state.packing!==empty||state.error)publish(empty,false);
  }
  function expire(now=Date.now()) {
    const before=notes.size;
    for(const [key,n] of notes)if(!freshDraft(n.expires,now))notes.delete(key);
    if(pieces.length && !freshDraft(until,now)){
      pieces=[]; until=0; publish(empty); save();
    }else if(before!==notes.size){publish(state.packing);save();}
  }
  function reconcile(s:Context,prepared:Prepared,now=Date.now(),force=false){
    if (!scope || owner!==s.owner) return;
    if(!notes.size&&!pieces.length){if(force)save();return;}
    const keys=validKeys(s.orders,s.captain.id);
    const valid = new Set(keys.values());
    let changed=force;
    for(const [key,n] of notes){
      if(!valid.has(key)||!freshDraft(n.expires,now)){
        notes.delete(key);changed=true;
      }
    }
    if(pieces.length){
      const orders=s.orders.filter(o=>keys.has(o.id) && o.order_source!=="captain_sale");
      const {bags}=packingLines(orders,numberBags(orders,new Map()),prepared);
      const versions=new Map(orders.map(o=>[o.id,o.content_revision]));
      const lines=new Map([...bags.values()].flat().map(i=>[i.id,i]));
      const next:PackingDraft={};
      const alive=freshDraft(until,now);
      const kept=pieces.filter(p=>{
        const row=lines.get(p?.id);
        if(!alive || !row || Object.hasOwn(next,row.id) || keys.get(row.order)!==p.key ||
          row.product!==p.product || row.qty!==p.qty || row.checked!==p.checked || row.qty<=row.checked)return false;
        next[row.id]={line:row,quantity:row.qty,revision:versions.get(row.order)};
        return true;
      });
      if(kept.length!==pieces.length)changed=true;
      pieces=kept;
      if(!kept.length)until=0;
      if(changed || !Object.keys(state.packing).length)publish(kept.length?next:empty);
    }
    if(changed)save();
  }
  return {
    subscribe(cb:()=>void){listeners.add(cb);return ()=>{listeners.delete(cb);};},
    snapshot:()=>state,
    matches:(id:string)=>scope===id,
    clear, expire, reconcile,
    open(id:string,s:Context,prepared:Prepared,value:FieldArchive|null,now=Date.now()){
      clear();
      scope=id;owner=s.owner;
      if(!value)return;
      if(value.scope!==scope||!Array.isArray(value.notes)||!Array.isArray(value.pieces)){
        save();return;
      }
      for(const entry of value.notes.slice(-16)){
        if(Array.isArray(entry)&&typeof entry[0]==="string"&&typeof entry[1]?.text==="string"
          &&entry[1].text.trim()&&entry[1].text.length<=200)notes.set(entry[0],entry[1]);
      }
      pieces=value.pieces;until=value.until;
      reconcile(s,prepared,now,notes.size!==value.notes.length);
    },
    read(key:string,now=Date.now()){
      const n=notes.get(key);
      return n&&freshDraft(n.expires,now)?n.text:undefined;
    },
    note(o:Order,text:string,now=Date.now()){
      if(!scope)return;
      keepPlanDraft(planDraftKey(o),text,now,notes);
      save();
    },
    pack(draft:PackingDraft,orders:Order[],now=Date.now()){
      if(!scope)return;
      const keys=new Map(orders.map(o=>[o.id,planDraftKey(o)]));
      pieces=Object.values(draft).map(({line:l})=>({
        id:l.id,product:l.product,key:keys.get(l.order)||"",qty:l.qty,checked:l.checked,
      }));
      until=pieces.length?now+DRAFT_DURATION:0;
      publish(pieces.length?draft:empty);
      save();
    }
  };
}
