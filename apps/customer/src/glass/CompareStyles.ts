// Approved comparison and budget styles, scoped so they never restyle the shop behind this screen.
export const comparisonStyles = `
.v3.ncCompare5 .nc4compare,.v3.ncCompare5 .nc4split,.v3.ncCompare5 .nc4compare .nc4col{min-width:0;overflow-wrap:anywhere}
.v3.ncCompare5 .nc4compare{display:grid;gap:12px;max-width:780px;margin-inline:auto;color:#113a2b}
.v3.ncCompare5 .nc4compare button{touch-action:manipulation}
.v3.ncCompare5 .nc4compare small{display:block;font-size:.78rem;line-height:1.5;color:#54695d}
.v3.ncCompare5 .nc4where,.v3.ncCompare5 .nc4loc,.v3.ncCompare5 .nc4bag,.v3.ncCompare5 .nc4q,.v3.ncCompare5 .nc4kicker,.v3.ncCompare5 .nc4add,.v3.ncCompare5 .nc4details{display:flex;align-items:center;gap:7px}
.v3.ncCompare5 .nc4where,.v3.ncCompare5 .nc4q{justify-content:space-between;flex-wrap:wrap}
.v3.ncCompare5 .nc4where button{font-size:.85rem;min-height:44px;border-radius:22px;line-height:1.56}
.v3.ncCompare5 .nc4where .nc4loc{padding:7px 13px;background:#e0f0e1;font-weight:700;color:#11482c;border:1px solid #cfe4d1;flex-shrink:1}
.v3.ncCompare5 .nc4bag{flex-wrap:wrap;justify-content:center}
.v3.ncCompare5 .nc4verdict{display:grid;gap:3px;background:radial-gradient(ellipse 72% 180% at 0 20%,#29674a,transparent),linear-gradient(143deg,#144d33,#0b3527 80%);color:#fff;box-shadow:0 6px 20px #062e2126,inset 0 1px 0 #fff3;border-radius:23px;padding:16px 18px;position:relative;overflow:hidden;isolation:isolate}
.v3.ncCompare5 .nc4verdict:after,.v3.ncCompare5 .nc4verdict:before{position:absolute;content:"";z-index:-1;left:-65px;bottom:-128px;width:173px;height:234px;border:1px solid #cef3cc42;border-radius:95% 0 95% 0;transform:rotate(-18deg)}
.v3.ncCompare5 .nc4verdict:before{left:-15px;bottom:-136px;transform:rotate(4deg)}
.v3.ncCompare5 .nc4verdict .nc4kicker{color:#f5e3ad;font-size:.78rem;font-weight:600}
.v3.ncCompare5 .nc4verdict>b{font-size:1.06rem;line-height:1.55}
.v3.ncCompare5 .nc4verdict strong{font-size:1.55rem;display:flex;gap:5px;align-items:baseline;flex-wrap:wrap;line-height:1.4;font-variant-numeric:tabular-nums}
.v3.ncCompare5 .nc4verdict strong small,.v3.ncCompare5 .nc4verdict strong em{font-size:.79rem;font-weight:600;color:#e4efdb;font-style:normal}
.v3.ncCompare5 .nc4verdict strong em{padding-inline-start:8px;font-weight:400}
.v3.ncCompare5 .nc4verdict p{font-size:.81rem;margin:4px 0 0;line-height:1.62;color:#edf6ec;border-top:1px solid #ffffff35;padding-top:6px}
.v3.ncCompare5 .nc4q{font-size:.9rem;padding:2px 6px}
.v3.ncCompare5 .nc4pairs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:stretch}
.v3.ncCompare5 .nc4pairs>.nc4col,.v3.ncCompare5 .nc4missing,.v3.ncCompare5 .nc4split{border-radius:20px;background:#fff;box-shadow:var(--depth);border:1px solid #e1ebe1}
.v3.ncCompare5 .nc4pairs>.nc4col{display:grid;align-content:start;grid-template-columns:minmax(0,1fr);gap:7px;padding:7px;text-align:center}
@supports(grid-template-rows:subgrid){
.v3.ncCompare5 .nc4pairs>.nc4col{grid-row:span 8;grid-template-rows:subgrid}
.v3.ncCompare5 .nc4missing{grid-row:span 8}}
.v3.ncCompare5 .nc4pairs>.isBest{border-color:#5a9267;box-shadow:0 3px 18px #276a4413,inset 0 0 0 1px #c9e6c9}
.v3.ncCompare5 .nc4compare .nc4col .between{margin:-4px -2px}
.v3.ncCompare5 .nc4compare .nc4col .heart{position:relative;inset:auto;box-shadow:none;background:#f3f7f0}
.v3.ncCompare5 .nc4photo{display:flex;flex-direction:column;gap:6px;min-width:0;width:100%;align-items:center;text-align:center}
.v3.ncCompare5 .nc4col .nc4photo img{height:clamp(96px,28vw,165px);border-radius:14px;width:100%;display:block;object-fit:contain;background:linear-gradient(#f8faf5,#fdfcf9)}
.v3.ncCompare5 .nc4photo b{width:100%;font-size:.89rem;line-height:1.53;overflow-wrap:anywhere}
.v3.ncCompare5 .nc4col select{width:100%;min-width:0;font:inherit;border-radius:14px;background:#f5f8f4;padding:6px 8px;min-height:44px;font-size:.84rem;color:inherit}
.v3.ncCompare5 .nc4brand{font-size:.74rem;color:#637367;align-self:center;text-align:center}
.v3.ncCompare5 .nc4unit{display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap}
.v3.ncCompare5 .nc4unit .money{font-size:.87rem}
.v3.ncCompare5 .nc4total{display:grid;align-content:center;justify-items:center;gap:2px;border-radius:13px;background:#f3f5f1;padding:8px 3px}
.v3.ncCompare5 .isBest .nc4total{background:linear-gradient(143deg,#e1f2df,#edf7ea)}
.v3.ncCompare5 .nc4total span{font-size:.75rem;color:#325b43;line-height:1.6}
.v3.ncCompare5 .nc4total .money{font-size:1.08rem}
.v3.ncCompare5 .nc4total small{font-size:.73rem}
.v3.ncCompare5 .nc4add,.v3.ncCompare5 .nc4details{justify-content:center;min-height:44px;line-height:1.6;font-weight:700;color:#155337;border-radius:18px;padding:6px 8px;font-size:.84rem}
.v3.ncCompare5 .nc4add{background:linear-gradient(155deg,#236444,#0b422c);color:white}
.v3.ncCompare5 .nc4add:disabled{opacity:.57}
.v3.ncCompare5 .nc4details{margin-block:-5px}
.v3.ncCompare5 .nc4missing{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#e8f3e8a8;border:1px dashed #97b5a0;font-weight:600;color:#185031}
.v3.ncCompare5 .nc4split{padding:16px}
.v3.ncCompare5 .nc4split h3{font-size:1rem;line-height:1.65;margin:0}
.v3.ncCompare5 .nc4split p,.v3.ncCompare5 .nc4split strong{font-size:.81rem;line-height:1.7;margin:9px 0 0}
.v3.ncCompare5 .nc4grid{display:grid;grid-template-columns:1.2fr 1fr 1fr;margin-top:9px;align-items:stretch}
.v3.ncCompare5 .nc4grid>*{display:grid;align-content:center;justify-items:center;border-bottom:1px solid #e4ece2;padding:9px 4px;text-align:center;font-size:.88rem;line-height:1.55;min-width:0}
.v3.ncCompare5 .nc4grid small{display:flex;align-items:center;text-align:right;font-size:.79rem}
.v3.ncCompare5 .nc4grid img{width:45px;height:45px;object-fit:contain;border-radius:8px}
.v3.ncCompare5 .nc4sum{background:#e7f1e5;font-weight:700;color:#0a4526}
.v3.ncCompare5 .nc4vol{padding-top:10px;margin-top:10px;border-top:1px solid #dceadc}
.v3.ncCompare5 .nc4compare b{font-variant-numeric:tabular-nums}
@media(max-width:362px){
.v3.ncCompare5 .nc4where button{font-size:.79rem}
.v3.ncCompare5 .nc4pairs{gap:6px}
.v3.ncCompare5 .nc4pairs>.nc4col{padding:6px}
.v3.ncCompare5 .nc4verdict{padding:13px}
.v3.ncCompare5 .nc4q{padding:0}
.v3.ncCompare5 .nc4q small{font-size:.73rem}
.v3.ncCompare5 .nc4photo b{font-size:.82rem}
.v3.ncCompare5 .nc4split{padding:12px}
.v3.ncCompare5 .nc4grid>*{font-size:.77rem}
.v3.ncCompare5 .nc4total .money{font-size:.99rem}
.v3.ncCompare5 .nc4add{font-size:.78rem;padding:5px 3px}
}
@media(min-width:680px){
.v3.ncCompare5 .nc4pairs{gap:14px}
.v3.ncCompare5 .nc4pairs>.nc4col{padding:12px}
.v3.ncCompare5 .nc4verdict{padding:18px 24px}
.v3.ncCompare5 .nc4verdict strong{font-size:1.8rem}}
.v3.ncCompare5 .solid .nc4verdict{background:#11452f}
.v3.ncCompare5 .nc4picker{display:grid;gap:7px;padding-bottom:8px}
.v3.ncCompare5 .nc4picker input[type=search]{width:100%;font-size:1rem;padding:10px 14px;min-height:48px;border-radius:17px;border:1px solid #c9ded0;background:#fff;color:#153729}
.v3.ncCompare5 .nc4picker>button:not(.link){display:grid;grid-template-columns:54px minmax(0,1fr) auto;align-items:center;gap:10px;min-width:0;text-align:right;padding:9px;border-radius:16px;background:white;border:1px solid #dfebe1;line-height:1.5}
.v3.ncCompare5 .nc4picker>button[aria-pressed=true]{background:#eaf7e8;border-color:#589575}
.v3.ncCompare5 .nc4picker>button>span{display:grid;min-width:0;font-size:.87rem;overflow-wrap:anywhere}
.v3.ncCompare5 .nc4picker>button img{width:54px;height:58px;object-fit:contain;border-radius:12px;background:#fafbf8}
.v3.ncCompare5 .nc4picker small{font-size:.75rem;color:#516254}
.v3.ncCompare5 .nc4picker .money{font-size:.85rem}
@media(max-width:360px){
.v3.ncCompare5 .nc4picker>button:not(.link){grid-template-columns:48px minmax(0,1fr);gap:4px 10px}
.v3.ncCompare5 .nc4picker>button img{width:48px;grid-row:span 2}
.v3.ncCompare5 .nc4picker .money{grid-column:2}}
.v3.ncCompare5 .p5decision{color:#fbfef8;background:linear-gradient(135deg,#246549,#093727);padding:17px;border-radius:24px;box-shadow:0 6px 20px #153d2921;line-height:1.55;outline-offset:4px;scroll-margin:85px}
.v3.ncCompare5 .p5decision>header{display:flex;position:static;gap:8px;align-items:center;font-weight:700;color:#fbf5dc;margin:0 0 9px;padding:0;background:transparent;font-size:1.02rem;min-height:0;height:auto}
.v3.ncCompare5 .p5decision p,.v3.ncCompare5 .p5decision>footer{display:block;font-size:.81rem;line-height:1.68;color:#edf6ec;margin:2px 0;overflow-wrap:anywhere}
.v3.ncCompare5 .p5decision>footer{margin:9px 0 0;font-size:.74rem;text-align:center;position:static}
.v3.ncCompare5 .p5actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:13px}
.v3.ncCompare5 .p5actions>button{min-height:72px;display:flex;align-items:center;flex-direction:column;align-self:stretch;justify-content:flex-start;padding:10px 5px;gap:3px;border-radius:16px;background:#fcfdf8;line-height:1.56;color:#16482e;text-align:center;min-width:0;font-size:.87rem;font-weight:650;border:1px solid transparent}
.v3.ncCompare5 .p5actions>button.p5keep{background:#f6efd9;color:#473919}
.v3.ncCompare5 .p5actions>button bdi{font-size:1.02rem;font-weight:750;color:inherit;direction:rtl;line-height:1.45}
.v3.ncCompare5 .p5actions>button small{font-size:.74rem;font-weight:500;color:inherit;line-height:1.58}
.v3.ncCompare5 .p5actions>button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.v3.ncCompare5 .p5actions>button:disabled{opacity:.61}
.v3.ncCompare5 .p5decision:focus-visible{outline:2px solid #368c56}
.v3.ncCompare5 .nc4unit .p5rate{color:#345d46;flex:1 0 100%;font-size:.78rem;line-height:1.57}
.v3.ncCompare5 .p5measure>div{display:grid;grid-template-columns:minmax(0,1fr) max-content;font-size:.86rem;line-height:1.6;gap:5px 12px;border-bottom:1px solid #dfebd9;padding:12px 0;align-items:center}
.v3.ncCompare5 .p5measure small{color:#155333;grid-column:1 / -1}
.v3.ncCompare5 .p5measure b{color:#174a30}
.v3.ncCompare5 .nc4picker>button{min-width:0;min-height:44px}
.v3.ncCompare5 .nc4picker>button span{min-width:0;overflow-wrap:anywhere}
.v3.ncCompare5 .nc4compare .nc4col{min-width:0}
.v3.ncCompare5 .nc4compare .nc4col .between .icon{min-height:44px;min-width:44px}
.v3.ncCompare5 .nc4compare .p5review{color:#17523a;background:#e8f4ea}
@media(max-width:350px){
.v3.ncCompare5 .p5decision{padding:12px}
.v3.ncCompare5 .p5actions>button{padding-inline:3px;font-size:.8rem}
.v3.ncCompare5 .p5actions>button bdi{font-size:.92rem}
.v3.ncCompare5 .nc4compare .nc4col .between .icon{width:44px}}
.v3.ncCompare5 :is(.budBody5) {color:#103d2b;line-height:1.55;overflow-wrap:anywhere}
.v3.ncCompare5 :is(.budBody5) small{color:#435f50;font-size:.8rem;display:block;font-weight:500;line-height:1.58}
.v3.ncCompare5 .budBody5{max-width:670px;margin-inline:auto;display:grid;grid-template-columns:minmax(0,1fr);gap:13px}
.v3.ncCompare5 .budBody5 :is(h3,p){margin:0;line-height:1.6}
.v3.ncCompare5 .budHero5,.v3.ncCompare5 .budPick5,.v3.ncCompare5 .budKeep5{border-radius:25px;display:grid;gap:10px;padding:16px;border:1px solid #dce9df;background:#fff;box-shadow:0 6px 16px #002f1210;min-width:0}
.v3.ncCompare5 .budHero5{position:relative;overflow:hidden;isolation:isolate;color:#fff;background:radial-gradient(ellipse 90% 140% at 6% 115%,#387355,#124931 64%,#0b3628 98%);box-shadow:inset 0 1px 0 #ffffff40,0 8px 21px #153b2c24;border:0;padding-bottom:8px}
.v3.ncCompare5 .budHero5:after,.v3.ncCompare5 .budHero5:before{content:"";z-index:-1;position:absolute;left:-14%;top:18%;border:1px solid #e4ffbf40;border-radius:87% 2% 89% 10%;width:60%;aspect-ratio:1;transform:rotate(-12deg)}
.v3.ncCompare5 .budHero5:after{left:-34%;top:8%;transform:rotate(23deg)}
.v3.ncCompare5 .budHero5 label{display:grid;color:#eef8ed;font-size:.89rem;gap:6px;font-weight:600}
.v3.ncCompare5 .budHero5 input{color:#103e27;font-weight:750;font-size:1.37rem;box-shadow:none;padding:8px 15px;border-radius:15px;min-height:49px;background:#fffef9;direction:rtl;line-height:1.35;border:0;max-width:100%}
.v3.ncCompare5 .budHero5 .between{flex-wrap:wrap;font-size:.88rem;gap:6px}
.v3.ncCompare5 .budHero5 b{font-size:1.22rem}
.v3.ncCompare5 .budHero5 button{min-height:44px;display:flex;align-items:center;gap:4px;font-weight:600;color:white}
.v3.ncCompare5 .budHero5 [aria-live]{color:#fce5ba;font-weight:650}
.v3.ncCompare5 .budKeep5 button{display:flex;align-items:center;gap:11px;padding:7px 9px;border-radius:16px;min-height:60px;text-align:start;background:#f7f9f5;border:1px solid #e6eee5}
.v3.ncCompare5 .budKeep5 button[aria-pressed=true]{background:#e9f6e9;border-color:#a8caae}
.v3.ncCompare5 .budKeep5 button img{width:45px;height:49px;object-fit:contain;background:white;border-radius:10px}
.v3.ncCompare5 .budKeep5 button span{flex:1;font-weight:650;font-size:.88rem}
.v3.ncCompare5 .budKeep5 button b{color:#14583d;font-size:.81rem}
.v3.ncCompare5 .budPick5 .between{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:space-between}
.v3.ncCompare5 .budPick5.chosen{border-color:#6da67e}
.v3.ncCompare5 .budGain5{background:#e2f3de;color:#145436;border-radius:23px;line-height:1.6;font-size:.92rem;font-weight:700;padding:5px 11px}
.v3.ncCompare5 .budPair5{display:grid;grid-template-columns:minmax(0,1fr) 21px minmax(0,1fr);gap:3px;text-align:center;align-items:start}
.v3.ncCompare5 .budProd5 img{width:90%;height:106px;object-fit:contain}
.v3.ncCompare5 .budProd5 b{display:block;line-height:1.5;font-size:.87rem;margin-bottom:4px}
.v3.ncCompare5 .swapIcon5{align-self:start;margin-top:42px;color:#2e734f}
.v3.ncCompare5 .budBill5{padding:12px 13px;background:#f5f8f4;border-radius:16px}
.v3.ncCompare5 .budBill5 b{font-size:1.14rem}
.v3.ncCompare5 .budGift5{display:flex;align-items:center;gap:6px;color:#76501f;font-size:.84rem;font-weight:600;margin-top:8px}
.v3.ncCompare5 .budGift5.changed{color:#893c20}
.v3.ncCompare5 .budFinal5 p{font-size:.9rem}
.v3.ncCompare5 .budActions5{margin-top:10px;display:flex;gap:8px}
.v3.ncCompare5 .budBody5 :is(.budReview5,.budActions5 button){font-weight:700;min-height:47px;border:1px solid #bfd5c1;background:#f5faf3;border-radius:24px;display:flex;align-items:center;justify-content:center;gap:7px;padding:7px 16px;color:#135339}
.v3.ncCompare5 .budBody5 :is(.budActions5 .budApply5,.budReview5){background:#124c34;color:white;flex:1;border-color:#124c34}
.v3.ncCompare5 .budEmpty5{display:grid;gap:12px}
@media(max-width:360px){
.v3.ncCompare5 .budHero5,.v3.ncCompare5 .budKeep5,.v3.ncCompare5 .budPick5{padding:12px}
.v3.ncCompare5 .budKeep5 button{gap:7px}
.v3.ncCompare5 .budProd5 img{height:91px}}

.v3.ncCompare5{--depth:0 6px 18px #1241240e;position:absolute;inset:0;z-index:17;
 overflow:auto;overscroll-behavior:contain;outline:0;scroll-padding-block:84px 120px;overflow-wrap:anywhere;
 background:radial-gradient(ellipse at 0% 10%,#fff9ee,transparent 45%),linear-gradient(155deg,#f2f8f1,#f8faf6)}
.ncCompare5 .pairBody{margin:auto;max-width:810px;padding:env(safe-area-inset-top) var(--pad) calc(114px + env(safe-area-inset-bottom))}
.ncCompare5 .pairBody>.bar{display:flex;position:sticky;top:0;z-index:4;padding-block:15px;gap:12px;align-items:center;
 justify-content:flex-start;background:linear-gradient(#f7faf5 70%,#f7faf500);backdrop-filter:blur(12px);margin-bottom:8px}
.ncCompare5 .pairBody>.bar h1{flex:1;font-size:1.2rem}
.ncCompare5 .pairBody>.bar .ico{background:#ffffffcc;box-shadow:var(--depth);border:1px solid #fff;color:#17482e}
.ncCompare5 .pairBody>.bar .ico sup{position:absolute;top:-1px;right:-1px;color:#fff;border-radius:22px;background:#146340;padding:0 5px;font-size:.7rem}
.ncCompare5 .between,.ncCompare5 .ncControls,.ncCompare5 .ncStatus{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ncCompare5 .nc4q>div:first-child{flex:1 1 120px}
.ncCompare5 .ncControls{background:#eef5ed;border-radius:24px;gap:4px}
.ncCompare5 .ncControls button{height:44px;width:44px;border-radius:50%}
.ncCompare5 .ncControls button:first-child{background:#155736;color:white}
.ncCompare5 .ncControls b{min-width:18px;text-align:center}
.ncCompare5 .ncStatus{background:#e6f4e4;padding:9px 14px;color:#155736;border-radius:16px;
 margin-bottom:13px;flex-wrap:wrap;line-height:1.5;font-size:.9rem}
.ncCompare5 .ncStatus[role=alert]{color:#853516;background:#fff3e9}
.ncCompare5 .ncUndo{position:sticky;top:80px;z-index:3;box-shadow:var(--depth)}
.ncCompare5 .ncStatus button{text-decoration:underline}
.ncCompare5 .nc4split.empty{text-align:center;display:grid;gap:14px;padding:32px 18px}
.ncCompare5 .nc4split.empty img{width:88px;margin:auto}
.ncCompare5 .nc4split.empty p{margin:0}
.ncCompare5 .nc4col .between{flex-wrap:nowrap}
.ncCompare5 .nc4photo{justify-content:flex-start}
.ncCompare5 .nc4compare .nc4brand{align-self:center}
.v3.ncCompare5 .nc4details{margin:0}
.ncCompare5 .nc4grid>*{overflow-wrap:anywhere}
.ncCompare5 .budPick5{scroll-margin-top:88px}
.ncCompare5 .budBody5 .budProd5 img{margin-inline:auto}
.v3.ncCompare5 .budKeep5 button{justify-content:flex-start}
.v3.ncCompare5 .budBody5 .budHero5 input{width:100%;min-width:0}
.v3.ncCompare5 .budHero5 .between{min-width:0}
.v3.ncCompare5 .budHero5{grid-template-columns:minmax(0,1fr)}
.v3.ncCompare5 .budBody5 .budFinal5 p{font-size:.9rem}
.ncCompare5 .budHero5 input:focus-visible{outline-color:white}
.ncCompare5 .budHero5 .between bdi{font-size:1rem;font-weight:700}
.ncCompare5 .nc4col button:focus-visible{outline-offset:-1px}
.ncCompare5 .nc4verdict .nc4kicker{font-size:.83rem}
.ncCompare5 .nc4picker>button bdi{font-weight:700;font-size:.9rem;color:#164028}
.ncCompare5 .p5decision .p5actions small{color:inherit}
@media(max-width:360px){.v3.ncCompare5 .pairBody{padding-inline:11px}.ncCompare5 .p5actions bdi{font-size:.82rem}
 .ncCompare5 .budPick5 .budActions5 button{font-size:.82rem;padding:6px 10px}}
@media(prefers-reduced-transparency:reduce){.v3.ncCompare5 .pairBody>.bar{background:#f5f9f3;backdrop-filter:none}}
@media(prefers-reduced-motion:no-preference){
 .ncCompare5 .pairBody{animation:nc5Appear .24s cubic-bezier(.22,.65,.24,1)}
 .ncCompare5 .budFinal5,.ncCompare5 .ncUndo{animation:nc5Appear .19s ease-out}
 @keyframes nc5Appear{from{opacity:.45;transform:translateY(9px)}to{opacity:1;transform:none}}}
@media(prefers-reduced-motion:reduce){.ncCompare5 *{transition:none!important;animation:none!important}.v3.ncCompare5 button:active{transform:none}}
`;
