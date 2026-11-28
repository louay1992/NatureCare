// Original illustrative demo packaging; not real NatureCare product photography.
const sharp = require("sharp");
const fs = require("node:fs/promises");
const palette = {
  rose: "#bd7b88",
  hair: "#32684e",
  cream: "#c0a574",
  oil: "#bc8b38",
  soap: "#78895b",
  body: "#a88b78",
};
function bottle(tone, angle = 0, back = false) {
  let co = Math.cos(angle),
    si = Math.sin(angle),
    w = 200 + Math.abs(si) * 18,
    labelW = Math.max(5, 155 * Math.abs(co)),
    labelX = 400 - labelW / 2;
  return `<ellipse cx="403" cy="673" rx="170" ry="22" fill="#143c2b" opacity=".12" filter="url(#blur)"/><g transform="rotate(${Math.sin(angle) * 3} 400 400)"><rect x="341" y="126" width="118" height="66" rx="13" fill="url(#gold)"/><path d="M351 137h98M351 145h98M351 153h98M351 161h98" stroke="#6b5d31" opacity=".25"/><rect x="353" y="189" width="94" height="45" rx="8" fill="${tone}"/><rect x="${400 - w / 2}" y="225" width="${w}" height="420" rx="56" fill="url(#bottle)"/><rect x="${400 - w / 2 + 13}" y="254" width="12" height="335" rx="6" fill="white" opacity=".16"/><rect x="${400 + w / 2 - 30}" y="244" width="10" height="330" rx="5" fill="black" opacity=".09"/><g opacity="${Math.min(1, Math.abs(co) * 2)}"><rect x="${labelX}" y="330" width="${labelW}" height="203" rx="5" fill="#f9f6ec"/><g transform="translate(400 385) scale(${Math.abs(co)} 1)">${back || co < 0 ? '<path d="M-54-20h108m-108 14h108m-108 14h108m-108 14h108m-108 14h90m-90 14h100" stroke="#64806c" stroke-width="4"/><text y="100" text-anchor="middle" fill="#3c6951" font-size="12">DEMO • 200 ml</text>' : '<path d="M0 0q-37-24-34-1T0 0q36-30 35-5T0 0v34" fill="none" stroke="#305840" stroke-width="3"/><text y="58" text-anchor="middle" fill="#305840" font-family="serif" letter-spacing="2" font-size="18">NATURECARE</text><text y="84" text-anchor="middle" fill="#846e50" font-family="sans-serif" letter-spacing="3" font-size="9">DAILY RITUAL</text><path d="M-35 105h70" stroke="#c8b789"/><text y="126" text-anchor="middle" fill="#627264" font-size="10">ILLUSTRATIVE • 200 ml</text>'}</g></g></g>`;
}
function image(id, angle = 0, back = false) {
  const tone = palette[id];
  const jar = ["cream", "body"].includes(id),
    box = id === "soap";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800"><defs><radialGradient id="bg"><stop stop-color="#ffffff"/><stop offset="1" stop-color="${tone}22"/></radialGradient><linearGradient id="bottle"><stop stop-color="${tone}"/><stop offset=".3" stop-color="${tone}"/><stop offset=".55" stop-color="${tone}dd"/><stop offset="1" stop-color="#173a2a"/></linearGradient><linearGradient id="gold"><stop stop-color="#a18b5a"/><stop offset=".3" stop-color="#e7d8af"/><stop offset=".7" stop-color="#c8b37e"/><stop offset="1" stop-color="#8c784b"/></linearGradient><filter id="blur"><feGaussianBlur stdDeviation="12"/></filter></defs><rect width="800" height="800" fill="url(#bg)"/><circle cx="415" cy="392" r="257" fill="none" stroke="${tone}" stroke-opacity=".1"/><circle cx="415" cy="392" r="290" fill="none" stroke="${tone}" stroke-opacity=".06"/><path d="M639 217q98-91 106-13-39 66-106 13m0 0-28 104M146 514q-116-64-83 32 72 43 83-32m0 0 41 100" fill="${tone}" opacity=".16"/>${jar ? `<ellipse cx="400" cy="639" rx="225" ry="25" fill="#102e1b" opacity=".12" filter="url(#blur)"/><rect x="183" y="350" width="434" height="272" rx="70" fill="#faf7ee" stroke="${tone}44"/><rect x="172" y="304" width="456" height="88" rx="26" fill="url(#bottle)"/><rect x="225" y="427" width="350" height="142" rx="5" fill="white"/><text x="400" y="482" text-anchor="middle" font-family="serif" letter-spacing="4" font-size="30" fill="#305840">NATURECARE</text><text x="400" y="518" text-anchor="middle" font-size="14" letter-spacing="4" fill="${tone}">DAILY MOISTURE</text><text x="400" y="545" text-anchor="middle" font-size="12" fill="#78846e">ILLUSTRATIVE PACKAGING</text>` : box ? `<ellipse cx="400" cy="655" rx="220" ry="25" fill="#102e1b" opacity=".12" filter="url(#blur)"/><path d="M192 280 571 244l55 55-36 326-398-10Z" fill="url(#bottle)"/><path d="m192 280 55 50h379l-55-86Z" fill="${tone}"/><rect x="243" y="366" width="282" height="194" rx="5" fill="#f6f2e5"/><text x="384" y="443" text-anchor="middle" font-family="serif" font-size="25" letter-spacing="3" fill="#305840">NATURECARE</text><text x="384" y="482" text-anchor="middle" font-size="12" letter-spacing="3" fill="#78846e">NATURAL SOAP</text><text x="384" y="519" text-anchor="middle" font-size="10" fill="#78846e">ILLUSTRATIVE PACKAGING</text>` : bottle(tone, angle, back)}</svg>`;
}
(async () => {
  for (const id of Object.keys(palette))
    await sharp(Buffer.from(image(id)))
      .png()
      .toFile(`assets/products/${id}.png`);
  await sharp(Buffer.from(image("rose", 0.6)))
    .png()
    .toFile("assets/products/rose-angle.png");
  await sharp(Buffer.from(image("rose", Math.PI, true)))
    .png()
    .toFile("assets/products/rose-back.png");
  for (let i = 0; i < 24; i++)
    await sharp(Buffer.from(image("rose", (i / 24) * Math.PI * 2)))
      .resize(512)
      .png()
      .toFile(`assets/spin/${String(i).padStart(2, "0")}.png`);
  const panels = Object.entries(palette)
    .map(
      ([id, tone], i) =>
        `<rect x="${i * 340}" width="340" height="1024" fill="${tone}" opacity=".12"/><circle cx="${i * 340 + 170}" cy="500" r="120" fill="${tone}" opacity=".35"/><text x="${i * 340 + 170}" y="500" fill="#23513b" text-anchor="middle" font-size="28">${id.toUpperCase()}</text><text x="${i * 340 + 170}" y="550" fill="#23513b" text-anchor="middle" font-size="18">NATURECARE · DEMO</text>`,
    )
    .join("");
  await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="1024"><rect width="2048" height="1024" fill="#f1f5e9"/>${panels}</svg>`,
    ),
  )
    .png()
    .toFile("assets/products/panorama.png");
})();
