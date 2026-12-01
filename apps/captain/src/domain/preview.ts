export type PreviewPhase = "idle" | "checking" | "downloading" | "current" | "ready" | "restarting" | "error";
export type PreviewState = {phase:PreviewPhase;message:string};
export type PreviewDriver = {
  enabled():boolean;
  check():Promise<{isAvailable:boolean;isRollBackToEmbedded?:boolean}>;
  fetch():Promise<{isNew:boolean;isRollBackToEmbedded?:boolean}>;
  pending():boolean;
  reload():Promise<void>;
  locked?():boolean;
};
// Download and apply are deliberately different actions. No update can interrupt a transaction.
export class PreviewController {
  private value:PreviewState={phase:"idle",message:"التحديثات السريعة جاهزة؛ اجلب آخر تعديل"};
  private listeners=new Set<()=>void>();
  private pendingUpdate=false;
  private locked=false;
  private driver:PreviewDriver;
  constructor(driver:PreviewDriver) {this.driver=driver;}
  snapshot=()=>this.value;
  setPending(pending:boolean){this.pendingUpdate=pending;}
  setLocked(locked:boolean){this.locked=locked;}
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  private set(phase:PreviewPhase,message:string){this.value={phase,message};this.listeners.forEach(listener=>listener());}
  async check(){
    if(["checking","downloading","ready","restarting"].includes(this.value.phase))return;
    if(!this.driver.enabled()){this.set("error","الفحص متاح داخل APK المعاينة فقط");return;}
    if(this.driver.pending()||this.pendingUpdate){this.set("ready","المعاينة جاهزة؛ احفظ عملك قبل تطبيقها");return;}
    this.set("checking","جارٍ فحص التعديلات المتوافقة…");
    try{
      const result=await this.driver.check();
      if(!result.isAvailable&&!result.isRollBackToEmbedded){this.set("current","هذه أحدث معاينة متوافقة مع نسختك");return;}
      this.set("downloading","جارٍ تنزيل المعاينة؛ يمكنك متابعة العمل");
      const fetched=await this.driver.fetch();
      if(!fetched.isNew&&!fetched.isRollBackToEmbedded&&!this.driver.pending()&&!this.pendingUpdate)throw Error("No update downloaded");
      this.set("ready","المعاينة جاهزة؛ احفظ عملك قبل تطبيقها");
    }catch{this.set("error","تعذّر جلب المعاينة؛ تحقق من الإنترنت وأعد المحاولة");}
  }
  async restart(){
    if(this.value.phase!=="ready"||this.locked||this.driver.locked?.())return;
    this.set("restarting","جارٍ فتح المعاينة الجديدة…");
    try{await this.driver.reload();}
    catch{this.set("ready","تعذّر إعادة الفتح؛ احفظ عملك وحاول مجدداً");}
  }
}

/** Tracks API flights independently of the page that started them, including after navigation. */
export class PreviewOperations {
  private count=0;
  private listeners=new Set<()=>void>();
  snapshot=()=>this.count;
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  private change(amount:number){this.count+=amount;this.listeners.forEach(listener=>listener());}
  async run<T>(work:()=>Promise<T>):Promise<T>{
    this.change(1);
    try{return await work();}finally{this.change(-1);}
  }
}
// Preview applies conservatively wait for reads too. Official API methods remain untouched.
export function guardPreviewApi<T extends object>(api:T,operations:PreviewOperations):T{
  return new Proxy(api,{get(target,key,receiver){
    const value=Reflect.get(target,key,receiver);
    return typeof value==="function"?(...args:unknown[])=>operations.run(()=>Reflect.apply(value,target,args)):value;
  }});
}
