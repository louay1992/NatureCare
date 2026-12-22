import type { Answer, ChatState, Environment } from "./conversation.ts";
import { normalize } from "./message.ts";
import { sellable } from "./followup.ts";

export type PostBrief = {
  count: number;
  short: boolean;
  plain: boolean;
  angle: number;
  explicitShort?: boolean;
  explicitPlain?: boolean;
};
const intent =
  /(?:^| )(?:ال|لل|ب)?(?:بوست(?:ات|ين)?|منشور(?:ات|ين)?|كابشن(?:ات)?|بوسط(?:ات)?|اعلان(?:ات)? (?:تسويقيه?|ترويجيه?)|نص تسويقي|بوو+ست(?:ات)?)(?: |$)/;
const repeat =
  /^(?:اي|ايوه|ايوا|تمام|طيب|ماشي|اوكي|يلا|تفضلي|اعطيني|عطيني|اكتبيه|اكتبيهن|كملي|غيره|غيرو|واحد تاني|نسخه تانيه|كمان|اختصريه|اختصري|للواتس|للستوري|للانستغرام|بلا ايموجي|بدون ايموجي)(?: بلا ايموجي| بدون ايموجي)?$/;
const filler =
  /^(?:بدي|بدنا|ممكن|لو|سمحتي|من|فضلك|عطيني|اعطيني|اعمل[ي]*لي|اكتب[ي]*لي|اكتبي|اكتبيهن|كتبيلي|جهزيلي|صيغ[ي]*لي|الي|لي|كم|منشان|ل|على|علي|عن|عنه|عنها|عليه|عليها|له|لاله|لها|هاد|هالشي|هالنوع|نفس|نفسه|لهالمنتج|هالمنتج|هالعبوه|للمنتج|لمنتج|منتج|المنتج|العبوه|لعبوه|جديده?|تسويقيه?|اعلانيه?|ترويجيه?|حلوه?|جذابه?|قويه?|مميزه?|احترافيه?|جاهزه?|للنسخ|للنشر|بالسوري|بالشامي|باللهجه|السوريه|قصيره?|طويله?|مختصره?|للبيع|بلا|بدون|مع|ايموجي|سعر|اسعار|لل?واتس(?:اب)?|لل?ستوري|لل?انستغرام|لل?فيس(?:بوك)?|انستغرام|انستقرام|فيسبوك|واتساب|ستوري|كمان|واحد|اتنين|تلاته|ثلاثه|[1-9]|الاول|التاني|الثاني|التالت|الثالث)$/;
export function marketingPost(raw: string, prior: ChatState, env: Environment): Answer | undefined {
  const q = normalize(raw);
  const explicit = intent.test(q);
  const follow = prior.post && repeat.test(q);
  const awaiting =
    prior.post &&
    prior.pending === "write" &&
    !/^(?:وين|شو|كيف|ليش|بدي اعرف|الغاء|وقفي|خلاص|ما بدي|شكرا|قارني|دربيني|ساعديني|طلبي|سعر|رد |اكتبي رد)/.test(
      q,
    );
  if (!explicit && !follow && !awaiting) return;
  if (
    /تخسيس|تنحيف|نزل.*كيلو|حرق دهون|مضمون.*نتيج|نتيج.*مضمون|بدون اثار جانبيه/.test(q) &&
    !/بدون وعود|بلا وعود/.test(q)
  )
    return {
      kind: "safety",
      ids: [],
      state: { ids: [], pool: [] },
      text: "ما فيني أوعد بنتيجة. فيكي تطلبي بوست باسم العبوة بلا وعود صحية.",
    };
  if (/^(?:ما بدي|خلاص|الغاء|وقفي|بلا بوست)/.test(q))
    return { kind: "clarify", state: { ids: [], pool: [] }, ids: [], text: "تمام، وقفنا هون." };
  if (/ما بدي (?:بوست|منشور)|صممي|تصميم|اعملي صوره/.test(q)) return;
  if (env.disabled?.includes("sales"))
    return {
      kind: "clarify",
      state: { ids: [], pool: [] },
      ids: [],
      text: "هالخدمة متوقّفة حالياً. فيكي تكمّلي من التطبيق.",
    };
  const n = q.match(/(?:^| )(\d+|اتنين|تلاته|ثلاثه) (?:بوست|بوسط|منشور|كابشن)/)?.[1];
  const previous = prior.post;
  const count = n
    ? Math.min(5, Math.max(1, n === "اتنين" ? 2 : Number(n) || 3))
    : /بوستين|منشورين/.test(q)
      ? 2
      : /بوستات|منشورات|كابشنات|بوسطات/.test(q)
        ? 3
        : awaiting || /^(?:تمام|اي|اوكي|يلا|اكتبيهن)$/.test(q)
          ? (previous?.count ?? 1)
          : 1;
  const again = /غيره|غيرو|واحد تاني|نسخه تانيه|كمان/.test(q);
  const explicitShort = /قصير|اختصر|مختصر|ستوري|للواتس/.test(q)
    ? true
    : /طويل|مفصل/.test(q)
      ? false
      : !explicit
        ? previous?.explicitShort
        : undefined;
  const explicitPlain = /(?:بلا|بدون) ايموجي/.test(q)
    ? true
    : /مع ايموجي/.test(q)
      ? false
      : !explicit
        ? previous?.explicitPlain
        : undefined;
  const brief = {
    count,
    explicitShort,
    explicitPlain,
    short: explicitShort ?? env.preferences?.short ?? false,
    plain: explicitPlain ?? env.preferences?.plain ?? false,
    angle: again ? (previous?.angle ?? 0) + 1 : 0,
  };
  const available = (id: string) => {
    const p = env.index.get(id);
    return !!p && sellable(p);
  };
  const ordinal = q.match(/(?:^| )(الاول|التاني|الثاني|الثالث|التالت)(?: |$)/)?.[1];
  const pos = ordinal
    ? /اول/.test(ordinal)
      ? 0
      : /ثاني|تاني/.test(ordinal)
        ? 1
        : 2
    : awaiting && /^[123]$/.test(q)
      ? Number(q) - 1
      : -1;
  const quoted = /[«"“]/.test(raw);
  const terms = q
    .replace(intent, " ")
    .split(" ")
    .filter((t) => t && !filler.test(t))
    .join(" ");
  // Do not infer identity from tags, a previous focus or a partial match to a new name.
  const exact = !explicit && follow && !quoted ? [] : env.search.exact(raw);
  const explicitName = quoted || exact.length > 0;
  const nameOnly = terms.replace(/^ل(?=\S)/, "");
  let ids: string[] = [];
  if (explicitName) ids = exact.filter(available);
  else if (pos >= 0) ids = prior.ids[pos] && available(prior.ids[pos]) ? [prior.ids[pos]] : [];
  else if (!terms || (follow && !explicit && !awaiting))
    ids = (prior.focus ? [prior.focus] : prior.ids).filter(available);
  else
    ids = env.search.find(terms).filter((id) => {
      const name = normalize(env.index.get(id)!.name);
      return [terms, nameOnly].some((t) => t && (" " + name + " ").includes(" " + t + " "));
    });
  const item = ids.length === 1 ? env.index.get(ids[0]) : undefined;
  const label = item?.name.replace(/\([^)]*ضمان[^)]*\)/g, "").trim();
  const clarify = (text: string, options: string[] = []): Answer => ({
    kind: "clarify",
    group: "sales",
    state: { pending: "write", post: brief, ids: options, pool: options },
    ids: options,
    text,
  });
  if (!item || !label) {
    if (ids.length > 1) return clarify("أي عبوة قصدك؟ اختاريها لجهّزلك النص فوراً.", ids.slice(0, 3));
    return clarify(
      explicitName || (terms && !follow)
        ? "ما قدرت طابق الاسم مع منتج متاح. اختاري العبوة من المعرض أو اكتبي اسمها متل ما هو."
        : "شو اسم المنتج اللي بدّك نكتب عنه؟",
    );
  }
  if (
    label.length > 150 ||
    /[\r\n<>@]|https?:|\d{7}/i.test(label) ||
    /مضمون|يعالج|يشفي|وعد|بدون اثار|كيلو خلال|سعر الشركه/.test(normalize(label))
  )
    return clarify("اسم البطاقة بحاجة مراجعة قبل استخدامه بإعلان. اختاري بطاقة تانية.");
  const texts = compose(label, brief);
  return {
    kind: "write",
    group: "sales",
    ids,
    source: "اسم المنتج من المعرض",
    state: { post: brief, focus: item.id, ids, pool: ids, writing: "post" },
    text:
      (n && Number(n) > 5 ? "حضّرتلك أول خمس صيغ. " : "") +
      (count > 1 ? "كل بوست جاهز للنسخ لحاله." : "بوست جاهز للنسخ."),
    draft: texts[0],
    variants: texts.slice(1),
    prompts: ["نسخة تانية", "اختصريه", "بلا إيموجي"],
  };
}
function compose(name: string, b: PostBrief) {
  const topic = normalize(name);
  const hook = /كيتو سمارت|keto smart/.test(topic)
    ? "سمعتي عن " + name + " واحتَرْتي بين كل الحكي اللي عم تسمعيه؟"
    : /عطر|برفان|مسك |معطر/.test(topic)
      ? "لو كان لمزاجك اليوم اسم عطر، شو بتختاري؟"
      : /شامبو|للشعر|شعر|بلسم/.test(topic)
        ? "شو القطعة اللي ما بتستغني عنها بيوم العناية بشعرك؟"
        : /روج|احمر شفاه|تينت|مناكير/.test(topic)
          ? "من جماعة اللون الهادي أو اللوك الجريء؟"
          : /سيروم|مرطب|غسول|كريم/.test(topic)
            ? "شو أول شي بتقلبي العبوة لتقرئيه قبل ما تختاري؟"
            : "كل مرة بيطلعلك اسم جديد وبتقولي «بعدين بسأل عنه»؟";
  const lines = b.short
    ? [
        name + " ✨\nبدّك تشوفي العبوة عن قرب؟ ابعتيلي «صورة» 💌",
        "سؤال واحد عن " + name + "؟ 🌿\nاكتبيه هون ومنبلّش فيه!",
        "حاطّة " + name + " ببالك؟ 💚\nابعتيلي «تفاصيل» عالخاص.",
        "قبل ما تختاري " + name + " 🛍️\nشو حابّة تتأكدي منه؟",
        "لفتِك " + name + "؟ ✨\nاحفظي هالستوري وابعتيلي وقت بتحبّي.",
      ]
    : [
        hook +
          " ✨\n" +
          (hook.includes(name)
            ? "خلّينا نبلّش من العبوة نفسها."
            : "هالمرة خلّينا نقرّب الصورة مع " + name + ".") +
          "\nابعتيلي «صورة» عالخاص، ومنشوف سوا شو مكتوب عالعبوة قبل ما تقرّري 💌",
        "لو معك سؤال واحد عن " +
          name +
          "، شو رح يكون؟ 👀\nصورة العبوة عن قرب، تفاصيلها، أو كيف تطلبيها؟\nاكتبيلي اختيارك بالتعليقات أو ابعتيلي عالخاص 🌿",
        "حاطّة " +
          name +
          " بقائمة مشترياتك؟ 🛍️\nوفّري ع حالك لَفّة الرسائل. ابعتيلي اسمه ومنطقتك عالخاص، وبراجِعلك الكلفة كاملة مع التوصيل قبل ما تأكّدي 💚",
        "من رفيقتك اللي كل ما تلاقي شي بيلفتها بتبعتلك صورته؟ 🤍\nابعتيلا هالبوست واسأليها شو بتعرف عن " +
          name +
          "، وإذا ضلّ عندكن سؤال، ناطرتكن عالخاص.",
        "بين «عجبني» و«قرّرت» في تفاصيل بتفرق 🌿\nإذا لفتك " +
          name +
          "، احفظي هالبوست وابعتيلي «تفاصيل» وقت يناسبك. منراجع العبوة سوا وعلى مهلك بالقرار.",
      ];
  return Array.from({ length: b.count }, (_, i) => {
    const s = lines[(b.angle + i) % lines.length];
    return b.plain ? s.replace(/ *\p{Extended_Pictographic}\uFE0F?/gu, "") : s;
  });
}
