// The pricing data on screen: one read, and every write's answer in its place. A write whose answer was lost is sent
// again with the same operation id, so the server repeats its first answer instead of pricing twice; only then does she
// see a result (owner's brief: check the outcome before trying again).
import type { Answer } from "./service.ts";

export type Kind = "apply" | "save" | "remove" | "undo" | "pin" | "auto";
export type View<Data> = {
  data?: Data; error: string; loading: boolean;
  busy?: Kind; busyId?: string;
  /** The connection dropped after a write left: its result is being asked for. */
  checking: boolean;
  /** Still unknown after that: «تحقّقي من النتيجة» asks again, and nothing else can be sent before it. */
  unsure: boolean;
  /** When the data came, for what counts down from it (the undo's ten minutes). */
  at: number;
};
type Sent<Data> = { kind: Kind; id?: string; call: () => Promise<Data & Partial<Answer>> };
export type Result<Data> = Data & Partial<Answer>;

const lost = (e: unknown) => !!(e as { connection?: boolean } | undefined)?.connection;
const words = (e: unknown) => e instanceof Error && e.message ? e.message : "تعذّر الإتمام. أعيدي المحاولة.";
const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

export class PricingStore<Data> {
  private view: View<Data> = { error: "", loading: false, checking: false, unsure: false, at: 0 };
  private readonly listeners = new Set<() => void>();
  private reading?: Promise<void>;
  private writes = 0;
  private sent?: Sent<Data>;

  private readonly load: () => Promise<Data>;
  private readonly waits: number[];

  constructor(load: () => Promise<Data>, waits = [1200, 3000, 6000]) { this.load = load; this.waits = waits; }

  readonly get = () => this.view;
  readonly subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(next: Partial<View<Data>>) { this.view = { ...this.view, ...next }; this.listeners.forEach(tell => tell()); }

  /** The content stays while it reads again, and stays if that fails. */
  read = (): Promise<void> => {
    if (this.reading) return this.reading;
    const writes = this.writes;
    this.set({ loading: true, error: "" });
    this.reading = this.load().then(
      // A write that answered meanwhile is newer than this read.
      data => { if (writes === this.writes) this.set({ data, at: Date.now() }); },
      e => this.set({ error: words(e) }),
    ).finally(() => { this.reading = undefined; this.set({ loading: false }); });
    return this.reading;
  };

  /** One write at a time. Nothing when another one is under way; it throws the server's own refusal. */
  send = (kind: Kind, call: Sent<Data>["call"], id?: string): Promise<Result<Data> | undefined> => {
    if (this.view.busy || this.sent) return Promise.resolve(undefined);
    this.sent = { kind, id, call };
    return this.settle();
  };

  /** «تحقّقي من النتيجة»: the same operation again. */
  check = () => this.sent && !this.view.busy ? this.settle() : Promise.resolve(undefined);

  private async settle(): Promise<Result<Data>> {
    const { kind, id, call } = this.sent!;
    this.set({ busy: kind, busyId: id, unsure: false, checking: this.view.unsure });
    for (let turn = 0; ; turn++) {
      try {
        const data = await call();
        this.writes++;
        this.sent = undefined;
        this.set({ data, at: Date.now(), error: "", busy: undefined, busyId: undefined, checking: false });
        return data;
      } catch (e) {
        if (lost(e) && turn < this.waits.length) { this.set({ checking: true }); await pause(this.waits[turn]); continue; }
        if (!lost(e)) this.sent = undefined;
        this.set({ busy: undefined, busyId: undefined, checking: false, unsure: lost(e) });
        throw lost(e) ? new Error("انقطع الاتصال قبل أن يصل ردّ الخادم. قد تكون العملية تمّت.") : e;
      }
    }
  }
}
