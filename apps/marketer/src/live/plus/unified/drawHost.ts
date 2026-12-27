import type { DrawState, drawRequest } from "./drawApi";
export type DrawProps={state:DrawState;mute:boolean;reduce:boolean;hidden:boolean;
  endDraw:(destination?:string)=>void;sound:(key:string)=>void;drawRequest:typeof drawRequest};
