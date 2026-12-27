import { sceneIds, sceneEntry, type SceneId } from "../ambience/catalog";
import type { Ambience } from "../ambience/model";

export const all=["stars","off",...sceneIds] as const;
export const title=(key:typeof all[number])=>key==="stars"?"لمعة النجوم":key==="off"?"هادئة":sceneEntry(key).name;
export function sceneFor(key:SceneId, name:string,density:1|2|3,actual:Ambience|null):Ambience{
 const year=key==="hijri_new_year"?Number(new Intl.DateTimeFormat("en-u-ca-islamic",{year:"numeric",timeZone:"Asia/Damascus"}).formatToParts(new Date()).find(p=>p.type==="year")?.value):Number(new Intl.DateTimeFormat("en",{year:"numeric",timeZone:"Asia/Damascus"}).format(new Date()));
 if(actual?.scene===key)return {...actual,intensity:density};
 return {scene:key,cycle:"sample-"+key,layer:key==="rain"||key==="snow"?"weather":"occasion",title:null,subtitle:null,greeting:null,firstName:name.split(" ")[0]||null,story:[],until:null,year:Number.isFinite(year)?year:null,years:null,intensity:density};
}
