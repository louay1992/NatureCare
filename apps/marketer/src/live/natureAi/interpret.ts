import { customerVoice } from "./customerReply.ts";
import { answer, newChat, type Answer, type ChatState, type Environment } from "./conversation.ts";
import { normalize } from "./message.ts";
import {
  shareable,
  type Direction,
  type Question,
} from "../../../../../supabase/functions/nature-ai/dialogue.ts";

// The model can describe a request. It cannot perform actions or supply product data.
export function projectQuestion(
  raw: string,
  state: ChatState,
  local: Answer,
  previous: string,
): Question | undefined {
  const text = raw.trim();
  if (
    /^«.*»$/.test(text) ||
    !shareable(text) ||
    customerVoice(normalize(text)) ||
    local.state?.customer ||
    (local.state?.post &&
      (/كيتو سمارت|keto smart/.test(normalize(local.draft ?? "")) ||
        local.kind !== "write" ||
        !!local.variants?.length ||
        local.state.post.short ||
        local.state.post.plain ||
        !!local.state.post.angle ||
        !!state.post)) ||
    local.kind === "safety" ||
    local.selection ||
    local.state?.review ||
    local.state?.fact ||
    local.group === "account" ||
    local.group === "orders" ||
    local.tool === "gift" ||
    local.tool === "quote" ||
    local.tool === "pricing" ||
    state.selection ||
    state.order ||
    (state.review && /هن|هم|التاني|الاول|تفاصيل|تابعي|كملي/.test(normalize(text))) ||
    /(?:^| )(?:رقم|اسمها|مريض|حامل|دواء|منطقه|طبي|صحيه|تاكيد|واتسها|بيانات)(?: |$)/.test(normalize(text))
  )
    return;
  return {
    text,
    context: state.training
      ? "coach"
      : state.writing
        ? "draft"
        : state.focus
          ? "item"
          : state.ids.length
            ? "list"
            : "start",
    previous: shareable(previous, 140) ? previous : "",
  };
}
export function directed(local: Answer, plan: Direction, state: ChatState, env: Environment): Answer {
  if (
    local.kind === "safety" ||
    local.state?.customer ||
    local.selection ||
    local.state?.review ||
    local.state?.fact ||
    local.group === "account" ||
    local.group === "orders"
  )
    return local;
  const { intent, pick, keywords, copy } = plan;
  if (intent === "safety")
    return {
      kind: "safety",
      state: newChat(),
      ids: [],
      text: "فيني ساعدك بالمعلومات المكتوبة على العبوة فقط. للحالات الصحية راجعي طبيب أو صيدلي.",
    };
  if (intent === "local") return local;
  // A product must come from the user's local selection. Preserve the existing
  // copy and its focus if the provider returns a title, an offer to write or a detour.
  if (
    local.state.post &&
    (intent !== "post" ||
      !local.draft ||
      local.variants?.length ||
      local.state.post.short ||
      local.state.post.plain ||
      local.state.post.angle ||
      (pick && state.ids[pick - 1] !== local.state.focus))
  )
    return local;
  if (intent === "post" && ((!local.ids.length && !pick) || (local.kind === "write" && !local.state.post)))
    return local;
  const allowed = local.group ?? (intent === "coach" ? "practice" : "sales");
  if (env.disabled?.includes(allowed) || (intent === "coach" && env.disabled?.includes("practice")))
    return local;
  if (intent === "explain") {
    if (
      !env.privateAgent ||
      !copy ||
      pick ||
      keywords ||
      local.kind !== "clarify" ||
      local.ids.length ||
      env.disabled?.includes("practice") ||
      /[<>\[\]@]|نظامنا|حسابك|ناتشر|نيتشر|NatureCare|تأكّدت|عدلت|رسلت|نفذت|تشخيص|جرعه|استثمار|استشاره/i.test(
        copy,
      )
    )
      return local;
    return {
      state: newChat(),
      kind: "coach",
      group: "practice",
      text: copy,
      ids: [],
      source: "معلومة عامة من النموذج",
    };
  }
  const selected = pick ? env.index.get(state.ids[pick - 1]) : undefined;
  if (pick && !selected) return local;
  const term = selected ? "«" + selected.name + "»" : keywords.trim();
  const prompt = {
    discover: "شو عنا ",
    choose: "",
    compare: "قارني ",
    usage: "طريقة استعمال ",
    warnings: "تحذيرات ",
    ingredients: "مكونات ",
    description: "وصف ",
    category: "اسم قسم ",
    alternative: "بديل ",
    complement: "منتج مكمل مع ",
    post: "بوست عن ",
    reply: "اكتبيلي رد عن ",
    design: "صمميلي ستوري ",
    photo: "صورة ",
    coach: "دربيني ",
    clarify: "",
  }[intent];
  let result = local;
  if (
    (local.kind === "clarify" || local.kind === "find" || selected || local.kind === "coach") &&
    intent !== "clarify"
  ) {
    const planned = answer(prompt + term, state, env);
    if (
      !planned.selection &&
      (!planned.tool || ["campaign", "sales", "practice"].includes(planned.tool)) &&
      planned.kind !== "safety" &&
      planned.kind !== "clarify" &&
      planned.group &&
      !env.disabled?.includes(planned.group) &&
      (!local.ids.length || planned.ids.some((id) => local.ids.includes(id)) || !!selected)
    ) {
      result = planned;
    }
  }
  if (intent === "post") {
    if (!result.state.post || !result.draft || result.ids.length !== 1 || copy.split("[المنتج]").length !== 2)
      return result;
    const label = env.index.get(result.ids[0])?.name;
    if (!label || !result.draft.includes(label) || /كيتو سمارت|keto smart/.test(normalize(label)))
      return result;
    const body = normalize(copy.replace("[المنتج]", ""));
    if (
      body.length < 17 ||
      /[\[\]]/.test(copy.replace("[المنتج]", "")) ||
      /فيني|اكتب|بكتب|جهزلك|بحضرلك|بوست|منشور|كابشن|مسوده|صياغه|تسويق|اكتبلك|اعلان|ادعي|بدك ياه|الزبونه|منتجك|قبل النسخ|اذا بتحبي ب|تنحيف|نحافه|وزن|يحرق|دهون|نقصان|حصري|مجرب|عضوي|طبيعي|اصلي|افضل|يساعد|يعزز|يخفف|صحي|فعال|كيلو|فقط اليوم|محدود|خصائص|مفيد|مميزاته/.test(
        body,
      ) ||
      !/(?:ابعتي|راسل|تواصل|شاركينا|جربي|خبرينا|احكيلي|[؟?])/.test(copy)
    )
      return result;
  }
  // Customer copy can refer only to verified rows through a single slot. Never add company prices.
  if (
    copy &&
    ["reply", "post", "coach", "clarify"].includes(intent) &&
    !/[a-z<>]|(?:\[المنتج\].*){2}/i.test(copy)
  ) {
    const names = result.state.ids.map((id) => env.index.get(id)?.name).filter(Boolean);
    if (copy.includes("[المنتج]") && (!names.length || copy.split("[المنتج]").length !== 2)) return result;
    const draft = copy.replace("[المنتج]", () => names.join("، "));
    if (
      (intent === "post" || intent === "reply") &&
      (result.kind === "write" || result.kind === "find" || result.kind === "clarify") &&
      (!names.length || copy.includes("[المنتج]"))
    ) {
      return {
        ...result,
        kind: "write",
        group: allowed,
        state: { ...result.state, writing: intent },
        text: intent === "post" ? result.text : "عدّلي هالمسوّدة قبل النسخ.",
        draft,
      };
    }
    if (
      (intent === "coach" &&
        (result.kind === "coach" || (result.kind === "clarify" && !result.ids.length))) ||
      (intent === "clarify" && result.kind === "clarify" && /[؟?]$/.test(copy))
    )
      return {
        ...result,
        text: draft,
        ...(intent === "coach" ? { group: "practice" as const, kind: "coach" as const } : {}),
      };
  }
  return result;
}
