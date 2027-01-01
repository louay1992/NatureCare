// The picture that stands for a kind of goods.
import type { ImageSourcePropType } from "react-native";

const art = {
  teeth:require("../../assets/categories/teeth.webp"), sun:require("../../assets/categories/sun.webp"),
  cleanse:require("../../assets/categories/cleanse.webp"), serum:require("../../assets/categories/serum.webp"),
  cream:require("../../assets/categories/cream.webp"), set:require("../../assets/categories/set.webp"),
  hair:require("../../assets/categories/hair.webp"), makeup:require("../../assets/categories/makeup.webp"),
  body:require("../../assets/categories/body.webp"), supplements:require("../../assets/categories/supplements.webp"),
  slim:require("../../assets/categories/slim.webp"), private:require("../../assets/categories/private.webp"),
  health:require("../../assets/categories/health.webp"), leaf:require("../../assets/categories/leaf.webp"),
};
const families:[RegExp,keyof typeof art][]=[
  [/اسنان|بالاسنان|بالفم|الفم/,"teeth"],[/الشمس|واقي/,"sun"],[/تنظيف|تقشير|غسول/,"cleanse"],[/سيروم/,"serum"],
  [/مجموع|روتين|طقم/,"set"],[/الشعر|الراس/,"hair"],[/المكياج|مكياج|شفاه/,"makeup"],[/الجسم/,"body"],[/المكمل|مكملات|فيتامين/,"supplements"],
  [/الوزن|تنحيف|رشاق/,"slim"],[/الخاصه|الحميمه/,"private"],[/الصحه|العافيه/,"health"],[/كريم|الوجه|البشره|العين/,"cream"],
  // Names of products that say no category.
  [/صابون|ميسيلار|رغوي|زهر/,"cleanse"],[/شعر/,"hair"],[/شامبو|لوشن|جسم/,"body"],[/ماسكارا/,"makeup"],[/كبسول|كولاجين/,"supplements"]
];
/** The picture that stands for a kind of goods, by its name. */
export function familyPicture(name:string):ImageSourcePropType{
 const key=name.normalize("NFKD").replace(/[\u064b-\u065f\u0640]/g,"").replace(/ة/g,"ه");
 return art[families.find(([pattern])=>pattern.test(key))?.[1]??"leaf"];
}
