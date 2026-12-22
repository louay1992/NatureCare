import { writingPreferences, writingRequest, type WritingChoices } from "./writingMemory";
import { PhotoLookup } from "./PhotoLookup";
import { teamCoaching, type TeamRead } from "./salesCoach";
import { guideAnswer } from "./guideSearch";
import {
  orderResult,
  eventResult,
  pricingResult,
  reads,
  reviewedArticle,
  resumeTopic,
  type ReviewCard,
} from "./agentReview";
import React, { useRef, useState } from "react";
import {
  View,
  Pressable,
  ScrollView,
  TextInput,
  Image,
  Keyboard,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import {
  ArrowUp,
  ChevronLeft,
  History,
  NotebookPen,
  Plus,
  ShoppingBag,
  MessageCircle,
  Search,
  UsersRound,
  LayoutGrid,
  ClipboardList,
  SlidersHorizontal,
  X,
  Clock3,
} from "lucide-react-native";
import { Button, Card, Txt, Chip } from "../../design/kit";
import { font } from "../../design/tokens";
import { usePalette, useTextScale } from "../../design/Theme";
import { Face, Flower } from "./Companion";
import { Message, useCurrentArticle } from "./FollowupKit";
import { copyReply } from "./Manual";
import {
  answer,
  startsNewThread,
  newChat,
  type Answer,
  type ChatState,
  type Tool,
  type Environment,
} from "./conversation";
import { priorities, type Group } from "./followup";
import { followupService } from "./followupService";
import type { Period } from "./expansion";
import type { Desk, useSaleReview } from "./useSaleReview";
import { ReviewProblem } from "./review";
import { previewPhoto } from "../imageCache/engine";
import { server } from "../api";
import { randomUUID } from "expo-crypto";
import { acceptance } from "../../../../../supabase/functions/nature-ai/dialogue";
import { projectQuestion, directed } from "./interpret";
import { allowedMethods, methodLabel, isShipping } from "../storefront/checkoutOptions";
import { saleService } from "./saleService";
import { normalize } from "./message";
import { supervisor } from "../supervisor/data";
import { loadWallet } from "../account";
import { formatMoney } from "../../design/format";
import { rosterFact, teamActivityFact, orderFact, catalogueFact, pricingFact } from "./systemFacts";

type Session = ReturnType<typeof useSaleReview>;
export type Thread = {
  state: ChatState;
  turns: { id: number; question: string; reply: Answer }[];
};
export const startChat = (context?: Desk["context"]): Thread => ({
  state: newChat(context),
  turns: [],
});
type Props = {
  offered: boolean;
  remote: boolean;
  onRemote: (active: boolean) => void;
  desk: Desk;
  session: Session;
  env: Environment;
  thread: Thread;
  setThread: (t: Thread) => void;
  open: (tool: Tool, r?: Answer, suggestion?: Partial<WritingChoices>) => void;
  review: (s: NonNullable<Answer["selection"]>) => void;
  reset: () => void;
};
const titles: Record<Tool, string> = {
  sales: "راجعي المنتج",
  orders: "راجعي طلباتك",
  account: "حسابي ومكافآتي",
  practice: "كمّلي التدريب",
  team: "تفاصيل فريقي",
  personal: "راجعي أدائي",
  campaign: "راجعي التصميم",
  offers: "العروض",
  prices: "أرباح المجموعة",
  care: "بعد التسليم",
  gift: "احسبي الهدية",
  threads: "محادثاتي ومسوداتي",
  memory: "تفضيلاتي",
  wallet: "كشف المحفظة المحمي",
  pricing: "افتحي التسعير",
  history: "الرصيد والموافقة",
  repeat: "اختاري الطلب السابق",
  quote: "راجعي السعر والتوصيل",
  home: "كل الأدوات",
  day: "خطوة اليوم · ودّيني",
};
function display(raw: string) {
  return /[+\d٠-٩۰-۹][\d٠-٩۰-۹ .()-]{6,}[\d٠-٩۰-۹]|@|(?:^| )(?:هاتف|شارع|بنايه|طابق|عنوانها|اسمها|رقمها|كلمه سر)/.test(
    normalize(raw),
  ) || raw.includes("@")
    ? "رسالة خاصة · أخفيت التفاصيل"
    : raw;
}
async function enrich(
  r: Answer,
  desk: Desk,
  env: Environment,
  reminder: boolean,
  period: number,
): Promise<Answer> {
  const { lab } = desk;
  const f = r.state.fact;
  if (f) {
    const result = (text: string, source: string): Answer => ({
      ...r,
      kind: "fact",
      text,
      source,
    });
    if (["members", "pendingMembers", "capacity", "teams", "teamActivity"].includes(f.kind)) {
      if (desk.plan !== "warda" || !desk.supervisor) throw Error("forbidden");
      if (f.kind === "teamActivity") {
        if (f.days === 1)
          return result(
            "تقرير نشاط الفريق بالمحادثة بيعتمد أيام كاملة حتى نهاية مبارح. لتفاصيل اليوم افتحي شاشة فريقي؛ أو فيني راجع آخر أسبوع أو شهر.",
            "ملخص فريقي",
          );
        const period = f.days === 30 ? 30 : 7;
        const data = await lab.expand<TeamRead>("team", { period });
        teamCoaching(data, period, desk.catalog.team_id ?? lab.sellerScope().teamId);
        return result(teamActivityFact(f, data.summary, data.suppressed), "ملخص فريقي");
      }
      return result(
        rosterFact(f, await supervisor.session(), desk.catalog.team_id),
        "إدارة فريقي · العضوية الحالية",
      );
    }
    if (f.kind === "orders")
      return result(orderFact(f, (await followupService.today(lab)).rows), "طلباتي · سجل الخادم");
    if (f.kind === "catalogue")
      return result(catalogueFact(desk.catalog.products, env.index), "الكتالوج الحالي");
    if (f.kind === "pricing")
      return result(pricingFact(f, (await followupService.pricing()).prefs, env.index), "التسعير المحفوظ");
    if (f.kind === "assistantUnits") {
      const b = await lab.balance();
      if (!b.ok || !Number.isSafeInteger(b.remaining) || !Number.isSafeInteger(b.allowance))
        throw Error("unavailable_balance");
      return result("بقي معك " + b.remaining + " وحدة من أصل " + b.allowance + ".", "رصيد المساعدة");
    }
    if (f.kind === "wallet") {
      if (desk.hidden)
        return result("الرصيد مخفي حسب إعداد الخصوصية. راجعي المحفظة بعد إظهار المبالغ.", "المحفظة");
      const w = desk.supervisor ? await supervisor.statement() : await loadWallet();
      if (!w || !Number.isFinite(w.balance)) throw Error("unavailable_wallet");
      return result(
        "رصيدك المالي المتاح حسب كشف الحساب " + formatMoney(w.balance) + ". ما بيشمل المبالغ المحجوزة.",
        "كشف المحفظة",
      );
    }
    if (f.kind === "goals") {
      const p = await followupService.rewards();
      if (!p || !Array.isArray(p.goals)) throw Error("unavailable_goals");
      const goals = p.goals.filter(
        (g) =>
          Number.isFinite(Date.parse(g.ends_at)) &&
          Date.parse(g.ends_at) > Date.now() &&
          (!g.starts_at || Date.parse(g.starts_at) <= Date.now()) &&
          (!g.seller_role || g.seller_role === (desk.supervisor ? "supervisor" : "marketer")),
      );
      if (desk.hidden)
        return result(
          "عندك " + goals.length + " هدف ظاهر بحسابك. أرقام التقدّم مخفية حسب إعداد الخصوصية.",
          "أهدافي",
        );
      const lines = goals
        .slice(0, 3)
        .map(
          (g) =>
            g.title +
            " · " +
            (Number.isFinite(g.progress) && Number.isFinite(g.target)
              ? g.progress + " من " + g.target
              : "التقدّم غير متاح"),
        );
      return result(
        "عندك " +
          goals.length +
          " هدف ظاهر حالياً." +
          (lines.length ? "\n" + lines.join("\n") : "") +
          (goals.length > 3 ? "\nراجعي الأهداف لكل التفاصيل." : ""),
        "أهدافي",
      );
    }
  }
  if (r.state.topic === "delivery" && r.state.area) {
    const options = await (desk.io ?? saleService).options(r.state.area);
    if (!options) throw Error();
    return {
      ...r,
      text:
        r.text +
        "\nطرق الدفع بالمنطقة · " +
        allowedMethods(options)
          .map((m) => methodLabel(m, isShipping(options)))
          .join("، "),
      source: "خيارات التوصيل",
    };
  }
  if (r.tool === "campaign" && r.state.focus && !desk.canDesign(r.state.focus)) {
    return {
      ...r,
      tool: undefined,
      text: "ما في قالب متاح لهالعبوة حالياً. فيكي تراجعي الصور الأصلية أو نكتب نص ستوري.",
      prompts: ["اكتبيلي بوست عن هالمنتج"],
    };
  }
  if (r.tool === "team" || r.tool === "personal") {
    if (desk.plan !== "warda" || !desk.supervisor) throw Error();
    if (r.tool === "team") {
      const data = await lab.expand<TeamRead>("team", { period });
      return { ...r, ...teamCoaching(data, period, desk.catalog.team_id ?? lab.sellerScope().teamId) };
    }
    const data = await lab.expand<{ rows: Period[] }>("performance", {
      period,
    });
    const text = data.rows[0]
      ? data.rows[0].accepted + " طلب مقبول · " + data.rows[0].delivered + " مسلّم ضمن مبيعاتك الشخصية."
      : "ما في بيانات كافية لهالفترة.";
    return { ...r, text, source: "بيعي الشخصي · آخر " + period + " أيام" };
  }
  if (r.tool === "account") {
    const programme = await followupService.rewards();
    if (programme)
      return {
        ...r,
        text:
          "عندك " +
          programme.available +
          " نقطة متاحة، منها " +
          programme.expiring +
          " قريبة الانتهاء. فيكي تراجعي شروط الاستبدال بحسابك.",
        source: "نادي Plus",
      };
  }
  if (r.tool === "orders" && reminder && !r.state.order) {
    const today = await followupService.today(lab);
    const book = await lab.journal();
    const first = priorities(today.rows, today.pricing, today.followups ?? [], book.book?.muted ?? {})[0];
    return {
      ...r,
      text: first
        ? "بلّشي بالطلب " + first.number + ". " + first.reason + "."
        : "ما ظهر طلب بحاجة لمتابعة هلّق.",
      source: "متابعاتي",
    };
  }
  return r;
}

export function Chat({
  offered,
  remote,
  onRemote,
  desk,
  session,
  thread,
  setThread,
  open,
  review,
  env,
  reset,
}: Props) {
  const c = usePalette();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [permission, showPermission] = useState(false);
  const previous = useRef("");
  const [input, setInput] = useState("");
  const active = useRef<AbortController | null>(null);
  const [progress, showProgress] = useState("");
  React.useEffect(() => () => active.current?.abort(), []);
  const [pending, setPending] = useState("");
  const [focus, setFocus] = useState(false);
  const [copied, copy] = useState("");
  const { height, width } = useWindowDimensions();
  const scale = useTextScale();
  const { state, turns } = thread;
  const last = turns[turns.length - 1];
  const liveEvidence = useCurrentArticle(last?.reply.evidence);
  const { plan, lab, reduced } = desk;
  const { busy, balance } = session;
  const p = state.focus && env.index.get(state.focus);
  const order = desk.orders.find((o) => o.id === state.order);
  const name = plan === "warda" ? "وَردة" : "زَهرة";
  const action = env.warda ? "شو أداء فريقي هالأسبوع؟" : "زبونتي قالت غالي، شو جاوبها؟";
  const answerTop = useRef<{ id: number; y: number } | undefined>(undefined);
  const end = () => {
    const top = answerTop.current;
    if (!busy && (last?.reply.cards?.length || last?.reply.variants?.length) && top?.id === last.id) {
      scroll.current?.scrollTo({ y: Math.max(0, top.y - 10), animated: !reduced });
    } else scroll.current?.scrollToEnd({ animated: !reduced });
  };
  function clearThread() {
    previous.current = "";
    answerTop.current = undefined;
    reset();
    setInput("");
    copy("");
    showPermission(false);
  }
  function send(text: string) {
    const message = text.trim();
    if (!message || busy || message.length > 1200) return;
    if (active.current) return;
    if (offered && startsNewThread(message)) return clearThread();
    const suggestion = offered ? writingRequest(message) : undefined;
    if (suggestion) {
      // Never pass a request to remember personal information to the model or the thread.
      Keyboard.dismiss();
      setInput("");
      previous.current = "";
      return open("memory", undefined, suggestion);
    }
    const job = new AbortController();
    active.current = job;
    showPermission(false);
    Keyboard.dismiss();
    setPending(display(message));
    copy("");
    void session
      .task(async () => {
        const access = await session.access();
        const board = await lab.board();
        const groups: Group[] = ["account", "practice", "orders", "sales"];
        const disabled = groups.filter((g) => board.routes[g].provider !== "local");
        const privateAgent = !!access.conversation && offered;
        const preferences =
          privateAgent && !disabled.includes("account")
            ? writingPreferences((await lab.journal()).book)
            : undefined;
        const live = { ...env, disabled, privateAgent, preferences };
        if (job.signal.aborted) return;
        const resumed = live.privateAgent
          ? resumeTopic(
              message,
              turns.slice(-8).map((t) => t.reply.state.review),
            )
          : undefined;
        let r = answer(message, resumed ? { ...newChat(), review: resumed } : state, live);
        const guide = r.kind === "safety" ? undefined : guideAnswer(message, live, board.articles);
        if (guide) r = guide;
        const question =
          !guide && !resumed && remote && access.conversation
            ? projectQuestion(message, state, r, previous.current)
            : undefined;
        if (question && !disabled.length) {
          const direction = await lab.interpret(question, randomUUID(), acceptance);
          const latest = await session.access();
          const check = await lab.board();
          if (JSON.stringify(board.routes) !== JSON.stringify(check.routes))
            throw new ReviewProblem("تغيّرت الإتاحة. أعيدي السؤال.");
          if (direction && latest.conversation) {
            const refined = directed(r, direction, state, live);
            r = {
              ...refined,
              source: [refined === r ? "تحقّق محلي" : "بمساعدة النموذج", refined.source]
                .filter(Boolean)
                .join(" · "),
            };
          } else r = { ...r, source: "تعذّر الاتصال بالنموذج · جواب محلي" };
          previous.current = message.length <= 140 ? message : "";
        } else {
          previous.current = "";
          if (remote)
            r = {
              ...r,
              source: ["محلي", r.source].filter(Boolean).join(" · "),
            };
        }
        const group = r.group;
        const plan = r.kind === "tool" && live.privateAgent ? r.state.review : undefined;
        if (plan) {
          const routes = reads(plan);
          const started = Date.now();
          const seconds = Math.min(...routes.map((g) => board.routes[g].timeout));
          const cards: ReviewCard[] = [],
            lines: string[] = [],
            sources: string[] = [],
            prompts: string[] = [];
          showProgress(
            plan.focus
              ? "عم راجع سجل الطلب…"
              : plan.orders && plan.pricing
                ? "عم راجع طلباتك وخطط الربح…"
                : plan.orders
                  ? "عم راجع طلباتك…"
                  : "عم قارن خطط الربح…",
          );
          const [orders, prices] = await Promise.allSettled([
            plan.focus
              ? followupService.record(plan.focus, lab).then((record) => ({
                  cards: eventResult(record.events),
                  text:
                    "طلب " +
                    record.order.order_no +
                    " · آخر الحركات الموثّقة. ما بفترض سبب للتأخير خارج السجل.",
                  source: "سجلّ الطلب",
                  refs: plan.refs,
                }))
              : plan.orders
                ? lab.orderReview(plan.days, job.signal).then((data) => orderResult(plan, data))
                : undefined,
            plan.pricing
              ? followupService.pricing().then((data) => pricingResult(plan, data, env.index, desk.hidden))
              : undefined,
          ]);
          if (job.signal.aborted) return;
          if (orders.status === "fulfilled" && orders.value) {
            const result = orders.value;
            lines.push(result.text);
            sources.push(result.source);
            cards.push(...result.cards);
            r.state = { ...r.state, review: { ...plan, refs: result.refs ?? state.review?.refs } };
            if (!plan.focus && !plan.coach && !plan.pricing)
              prompts.push("حلّلي أدائي وحضّري خطة بيع");
            if (!plan.focus)
              prompts.push(
                plan.days === 7 ? "آخر شهر" : "آخر أسبوع",
                "قارنيهن بالفترة السابقة",
                "نص للمتابعة",
              );
            if (plan.compose && result.cards.length)
              r.draft = "أهلين فيكي، حبيت تابع معك بخصوص طلبك. في وقت مناسب نحكي فيه عن التوصيل؟";
          } else if (plan.orders) lines.push("تعذّرت قراءة الطلبات. جرّبي من سجلّ طلباتك.");
          if (prices.status === "fulfilled" && prices.value) {
            r = { ...r, proposal: prices.value.proposal, stats: prices.value.stats };
            lines.push(prices.value.text);
            sources.push(prices.value.source);
            cards.push(...prices.value.cards);
            prompts.push(
              "بيع سريع",
              "ربح أعلى للقطعة",
              plan.noLoss ? "مع التخفيض" : "بدون ما ينقص ربحي",
              plan.onlyNew ? "الكل حتى المسعّر" : "غير المسعّرة فقط",
              plan.step ? "بلا تقريب" : "قرّبي لـ٢٥",
              "قارني الخطط الست",
            );
          } else if (plan.pricing) lines.push("تعذّرت قراءة خطط الربح. ما حسبت أسعار تقديرية.");
          const accessNow = await session.access();
          const latest = await lab.board();
          if (
            !accessNow.conversation ||
            routes.some((g) => JSON.stringify(board.routes[g]) !== JSON.stringify(latest.routes[g])) ||
            Date.now() - started > seconds * 1000
          )
            throw new ReviewProblem("تغيّر الإذن أو تأخّر الرد. جرّبي من جديد.");
          if (job.signal.aborted) return;
          if (!plan.focus && sources.length) {
            if (plan.short || (!plan.deep && (plan.pricing || cards.length === 3)))
              prompts.unshift("بحث أعمق");
            if (cards.length > 2) prompts.push("اختصري");
          }
          r = { ...r, kind: "fact", text: lines.join("\n\n"), source: sources.join(" · "), cards, prompts };
        } else if (group) {
          const policy = board.routes[group];
          const started = Date.now();
          const original = r;
          try {
            r = await enrich(r, desk, live, !!access.reminder, /شهر|٣٠|30/.test(message) ? 30 : 7);
          } catch {
            r = {
              ...original,
              text: "ما قدرت أجيب أحدث الأرقام. فيكي تراجعي المصدر من حسابك.",
            };
          }
          if (
            r.state.fact ||
            r.state.topic === "delivery" ||
            ["personal", "orders", "team", "account"].includes(r.tool ?? "")
          ) {
            const current = await session.access();
            const latest = await lab.board();
            if (
              current.reminder !== access.reminder ||
              JSON.stringify(latest.routes[group]) !== JSON.stringify(policy) ||
              Date.now() - started > policy.timeout * 1000
            )
              throw new ReviewProblem("تغيّرت الصلاحية أو تأخّر الرد. أعيدي السؤال.");
          }
        }
        const topic =
          r.tool === "pricing"
            ? "sales.pricing"
            : r.state.topic === "delivery"
              ? "sales.delivery"
              : r.tool === "orders"
                ? "orders.followup"
                : r.kind === "fact" && /طريقة الاستخدام/.test(r.text)
                  ? "products.usage"
                  : r.kind === "fact" && /التنبيهات/.test(r.text)
                    ? "products.warnings"
                    : undefined;
        if (job.signal.aborted) return;
        const article = topic && reviewedArticle(board.articles, topic, message);
        if (article) r = { ...r, evidence: article };
        const turn = {
          id: (last?.id ?? 0) + 1,
          question: display(message),
          reply: r,
        };
        const recent = turns.slice(-19);
        setThread({
          state: r.state,
          turns: [
            ...recent.map((t) =>
              t.reply.proposal ? { ...t, reply: { ...t.reply, proposal: undefined } } : t,
            ),
            turn,
          ],
        });
        setInput("");
      })
      .finally(() => {
        active.current = null;
        showProgress("");
        setPending("");
      });
  }
  function copyDraft(value: string, slot = 0) {
    setThread({
      ...thread,
      turns: turns.map((t) =>
        t.id === last.id
          ? {
              ...t,
              reply: {
                ...t.reply,
                ...(slot
                  ? { variants: t.reply.variants?.map((v, i) => (i === slot - 1 ? value : v)) }
                  : { draft: value }),
              },
            }
          : t,
      ),
    });
    void session.task(async () => {
      await session.access();
      const board = await lab.board();
      const group = last.reply.group;
      if (
        !group ||
        board.routes[group].provider !== "local" ||
        (last.reply.state.review &&
          reads(last.reply.state.review).some((g) => board.routes[g].provider !== "local"))
      )
        throw new ReviewProblem("توقّفت المساعدة لهالخدمة.");
      await copyReply(value);
      copy(
        last.reply.variants?.length
          ? "نسختلك البوست " + (slot + 1) + ". ما انبعت شي."
          : "نسختلك النص. ما انبعت شي.",
      );
    });
  }
  const examples = [
    {
      icon: Search,
      q: p
        ? "شو طريقة استخدام هالمنتج؟"
        : order
          ? "شو وضع الطلب " + order.order_no + "؟"
          : "شو عنا للعناية تحت العين؟",
    },
    ...(offered
      ? [
          { icon: ClipboardList, q: "راجعي طلباتي السابقة" },
          { icon: SlidersHorizontal, q: "ساعديني أضبط ربحي" },
        ]
      : []),
    ...(offered && !p && !order ? [{ icon: MessageCircle, q: "دليل النظام" }] : []),
    { icon: env.warda ? UsersRound : MessageCircle, q: action },
    {
      icon: ShoppingBag,
      q: p ? "اكتبيلي بوست عن هالمنتج" : "بدي غسولين ومرطّب للمزة",
    },
  ];
  const narrow = width < 375 || scale > 1.15;
  const photo = offered && (
    <PhotoLookup
      key={last?.id ?? "new"}
      env={env}
      disabled={busy}
      onPick={(name) => {
        const value = (input.trim() ? input.trim() + " " : "") + "«" + name + "»";
        if (value.length > 1200) session.setNote("اختصري رسالتك شوي قبل إضافة اسم المنتج.");
        else setInput(value);
      }}
    />
  );
  return (
    <View style={offered ? { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" } : { flex: 1 }}>
      <View
        style={{
          flexDirection: "row-reverse",
          alignItems: "center",
          paddingHorizontal: 14,
          gap: 8,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="الرصيد والسجل والموافقة"
          disabled={busy}
          onPress={() => open("history")}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 48,
            flexDirection: "row-reverse",
            gap: 6,
            alignItems: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <History size={17} color={c.inkSoft} />
          <Txt kind="small" tone="soft" style={{ flexShrink: 1 }}>
            {balance?.remaining} وحدة · {plan === "warda" ? "شهري" : "يومي"}
          </Txt>
        </Pressable>
        {offered && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ذاكرة الكتابة وتفضيلاتي"
            disabled={busy}
            onPress={() => open("memory")}
            style={({ pressed }) => ({
              minHeight: 48,
              minWidth: 48,
              flexDirection: "row-reverse",
              gap: 5,
              justifyContent: "center",
              alignItems: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <NotebookPen size={19} color={c.brand} />
            {!narrow && (
              <Txt kind="small" tone="brand">
                الذاكرة
              </Txt>
            )}
          </Pressable>
        )}
        {narrow && photo}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="محادثة جديدة"
          disabled={busy}
          onPress={clearThread}
          style={({ pressed }) => ({
            minHeight: 48,
            minWidth: 48,
            justifyContent: "center",
            flexDirection: "row-reverse",
            gap: 5,
            alignItems: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Plus size={18} color={c.brand} />
          {(!offered || !narrow) && (
            <Txt tone="brand" kind="small">
              محادثة جديدة
            </Txt>
          )}
        </Pressable>
      </View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 14,
          gap: 16,
          flexGrow: 1,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onContentSizeChange={() => {
          if (!permission && (turns.length || busy || session.note)) end();
        }}
      >
        {permission && (
          <Card style={{ gap: 8 }}>
            <Txt kind="heading">شو بيطلع من المحادثة؟</Txt>
            <Txt>
              إذا وافقتِ، خادم NatureCare بيبعت سؤالك والسؤال السابق المسموح من بعد موافقتك لـ OpenAI لفهم
              الطلب وصياغة الرد. ما منرفق سجلّك أو بيانات حسابك. لا تكتبي أي معلومة شخصية.
            </Txt>
            <Txt>
              الاختيار لهالمحادثة بس، فيكي توقفيه بأي وقت. الأسئلة الخاصة بتضلّ محلية، وإذا تعذّر النموذج منكمّل
              بالأدوات المتاحة.
            </Txt>
            <Button
              title="موافقة لهالمحادثة"
              onPress={() => {
                previous.current = "";
                onRemote(true);
                showPermission(false);
              }}
            />
            <Button variant="secondary" title="كمّلي محلياً" onPress={() => showPermission(false)} />
          </Card>
        )}
        {!last && !busy && !permission && (
          <View
            style={{
              flexGrow: 1,
              justifyContent: "center",
              gap: 8,
              paddingBottom: 8,
            }}
          >
            <View style={{ alignItems: "center", paddingBottom: offered ? 8 : 12, gap: 4 }}>
              <Flower
                plan={plan}
                reduced={reduced}
                mood="hello"
                size={offered ? (height < 700 ? 72 : 106) : height < 640 ? 90 : 136}
              />
              <Txt kind="heading" tone="brand" style={{ textAlign: "center" }}>
                أهلين{desk.name ? " " + desk.name.trim().split(" ")[0] : ""}، أنا {name}
              </Txt>
              <Txt style={{ textAlign: "center" }}>
                {p ? "شو حابّة تعرفي عن هالعبوة؟" : order ? "شو بدّك نراجع بهالطلب؟" : "شو منشتغل سوا اليوم؟"}
              </Txt>
              {!!(p || order) && (
                <Txt kind="small" tone="soft">
                  {p ? p.name : "طلب " + order?.order_no}
                </Txt>
              )}
            </View>
            {examples.map(({ q, icon: Icon }) => (
              <Pressable
                key={q}
                accessibilityRole="button"
                onPress={() => send(q)}
                style={({ pressed }) => ({
                  backgroundColor: pressed ? c.brandSoft : c.surface,
                  flexDirection: "row-reverse",
                  alignItems: "center",
                  padding: 12,
                  gap: 10,
                  minHeight: 56,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: c.line,
                })}
              >
                {offered ? (
                  <View style={{ backgroundColor: c.brandSoft, borderRadius: 12, padding: 8 }}>
                    <Icon size={20} color={c.brand} />
                  </View>
                ) : (
                  <Icon size={21} color={c.brand} />
                )}
                <Txt style={{ flex: 1 }}>{q}</Txt>
                <ChevronLeft size={17} color={c.inkSoft} />
              </Pressable>
            ))}
          </View>
        )}
        {turns.map(({ id, question, reply: r }) => (
          <View
            key={id}
            style={{ gap: 10 }}
            onLayout={(e) => {
              if (last.id === id && (r.cards?.length || r.variants?.length)) {
                answerTop.current = { id, y: e.nativeEvent.layout.y };
                if (!busy && !permission) end();
              }
            }}
          >
            <View
              style={{
                alignSelf: "flex-end",
                backgroundColor: c.brand,
                borderRadius: 20,
                borderBottomRightRadius: 5,
                paddingHorizontal: 15,
                paddingVertical: 11,
                maxWidth: "92%",
              }}
            >
              <Txt tone="onBrand">{question}</Txt>
            </View>
            <View style={{ gap: offered ? 8 : 6 }}>
              {offered ? (
                <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
                  <Face plan={plan} />
                  <View style={{ flex: 1 }}>
                    <Txt tone="brand" style={{ fontFamily: font.bold }}>
                      {name}
                    </Txt>
                    {!!r.source && (
                      <Txt kind="small" tone="soft">
                        {r.source}
                      </Txt>
                    )}
                  </View>
                </View>
              ) : (
                <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>
                  {name}
                  {r.source ? "  ·  " + r.source : ""}
                </Txt>
              )}
              <Txt accessibilityLiveRegion={id === last.id ? "polite" : "none"} selectable>
                {r.text}
              </Txt>
              {!!r.stats?.length && (
                <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 }}>
                  {r.stats.map(({ label, value }) => (
                    <View
                      key={label}
                      style={{
                        flexBasis: "46%",
                        flexGrow: 1,
                        flexDirection: "row-reverse",
                        alignItems: "center",
                        gap: 6,
                        paddingVertical: 9,
                        paddingHorizontal: 10,
                        backgroundColor: c.brandSoft,
                        borderRadius: 12,
                      }}
                    >
                      <Txt kind="small" style={{ flex: 1 }}>
                        {label}
                      </Txt>
                      <Txt tone="brand" style={{ fontFamily: font.bold }}>
                        {value.toLocaleString("en-US")}
                      </Txt>
                    </View>
                  ))}
                </View>
              )}
              {r.cards?.map((row, i) => {
                const content = (
                  <View
                    style={{
                      flexDirection: "row-reverse",
                      alignItems: "center",
                      gap: 10,
                      padding: 12,
                      backgroundColor: c.surface,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: c.line,
                    }}
                  >
                    {!!row.order && <Clock3 size={18} color={c.brand} />}
                    <View style={{ flex: 1, gap: 4 }}>
                      <Txt style={{ fontFamily: font.bold }}>{row.title}</Txt>
                      <Txt kind="small" tone="soft">
                        {row.detail}
                      </Txt>
                    </View>
                    {!!row.amount && (
                      <View
                        style={{
                          padding: 8,
                          borderRadius: 12,
                          backgroundColor: c.brandSoft,
                          maxWidth: "44%",
                        }}
                      >
                        <Txt kind="small" tone="brand">
                          للزبونة
                        </Txt>
                        <Txt tone="brand" style={{ fontFamily: font.bold }}>
                          {row.amount}
                        </Txt>
                      </View>
                    )}
                    {!!row.order && id === last.id && <ChevronLeft size={18} color={c.brand} />}
                  </View>
                );
                return row.order && id === last.id ? (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    disabled={busy}
                    accessibilityLabel={"سجل " + row.title}
                    onPress={() => send("سجل الحركة " + ["الاول", "الثاني", "الثالث", "الرابع", "الخامس"][i])}
                    style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                  >
                    {content}
                  </Pressable>
                ) : (
                  <View key={i}>{content}</View>
                );
              })}
              {id === last.id && r.evidence && liveEvidence && (
                <Txt tone="soft" kind="small">
                  مركز المعرفة · {r.evidence.text}
                  {"\n"}
                  {r.evidence.source} · نسخة {r.evidence.version}
                </Txt>
              )}
              {id !== last.id && r.ids.length > 0 && r.kind !== "compare" && (
                <Txt kind="small" tone="soft">
                  {r.ids
                    .map((k) => env.index.get(k)?.name)
                    .filter(Boolean)
                    .join("، ")}
                </Txt>
              )}
              {id !== last.id && !!r.draft && (
                <Txt tone="soft">{[r.draft, ...(r.variants ?? [])].join("\n\n")}</Txt>
              )}
            </View>
            {id === last.id && (!busy || (!!r.variants?.length && !pending)) && (
              <>
                {r.kind !== "write" &&
                  r.ids.map((key, i) => {
                    const row = env.index.get(key);
                    if (!row) return null;
                    const image = lab.artwork(row);
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="button"
                        accessibilityLabel={"اختاري " + row.name}
                        onPress={() => send("«" + row.name + "»")}
                        style={({ pressed }) => ({
                          backgroundColor: pressed ? c.brandSoft : c.surface,
                          padding: 10,
                          borderRadius: 16,
                          gap: 10,
                          flexDirection: "row-reverse",
                          alignItems: "center",
                          minHeight: 56,
                        })}
                      >
                        {image ? (
                          <Image
                            source={{
                              uri: previewPhoto(
                                server.url,
                                image,
                                row.media.find((m) => m.url === image)?.thumb ?? undefined,
                              ),
                            }}
                            resizeMode="contain"
                            accessible={false}
                            style={{ width: 50, height: 54, borderRadius: 10 }}
                          />
                        ) : (
                          <Txt tone="brand">{i + 1}</Txt>
                        )}
                        <View style={{ flex: 1 }}>
                          <Txt>{row.name}</Txt>
                          <Txt tone="soft" kind="small">
                            {env.search.groups.get(row.category_id)}
                          </Txt>
                        </View>
                        <ChevronLeft size={17} color={c.inkSoft} />
                      </Pressable>
                    );
                  })}
                {r.kind !== "write" && r.ids.length === 1 && (
                  <Button
                    variant="secondary"
                    title="افتحي البطاقة والصور"
                    onPress={() => desk.viewProduct(r.ids[0])}
                  />
                )}
                {!!r.draft &&
                  [r.draft, ...(r.variants ?? [])].map((draft, i) => (
                    <Message
                      key={id + "-" + i}
                      initial={draft}
                      disabled={busy}
                      copyTitle={
                        r.variants?.length ? "نسخ البوست " + (i + 1) : r.state.post ? "نسخ البوست" : undefined
                      }
                      caption={
                        r.variants?.length
                          ? "بوست " + (i + 1) + " من " + (r.variants.length + 1)
                          : r.state.post
                            ? "بوست جاهز للنسخ"
                            : undefined
                      }
                      copy={(value) => copyDraft(value, i)}
                    />
                  ))}
                {!!copied && (
                  <Txt tone="brand" accessibilityLiveRegion="polite">
                    {copied}
                  </Txt>
                )}
                {!!r.selection && (
                  <Button title="راجعي العبوات والوجهة" onPress={() => review(r.selection!)} />
                )}
                {!!r.tool && (
                  <Button
                    title={r.tool === "pricing" && r.proposal ? "راجعي الخطة قبل الحفظ" : titles[r.tool]}
                    onPress={() => open(r.tool!, r)}
                  />
                )}
                {r.state.review?.pricing && r.tool !== "pricing" && (
                  <Button
                    variant="secondary"
                    title={r.proposal ? "راجعي الخطة قبل الحفظ" : "افتحي التسعير"}
                    onPress={() => open("pricing", r)}
                  />
                )}
                {r.prompts && (
                  <View
                    style={{
                      flexDirection: "row-reverse",
                      flexWrap: "wrap",
                      gap: 6,
                    }}
                  >
                    {r.prompts.map((q) => (
                      <Chip active={false} title={q} key={q} onPress={() => send(q)} />
                    ))}
                  </View>
                )}
              </>
            )}
          </View>
        ))}
        {busy && (
          <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
            {!!pending && <Txt tone="soft">{pending}</Txt>}
            <View
              style={{
                flexDirection: "row-reverse",
                alignItems: "center",
                gap: 8,
              }}
            >
              <ActivityIndicator color={c.brand} />
              <Txt style={{ flex: 1 }}>{progress || "عم راجع التفاصيل…"}</Txt>
              {!!progress && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="إلغاء المراجعة"
                  onPress={() => {
                    active.current?.abort();
                    showProgress("تم إيقاف المراجعة");
                  }}
                  style={({ pressed }) => ({ padding: 13, opacity: pressed ? 0.55 : 1 })}
                >
                  <X size={20} color={c.brand} />
                </Pressable>
              )}
            </View>
          </View>
        )}
        {!!session.note && (
          <Txt tone="danger" accessibilityLiveRegion="polite">
            {session.note}
          </Txt>
        )}
        {!!session.stored && !last && (
          <Card>
            <Button variant="secondary" title="راجعي المسودة المحفوظة" onPress={() => open("history")} />
          </Card>
        )}
      </ScrollView>
      <View
        style={{
          backgroundColor: c.surface,
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 8,
          gap: 6,
          borderTopWidth: 1,
          borderColor: c.line,
        }}
      >
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 6 }}>
          <Pressable
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="كل الأدوات"
            onPress={() => open("home")}
            style={({ pressed }) => ({
              height: 48,
              width: 48,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? c.brandSoft : c.surfaceAlt,
              borderRadius: 24,
            })}
          >
            <LayoutGrid size={22} color={c.brand} />
          </Pressable>
          {!narrow && photo}
          <TextInput
            numberOfLines={offered ? 1 : undefined}
            testID="nature-ai-chat"
            accessibilityLabel={"رسالتك إلى " + name}
            placeholder={"اسألي " + name + "…"}
            placeholderTextColor={c.inkSoft}
            value={input}
            onChangeText={setInput}
            maxLength={1200}
            editable={!busy}
            multiline
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            style={{
              flex: 1,
              textAlign: "right",
              writingDirection: "rtl",
              fontFamily: font.regular,
              fontSize: 16 * scale,
              lineHeight: 25 * scale,
              paddingHorizontal: 14,
              paddingVertical: offered ? 8 : 10,
              backgroundColor: c.ivory,
              borderRadius: offered ? 22 : 23,
              borderWidth: 1,
              borderColor: focus ? c.brand : c.fieldLine,
              color: c.ink,
              minHeight: 48,
              maxHeight: 104,
            }}
          />
          <Pressable
            testID="nature-ai-send"
            accessibilityRole="button"
            accessibilityLabel="إرسال الرسالة"
            accessibilityState={{ disabled: busy || !input.trim() }}
            disabled={busy || !input.trim()}
            onPress={() => send(input)}
            style={({ pressed }) => ({
              height: 48,
              width: 48,
              borderRadius: 24,
              backgroundColor: input.trim() && !busy ? c.brand : c.surfaceAlt,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <ArrowUp size={23} color={input.trim() && !busy ? c.onBrand : c.inkSoft} />
          </Pressable>
        </View>
        {offered ? (
          <Pressable
            disabled={busy}
            accessibilityRole="button"
            onPress={() => {
              previous.current = "";
              if (remote) onRemote(false);
              else {
                showPermission(!permission);
                scroll.current?.scrollTo({ y: 0, animated: !reduced });
              }
            }}
            style={({ pressed }) => ({
              minHeight: 48,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Txt kind="small" tone="brand">
              {remote
                ? "OpenAI مفعّل · إيقاف والعودة للمحلي"
                : permission
                  ? "إخفاء التفاصيل"
                  : "وضع محلي · فعّلي الذكاء الاصطناعي"}
            </Txt>
          </Pressable>
        ) : (
          <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>
            وضع محلي · بلا أسماء أو أرقام زبائن
          </Txt>
        )}
      </View>
    </View>
  );
}
