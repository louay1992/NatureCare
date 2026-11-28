import type { ProductMedia } from "../domain/media";
export const covers: Record<string, number> = {
  rose: require("../../assets/products/rose.png"),
  hair: require("../../assets/products/hair.png"),
  cream: require("../../assets/products/cream.png"),
  oil: require("../../assets/products/oil.png"),
  soap: require("../../assets/products/soap.png"),
  body: require("../../assets/products/body.png"),
};
const frames = [
  require("../../assets/spin/00.png"),
  require("../../assets/spin/01.png"),
  require("../../assets/spin/02.png"),
  require("../../assets/spin/03.png"),
  require("../../assets/spin/04.png"),
  require("../../assets/spin/05.png"),
  require("../../assets/spin/06.png"),
  require("../../assets/spin/07.png"),
  require("../../assets/spin/08.png"),
  require("../../assets/spin/09.png"),
  require("../../assets/spin/10.png"),
  require("../../assets/spin/11.png"),
  require("../../assets/spin/12.png"),
  require("../../assets/spin/13.png"),
  require("../../assets/spin/14.png"),
  require("../../assets/spin/15.png"),
  require("../../assets/spin/16.png"),
  require("../../assets/spin/17.png"),
  require("../../assets/spin/18.png"),
  require("../../assets/spin/19.png"),
  require("../../assets/spin/20.png"),
  require("../../assets/spin/21.png"),
  require("../../assets/spin/22.png"),
  require("../../assets/spin/23.png"),
];
export function productMedia(id: string): ProductMedia[] {
  const base: ProductMedia[] = [
    {
      id: "front",
      type: "image",
      label: "الصورة الرئيسية",
      source: covers[id],
    },
  ];
  if (id === "rose")
    base.push(
      {
        id: "angle",
        type: "image",
        label: "زاوية أخرى",
        source: require("../../assets/products/rose-angle.png"),
      },
      {
        id: "back",
        type: "image",
        label: "خلف العبوة",
        source: require("../../assets/products/rose-back.png"),
      },
      {
        id: "film",
        type: "video",
        label: "فيديو المنتج",
        source: require("../../assets/products/rose-demo.mp4"),
        poster: covers.rose,
      },
      { id: "spin", type: "spin", label: "تدوير المنتج 360°", frames },
      {
        id: "panorama",
        type: "panorama",
        label: "بانوراما 360°",
        source: require("../../assets/products/panorama.png"),
      },
    );
  return base;
}
