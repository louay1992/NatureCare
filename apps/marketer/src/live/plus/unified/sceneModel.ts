import type { SceneId } from "../ambience/catalog";
import type { Ambience } from "../ambience/model";

export const PLATES = {
  snow:"snow", rain:"rain", ramadan:"ramadan", eid_fitr:"fitr", eid_adha:"adha",
  liberation_day:"liberation", mawlid:"mawlid", christmas:"christmas", easter:"easter",
  hijri_new_year:"hijri", new_year:"newyear", mothers_day:"mother", founding:"founding",
  spring:"spring", membership:"member",
} as const satisfies Record<SceneId,string>;

export function sceneModel(a: Ambience | null, quiet:boolean) {
  const key = a ? PLATES[a.scene] : quiet ? "off":"stars";
  return { key, cycle:a?.cycle??key, density:a?.intensity??2, year:a?.year?.toString()??"—",years:a?.years??null };
}
export type Plate = ReturnType<typeof sceneModel> & {
  live:boolean;reduce:boolean;enter:boolean;fromRamadan:boolean;night:boolean;
  tap:number;x:number;y:number;replay:number;
};
export type PlateProps = {options:Plate;onSeen:()=>void};
