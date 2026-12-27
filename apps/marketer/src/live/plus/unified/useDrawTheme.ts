import { usePalette, useThemeName } from "../../../design/Theme";

// The web shadow root and native WebView don't inherit React Native styles.
// Only app palette tokens enter this stylesheet. Keep the ticket, prize and drum artwork intact.
export function useDrawTheme() {
  const c = usePalette();
  const theme = useThemeName();
  if (theme === "nature") return { background: "#053c30", css: "" };
  const css = `
body, .draw-body { background:${c.heroFrom} !important; color:${c.onHero} }
.draw-body {
  --g:${c.heroAccent}; --mute:${c.heroMuted}; --ink:${c.ink};
  --soft:${c.inkSoft}; --ivory:${c.surface}; --border:${c.line};
}
#app { color:${c.onHero}; background:linear-gradient(180deg,${c.heroFrom},${c.heroTo} 50%,${c.heroFrom}) !important }
#app .brand, #timeBox b, #foot button, .banner p, #app #awardlist .draw-winner:first-child .draw-who small { color:${c.onHero} }
#timeBox b { background:${c.heroFrom}; border-color:${c.onHero}38 }
#stats small, #helptext, .footerNote, .quick small, .draw-who small { color:${c.heroMuted} }
#sub, #timeBox>small, .stageHint, #stats b, #foot button:last-child, #now, .banner b, .banner h2,
.winner.mine, #app .banner .link, .quick, #callout, .count, #app .iconbtn, #app .outline,
#panel .mine-ticket, #app #awardlist .draw-winner:first-child .draw-name { color:${c.heroAccent} }
.stub:before, .stub:after { background:${c.heroFrom} }
#app .outline, #app .iconbtn, #app .quick, #app .banner { border-color:${c.onHero}66 }
#app #bell.has:after, #now:before { background:${c.heroAccent}; border-color:${c.heroFrom} }
#app .draw-winner .draw-code, #panel .mine-ticket .draw-code {
  color:${c.heroAccent}; background:${c.heroFrom}; border-color:${c.heroAccent}66;
}
.gold, #app #awardlist .draw-winner:first-child .draw-code {
  background:${c.heroAccent}; color:${c.heroFrom}; border-color:${c.heroAccent};
}
#toast, .emblem, #content .draw-winner .draw-code, #content .draw-winner.mine .draw-code,
#content .winner.mine, .label.honey { background:${c.goldSoft}; color:${c.goldInk}; border-color:${c.lineStrong} }
dialog { color-scheme:${theme === "night" ? "dark" : "light"} }
dialog::backdrop { background:${c.scrim} }
dialog .iconbtn, input, select { background:${c.surfaceAlt}; color:${c.ink}; border-color:${c.fieldLine} }
dialog .outline { color:${c.ink}; border-color:${c.fieldLine} }
dialog .notice, .item .tag, .label { color:${c.ink}; background:${c.brandSoft} }
dialog .error { color:${c.danger} }
.item .tag.wait, #content .warn { color:${c.warning}; background:${c.warningSoft} }
.item small, .prz small, #content .draw-winner small { color:${c.inkSoft} }
#content .winner, #content .draw-winner .draw-name { color:${c.ink} }
#content input[type=range] { accent-color:${c.brand} }
.link { color:${c.brand} }
.primary { background:${c.brand}; color:${c.onBrand} }
.clHero { color:${c.onHero}; background:linear-gradient(118deg,${c.heroFrom},${c.heroTo}); border-color:${c.lineStrong} }
.clHero small { color:${c.heroMuted} }
.clHero span { color:${c.heroAccent} }
#app :focus-visible { outline-color:${c.heroAccent} }
dialog :focus-visible { outline-color:${c.brand} }
`;
  return { background: c.heroFrom, css };
}
