import type {Plate} from "./sceneModel";
export function mountPlates(art:HTMLCanvasElement,field:HTMLCanvasElement,onSeen:()=>void): {stop():void; update(options:Plate):void};
