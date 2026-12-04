// Gold marks a state only (design reference, «نمط الأيقونات»): an icon of the «متحرّك وتفاعلي» family at rest is one
// ink. `restingGold` returns the strongest gold the first visible match of `selector` shows: for each painted part,
// opacity × fill (or stroke) opacity when that paint is the theme's gold. The gold is read from the new-order button,
// which the bottom bar paints with the theme's gold, so the check follows the palette and the theme. null when the
// icon or the button is missing (a caller asserts it is not null).
async function restingGold(page, selector) {
  return page.evaluate((sel) => {
    const probe = document.createElement("span");
    document.body.appendChild(probe);
    const rgb = (value) => { probe.style.color = ""; probe.style.color = value; return probe.style.color ? getComputedStyle(probe).color : null; };
    const button = document.querySelector('[aria-label="إنشاء طلب جديد"]');
    const painted = button && [button, ...button.querySelectorAll("*")].map((el) => getComputedStyle(el).backgroundColor)
      .find((value) => value && value !== "transparent" && !/rgba\(.*,\s*0\)$/.test(value));
    const icon = [...document.querySelectorAll(sel)].find((el) => el.getBoundingClientRect().width > 0);
    if (!painted || !icon) { probe.remove(); return null; }
    const gold = rgb(painted);
    const num = (el, name) => { const v = el.getAttribute(name); return v == null ? 1 : Number(v); };
    let most = 0;
    icon.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse").forEach((el) => {
      let weight = num(el, "opacity") * Number(getComputedStyle(el).opacity || 1);
      for (let up = el.parentElement; up && up !== icon.parentElement; up = up.parentElement) weight *= Number(getComputedStyle(up).opacity || 1);
      const fill = el.getAttribute("fill"), stroke = el.getAttribute("stroke");
      if (fill && fill !== "none" && rgb(fill) === gold) most = Math.max(most, weight * num(el, "fill-opacity"));
      if (stroke && stroke !== "none" && rgb(stroke) === gold) most = Math.max(most, weight * num(el, "stroke-opacity"));
    });
    probe.remove();
    return most;
  }, selector);
}

module.exports = { restingGold };
