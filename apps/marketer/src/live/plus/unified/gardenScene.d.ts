export type GardenFrame={index:number;progress:number;variant:number;badge:boolean;reduce:boolean;take:number};
export function mountGarden(root:ShadowRoot):(frame:GardenFrame)=>void;
