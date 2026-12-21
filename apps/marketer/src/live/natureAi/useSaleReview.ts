import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import type { Product, Quote } from "../model";
import type { CheckoutChoice } from "../storefront/checkoutOptions";
import type { Plan } from "./Companion";
import type { Props, Lab } from "./SalesAssistant";
import { copyReply } from "./Manual";
import { cartProblem, changes, publicSummary, replyFor, ReviewProblem } from "./review";
import { saleService, type Calculation } from "./saleService";
import { encodeSelection, type Selection } from "./message";

export type Desk = Props & {
  lab: Lab;
  plan: Plan;
  toTop: () => void;
  unavailable: () => void;
  io?: typeof saleService;
};
type Balance = Extract<Awaited<ReturnType<Lab["balance"]>>, { ok: true }>;
type Draft = NonNullable<Awaited<ReturnType<Lab["restoreDraft"]>>>;
type Status = "idle" | "checking" | "uncertain" | "claimed";
type Confirmed = Calculation & { version: number; id: string; merged: boolean; cartKey: string };

export function useSaleReview(props: Desk, index: Map<string, Product>) {
  const { sales, lab, plan, supervisor, io = saleService, toTop } = props;
  const [balance, setBalance] = useState<Balance>();
  const [stored, setStored] = useState<Draft>();
  const [paid, setPaid] = useState(false);
  // A price inquiry is never a purchase draft. Only its operation marker survives a restart.
  const [inquiry, setInquiry] = useState<Draft>();
  const [result, setResult] = useState<Confirmed>();
  const [comparison, setComparison] = useState<Quote>();
  const [diff, setDiff] = useState<string[]>([]);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [mergeKey, setMergeKey] = useState("");
  const alive = useRef(false);
  const flight = useRef(false);
  const current = useRef(props);
  const previous = useRef<Quote | undefined>(undefined);
  useLayoutEffect(() => {
    current.current = props;
  });
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const problem = cartProblem(sales);
  const existing =
    !!sales.cart.length ||
    Object.values(sales.customer).some((v) => !!v.trim()) ||
    Object.values(sales.choice.door).some((v) => !!v.trim()) ||
    !!sales.area ||
    !!sales.province;
  // Local equality only. Never include contact fields, the address or a hash of either in an RPC.
  const keyOf = (s: Props["sales"]) =>
    JSON.stringify([s.cart, s.customer, s.province, s.area, s.choice, cartProblem(s)]);
  const key = keyOf(sales);
  const merged = existing && !!mergeKey && key === mergeKey && !problem;
  const cost = balance?.costs["sale.prepare"];
  const enough = paid || !!(balance && cost != null && balance.remaining >= cost);
  const assertCurrent = () => {
    if (
      !alive.current ||
      props.lab !== current.current.lab ||
      current.current.owner !== props.owner ||
      props.catalog.team_id !== current.current.catalog.team_id
    )
      throw Error("stale_workspace");
  };
  function reset() {
    setResult(undefined);
    setDiff([]);
    setComparison(undefined);
    setReply("");
    setNote("");
  }
  async function access() {
    assertCurrent();
    const a = await lab.eligibility();
    assertCurrent();
    if (!a.ok || !a.sales || !a.consent || a.plan !== plan) {
      props.unavailable();
      throw Error("access_changed");
    }
    return a;
  }
  const labProblems: Readonly<Record<string, string>> = {
    capacity: "وصلتي لحدّ المسودات أو مهام اليوم. راجعي المحفوظ قبل المتابعة.",
    stale_revision: "تغيّرت النسخة. استعِيدي آخر مزامنة وراجعي الفرق.",
    already_tagged: "سبق وتحدّد مصدر هالطلب. ما غيّرنا الإسناد.",
    not_eligible: "الموعد خارج فترة الموافقة أو المتابعة حالياً غير متاحة.",
    quote_expired: "تغيّرت شروط العرض أو انتهت مهلته. راجعي الإيصالات واطلبي معاينة جديدة.",
    missing_receipt: "ما في إيصال تحويل مطابق لهالطلب ضمن فترة القياس.",
    manual_only: "هالمهمة متوقّفة مؤقتاً. فيكي تكمّلي من الشاشة الأصلية.",
  };
  async function task(work: () => Promise<void>) {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    setNote("");
    try {
      await work();
    } catch (error) {
      if (alive.current) {
        reset();
        setNote(
          error instanceof ReviewProblem
            ? error.message
            : Object.prototype.hasOwnProperty.call(labProblems, (error as Error)?.message)
              ? labProblems[(error as Error).message]
              : (error as Error)?.message === "draft_changed"
                ? "تعدّلت المسودة بمكان تاني. سكّري وافتحيها لتراجعي النسخة الأحدث."
                : "ما قدرت أتأكّد من النتيجة. راجعي الاتصال والسجل قبل ما تعيدي المحاولة.",
        );
        toTop();
      }
    } finally {
      flight.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function wallet() {
    const b = await lab.balance();
    assertCurrent();
    if (!b.ok || b.costs["sale.prepare"] == null) throw Error("unavailable");
    setBalance(b);
  }
  async function reconcile(draft: Draft) {
    const row = await lab.status(draft.id);
    assertCurrent();
    if (row.ok && row.transferred) {
      setStatus("claimed");
      return;
    }
    if (row.ok && row.state === "succeeded" && row.resultCode === "sale_ready") {
      setStatus("idle");
      setPaid(true);
      return;
    }
    if (!row.ok && row.code === "not_found") {
      setStatus("idle");
      return;
    }
    if (row.ok && (row.state === "expired" || row.state === "released")) {
      setStatus("idle");
      setNote("انتهت محاولة سابقة بلا خصم. ابدئي مسودة جديدة.");
      return;
    }
    setStatus("uncertain");
  }
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const b = await lab.balance();
      if (cancelled) return;
      if (!b.ok || b.costs["sale.prepare"] == null) throw Error();
      const saved = await lab.restoreDraft();
      if (cancelled) return;
      setBalance(b);
      if (saved) {
        setStored(saved);
        setStatus("checking");
        await reconcile(saved);
      }
      if (!cancelled) setReady(true);
    })().catch(() => {
      if (!cancelled) props.unavailable();
    });
    return () => {
      cancelled = true;
    };
  }, [lab]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(s: Selection) {
    const draft = {
      id: stored?.id ?? randomUUID(),
      revision: (stored?.revision ?? 0) + 1,
      text: encodeSelection(s),
    };
    const storage = await lab.saveDraft(draft);
    assertCurrent();
    setStored(draft);
    if (storage !== "on_device") throw new ReviewProblem("التخزين الآمن مو متاح. المسودة مؤقتة وما خصمت شي.");
    return draft;
  }
  function unchanged() {
    assertCurrent();
    if (
      current.current.hidden ||
      current.current.offline ||
      keyOf(current.current.sales) !== key ||
      current.current.catalog.products !== props.catalog.products
    )
      throw new ReviewProblem("تغيّر المعرض أو السلة أثناء المراجعة. تأكدي من البنود وأعيدي الحساب.");
  }
  async function calculate(s: Selection, choice: CheckoutChoice) {
    await access();
    unchanged();
    if (!(await lab.accepting(s.area)))
      throw new ReviewProblem("استقبال الطلبات متوقّف أو غير مؤكّد بهالمنطقة. فيكي تحفظي المسودة لوقت تاني.");
    unchanged();
    const calculation = await io.calculate(s, index, choice, merged ? sales.cart : [], supervisor);
    unchanged();
    await access();
    unchanged();
    return calculation;
  }
  async function show(s: Selection, value: Calculation) {
    const inquiryOnly = s.intent === "ask";
    const d = inquiryOnly
      ? { id: inquiry?.id ?? randomUUID(), revision: (inquiry?.revision ?? 0) + 1, text: "" }
      : await save(s);
    if (inquiryOnly) setInquiry(d);
    unchanged();
    if (!paid || inquiryOnly !== !!inquiry) {
      setStatus("uncertain");
      const receipt = await lab.run({
        operationId: d.id,
        task: { skill: "sale.prepare", version: 1, input: { draftId: d.id } },
      });
      unchanged();
      if (
        !receipt.ok ||
        receipt.state !== "succeeded" ||
        receipt.resultCode !== "sale_ready" ||
        receipt.transferred
      )
        throw new ReviewProblem("راجعي إيصال التحضير قبل أي محاولة جديدة.");
      setPaid(true);
      setStatus("idle");
      await wallet();
    }
    unchanged();
    if (inquiryOnly) await access();
    const registered = inquiryOnly
      ? { ok: true, code: "" }
      : await lab.handoff(d.id, d.revision, value.digest, value.digest, s.area, true);
    unchanged();
    if (!registered.ok) {
      if (registered.code === "already_transferred") setStatus("claimed");
      throw new ReviewProblem("في نسخة أحدث أو مراجعة سابقة. ما استبدلت شي. راجعي السلة والسجل.");
    }
    const before = previous.current;
    setDiff(before && JSON.stringify(before) !== JSON.stringify(value.q) ? changes(before, value.q) : []);
    previous.current = value.q;
    setResult({ ...value, version: d.revision, id: d.id, cartKey: key, merged: !!merged });
    setReply(replyFor(publicSummary(value.q)));
    setComparison(undefined);
    toTop();
  }
  function quote(s: Selection, choice: CheckoutChoice) {
    return task(async () => {
      if (!enough || status !== "idle") return;
      const value = await calculate(s, choice);
      await show(s, value);
    });
  }
  async function currentDraft() {
    const d = inquiry?.id === result?.id ? inquiry : await lab.restoreDraft();
    unchanged();
    if (
      !result ||
      !d ||
      d.id !== result.id ||
      d.revision !== result.version ||
      result.cartKey !== key ||
      result.merged !== merged
    )
      throw new ReviewProblem("تغيّرت المسودة أو السلة. راجعيها قبل المتابعة.");
  }
  function confirm(action: "copy" | "transfer", s: Selection, choice: CheckoutChoice) {
    return task(async () => {
      if (!result || status !== "idle") return;
      if (action === "transfer" && (s.intent !== "buy" || problem || (existing && !merged)))
        throw new ReviewProblem(problem || "راجعي الدمج أولاً.");
      await currentDraft();
      const fresh = await calculate(s, choice);
      await currentDraft();
      if (fresh.digest !== result.digest) {
        await show(s, fresh);
        return;
      }
      if (action === "copy") {
        if (!reply.trim() || /ربح|سعر الشركة|تكلفة|هامش|رمز الدفع/.test(reply))
          throw new ReviewProblem("راجعي نص الزبونة واحذفي التفاصيل الداخلية.");
        await copyReply(reply);
        setNote("نسخت الرد. ما بعتت شي للزبونة.");
        toTop();
        return;
      }
      setStatus("uncertain");
      const ack = await lab.handoff(result.id, result.version, result.digest, fresh.digest, s.area);
      unchanged();
      if (!ack.ok) {
        if (ack.code === "intake_paused") {
          setStatus("idle");
          throw new ReviewProblem("توقّف استقبال الطلبات. حفظت المسوّدة وما نقلت شي للسلة.");
        }
        if (ack.code === "already_transferred") setStatus("claimed");
        throw new ReviewProblem("تعذّر تأكيد هالنسخة. راجعي حالة العملية.");
      }
      setStatus("claimed");
      await currentDraft();
      // The only write to the ordinary seller flow. No order submission, payment or customer mutation.
      const target = current.current.sales;
      target.changeCart(fresh.items);
      target.setPlace(s.province, s.area);
      target.setChoice({ ...choice, door: target.choice.door });
      // Preserve the receipt until the local cart has really been persisted.
      setTransferred(result.id);
    });
  }
  const [transferred, setTransferred] = useState("");
  useEffect(() => {
    if (!transferred || !result || JSON.stringify(sales.cart) !== JSON.stringify(result.items)) return;
    let cancelled = false;
    void sales
      .flushDraft()
      .then(async () => {
        if (cancelled) return;
        const saved = await lab.restoreDraft();
        if (!cancelled && saved?.id === transferred && saved.revision === result.version)
          await lab.removeDraft();
        if (!cancelled) current.current.openCart();
      })
      .catch(() => {
        if (!cancelled) setNote("راجعي السلة قبل أي محاولة. ما تأكّد الحفظ على الجهاز.");
      });
    return () => {
      cancelled = true;
    };
  }, [transferred, lab, sales.cart, result]); // eslint-disable-line react-hooks/exhaustive-deps
  function discard(done: () => void, before?: () => Promise<void>) {
    return task(async () => {
      const d = await lab.restoreDraft();
      if (d?.id !== stored?.id || d?.revision !== stored?.revision) throw Error("draft_changed");
      if (before) await before();
      await lab.removeDraft();
      assertCurrent();
      setStored(undefined);
      setStatus("idle");
      setPaid(false);
      previous.current = undefined;
      reset();
      setMergeKey("");
      done();
    });
  }
  return {
    ready,
    balance,
    stored,
    paid,
    cost,
    enough,
    result,
    comparison,
    diff,
    reply,
    setReply,
    note,
    setNote,
    status,
    busy,
    problem,
    existing,
    merged,
    merge: () => {
      reset();
      setMergeKey(merged ? "" : key);
    },
    separate: () => setMergeKey(""),
    reset,
    task,
    access,
    quote,
    confirm,
    discard,
    stale: !!result && (result.cartKey !== key || result.merged !== merged),
    endInquiry: () => {
      if (inquiry) {
        setInquiry(undefined);
        setPaid(false);
        previous.current = undefined;
      }
    },
    recover: () =>
      task(async () => {
        const marker = inquiry ?? stored;
        if (marker) {
          await reconcile(marker);
          await wallet();
        }
      }),
    keep: (s: Selection) =>
      task(async () => {
        if (s.intent !== "buy") return;
        await save(s);
        setNote("حفظتها منفصلة عالجهاز، بدون أسعار أو بيانات زبونة.");
        toTop();
      }),
    compare: (s: Selection, c: CheckoutChoice) =>
      task(async () => {
        const v = await calculate(s, c);
        setComparison(v.q);
      }),
  };
}
