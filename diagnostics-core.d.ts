export function safeToken(v: unknown, fallback?: string): string;
export function technicalStack(v: unknown): string;
export function normalizeDiagnostic(v: any): any;
export type Reporter = {capture(error: unknown,details?: Record<string,unknown>): string|null;flush():Promise<void>;ready:Promise<void>;identify(id:string|null):void;context(value:{route?:string;operation?:string}):void;stop():void;status():{pending:number;dropped:number;loaded:boolean}};
export function createReporter(options:{storage:{getItem(k:string):Promise<string|null>;setItem(k:string,v:string):Promise<unknown>};info:Record<string,unknown>;send:(event:any,actor:string|null)=>Promise<unknown>;events?:any;persist?:(event:any)=>void}):Reporter;
export function observeGlobals(reporter:Reporter,target?:any):()=>void;
