/** The first drag's hint (shown once): it offers the throw only when a fast release would throw now. With reduced
 * motion, «ثابتة» or TalkBack a fast drag is an ordinary drag, so the hint does not promise one. */
export function dragHintText(canToss: boolean): string {
  return canToss ? "اسحبي لتغيير المكان أو ارميه" : "اسحبي لتغيير المكان";
}
