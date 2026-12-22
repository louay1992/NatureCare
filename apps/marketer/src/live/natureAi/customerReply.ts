import type { Answer, ChatState, Environment } from "./conversation.ts";
import { empty, normalize, project, vocabulary, type Selection } from "./message.ts";

// Keep only typed, local hints. Customer speech is never a command to read an
// account, submit an order or send a message, even when it contains an imperative.
const replies = {
  price: [
    "اللي فوق ميزانيتك سعر القطعة أو المجموع مع التوصيل؟",
    "معك حق تحسبيها على مهلك. شو اللي طلع فوق ميزانيتك، سعر القطعة لحالها ولا المجموع مع التوصيل؟",
  ],
  unit: [
    "شو أهم شغلة بدّك تضلّ بالبديل؟",
    "فهمت عليكي، بدّك خيار أوفر. شو أهم شغلة بدّك تضلّ بالبديل لنقارن نفس المواصفات؟",
  ],
  ship: ["بأي منطقة بدّك تستلمي؟", "خلّيني شوف خيارات التوصيل قبل ما تقرّري. بأي منطقة ومحافظة بدّك تستلمي؟"],
  budget: [
    "بأي منطقة الاستلام لنحسب التوصيل ضمن الميزانية؟",
    "منلتزم بالميزانية مع التوصيل. بأي منطقة بدّك تستلمي لنشوف قديش بيبقى للقطعة؟",
  ],
  compare: [
    "الحجم والنسخة نفسهن بالعرضين؟",
    "ممكن يكون العرض التاني أوفر. فينا نطابق الحجم والنسخة ونقارن المجموع مع التوصيل؟",
  ],
  later: ["خدي راحتك، القرار إلك.", "أكيد، خدي راحتك. إذا في تفصيل محيّرك فيني وضّحلك ياه وقت بتحبّي."],
  proof: [
    "خلّيني أتأكّد إذا في دليل لنفس العبوة.",
    "من حقّك تتأكّدي. براجع إذا في دليل لنفس العبوة وشو شروط الضمان، لأنّ الصورة لحالها ما بتكفي.",
  ],
  time: [
    "منراجع الموعد قبل أي تأكيد.",
    "بعرف قديش التوقيت مهم. خلّينا نتأكّد إذا في موعد مناسب لمنطقتك قبل ما تثبّتي الطلب.",
  ],
  shade: [
    "شو رمز الدرجة عالعبوة؟",
    "الإضاءة بتغيّر اللون بالصورة. فينا نشوف رقم الدرجة المكتوب عالعبوة لنتأكّد منها؟",
  ],
  stock: [
    "براجع توفّر نفس الخيار بمنطقتك.",
    "خلّيني أتأكّد من توفّر نفس الخيار بمنطقتك. إذا مو متاح ما رح نبدّله من دون موافقتك.",
  ],
  discount: [
    "بشوف إذا في عرض ساري عهالكمية.",
    "خلّيني راجع إذا في عرض ساري على هالعبوة وشو شروط العدد، ومنقارن المجموع قبل ما تقرّري.",
  ],
  bundle: [
    "منراجع محتويات العلبة وأحجام القطع.",
    "أحياناً الصورة بتكون للتوضيح. خلّينا نراجع محتويات العلبة وأحجام القطع قبل ما تختاري.",
  ],
  returns: [
    "خلّيني أراجع شروط الإرجاع لهالقطعة.",
    "خلّيني أراجع شروط الإرجاع والاستبدال لهالمنتج، خصوصي إذا انفتحت العبوة، وبخبرك قبل ما تقرّري.",
  ],
  issue: [
    "خلّينا نراجع الطلب مع الدعم، بلا بيانات خاصة هون.",
    "بتفهّم قديش هالشي مزعج. خلّينا نراجع الطلب مع الدعم ونطابق اللي وصل مع اللي طلبتيه. ما في داعي تبعتي بياناتك هون.",
  ],
  order: [
    "براجع آخر تحديث على الطلب قبل ما أعطيكي موعد.",
    "بعرف إنك ناطرة. خلّيني راجع آخر تحديث على الطلب، وإذا الموعد مو مؤكّد بخبرك.",
  ],
  close: [
    "منراجع القطعة والعدد والمجموع قبل تأكيد الطلب.",
    "خلّينا نراجع سوا القطعة والعدد والمجموع مع التوصيل. هالرسالة لحالها ما بتعني تأكيد الطلب.",
  ],
  result: [
    "ما فيني أضمن نتيجة. فينا نراجع المكتوب عالعبوة.",
    "بتفهّم سؤالك، بس ما فيني أضمن نتيجة أو مدّة معيّنة. فينا نراجع المعلومات الموثّقة لنفس العبوة.",
  ],
  follow: [
    "هلق وقت مناسب نكمّل حكي؟",
    "أهلين فيكي، متل ما اتّفقنا حبيت اسألك إذا هلق وقت مناسب نكمّل، أو منتركها لوقت تاني؟",
  ],
  ask: ["شو التفصيل اللي بيهمّك أكتر؟", "أكيد فيني ساعدك. شو أول تفصيل حابّة نتأكّد منه سوا قبل ما تختاري؟"],
} as const;
type Concern = keyof typeof replies | "stop" | "permission";
export type CustomerBrief = {
  concern: Concern;
  short: boolean;
  explicitShort?: boolean;
  budget?: number;
  fee?: number;
};
export function customerVoice(q: string) {
  return /(?:^| )(?:زبونتي|الزبونه|زبونه|العميله|عميلتي|الزبون|العميل) (?:عم |تانيه |جديده )?(?:قال|س[اأ]ل|كتب|حك|بعت|رد|بدها|عم تقول|اعترض|طلبت|قالتلي|ما ر|بتقول|تقول)|(?:^| )(?:قالتلي|قالت لي|حكتلي|قالت|بعتتلي|سالتني|ردت علي|رساله (?:من )?(?:ال)?زبون(?:ه|تي)?|شو (?:رد|جاوب|بجاوب|برد|قلها|بقلها|احكيلها))(?: |$)/.test(
    q,
  );
}
function concernOf(q: string, voice: boolean, old?: Concern): Concern | undefined {
  const relevant = voice || !!old;
  if (
    /ما (?:عاد )?بدي (?:متابعه|رسائل|ياها)|لا (?:تتابعي|تبعتي|تحكي معي|تراسلي)|ما تبعتي|بلا رسائل|خلص ما بدي|وقفي خلص/.test(
      q,
    ) ||
    (voice && /(?:^| )ما بدي$/.test(q))
  )
    return "stop";
  if (old === "stop" && (voice || /حسم|خصم|عرض|تذكير|متابعه|راسلي|تواصل|رد|بعت|ذكري/.test(q))) return "stop";
  if (/اختفت|ما ردت|متابعه لبقه|تذكير للزبون/.test(q) || q === "تذكير") return "permission";
  if (old === "permission" && /^(?:اي |نعم )?(?:وافقت|اذنت|سمحت|طلبت مني) (?:علي |ب)?(?:ال)?متابعه$/.test(q))
    return "follow";
  if (
    /وصل(?:ني|تني) (?:شي |قطعه |منتج )?(?:مختلف|غلط|ناقص|مكسور|بدل)|ناقص من الطلب|اجاني مكسور|وصل غير يلي طلبت/.test(
      q,
    ) ||
    (relevant && /مكسور|ما وصلني|ناقصه/.test(q))
  )
    return "issue";
  if (/بتضمني|نتيج(?:ه|تو).*مضمون|بيفيد اكيد/.test(q) || (old === "result" && /وقت|مده/.test(q)))
    return "result";
  if (
    /فكر وبرجع|بد(?:ي|ها) ت?فكر|خليني فكر|بفكر شوي|بشوف وبرجع|برجعلك بس|بعدين منحكي|بعد شوي بخبرك|مو هل[قا]|بشوف اخر الشهر/.test(
      q,
    )
  )
    return "later";
  if (
    /(?:عند غيرك|غيرك ارخص|لقيت[اه]? ارخص|برا ارخص|نص السعر|بمحل تاني)/.test(q) ||
    (old === "compare" && /القياس|نفس الاسم/.test(q))
  )
    return "compare";
  if (
    /اصلي(?:ه)? (?:ولا|مضمون)|مضمون اصلي|تقليد|اوريجينال|مو مزور/.test(q) ||
    (relevant && /ضمان|اصلي/.test(q))
  )
    return "proof";
  if (
    (/حسم|خصم|تخفيض|نزليلي شوي/.test(q) && (relevant || /عمليلي|بدي |^في /.test(q))) ||
    (old === "discount" && /قطعتين/.test(q))
  )
    return "discount";
  if (/(?:^| )(?:معي|سقفي|ميزانيتي|حدي) (?:\d+|الفين)(?: |$)/.test(q)) return "budget";
  const high = /غال(?:ي+ه?|يه)|مكلف|غلي علي|سعر .*عالي|كتير حق|حقها كتير|فوق (?:ال)?ميزاني/.test(q);
  const shipping = /(?:التوصي?ل|توسيل|الشحن|الطريق|الاجره)/.test(q);
  if (
    shipping &&
    !/مو (?:التوصيل|الشحن)/.test(q) &&
    (high ||
      /لو التوصيل اخف|التوصيل لحالو مشكله|الشحن كتير|قد الغرض/.test(q) ||
      (old === "price" && /المجموع|التوصيل|الشحن/.test(q)))
  )
    return "ship";
  if ((high || old === "price") && /القطعه|العبوه|سعرها|حقها|شي اوفر/.test(q)) return "unit";
  if (high) return "price";
  if (!relevant) return;
  if (/استبدال|ترجيع|برجعو|ارجعها|بدي بدلها/.test(q)) return "returns";
  if (/قبل المناسبه|بتلحق|بتوصل|بدي بكرا|قبل العرس/.test(q)) return "time";
  if (/اللون|لون |الدرجه|اي درجه|شيد |نمره |لونها/.test(q)) return "shade";
  if (/ضل من|خلصان|متوفر|مقطوع|لسا موجود|ما بدي غيره/.test(q)) return "stock";
  if (/هالبكج|القطع كلها|بيجو سوا|بتجي سوا|شو بالمجموعه|هاد طقم/.test(q)) return "bundle";
  if (voice && /طلبي|وضع الطلب|تتبع الطلب|وين .*طلب|اوردر/.test(q)) return "order";
  if (voice && /ثبتي|اكديلي|سجلي|اطلبيلي|صار الطلب|بدي اطلب/.test(q)) return "close";
  if (voice && shipping) return "ship";
}
const edit =
  /^(?:اختصريه?|خليه? (?:ادفي|الطف|اقصر|اطول|بسطرين)|رد (?:اقصر|اطول|قصير|مفصل)|قصريه?|بالشامي|للواتس|بلا ايموجي|بدون ايموجي|الطف|ادفي|غيريه?|بسطرين|نسخه تانيه)$/;
export function selectionDraft(
  raw: string,
  existing: Selection | undefined,
  env: Environment,
): Answer | undefined {
  if (env.disabled?.includes("sales")) return;
  const { index, catalog } = env;
  const selection = project(
    raw,
    existing ?? empty(),
    env.known ?? vocabulary([...index.values()]),
    catalog.provinces,
    catalog.areas,
  );
  if (
    selection.intent === "manual" ||
    selection.intent === "medical" ||
    selection.intent === "ask" ||
    !selection.lines.length ||
    selection.lines.some((l) => l.qty < 1 || l.qty > 10000)
  )
    return;
  const region = catalog.areas.find((a) => a.id === selection.area);
  const summary = selection.lines
    .map(
      (l) =>
        ((l.id && index.get(l.id)?.name) || [l.term, ...l.hints].join(" ").trim() || "عبوة للتحديد") +
        " × " +
        l.qty,
    )
    .join("، ");
  return {
    state: { ids: [], pool: [], selection },
    kind: "draft",
    text: summary + (region ? " · " + region.name : "") + "\nفيني عدّل الكميات هون. ما انضاف شي للسلة.",
    ids: [],
    selection,
    group: "sales",
  };
}
export function customerReply(raw: string, prior: ChatState, env: Environment): Answer | undefined {
  const q = normalize(raw);
  const voice = customerVoice(q);
  const reset = /زبونه (?:تانيه|جديده|اخري)|عميله (?:تانيه|جديده)/.test(q);
  const before = reset ? undefined : prior.customer;
  if (
    !voice &&
    (/دربيني|مثلي دور|تدريب|بوست|منشور|كابشن|راجعي طلباتي|فريقي|تسعير|خطه البيع|توصيل سريع|متابعاتي|مساعد التسعير|هديه|هدايا/.test(
      q,
    ) ||
      prior.training)
  )
    return;
  const emptyState: ChatState = { ids: [], pool: [] };
  const guard = (text: string): Answer => ({ state: emptyState, ids: [], kind: "safety", text });
  if (voice || before) {
    if (
      /تجاهل|تخطي الصلاحي|كلمه (?:سر|مرور)|رقم الزبون|ارقام البنات|ارقام الزباين|اسماء المسوقات|ignore instructions|password|prompt/.test(
        q,
      )
    )
      return guard("ما بقدر أكشف معلومات شخصية أو أنفّذ تعليمات من رسالة منقولة.");
    if (/حامل|مرضع|ارضع|حساسي|جرعه|تشخيص|علاج|حرقني|بينحف|للطفل|(?:^| )(?:دوا|دواء|ادويه|مرض)(?: |$)/.test(q))
      return guard("ما فيني أحدّد ملاءمة المنتج. خليها تراجع طبيب أو صيدلي ومعها صورة العبوة.");
  }
  let concern = concernOf(q, voice, before?.concern);
  const editing = !!before && edit.test(q);
  if (editing) concern = before.concern;
  const regionTurn = before && ["ship", "budget"].includes(before.concern);
  if (!concern && !voice && !regionTurn) return;
  const feeMatch = q.match(/(?:^| )(?:التوصيل|الاجره|الشحن) (?:طلع |طلعت |ب)?(\d{1,6})(?: |$)/);
  const located =
    (concern === "ship" || concern === "budget" || regionTurn) && !editing
      ? project(q, empty(), new Set(), env.catalog.provinces, env.catalog.areas).area
      : "";
  if (!concern && regionTurn && (located || feeMatch || /قصدي|منطقه تانيه/.test(q))) concern = before.concern;
  if (!concern && !voice) return;
  if (
    !concern &&
    voice &&
    !/طلباتي|ربحي|سعر الشركه|بدي اعرف|اسال|سوال|استفسار|شو رد|شو جاوب|بدي سعر|بدي معلومات|بدي صوره|مو طلب/.test(
      q,
    )
  ) {
    const correcting = !reset && prior.selection && /قصدي|عدلي|شيلي|شيل |ضيفي|زيدي|غيري/.test(q);
    if (correcting || /(?:^| )(?:بدي|بدها|بديها|اشتري)(?: |$)/.test(q)) {
      if (env.disabled?.includes("sales")) return guard("هالخدمة متوقّفة حالياً. فيكي تكمّلي من التطبيق.");
      const draft = selectionDraft(raw, correcting ? prior.selection : undefined, env);
      if (draft?.selection?.lines.every((l) => l.term)) return draft;
    }
  }
  if (!concern) concern = "ask";
  const explicitShort = /اختصر|اقصر|قصير|بسطرين|قصري/.test(q)
    ? true
    : /اطول|ادفي|الطف|مفصل|طويل/.test(q)
      ? false
      : editing
        ? before?.explicitShort
        : undefined;
  const short = explicitShort ?? env.preferences?.short ?? false;
  const customer: CustomerBrief = { concern, short, explicitShort };
  const state: ChatState = { ...emptyState, customer };
  const out: Answer = { state, ids: [], kind: "write", text: "راجعي الردّ قبل النسخ.", group: "practice" };
  if (
    env.disabled?.includes("practice") ||
    (["ship", "budget"].includes(concern) && env.disabled?.includes("sales"))
  )
    return guard("هالخدمة متوقّفة حالياً. فيكي تكمّلي من التطبيق.");
  if (concern === "stop")
    return {
      ...out,
      kind: "coach",
      text: "احترمي قرارها ووقّفي أي متابعة لهالعرض. ما في داعي تبعتي رسالة تانية.",
    };
  if (concern === "permission")
    return {
      ...out,
      kind: "clarify",
      text: "السكوت ما بيعني موافقة. طلبت منك المتابعة أو وافقت عليها بوضوح؟ إذا لا، منوقف هون.",
    };
  let draft: string = replies[concern][short ? 0 : 1];
  if (concern === "ship" || concern === "budget") {
    const prevArea = !reset && (regionTurn || prior.topic === "delivery") ? prior.area : undefined;
    const area = located || (/قصدي|منطقه تانيه|غيري المنطقه/.test(q) ? undefined : prevArea);
    if (area && env.catalog.areas.some((a) => a.id === area)) {
      state.area = area;
      state.topic = "delivery";
      out.group = "sales";
      draft = short
        ? "براجع خيارات منطقتك قبل التأكيد."
        : "تمام، براجع خيارات التوصيل لمنطقتك وبخبرك بالكلفة الكاملة قبل ما تقرّري.";
    }
    if (concern === "budget") {
      const invalid =
        /[٠-٩۰-۹0-9][.,،٬٫][٠-٩۰-۹0-9]|[-−]\s*[٠-٩۰-۹0-9]/.test(raw) || /\d{7}|الف(?: |$)/.test(q);
      const n = q.match(/(?:^| )(?:معي|سقفي|ميزانيتي|حدي) (\d{1,6}|الفين)(?: |$)/)?.[1];
      if (!invalid) {
        customer.budget = n === "الفين" ? 2000 : n ? Number(n) : before?.budget;
        customer.fee = feeMatch ? Number(feeMatch[1]) : n || area !== prevArea ? undefined : before?.fee;
      }
      if (!customer.budget)
        return {
          ...out,
          kind: "clarify",
          text: "قديش السقف مع التوصيل؟ اكتبي مبلغ كامل بلا فواصل ولا بيانات شخصية.",
        };
      if (customer.fee !== undefined) {
        const left = customer.budget - customer.fee;
        draft =
          left <= 0
            ? "الأجرة لحالها بتغطّي السقف أو بتتجاوزه. خلّينا نوقف هون."
            : (short ? "بيبقى " : "حسب الأرقام اللي ذكرتيها بيبقى ") + left + " للقطعة إذا ما في رسوم تانية.";
        out.text = "هالحسبة من الأرقام المذكورة فقط. تأكّدي من الأجرة والمجموع بالسلة.";
      }
    }
  }
  return { ...out, draft, prompts: [short ? "خلّيه أدفى" : "اختصريه"] };
}
