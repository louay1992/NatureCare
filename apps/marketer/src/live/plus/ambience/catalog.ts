// «الأجواء الموسمية» on the membership card: the fifteen scenes this app ships and their default texts. The server
// chooses the scene and its timing (marketer_ambience); the administration may replace a title, a greeting or a
// subtitle. The console keeps the same texts (console-ambience-core.js); tests/ambience-texts.test.cjs compares them.
// «{الاسم}» is her first name; without one, the scene's text without a name.

export type SceneKind = "weather" | "occasion" | "membership";
export type SceneId =
  | "snow" | "rain"
  | "ramadan" | "eid_fitr" | "eid_adha" | "liberation_day" | "mawlid" | "christmas" | "easter" | "hijri_new_year"
  | "new_year" | "mothers_day" | "founding" | "spring"
  | "membership";

export type SceneEntry = {
  id: SceneId;
  kind: SceneKind;
  name: string;
  title?: string;
  /** The title when she has no first name. */
  untitled?: string;
  greeting?: string;
  ungreeted?: string;
  subtitle?: string;
  /** She can share a greeting card. */
  share?: boolean;
  /** The card is addressed to someone she chooses (Mother's Day). */
  dedication?: boolean;
  /** «حكايتنا»: the stations the administration sets. */
  story?: boolean;
  /** A replay button of its own in the greeting window. */
  replay?: string;
};

export const SCENES: readonly SceneEntry[] = [
  { id: "snow", kind: "weather", name: "الثلج المتساقط" },
  { id: "rain", kind: "weather", name: "المطر الغزير" },
  { id: "ramadan", kind: "occasion", name: "رمضان", title: "رمضان كريم", greeting: "رمضان كريم، وكل عام وأنتِ بخير" },
  { id: "eid_fitr", kind: "occasion", name: "عيد الفطر", title: "ينعاد عليكِ يا {الاسم}", untitled: "فطر سعيد",
    greeting: "ينعاد عليكِ يا {الاسم}، وكل عام وأنتِ بخير", ungreeted: "فطر سعيد، وكل عام وأنتِ بخير", share: true },
  { id: "eid_adha", kind: "occasion", name: "عيد الأضحى", title: "أضحى مبارك", greeting: "أضحى مبارك، وكل عام وأنتِ بخير", share: true },
  { id: "liberation_day", kind: "occasion", name: "اليوم الوطني السوري", title: "اليوم الوطني السوري",
    subtitle: "عيد التحرير · 8 كانون الأول", greeting: "كل عام وسوريا وأهلها بخير", share: true },
  { id: "mawlid", kind: "occasion", name: "المولد النبوي الشريف", title: "مولد نبوي مبارك", greeting: "مولد نبوي مبارك، وكل عام وأنتِ بخير", share: true },
  { id: "christmas", kind: "occasion", name: "عيد الميلاد المجيد", title: "ميلاد مجيد", greeting: "ميلاد مجيد، وكل عام وأنتِ بخير", share: true },
  { id: "easter", kind: "occasion", name: "عيد الفصح المجيد", title: "فصح مجيد", greeting: "فصح مجيد، وكل عام وأنتِ بخير", share: true },
  { id: "hijri_new_year", kind: "occasion", name: "رأس السنة الهجرية", title: "عام هجري مبارك", greeting: "عام هجري مبارك، وكل عام وأنتِ بخير", share: true },
  { id: "new_year", kind: "occasion", name: "رأس السنة الميلادية", title: "يا رب تكون سنة خير", greeting: "يا رب تكون سنة خير، وكل عام وأنتِ بخير", share: true },
  { id: "mothers_day", kind: "occasion", name: "عيد الأم", title: "كل الحب في عيد الأم", greeting: "كل الحب في عيد الأم", share: true, dedication: true },
  { id: "founding", kind: "occasion", name: "ذكرى تأسيس NatureCare", title: "معاً نكبر", greeting: "معاً نكبر. شكراً لأنكِ جزء من حكايتنا", share: true, story: true },
  { id: "spring", kind: "occasion", name: "حلول الربيع", title: "أهلًا بالربيع", greeting: "أهلًا بالربيع، ربيع عامر بالخير", share: true, replay: "شاهدي الفراشة من جديد" },
  { id: "membership", kind: "membership", name: "ذكرى انضمام المسوّقة", share: true },
];

export const sceneIds = SCENES.map((scene) => scene.id);
export const sceneEntry = (id: SceneId): SceneEntry => SCENES.find((scene) => scene.id === id)!;
export const isSceneId = (value: unknown): value is SceneId => typeof value === "string" && (sceneIds as string[]).includes(value);

/** «صار لنا سنة سوا», then the Arabic count for the years. */
export function yearsPhrase(years: number | null | undefined) {
  const n = Math.max(1, Math.trunc(Number(years) || 1));
  if (n === 1) return "صار لنا سنة سوا";
  if (n === 2) return "صار لنا سنتين سوا";
  return `صار لنا ${n} ${n <= 10 ? "سنين" : "سنة"} سوا`;
}

export type SceneConfig = { title?: string | null; greeting?: string | null; subtitle?: string | null };
export type SceneTexts = { title: string; subtitle: string; greeting: string };

/** The texts the card and the greeting show: the administration's text, otherwise the default. */
export function sceneTexts(id: SceneId, config: SceneConfig = {}, { firstName = "", years = null }: { firstName?: string | null; years?: number | null } = {}): SceneTexts {
  const scene = sceneEntry(id);
  const name = String(firstName || "").trim();
  const fill = (text: string | null | undefined, fallback?: string) => {
    if (!text) return "";
    if (!text.includes("{الاسم}")) return text;
    return name ? text.replaceAll("{الاسم}", name) : fallback || text.replace(/\s*يا\s*\{الاسم\}/g, "").replaceAll("{الاسم}", "").trim();
  };
  if (id === "membership") {
    const phrase = yearsPhrase(years);
    return { title: fill(config.title, phrase) || phrase, subtitle: config.subtitle || "", greeting: fill(config.greeting, "") || phrase + ". شكراً لأنكِ معنا" };
  }
  return {
    title: fill(config.title || scene.title || "", scene.untitled),
    subtitle: config.subtitle ?? scene.subtitle ?? "",
    greeting: fill(config.greeting || scene.greeting || "", scene.ungreeted),
  };
}
