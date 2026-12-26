/* Synthetic product pictures of the previews, drawn here (no outside image): a name such as `12.svg` gives a container,
 * a colour and a leaf of its own. The catalogue accepts https links only, so a picture is stored under a reserved address
 * that every answer rewrites. */
const MEDIA='https://preview-media.example.test/';
const TONES=[['#f4e6e2','#c98f86','#8f4a45'],['#e8eee0','#8fa27a','#4d6340'],['#ebe7f2','#9a8bc2','#5a4a86'],['#f6ecd8','#d9b05e','#8a6420'],['#e2eef0','#7fb0b8','#33666f'],['#f5e8ee','#d08aa6','#8d3f61'],['#efe9df','#b59b7a','#6d5537']];
const SHAPES=[
 (a,b)=>`<rect x="126" y="62" width="68" height="40" rx="9" fill="#d4aa5c"/><path d="M112 118q0-18 18-18h60q18 0 18 18v132q0 22-22 22h-52q-22 0-22-22z" fill="${a}"/>`,
 (a,b)=>`<rect x="92" y="110" width="136" height="34" rx="12" fill="#d4aa5c"/><rect x="84" y="138" width="152" height="124" rx="30" fill="${a}"/>`,
 (a,b)=>`<path d="M118 76h84l12 170q1 14-13 14h-82q-14 0-13-14z" fill="${a}"/><rect x="128" y="252" width="64" height="24" rx="8" fill="${b}"/>`,
 (a,b)=>`<rect x="148" y="46" width="24" height="42" rx="8" fill="${b}"/><rect x="136" y="82" width="48" height="24" rx="8" fill="#d4aa5c"/><rect x="118" y="102" width="84" height="170" rx="22" fill="${a}"/>`,
 (a,b)=>`<rect x="82" y="128" width="156" height="112" rx="34" fill="${a}"/><path d="M104 150h112" stroke="#fff" stroke-opacity=".45" stroke-width="8" stroke-linecap="round"/>`,
];
function picture(name){
 const n=Number(/\d+/.exec(name)?.[0]||0),[bg,main,deep]=TONES[n%TONES.length],shape=SHAPES[(n*3+Math.floor(n/7))%SHAPES.length];
 return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><rect width="320" height="320" fill="${bg}"/><circle cx="160" cy="172" r="118" fill="#fff" opacity=".42"/>`
  +`<ellipse cx="160" cy="276" rx="82" ry="10" fill="#16483a" opacity=".12"/>${shape(main,deep)}<rect x="124" y="172" width="72" height="50" rx="8" fill="#fffaf0" opacity=".94"/>`
  +`<path d="M160 214c-14-8-18-20-14-34 14 2 22 12 14 34zm0 0c14-8 18-20 14-34-14 2-22 12-14 34z" fill="${deep}" opacity=".85"/></svg>`;
}
module.exports={picture,MEDIA};
