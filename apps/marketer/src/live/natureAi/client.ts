// One instance per authenticated workspace. No startup fetch, outbox or reconnect worker.
import {acceptance,isQuestion,isDirection,type Question,type Direction} from "../../../../../supabase/functions/nature-ai/dialogue.ts";
import { allowed, previewPhoto } from "../imageCache/engine.ts";

import type {Board, BoardAction, Book} from "./followup.ts";

export type Workspace = {
  accountId: string;
  role: "marketer" | "supervisor";
  teamId: string;
  storeId: string;
  view: "personal" | "team";
};
export type Task =
  | { skill:"sale.prepare"; version:1; input:{draftId:string} }
  | { skill: "lab.simulate"; version: 1; input: { caseId: number } }
  | { skill: "knowledge.read"; version: 1; input: { factId: string } };
type Operation = { operationId: string; task: Task };
type Draft = { id: string; revision: number; text: string };
type Receipt = {
  ok: true;
  state: "reserved" | "dispatched" | "succeeded" | "released" | "expired" | "unknown";
  operationId: string;
  transferred?: boolean;
  receiptId?: string | null;
  resultCode?: string | null;
  remaining?: number;
  result?: unknown;
};
type Balance = { ok: true; remaining: number; allowance: number; renewsAt: string; costs: Partial<Record<Task["skill"], number>> };
type Usage = { ok: true; items: {
  operationId: string; skill: string; state: Receipt["state"]; startedAt: string; finishedAt: string | null;
  units: number; plan: "zahra" | "warda"; receiptId: string | null;
}[] };
type Failure = { ok: false; code: string };
type Purpose = "assistant" | "reminder";
type ConsentExport = { ok: true; permissions: Partial<Record<Purpose, { grantedAt: string; expiresAt: string }>> };
type Consent = { ok: true; consent: boolean; reminder: boolean };
type Access = { ok: true; conversation?:boolean; eligible: boolean; consent: boolean; reminder?:boolean; sales?:boolean; plan?:"zahra"|"warda" };
type Intake = {ok:true; accepting:boolean};
type Handoff = {ok:true; transferred:boolean; operationId:string};
type Request = BoardAction
  | {action:"orderReview";days:1|7|30}
  | {action:"conversation";accept:typeof acceptance;operationId:string;question:Question}
  | { action:"expand"; tool:import("./expansion").Tool; params:object }
  | { action: "eligibility" | "balance" | "history" }
  | { action: "status"; operationId: string }
  | { action:"intake";areaId:string }
  | { action:"handoff"|"review";areaId:string;operationId:string; version:number; displayed:string; fresh:string }
  | { action: "run" } & Operation
  | { action: "consent" | "revoke"; purpose: Purpose }
  | { action: "export" | "delete" };
type Product = { id: string; name: string; media: { kind: string; url: string; thumb?: string | null }[] };
type Options = {
  workspace: Workspace;
  current: () => Workspace | null;
  online: () => boolean;
  origin: string;
  platform: "web" | "android" | "ios";
  appVersion: string;
  vault: {
    set(key: string, value: unknown): Promise<void>;
    get<T>(key: string): Promise<T | null>;
    remove(key: string): Promise<void>;
  };
  ephemeral: () => Promise<boolean>;
  invoke: (body: Request & { scope: Omit<Workspace, "accountId" | "view"> & Pick<Options, "platform" | "appVersion"> },
    signal: AbortSignal) => Promise<Failure | Access | Consent | ConsentExport | Balance | Usage | Receipt | Intake | Handoff | Board>;
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const id = /^[a-zA-Z0-9_.:-]{1,128}$/;

// Rebuild the exact task. No raw message, account, price, catalogue, private draft or client permission is sent.
function operation({ operationId, task }: Operation): Operation {
  if (typeof operationId !== "string" || !uuid.test(operationId) || task.version !== 1) throw Error("invalid_operation");
  operationId = operationId.toLowerCase();
  if (task.skill==="sale.prepare" && task.input.draftId===operationId) {
    return {operationId,task:{skill:task.skill,version:1,input:{draftId:operationId}}};
  }
  if (task.skill === "lab.simulate") {
    const { caseId } = task.input;
    if (Number.isInteger(caseId) && caseId >= 1 && caseId <= 30) {
      return { operationId, task: { skill: task.skill, version: 1, input: { caseId } } };
    }
  } else if (task.skill === "knowledge.read" && typeof task.input.factId === "string"
      && ["sale.review", "delivery.quote", "stock.confirm"].includes(task.input.factId)) {
    return { operationId, task: { skill: task.skill, version: 1, input: { factId: task.input.factId } } };
  }
  throw Error("unsupported_task");
}

const terminal = ["succeeded", "released", "expired"];

function receipt(reply: Access | Consent | ConsentExport | Balance | Usage | Receipt | Intake | Handoff | Board | Failure, operationId: string): Receipt | Failure {
  if (!reply.ok) return reply;
  if (!("state" in reply) || reply.operationId !== operationId) throw Error("invalid_receipt");
  if (terminal.includes(reply.state)) {
    if (typeof reply.receiptId !== "string" || !uuid.test(reply.receiptId)) throw Error("invalid_receipt");
  } else if (!["reserved", "dispatched", "unknown"].includes(reply.state)) {
    throw Error("invalid_receipt");
  }
  return reply;
}

export function createNatureAiClient(options: Options) {
  const { accountId, role, teamId, storeId, view } = options.workspace;
  const { platform, appVersion, vault, origin } = options;
  if (!origin || ![accountId, teamId, storeId, appVersion].every(value => typeof value === "string" && id.test(value)) ||
      !["marketer", "supervisor"].includes(role) || !["web", "ios", "android"].includes(platform) ||
      !(view === "personal" || (view === "team" && role === "supervisor"))) {
    throw Error("invalid_workspace");
  }
  const scope = Object.freeze({ role, teamId, storeId, platform, appVersion });
  // Bind both the key name and the encrypted envelope to the workspace. Never reuse the order draft or outbox.
  const key = "nature-ai.v1." + JSON.stringify([origin, accountId, role, teamId, storeId, view]);
  const draftKey = key + ".draft", pendingKey = key + ".operation";
  let active = true, closed = false, enabled = false;
  let generation = new AbortController();

  function lock() {
    enabled = false;
    generation.abort();
    generation = new AbortController();
  }
  function close() {
    closed = true;
    lock();
  }
  function check(signal: AbortSignal, remote = false) {
    const current = options.current();
    if (!current || current.accountId !== accountId || current.role !== role ||
        current.teamId !== teamId || current.storeId !== storeId || current.view !== view) close();
    if (!active || closed || signal.aborted) throw Error("stale_workspace");
    if (remote && !enabled) throw Error("manual_only");
  }
  async function request(body: Request, signal: AbortSignal) {
    check(signal, body.action === "run");
    // The v1 wire scope is personal sales only. Team services will require a distinct server contract.
    if (view !== "personal") throw Error("manual_only");
    if (!options.online()) throw Error("offline");
    const response = await options.invoke({ ...body, scope }, signal);
    check(signal, body.action === "run");
    if (!response.ok && response.code !== "not_found") lock();
    return response;
  }
  async function status(operationId: string, signal = generation.signal): Promise<Receipt | Failure> {
    if (typeof operationId !== "string" || !uuid.test(operationId)) throw Error("invalid_operation");
    operationId = operationId.toLowerCase();
    return receipt(await request({ action: "status", operationId }, signal), operationId);
  }

  // A marker survives a lost response or app restart. A timeout, unknown outcome or failed lookup never retries a run.
  async function execute(next: Operation, signal: AbortSignal): Promise<Receipt | Failure> {
    check(signal, true);
    if (!options.online()) throw Error("offline");
    const last = await vault.get<Operation>(pendingKey);
    check(signal, true);
    if (last) {
      if (last.operationId === next.operationId && JSON.stringify(operation(last)) !== JSON.stringify(next)) {
        throw Error("changed_operation");
      }
      const previous = await status(last.operationId, signal);
      if (!previous.ok && previous.code !== "not_found") return previous;
      check(signal);
      if (last.operationId === next.operationId) {
        if (previous.ok) return previous;
      } else if (previous.ok ? !terminal.includes(previous.state) : JSON.stringify(last.task) === JSON.stringify(next.task)) {
        // A different skill may proceed if the previous request never arrived. Retrying the same task keeps its id.
        throw Error("unresolved_operation");
      }
    }
    if (await options.ephemeral()) throw Error("storage_unavailable");
    check(signal, true);
    await vault.set(pendingKey, next);
    return receipt(await request({ action: "run", ...next }, signal), next.operationId);
  }

  let running: Promise<Receipt | Failure> | undefined;
  let runningKey = "";
  let saving = false;
  return {
    close, lock,
    setActive(value: boolean) {
      active = value;
      if (!value) lock();
    },
    async eligibility() {
      lock();
      const signal = generation.signal;
      const response = await request({ action: "eligibility" }, signal);
      if (!response.ok) return response;
      check(signal);
      if (!("eligible" in response)) throw Error("invalid_access");
      enabled = response.eligible === true && response.consent === true;
      return response;
    },
    async permission(action: "consent" | "revoke", purpose: Purpose) {
      if ((action !== "consent" && action !== "revoke") || (purpose !== "assistant" && purpose !== "reminder")) {
        throw Error("invalid_permission");
      }
      lock();
      const response = await request({ action, purpose }, generation.signal);
      if (response.ok && !("reminder" in response)) throw Error("invalid_permission");
      return response;
    },
    async interpret(question:Question,operationId:string,accept:typeof acceptance):Promise<Direction|undefined>{
      const signal=generation.signal;
      check(signal,true);
      if(!options.online()||view!=="personal"||accept!==acceptance||!isQuestion(question)||!uuid.test(operationId))return;
      let response:unknown;
      try{
        response=await options.invoke({action:"conversation",scope,accept,operationId,question},signal);
      }catch{
        check(signal,true);
        return;
      }
      check(signal,true);
      if(!response||typeof response!=="object"||!("ok" in response)||response.ok!==true){
        if(response&&typeof response==="object"&&"code" in response&&["forbidden","access_changed"].includes(String(response.code))){
          lock();
          throw Error("access_changed");
        }
        return;
      }
      return "direction" in response&&isDirection(response.direction)?response.direction:undefined;
    },
    async orderReview(days:1|7|30, cancel:AbortSignal){
      const signal=generation.signal;
      check(signal,true);
      if(!options.online()||view!=="personal"||platform!=="web"||cancel.aborted)throw Error("manual_only");
      const controller=new AbortController();
      const stop=()=>controller.abort();
      signal.addEventListener("abort",stop);
      cancel.addEventListener("abort",stop);
      try{
        const reply=await options.invoke({action:"orderReview",days,scope},controller.signal);
        check(signal,true);
        if(controller.signal.aborted||!reply.ok||!("report" in reply))throw Error("review_unavailable");
        return reply.report as import("./agentReview").Report;
      }finally{
        cancel.removeEventListener("abort",stop);
        signal.removeEventListener("abort",stop);
      }
    },
    sellerScope(){check(generation.signal,true);return scope;},
    async board(input:BoardAction={action:"desk"}):Promise<Board>{
      const signal=generation.signal;
      check(signal,true);
      const body:BoardAction=input.action==="tone"?{action:"tone",version:input.version,tone:input.tone}:
        input.action==="report"?{action:"report",target:input.target,reason:input.reason}:{action:"desk"};
      const value=await request(body,signal);
      check(signal,true);
      if(!value.ok || !("routes" in value) || !Array.isArray(value.articles) ||
        !["orders","practice","sales","account"].every(k=>{
          const p=value.routes?.[k as keyof Board["routes"]];
          return p&&["local","manual"].includes(p.provider)&&Number.isInteger(p.limit)&&p.limit>=1&&p.limit<=3&&
            Number.isInteger(p.timeout)&&p.timeout>=2&&p.timeout<=30;
        }))throw Error("desk_unavailable");
      return value;
    },
    async expand<T extends object>(tool:import("./expansion").Tool,params:object={}) {
      const signal=generation.signal;
      check(signal,true);
      const data=await request({action:"expand",tool,params},signal);
      check(signal,true);
      if(!data.ok)throw Error(data.code);
      return data as unknown as T;
    },
    async journal(value?:Book|null) {
      const signal=generation.signal;
      check(signal,true);
      const journalKey=key+".followup";
      if(value===null)await vault.remove(journalKey);
      else if(value){
        if(JSON.stringify(value).length>48000)throw Error("journal_full");
        await vault.set(journalKey,value);
      }
      const result=value===undefined?await vault.get<Book>(journalKey):value;
      const ephemeral=await options.ephemeral();
      check(signal,true);
      return {book:result,ephemeral};
    },
    async balance() {
      const response = await request({ action: "balance" }, generation.signal);
      if (response.ok && (!("allowance" in response) || !Number.isFinite(Date.parse(response.renewsAt)) ||
          !Number.isInteger(response.remaining) || response.remaining < 0 || response.remaining > response.allowance)) {
        throw Error("invalid_balance");
      }
      return response;
    },
    async usage() {
      const response = await request({ action: "history" }, generation.signal);
      if (response.ok && (!("items" in response) || !Array.isArray(response.items) || response.items.length > 20)) {
        throw Error("invalid_history");
      }
      return response;
    },
    async exportPermissions() {
      const response = await request({ action: "export" }, generation.signal);
      if (response.ok && !("permissions" in response)) throw Error("invalid_export");
      return response;
    },
    async deletePermissions() {
      lock();
      const response = await request({ action: "delete" }, generation.signal);
      if (response.ok && (!("reminder" in response) || response.consent !== false || response.reminder !== false)) {
        throw Error("deletion_unconfirmed");
      }
      return response;
    },
    async accepting(areaId:string){
      const signal=generation.signal;
      check(signal,true);
      if(!uuid.test(areaId))throw Error("invalid_area");
      const reply=await request({action:"intake",areaId},signal);
      check(signal,true);
      return reply.ok && "accepting" in reply && reply.accepting===true;
    },
    async handoff(operationId:string,version:number,displayed:string,fresh:string,areaId:string,prepare=false) {
      const signal=generation.signal;
      check(signal,true);
      if(!uuid.test(areaId)||!uuid.test(operationId)||!Number.isSafeInteger(version)||version<1||
          ![displayed,fresh].every(key=>/^[0-9a-f]{64}$/.test(key)))throw Error("invalid_review");
      const reply=await request({action:prepare?"review":"handoff",areaId,operationId,version,displayed,fresh},signal);
      if(!reply.ok)return reply;
      check(signal,true);
      if(!("transferred" in reply)||reply.transferred!==!prepare||reply.operationId!==operationId)throw Error("invalid_review");
      return reply;
    },
    status: (operationId: string) => status(operationId),
    async lastOperation() {
      const signal = generation.signal;
      check(signal);
      const saved = await vault.get<Operation>(pendingKey);
      check(signal);
      return saved && operation(saved);
    },
    run(input: Operation) {
      const next = operation(input);
      const serialized = JSON.stringify(next);
      check(generation.signal, true);
      if (running) {
        if (runningKey !== serialized) throw Error("busy");
        return running;
      }
      runningKey = serialized;
      running = execute(next, generation.signal).finally(() => { running = undefined; });
      return running;
    },

    // A single revisioned working draft; no conversation transcript or background upload.
    async saveDraft({ id: draftId, revision, text }: Draft) {
      const signal = generation.signal;
      check(signal);
      if (saving || typeof draftId !== "string" || !id.test(draftId) ||
          typeof text !== "string" || text.length > 8192 || !Number.isSafeInteger(revision)) {
        throw Error("invalid_draft");
      }
      saving = true;
      try {
        const previous = await vault.get<Draft>(draftKey);
        check(signal);
        if ((previous && previous.id !== draftId) || revision !== (previous?.revision ?? 0) + 1) throw Error("draft_changed");
        await vault.set(draftKey, { id: draftId, revision, text });
        const ephemeral = await options.ephemeral();
        check(signal);
        return ephemeral ? "memory_only" : "on_device";
      } finally {
        saving = false;
      }
    },
    async restoreDraft() {
      const signal = generation.signal;
      check(signal);
      const draft = await vault.get<Draft>(draftKey);
      check(signal);
      return draft;
    },
    async removeDraft() {
      const signal = generation.signal;
      check(signal);
      if (saving) throw Error("busy");
      saving = true;
      try {
        await vault.remove(draftKey);
        check(signal);
      } finally {
        saving = false;
      }
    },

    // Reading one page is explicit. A source that disregards the page contract cannot flood a weak device.
    async history<T>(read: (cursor: string | null, limit: number, signal: AbortSignal) =>
      Promise<{ rows: T[]; next: string | null }>, cursor: string | null = null) {
      const signal = generation.signal;
      check(signal, true);
      if (!options.online()) throw Error("offline");
      const page = await read(cursor, 20, signal);
      check(signal, true);
      if (page.rows.length > 20 || (page.next !== null && page.next === cursor)) throw Error("invalid_page");
      return page;
    },
    artwork(p:Product){return p.media.find(m=>m.kind==="image"&&allowed(origin,m.url))?.url;},
    products(items: readonly Product[], start = 0) {
      check(generation.signal, true);
      if (!Number.isSafeInteger(start) || start < 0) throw Error("invalid_page");
      const rows = items.slice(start, start + 8).map(({ id, name, media }) => {
        const image = media.find((entry) => entry.kind === "image" && allowed(origin, entry.url));
        return { id, name, thumbnail: image ? previewPhoto(origin, image.url, image.thumb ?? undefined) : null };
      });
      return { rows, next: start + rows.length < items.length ? start + rows.length : null };
    },
  };
}
