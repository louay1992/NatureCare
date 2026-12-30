// The address of an open record: its section and its own id, «#orders/<id>». Only that: an address is kept in the browser's
// history and sent to others, so it never holds a name, a phone or what was searched for. A new kind of record is one line here
// and one in `LINKED` of console-app.js, which opens it.
const KINDS={order:['orders','الطلب'],product:['catalogue','المنتج'],team:['teams','الفريق'],person:['staff','الحساب'],
 followup:['followups','المتابعة'],transfer:['transfers','المناقلة'],decision:['decisions','طلب القرار'],round:['rounds','كشف الجولة'],
 pickup:['pickups','طلب القبض'],creq:['captain-requests','طلب التأكيد'],'peer-cash':['peer-cash','العملية'],'peer-stock':['peer-stock','العملية'],
 deposit:['investments','طلب الإيداع']};
const OF=Object.fromEntries(Object.entries(KINDS).map(([kind,[section]])=>[section,kind]));
const ID=/^[A-Za-z0-9_-]{1,64}$/;

/** The section a record belongs to and what it is called: {section, name}, or null for one that has no address. */
export const recordKind=record=>{const [section,name]=KINDS[record?.kind]||[];return section?{section,name}:null;};
/** «#orders/<id>», «#staff/captain/<id>» (a person's id is one of its role). '' for what has no address. */
export function recordHash(record){
 const of=recordKind(record),parts=record?.kind==='person'?[record.role,record.id]:[record?.id];
 return of&&parts.every(part=>ID.test(part??''))?'#'+[of.section,...parts].join('/'):'';
}
/** What an address says: its section, the record in it or null, and whether something follows the section that is no record. */
export function readAddress(hash=''){
 const [route,...parts]=String(hash).replace(/^#/,'').split('/'),kind=OF[route],person=kind==='person';
 const record=kind&&parts.length===(person?2:1)&&parts.every(part=>ID.test(part))?{kind,...person&&{role:parts[0]},id:parts.at(-1)}:null;
 return {route,record,cut:!record&&parts.length>0};
}
