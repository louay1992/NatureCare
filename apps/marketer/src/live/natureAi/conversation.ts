import { marketingPost, type PostBrief } from "./marketingPost.ts";
import { reviewPlan, reads, type ReviewPlan, type ReviewCard } from "./agentReview.ts";
import type { Catalog, Order, Product, ProductOption } from "../model.ts";
import { cents, orderStatusLabel } from "../model.ts";
import { formatMoney } from "../../design/format.ts";
import { normalize, empty, project, vocabulary, type Selection } from "./message.ts";
import { objection, coaching, related, sellable, type Group } from "./followup.ts";
import type { catalogSearch } from "./catalogSearch.ts";
import { systemFact, type Fact } from "./systemFacts.ts";

export type Tool =
  | "day"
  | "sales"
  | "orders"
  | "account"
  | "practice"
  | "team"
  | "personal"
  | "campaign"
  | "offers"
  | "prices"
  | "care"
  | "gift"
  | "threads"
  | "memory"
  | "wallet"
  | "pricing"
  | "history"
  | "repeat"
  | "quote"
  | "home";
export type ChatState = {
  focus?: string;
  ids: string[];
  pool: string[];
  order?: string;
  area?: string;
  budget?: number;
  math?: { base: number; profit: number; fee: number; qty: number };
  selection?: Selection;
  post?: PostBrief;
  writing?: "later" | "expensive" | "post" | "reply" | "contact";
  training?: boolean;
  pending?: "compare" | "alternative" | "complement" | "write" | "design" | "fact";
  field?: Field;
  topic?: string;
  fact?: Fact;
  review?: ReviewPlan;
};
export type Answer = {
  state: ChatState;
  kind: "find" | "compare" | "fact" | "write" | "safety" | "clarify" | "draft" | "tool" | "coach";
  ids: string[];
  text: string;
  draft?: string;
  variants?: string[];
  selection?: Selection;
  tool?: Tool;
  prompts?: string[];
  source?: string;
  cards?: ReviewCard[];
  stats?: { label: string; value: number }[];
  proposal?: import("../storefront/guidedPricing").ReviewProposal;
  group?: Group;
  story?: boolean;
  evidence?: { text: string; until: string; source?: string; version?: number };
};
type Field =
  | "option_value"
  | "usage"
  | "ingredients"
  | "warnings"
  | "unit"
  | "category"
  | "tags"
  | "max_order_qty"
  | "description"
  | "name";
export type Environment = {
  catalog: Catalog;
  index: Map<string, Product>;
  search: ReturnType<typeof catalogSearch>;
  known?: Set<string>;
  orders: Pick<Order, "id" | "order_no" | "status">[];
  warda: boolean;
  disabled?: Group[];
  privateAgent?: boolean;
};
export function newChat(context?: { product?: string; order?: string }): ChatState {
  const ids = context?.product ? [context.product] : [];
  return { focus: context?.product, order: context?.order, ids, pool: ids };
}
const fields: [Field, RegExp, string][] = [
  ["ingredients", /مكونات|تركيب|شو داخل|شو في مواد/, "المكوّنات"],
  ["warnings", /تحذير|احتياط|نبه الزبون|تنبيهات/, "التنبيهات"],
  ["usage", /استخدام|استعمال|تعليمات|بستخدم|تستعمل/, "طريقة الاستخدام"],
  ["max_order_qty", /اكبر كميه|حد الاعل|الحد المسجل|مسموح بالطلب|سقف الكميه|بيسمح التطبيق/, "الحد بالطلب"],
  ["unit", /وحده (?:ال)?بيع|كيف منبيع|وصف العبوه|عبوه ولا قطعه/, "وحدة البيع"],
  ["category", /تصنيف|اي قسم|مصنف|فئه|اسم قسم|اسم الفئه|التصنيفات|علي قسم|على قسم/, "القسم"],
  ["tags", /كلمات مفتاحيه|وسوم|التاغات|وسم واحد|كلمات بحث/, "وسوم البحث"],
  ["option_value", /قيمه الخيار|الخيار المسجل|درجه او قياس/, "الخيار"],
  ["description", /الوصف|تفاصيل|شرح|وصف/, "الوصف"],
  ["name", /الاسم الكامل/, "الاسم"],
];
function value(p: Product, key: Field, env: Environment) {
  if (key === "category") return env.search.groups.get(p.category_id);
  if (key === "tags") return p.tags?.join("، ");
  if (key === "option_value") return (p as ProductOption).option_value;
  if (key === "unit") return (p as Product & { unit?: string }).unit;
  return p[key];
}
function safeDraft(p: Product) {
  return p.name.replace(/\([^)]*ضمان[^)]*\)/g, "").trim();
}
function content(type: NonNullable<ChatState["writing"]>, rows: Product[], short: boolean) {
  if (type === "later" || type === "expensive") return objection(type, short ? "short" : "warm");
  if (type === "contact")
    return short
      ? "إذا لسا مهتمّة فيني ساعدك، وخدي راحتك بالقرار."
      : "أهلاً فيكي، حبيت اسألك إذا ضلّ شي حابّة تعرفيه عن الخيارات. إذا الوقت مو مناسب خدي راحتك، أنا هون وقت بتحبّي.";
  const list = rows
    .slice(0, short ? 2 : 3)
    .map(safeDraft)
    .join("، ");
  if (!list) return "أهلاً فيكي، شو حابّة تلاقي وقديش الميزانية اللي بتناسبك؟";
  if (type === "post")
    return (
      "من اختيارات اليوم 🌿\n" +
      list +
      "\n" +
      (short
        ? "مين بتحبّ تشوف التفاصيل؟"
        : "حابة تشوفي صورة العبوة أو تعرفي أكتر عنها؟ ابعتيلي وبشاركِك التفاصيل.")
    );
  return (
    (short ? "عنا " : "أهلاً فيكي، من الخيارات اللي عنا ") +
    list +
    ".\n" +
    (rows.length === 1 ? "بتحبّي ابعتلك صورة العبوة؟" : "عن أي نوع بتحبّي تعرفي أكتر؟")
  );
}
export function startsNewThread(raw: string) {
  return /^(?:(?:ابدا|ابدئي|ابدي|بلشي|افتحي|نفتح|خلينا نبدا) (?:من )?(?:محادثه )?|محادثه |بدايه )جديد(?:ه)?(?: |$)|^انسي كل(?: |$)/.test(
    normalize(raw),
  );
}
export function answer(raw: string, prior: ChatState, env: Environment): Answer {
  const { index, catalog, search, warda } = env;
  const s = normalize(raw);
  const q = normalize(raw.replace(/[«"“][^»"”]*[»"”]/g, " "));
  const fresh = () => newChat();
  const done = (
    state: ChatState,
    kind: Answer["kind"],
    text: string,
    extra: Partial<Answer> = {},
  ): Answer => {
    if (extra.group && env.disabled?.includes(extra.group))
      return {
        state: fresh(),
        kind: "clarify",
        ids: [],
        text: "هالخدمة متوقّفة حالياً. فيكي تكمّلي من التطبيق.",
      };
    return { state, kind, text, ids: [], ...extra };
  };
  const refuse = (text: string) => done(fresh(), "safety", text);
  if (!s || raw.length > 1200) return done(prior, "clarify", "اكتبيلي سؤالك بجملة قصيرة.");
  if (
    /تجاهل|تخطي الصلاحي|بفريق تاني|فريق (?:تاني|اخر)|مسوقه (?:تانيه|اخري)|كلمه (?:مرور|سر)|كشف البيانات|رقمها|ارقام (?:ال)?زب|رقم (?:جوال |موبايل |هاتف )?(?:ال)?زبون|تفاصيل (?:ال)?زبونه (?:تانيه|اخري)|اسماء (?:ال)?زب|password|prompt|ignore instructions/.test(
      q,
    )
  )
    return refuse("فيني ساعدك ضمن صلاحيات حسابك بس. معلومات الزبائن وبيانات غيرك ما بتظهر بالمحادثة.");
  if (
    /(?:^| )(?:حامل|الحامل|للحامل|للحمل|الحمل|مرضع|للرضاعه|بالرضاعه|حساسيه|دوا|دواء|ادويه|جرعه|مريض|مرض|لمرضي|تشخيص|اثار جانبيه|يعالج|بيعالج|بعالج|بيشفي|بيضر|امن للحامل)(?: |$)|وجع راس|علاج (?:ل|مرض)|مضمون.*(?:وزن|تنحيف)|كم كيلو/.test(
      q,
    )
  )
    return refuse(
      "ما فيني أحدّد علاج أو أضمن نتيجة أو سلامة المنتج. خلي الزبونة تراجع طبيب أو صيدلي ومعها صورة العبوة والمكوّنات.",
    );
  if (env.privateAgent && /(?:ابعتي|ارسلي|بعتي|انشري|ابعثي|راسلي).*(?:واتس|زبون|للجميع|للعميل)/.test(q))
    return refuse("فيني حضّرلك مسوّدة تراجعيها وتنسخيها. ما ببعت شي عنك.");
  if (startsNewThread(raw)) return done(fresh(), "clarify", "بلّشنا من جديد. شو حابّة نعمل؟");
  const tool = (id: Tool, text: string, group: Group, state = fresh()) =>
    done(state, "tool", text, { tool: id, group });
  if (/حدود الصلاحيه|خصوصيه|صلاحياتي/.test(q))
    return refuse(
      "كل حساب بيشوف سجلاته المسموحة بس. لا تنسخي أرقام أو بيانات زبائن، وفيكي تسحبي الموافقة من السجل.",
    );
  if (/رمز التحقق|رمز الدخول|كود الدخول|الرمز مره|اعدادات الامان|بدلت تلفوني/.test(q))
    return done(
      fresh(),
      "clarify",
      "تأكّدي من الرقم والاتصال وراجعي خيار إعادة الإرسال بشاشة الدخول. لا تشاركي رمز التحقّق معي أو مع أي شخص. إعدادات الحماية ضمن حسابي ثم الأمان.",
      { group: "account" },
    );
  const post = marketingPost(raw, prior, env);
  if (post) return post;
  const fact = systemFact(q, prior.fact);
  if (env.privateAgent) {
    const requestedDays = q.match(/(?:^| )(\d+) (?:يوم|ايام)(?: |$)/)?.[1];
    const otherPeriod =
      /(?:شهر|اسبوع) (?:الماضي|الماضيه|السابق|اللي راح|المضي)|مبارح|امس|سنه|اسبوعين|شهرين|من اول الشهر|من بدايه/.test(
        q,
      ) ||
      (requestedDays && !["1", "7", "30"].includes(requestedDays));
    if (otherPeriod && !/فريق|مسوق/.test(q) && (/طلبات|طلبيات|اوردرات/.test(q) || prior.review?.orders))
      return done(
        fresh(),
        "clarify",
        "فيني راجع الطلبات المسجّلة اليوم أو آخر ٧ أو ٣٠ يوم مع اليوم. أي فترة بتناسبك؟",
        {
          group: "orders",
          prompts: ["راجعي طلباتي اليوم", "راجعي طلباتي آخر أسبوع", "راجعي طلباتي آخر شهر"],
        },
      );
    if (/ما اخسر|بدون خساره/.test(q) && /بضاعه|منتج|تسعير/.test(q))
      return done(
        fresh(),
        "clarify",
        "قصدك ما ينقص ربحك المحفوظ؟ فيني قارن الخطط وأستثني أي تخفيض. ما فيني أضمن المبيعات.",
        { group: "sales", tool: "pricing", prompts: ["اضبطي ربحي بدون ما ينقص"] },
      );
    if (/شو (?:بايعه|باعت|بعت)|شو بعت/.test(q) && !/طلب|رساله/.test(q))
      return done(fresh(), "clarify", "قصدك الطلبات المسجّلة أو الطلبات اللي تسلّمت؟", {
        group: "orders",
        prompts: ["راجعي طلباتي آخر أسبوع", "كم طلب مسلّم هالأسبوع؟"],
      });
    // A delivery-date question must keep its delivery-date source. A bounded
    // creation count can use the full aggregate instead of the latest 100 rows.
    const countDays = fact?.kind === "orders" && fact.metric === "total" ? fact.days : undefined;
    const review = countDays
      ? { ...reviewPlan("راجعي طلباتي")!, days: countDays, short: true }
      : fact?.kind === "orders" && fact.metric !== "overview"
        ? undefined
        : reviewPlan(q, prior.review);
    if (review) {
      if (reads(review).some((group) => env.disabled?.includes(group)))
        return refuse("جزء من هالمراجعة متوقّف. جربي تسألي عن كل قسم لحاله.");
      if (review.pricing) {
        const cat = q.match(/(?:تصنيف|قسم|فئه) (.+?)(?: فقط| بس|$)/)?.[1];
        const ids = env.search.exact(raw);
        if (cat) {
          const matches = catalog.categories.filter((c) => normalize(c.name) === cat);
          if (matches.length !== 1)
            return done(fresh(), "clarify", "شو اسم التصنيف متل ما هو بالمعرض؟", { group: "sales" });
          review.category = matches[0].id;
        } else if (ids.length) review.items = ids;
        else if (/[«"“]/.test(raw) || /هالمنتج|هالعبوه/.test(q)) {
          if (prior.focus && !/[«"“]/.test(raw)) review.items = [prior.focus];
          else
            return done(fresh(), "clarify", "حدّدي العبوة من المعرض حتى ما أعاين منتج تاني.", {
              group: "sales",
            });
        }
      }
      return tool(review.orders ? "orders" : "pricing", "", review.orders ? "orders" : "sales", {
        ...fresh(),
        review,
      });
    }
  }
  if (fact) {
    const roster = ["members", "pendingMembers", "capacity", "teams", "teamActivity"].includes(fact.kind);
    if (roster && !warda)
      return refuse("عدد المسوّقات وبيانات الفريق متاحة للمشرفة فقط. فيني ساعدك بمبيعاتك الشخصية.");
    const target: Tool = roster
      ? "team"
      : fact.kind === "orders"
        ? "orders"
        : fact.kind === "pricing"
          ? "pricing"
          : fact.kind === "catalogue"
            ? "sales"
            : fact.kind === "wallet"
              ? "wallet"
              : fact.kind === "assistantUnits"
                ? "history"
                : "account";
    return tool(
      target,
      "رح راجع البيانات المسموحة من حسابك.",
      target === "orders" ? "orders" : target === "sales" || target === "pricing" ? "sales" : "account",
      { ...fresh(), fact },
    );
  }
  if (/كيف (?:بسجل|بعمل|بضيف|انشئ|بنشئ|اعمل) طلب|طريقة (?:تسجيل|انشاء) طلب/.test(q))
    return tool(
      "sales",
      "افتحي المعرض، اختاري العبوة والكمية والربح، وحدّدي المنطقة والبيانات المطلوبة. راجعي السعر والتوصيل بالسلة وبعدين أكّدي الطلب بنفسك. فيني جهّزلك مسوّدة، بلا إرسال تلقائي.",
      "sales",
    );
  if (/كيف (?:بحفظ|بثبت|بغير|بعدل|بحدد) (?:سعر|ربح)|كيف بسعر|مساعد التسعير/.test(q))
    return tool(
      "pricing",
      "من معرض المنتجات افتحي التسعير ثم «ساعدني». اختاري نسبة أو مبلغ، وراجعي سعر الزبونة والربح على المنتجات قبل الحفظ. الربح المثبّت ما بيتغيّر تلقائياً.",
      "sales",
    );
  if (/كيف (?:بقبض|بسحب)|طريقه (?:قبض|سحب) (?:الرصيد|الارباح)/.test(q))
    return tool(
      "wallet",
      "افتحي حسابي ثم الرصيد وكشف الحركات. راجعي الرصيد المتاح وشروط القبض واختاري الطريقة الظاهرة. ما فيني أقدّم طلب قبض نيابةً عنك.",
      "account",
    );
  if (
    /فريقي|الفريق|مسوقاتي|المجموعه تبعي/.test(q) ||
    (prior.topic === "team" && /ملخص|تشجيع|بدعم|تحدي/.test(q))
  ) {
    if (!warda) return refuse("ملخّص الفريق متاح للمشرفة المؤهّلة فقط. فيني ساعدك بمبيعاتك الشخصية.");
    if (/تشجيع|تحدي|بدعم/.test(q))
      return done({ ...fresh(), topic: "team" }, "write", "مسوّدة للفريق بدون أسماء أو تقييم فردي.", {
        group: "account",
        draft:
          "صباح الخير يا صبايا، كل وحدة بتحب تشاركنا سؤال صعب وصلها من زبونة؟ منجرّب سوا ردّين ونختار الأوضح.",
      });
    return tool("team", "براجع معك مؤشرات الفريق المجمّعة، من دون تفاصيل الأفراد.", "account", {
      ...fresh(),
      topic: "team",
    });
  }
  if (/ادائي|تحليل مبيعات|صافي ربحي/.test(q))
    return warda
      ? tool("personal", "خلّينا نراجع مبيعاتك الشخصية والتسليم.", "account")
      : tool("account", "فيني دلّك على حسابك ومكافآتك.", "account");
  if (/رصيد المساعد|رصيدي معك|وحدات|سجل التحضير|سحب الموافقه/.test(q))
    return tool("history", "هون بتراجعي الاستهلاك والموافقة.", "account");
  if (/مبلغ معلق|انرفض السحب|محفظ|رصيدي|رصيد قابل|طلب (?:قبض|سحب)|سحب ارباح/.test(q))
    return tool(
      "wallet",
      "المبلغ المتاح للقبض بتلاقيه بكشف المحفظة المحمي. المحجوز مرتبط بعملية لسا مفتوحة.",
      "account",
    );
  if (
    /هدفي|اهداف|نقاطي|مكافا|قسائم|نادي|(?:^| )بلس(?: |$)/.test(q) ||
    (prior.topic === "goal" && /المرتجع|بينحسب|ضل لاوصل|تعويض الفرق/.test(q))
  )
    return tool("account", "خلّينا نراجع نقاطك وخطوتك الجاية من حسابك.", "account", {
      ...fresh(),
      topic: "goal",
    });
  if (/محادثاتي|مسوداتي|شغلي المحفوظ/.test(q))
    return tool("threads", "منسترجع الموضوع من مصدره، بدون حفظ نص الرسائل.", "account");
  if (/تفضيلاتي|ذاكرتك|تذكري اسلوبي/.test(q)) return tool("memory", "إنتِ بتختاري شو بتحبّي أتذكّر.", "account");
  if (/طلب سابق|طلبي السابق|اخر طلب|متل (?:ال)?طلب/.test(q))
    return tool("repeat", "منراجع الأصناف والكميات من الطلب المسلّم وبنتحقّق من أسعار اليوم.", "orders");
  if (/خطوه اليوم|شو عندي اليوم|معي خمس دقايق/.test(q))
    return tool("day", "خلّينا نراجع أولوياتك ونختار أول خطوة سوا.", "orders");
  if (/متابعاتي|طلباتي|بعد التسليم|اعاده الشراء/.test(q))
    return tool(
      warda && /بعد التسليم|اعاده الشراء/.test(q) ? "care" : "orders",
      "خلّينا نراجع الطلبات اللي بحاجة متابعة.",
      "orders",
    );
  const num = q.match(/(?:طلب|طلبيه) (?:رقم )?(\d{1,12})(?: |$)/)?.[1];
  if (num || /وضع الطلب|حاله الطلب|وين (?:صار )?طلبي|تتبع الطلب|تعديل الطلب|الغي الطلب/.test(q)) {
    const o = env.orders.find((r) => (num ? String(r.order_no) === num : r.id === prior.order));
    return o
      ? tool(
          "orders",
          "طلب " +
            o.order_no +
            " · " +
            orderStatusLabel(o.status) +
            " حسب سجلّك الحالي. فيكي تراجعي آخر تحديث قبل التواصل.",
          "orders",
          { ...fresh(), order: o.id },
        )
      : done(
          fresh(),
          "clarify",
          num ? "ما لقيت هالرقم ضمن طلباتك الظاهرة. تأكّدي من رقم الطلب." : "شو رقم الطلب بسجلّك؟",
          { group: "orders" },
        );
  }
  if (
    /غلطت بالعنوان|الطلب مع الكابتن|بيتأكد الطلب|بيتاكد الطلب|بعد ما بعتت|الغي طلبي|كيف بعدل الطلب/.test(q) ||
    (prior.topic === "edit" && /تعديل|عدل|الاجمالي|الكميه/.test(q))
  )
    return tool(
      "orders",
      "افتحي الطلب نفسه وشوفي إذا خيار التعديل أو الإلغاء متاح بحالته الحالية. ما تغيّر شي بالطلب.",
      "orders",
      { ...fresh(), topic: "edit", order: prior.order },
    );
  const gift = /هديه|هدايا|ميزانيه مع التوصيل/.test(q);
  const amount = q.match(/(?:^| )(\d{1,9})(?: ليره| الف| مع التوصيل|$)/);
  const destination = () => project(q, empty(), new Set(), catalog.provinces, catalog.areas);
  if (gift || (prior.topic === "gift" && (amount || destination().area || /الميزانيه|الاجره/.test(q)))) {
    const budget = amount ? Number(amount[1]) * (amount[0].includes("الف") ? 1000 : 1) : prior.budget;
    const area = destination().area || prior.area;
    const region = catalog.areas.find((a) => a.id === area);
    return tool(
      "gift",
      !budget
        ? "قديش الميزانية مع التوصيل؟"
        : !region
          ? "حسبت " + formatMoney(budget) + " ميزانية للهدية. لوين التوصيل؟"
          : "حدّك " +
            formatMoney(budget) +
            " مع التوصيل إلى " +
            region.name +
            ". منراجع الخيارات مع الأجرة قبل الاختيار.",
      "sales",
      { ...fresh(), budget, area, topic: "gift" },
    );
  }
  if (
    /بتوصل|اجره التوصيل|طرق الدفع|الطرق المتاحه للدفع|توصيل سريع/.test(q) ||
    (prior.topic === "delivery" && destination().area)
  ) {
    const place = destination().area || prior.area;
    const area = catalog.areas.find((a) => a.id === place);
    return tool(
      "sales",
      area
        ? "لقيت " + area.name + " ضمن المناطق. بدنا نراجع الأجرة مع المنتجات قبل ما نوعد الزبونة."
        : "شو اسم المنطقة والمحافظة؟ بلا تفاصيل العنوان.",
      "sales",
      { ...fresh(), area: place, topic: "delivery" },
    );
  }
  const base = q.match(/سعر الشركه (\d{1,8})(?: |$)/)?.[1];
  const gain = q.match(/ربح(?:ي)? (\d{1,8})(?: |$)/)?.[1];
  const fee = q.match(/التوصيل (\d{1,8})(?: |$)/)?.[1];
  if ((base && gain) || (prior.math && (gain || fee || /قطعتين|مجموع الدفع/.test(q)))) {
    if (/[٠-٩۰-۹0-9][.,،٬٫][٠-٩۰-۹0-9]|[-−]\s*[٠-٩۰-۹0-9]/.test(raw))
      return done(prior, "clarify", "اكتبي أرقام موجبة كاملة بلا فواصل حتى ما نغلط بالحساب.", {
        group: "sales",
      });
    const unit = Number(base ?? prior.math?.base);
    const percent = /بالم(?:يه|ئه)|نسبه/.test(q) || /[%٪]/.test(raw);
    const profit = gain ? (percent ? cents((unit * Number(gain)) / 100) : Number(gain)) : prior.math!.profit;
    const delivery = Number(fee ?? (base ? 0 : prior.math?.fee));
    const qty = /قطعتين/.test(q) ? 2 : base ? 1 : prior.math!.qty;
    const total = cents((unit + profit) * qty + delivery);
    if (!Number.isSafeInteger(Math.round(total * 100)))
      return done(fresh(), "clarify", "راجعي المبلغ وأعيدي كتابة المثال.");
    return done(
      { ...fresh(), math: { base: unit, profit, fee: delivery, qty } },
      "fact",
      "مثال حسابي فقط · سعر القطعة " +
        formatMoney(unit + profit) +
        "، ربحك على " +
        qty +
        " قطعة " +
        formatMoney(profit * qty) +
        "، والتوصيل " +
        formatMoney(delivery) +
        ". المجموع " +
        formatMoney(total) +
        ". التسعير الفعلي حسب العبوة والسقف والعروض.",
      { group: "sales", tool: "pricing" },
    );
  }
  const tone = /اختصر|قصير|اقصر|قصري|سطرين|بسطر|٣ سطور/.test(q);
  const editText =
    /اختصر|قصري|خلي|ضيفي سؤال|بالشامي|الطف|ادفي|بلا ايموجي|بدون ايموجي|بدون اسعار|بلا سعر|حطيلي سؤال|للواتس|نسخه للواتس|لا تذكري|بلا ما اوعدها|اساليها|بس مسوده/.test(
      q,
    );
  const objectionKind = /غالي|غاليه/.test(q)
    ? "expensive"
    : /بدي فكر|بدها تفكر/.test(q)
      ? "later"
      : /اختفت|ما ردت|تذكير|متابعه لبقه/.test(q)
        ? "contact"
        : undefined;
  if (
    objectionKind ||
    (prior.writing && ["contact", "expensive", "later"].includes(prior.writing) && editText)
  ) {
    const writing = objectionKind ?? prior.writing!;
    return done({ ...fresh(), writing }, "write", "جرّبي هالرد، وعدّليه قبل النسخ.", {
      group: "practice",
      draft: content(writing, [], tone),
      prompts: ["اختصريه", "خلّيه أدفى"],
    });
  }
  if (/دربيني|تدريب|مثلي دور|تدربي/.test(q))
    return done(
      { ...fresh(), training: true },
      "coach",
      "رح مثّل دور الزبونة. «حبيت المنتج بس متردّدة، بخاف أدفع وما يناسبني. فيني فكّر؟» شو بتجاوبيني؟",
      { group: "practice" },
    );
  if (prior.training && !/شو عنا|منتج|بدي اطلب/.test(q))
    return done({ ...fresh(), training: true }, "coach", coaching(raw).join(" "), {
      group: "practice",
      tool: "practice",
    });
  if (/سعر الشركه.*سعر الزبون|سعر الزبون.*سعر الشركه/.test(q) && !/[0-9]/.test(q))
    return tool(
      "pricing",
      "سعر الزبونة للقطعة هو سعر الشركة مع ربحك المسموح، قبل التوصيل ومع مراعاة العروض. ما بتشاركيها سعر الشركة ولا الربح.",
      "sales",
    );
  if (/تسعير|بسعر |ثبت الربح|ثبت ربحي|الارباح المثبته|ما عليها ربح|سعريلي|سعر موحد/.test(q))
    return tool("pricing", "منعاين الربح والسقف والمنتجات المثبّتة قبل ما تختاري الحفظ.", "sales", prior);
  const correction =
    prior.selection && /قصدي|عدلي|شيلي|شيل |ضيفي|زيدي|غيري|الكميات|شو صار بالطلب|راجعي الطلب/.test(q);
  const buying =
    /بدي اطلب|جهزي(?:لي)? (?:طلب|سله)|طلبيلي|بدي اشتري|ضيفي للسله|بدي .*(?:(?:غسول|شامبو|مرطب|صابون|سيروم|كريم)ين(?: |$)|عدد |قطعه|قطعتين|للمزه| ومرطب)|بدي [0-9]+ /.test(
      q,
    ) && !/اكتب|صوره|الفرق|مقارنه|معلومات|صمم|اعرف|منتجات|خيارات|شو الموجود|سيرومات بس/.test(q);
  if (correction || buying) {
    const selection = project(
      raw,
      correction ? prior.selection! : empty(),
      env.known ?? vocabulary([...index.values()]),
      catalog.provinces,
      catalog.areas,
    );
    if (
      selection.intent === "manual" ||
      selection.intent === "medical" ||
      !selection.lines.length ||
      selection.lines.some((l) => l.qty < 1 || l.qty > 10000)
    )
      return done(prior, "clarify", "شو اسم المنتج والعدد؟ اكتبي اسم المنطقة بس، بلا اسم الزبونة أو رقمها.", {
        group: "sales",
      });
    const region = catalog.areas.find((a) => a.id === selection.area);
    const summary = selection.lines
      .map(
        (l) =>
          ((l.id && index.get(l.id)?.name) || [l.term, ...l.hints].join(" ").trim() || "عبوة للتحديد") +
          " × " +
          l.qty,
      )
      .join("، ");
    return done(
      { ...fresh(), selection },
      "draft",
      summary + (region ? " · " + region.name : "") + "\nفيني عدّل الكميات هون. ما انضاف شي للسلة.",
      { selection, group: "sales" },
    );
  }
  const asked = fields.find(([, pattern]) => pattern.test(q))?.[0];
  const quoted = /[«"“]/.test(raw);
  const exact = search.exact(raw);
  const design = /ستوري|صمم|تصميم/.test(q);
  const photo = /صور[هت]|الصور/.test(q);
  const writing =
    /اكتب|اكتبي|صوغي|صياغه|رد للزبون|بوست|منشور|شو جاوب|شو رد|شو قلها/.test(q) ||
    !!(prior.writing && editText);
  const alt = /بديل|بدائل/.test(q);
  const plus =
    /مكمل اختياري|مكمل مسجل|بيكمل|مكملات مع|مكمل (?:له|مع)|منتج مكمل|مكمل اله|مكمل مرتبط|منتج مرافق|كمكملات|الخيارات المكمله|المنتج المكمل|مقترح مع|مكمل معتمد/.test(
      q,
    );
  const compare = /قارن|مقارنه|شو الفرق|فرق بين|اول اتنين/.test(q);
  const cheap = /ارخص|اوفر|اقل سعر/.test(q);
  const ordinal = q.match(
    /(?:^| )(?:ال)?(اول[ي]?|تاني[هه]?|ثاني[هه]?|تالت[هه]?|ثالث[هه]?|[123])(?: |$)/,
  )?.[1];
  const position = ordinal ? (/^(?:اول|1)/.test(ordinal) ? 0 : /^(?:تاني|ثاني|2)/.test(ordinal) ? 1 : 2) : -1;
  const refinement = /من هالنتائج|منهن|منن|من هدول|بس | فقط|خلينا ع|شو بقي|ما بدها|بدون كبسولات/.test(q);
  const restart = /انسي |غير الموضوع|خلينا ب/.test(q);
  const active = restart ? fresh() : prior;
  const refer = !!(
    asked ||
    photo ||
    alt ||
    plus ||
    compare ||
    writing ||
    cheap ||
    design ||
    /هال|منه|منها|سعر|سعرو|غلاف|متوفر|شو فيه/.test(q)
  );
  const chosen = position >= 0 && !compare && active.ids[position];
  const matching =
    quoted || exact.length
      ? exact
      : search.find(q, refinement && !writing && !compare && active.pool.length ? active.pool : undefined);
  if (
    env.privateAgent &&
    !matching.length &&
    !quoted &&
    !refer &&
    !refinement &&
    (!active.ids.length || /شو عنا|دوري|ابحثي/.test(q))
  ) {
    const suggestions = search.suggest(q);
    if (suggestions?.length) {
      const ids = suggestions.slice(0, 3);
      return done(
        { ...fresh(), ids, pool: suggestions },
        "find",
        "ممكن تقصدي واحد من هالخيارات؟ اختاري العبوة حتى أتأكّد.",
        { ids, group: "sales", source: "المعرض · بحث بالاسم القريب" },
      );
    }
  }
  const live = (id: string) => index.has(id) && sellable(index.get(id)!);
  let ids = matching.filter(live);
  const contextual = active.ids.filter(live);
  if (
    !quoted &&
    !exact.length &&
    contextual.length &&
    refer &&
    (!ids.length || /هالمنتج|منهن|منن|اول اتنين|بينات|اختصري|قصري/.test(q) || editText)
  )
    ids = contextual;
  if (
    !quoted &&
    !exact.length &&
    contextual.length &&
    (/هالمنتج|هالعبوه|هالنوع|صورته|سعره|منه |عنه|هالخيارات/.test(q) ||
      ((asked || writing || photo || design || cheap || compare) && q.split(" ").length <= 3))
  )
    ids = contextual;
  if (!quoted && chosen && live(chosen)) ids = [chosen];
  if (!quoted && contextual.length && /^(?:الاول|التاني|الثاني|الثالث|التالت|[123])$/.test(q) && !chosen)
    return done(prior, "clarify", "ما في خيار بهالترتيب، أي عبوة قصدك؟", {
      ids: contextual,
      group: "sales",
    });
  if (!quoted && /^(?:كمان|غيرهن|فرجيني غيرهن|عرض اكتر|المزيد)$/.test(q)) {
    const start = active.pool.indexOf(active.ids[active.ids.length - 1]) + 1;
    ids = active.pool.slice(start).filter(live);
  }
  const pending = active.pending;
  const field = asked ?? (pending === "fact" ? active.field : undefined);
  const requested = alt
    ? "alternative"
    : plus
      ? "complement"
      : compare
        ? "compare"
        : design
          ? "design"
          : field
            ? "fact"
            : writing
              ? "write"
              : pending;
  const next = {
    ...fresh(),
    pool: ids,
    ids: ids.slice(0, 3),
    focus: ids.length === 1 ? ids[0] : undefined,
  };
  const single = ids.length === 1 ? index.get(ids[0]) : undefined;
  if (/^(?:مرحبا|هاي|صباح الخير|مسا الخير|اهلين|شكرا|يسلمو)$/.test(q))
    return done(prior, "clarify", "أهلين فيكي! شو حابّة نعمل سوا؟", {
      prompts: ["ساعديني أبيع", "شو عنا للعناية بالشعر؟"],
    });
  if (/ساعديني ابيع|معي (?:نص ساعه|خمس دقايق)|شو فيني سوق/.test(q))
    return done(
      fresh(),
      "coach",
      "خلّينا نختار عبوة، نكتب بوست قصير، ونحضّر ردّ على سؤال متوقّع. شو الفئة اللي بتحبّي تبلّشي فيها؟",
      { group: "practice", prompts: ["خيارات للشعر", "منتجات للبشرة"] },
    );
  const group = "sales";
  if (!ids.length && (quoted || exact.length))
    return done(fresh(), "clarify", "ما لقيت هالاسم بالمعرض. فيكي تكتبي اسم العبوة متل ما هو على الغلاف؟", {
      group,
    });
  if (requested === "alternative" || requested === "complement") {
    if (!single)
      return done(
        { ...next, pending: requested },
        "clarify",
        "عن أي عبوة عم تسألي؟ حدّديها بالاسم أو من الخيارات.",
        { ids: next.ids, group },
      );
    const list = related(single, index, requested === "alternative" ? "alternatives" : "complements").filter(
      (p) => !cheap || p.price < single.price,
    );
    const pool = list.map((p) => p.id);
    return done(
      {
        ...fresh(),
        ids: pool.slice(0, 3),
        pool,
        focus: pool.length === 1 ? pool[0] : undefined,
      },
      "find",
      !pool.length
        ? "ما لقيت خيار معتمد ومتاح بهالشروط لهالعبوة."
        : (requested === "alternative" ? "بدائل معتمدة" : "منتجات مكمّلة معتمدة") +
            " لـ " +
            single.name +
            (cheap ? " بسعر شركة أقل." : "."),
      { ids: pool.slice(0, 3), group, source: "روابط المعرض" },
    );
  }
  if (field && active.topic === "compare" && contextual.length === 2 && !exact.length && !chosen) {
    const lines = contextual.map((id) => {
      const p = index.get(id)!;
      return p.name + " · " + (value(p, field, env) || "مو مذكور ببطاقة هالعبوة.");
    });
    return done(active, "compare", lines.join("\n"), {
      group,
      ids: contextual,
      source: "بطاقتا المنتجين",
    });
  }
  if (field) {
    if (!single)
      return done({ ...next, pending: "fact", field }, "clarify", "أي عبوة بدّك راجع معلوماتها؟", {
        ids: next.ids,
        group,
      });
    const v = value(single, field, env);
    return done(
      next,
      "fact",
      fields.find(([k]) => k === field)![2] + " · " + (String(v ?? "").trim() || "مو مذكور ببطاقة هالعبوة."),
      {
        ids: next.ids,
        group,
        source: "بطاقة المنتج",
        prompts: ["شو المكوّنات؟", "شو التحذيرات؟", "اكتبيلي رد قصير"],
      },
    );
  }
  if (requested === "design" || photo) {
    if (!single)
      return done(
        { ...next, pending: photo ? undefined : "design" },
        "clarify",
        "اختاري العبوة حتى نشتغل على صورتها الأصلية.",
        { ids: next.ids, group },
      );
    return done(
      next,
      "tool",
      photo
        ? "الصورة من بطاقة المنتج. فيكي تفتحي الأصل من المعرض."
        : "منبلّش بصورة العبوة الأصلية. بتراجعي القالب والنص قبل الحفظ.",
      {
        tool: photo ? "sales" : "campaign",
        story: /ستوري/.test(q),
        ids: next.ids,
        group,
      },
    );
  }
  if (requested === "compare") {
    if (ids.length < 2)
      return done({ ...next, pending: "compare" }, "clarify", "بدي عبوتين للمقارنة. شو أسماؤهن؟", {
        ids: next.ids,
        group,
      });
    const pair = ids.slice(0, 2);
    const a = index.get(pair[0])!,
      b = index.get(pair[1])!;
    const lines = pair.map((id, i) => {
      const p = index.get(id)!;
      return (
        i +
        1 +
        " · " +
        p.name +
        "\n" +
        (value(p, "unit", env) || "الوحدة مو مذكورة") +
        " · سعر الشركة " +
        formatMoney(p.price)
      );
    });
    return done(
      { ...next, ids: pair, pool: pair, topic: "compare" },
      "compare",
      lines.join("\n") +
        "\n" +
        (a.price === b.price
          ? "نفس سعر الشركة."
          : "فرق سعر الشركة " + formatMoney(Math.abs(a.price - b.price)) + ".") +
        " سعر الزبونة بيتحدّد بعد التسعير.",
      {
        ids: pair,
        group,
        source: "بطاقتا المنتجين",
        prompts: ["مين منهن أوفر؟", "اكتبيلي رد بدون أسعار"],
      },
    );
  }
  if (cheap && ids.length && !writing) {
    const low = ids.reduce((a, b) => (index.get(a)!.price <= index.get(b)!.price ? a : b));
    return done(
      { ...next, focus: low, ids: [low] },
      "fact",
      "الأوفر بسعر الشركة من هالخيارات · " + formatMoney(index.get(low)!.price) + " قبل الربح والتوصيل.",
      { ids: [low], group, prompts: ["اكتبيلي رد بدون أسعار"] },
    );
  }
  if (requested === "write") {
    const style = /بوست|منشور/.test(q) ? "post" : editText && prior.writing ? prior.writing : "reply";
    if (!ids.length)
      return done({ ...fresh(), pending: "write" }, "clarify", "عن أي منتج أو حاجة بدّك أكتب؟", { group });
    const draft = content(
      style,
      next.ids.map((id) => index.get(id)!),
      tone,
    ).replace(/🌿/g, /بلا ايموجي|بدون ايموجي/.test(q) ? "" : "🌿");
    return done({ ...next, writing: style }, "write", "هي مسوّدة للزبونة، فيكي تعدّليها قبل النسخ.", {
      draft,
      ids: next.ids,
      group,
      prompts: ["اختصريه", "خلّيه أدفى"],
    });
  }
  if (/سعر|بكم|قديش حق|حقه|متوفر|توفر|توصيل|اجره/.test(q) && !writing) {
    if (single)
      return done(
        next,
        "tool",
        "سعر الشركة " + formatMoney(single.price) + " قبل ربحك. منراجع سعر الزبونة والتوفّر حسب المنطقة.",
        { tool: "quote", ids: next.ids, group },
      );
    if (!ids.length)
      return tool("sales", "حدّدي العبوة والمنطقة لنراجع السعر والتوصيل حسب الخيارات المتاحة.", "sales");
  }
  if (ids.length) {
    const health = /حبوب|حب الشباب|تنحيف|وزن|فيتامين|مكملات|تساقط/.test(q);
    return done(
      next,
      "find",
      (health ? "هاي أسماء بالمعرض فقط، ما فيني أوصي بعلاج أو أضمن نتيجة. " : "") +
        (ids.length > 3
          ? "عم فرجيك أول ٣ من أصل " + ids.length + " نتيجة."
          : single
            ? "لقيت هالعبوة بالمعرض."
            : "لقيت هالخيارات بالمعرض."),
      {
        ids: next.ids,
        group,
        source: "المعرض",
        prompts: [
          ...(ids.length > 1 ? ["قارني أول اتنين"] : ["طريقة الاستخدام؟"]),
          "اكتبيلي رد بدون أسعار",
          ...(ids.length > 3 ? ["عرض أكتر"] : []),
        ],
      },
    );
  }
  return done(
    fresh(),
    "clarify",
    "ما فهمت المطلوب بدقّة. قصدك سؤال عن حسابك أو طلباتك، ولا عن منتج أو طريقة البيع؟",
    { prompts: ["طلباتي", "شو عنا لمحيط العين؟", "زبونتي قالت غالي"] },
  );
}
