// Sales draw surface. Both targets mount the same scoped markup and event handlers.
// All award, eligibility, timing and credit decisions belong to marketer_plus_draw.
export const drawMarkup = String.raw`<style>*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}.draw-body{background:#041f17;color-scheme:dark;--g:#efd08c;--mute:#c2d7c6;--ink:#103727;--soft:#476353;--ivory:#f9f8ef;--border:#d4dfd1;--press:150ms}
.draw-body{margin:0;color:#fffbec;font:1rem/1.65 ArabicRegular,Tahoma,sans-serif;background:radial-gradient(ellipse at center,#175238,#031e17 73%);min-height:100svh}
button,select,input{font:inherit;color:inherit}button{background:none;border:none;cursor:pointer;min-height:48px;min-width:48px;touch-action:manipulation;transition:opacity var(--press),filter var(--press);font-weight:bold;padding:0 10px}button:hover{filter:brightness(1.13)}button:active{opacity:.68}button:disabled{opacity:.5;cursor:default}
button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #e6a438;outline-offset:3px}
h1,h2,h3,p{margin:0}svg{display:block}.ic{height:21px;width:21px;flex-shrink:0;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}small{font-size:.77rem}bdi{display:inline-block}input{min-width:0}a{color:inherit}
#app{background:radial-gradient(ellipse 66% 32% at 50% 34%,#2c8352 0%,#125238 50%,transparent 100%),linear-gradient(180deg,#052e23,#073925 50%,#052719 94%);position:relative;max-width:490px;min-height:100svh;margin:auto;overflow:hidden;padding:calc(10px + env(safe-area-inset-top)) 0 calc(12px + env(safe-area-inset-bottom));box-shadow:0 0 100px #00150e8a;isolation:isolate;text-align:center}
@media(min-width:650px){.draw-body{padding:18px}#app{max-width:430px;min-height:unset;border-radius:34px;border:1px solid #d5f7c933}}
.topbar,.flex,.control,.minirow,.actions{display:flex;align-items:center;justify-content:space-between;gap:8px}.topbar{padding:0 17px}
.iconbtn{width:48px;padding:0;border-radius:50%;border:1px solid #e5f8e437;display:grid;place-items:center;background:#e6ffe308;color:#ffedc3}
.brand{font:700 1.33rem/1.05 PlayfairBold,serif;letter-spacing:-.7px;color:var(--ivory);direction:ltr}
.brand small{display:block;font:700 .62rem/1.3 Arial;letter-spacing:3.7px;color:var(--g)}
h1{font-size:1.72rem;line-height:1.6}#sub{font-size:.82rem;color:#f6dfa9;line-height:1.6;min-height:20px;margin-top:1px;padding:0 16px}
.heading{padding:4px 12px 0}.orn{display:inline-flex;align-items:center;gap:14px}.orn:after,.orn:before{content:'';width:35px;height:1px;background:linear-gradient(90deg,transparent,#e1b661)}.orn:before{transform:rotate(180deg)}
#timeBox{margin:9px auto 0;display:flex;align-items:start;gap:7px;justify-content:center;direction:rtl;font-variant-numeric:tabular-nums}
#timeBox span{font-size:.68rem;color:var(--mute);min-width:44px;display:grid;gap:4px}
#timeBox b{font:700 1.27rem/1.5 ArabicRegular,Arial;color:#fff4d5;background:linear-gradient(#37654b88,#082c1c);border:1px solid #ffffd538;border-radius:9px;min-width:47px;direction:ltr;display:block;padding:2px 6px}
#timeBox i{font:bold 1.1rem/35px Georgia;color:var(--g)}
#art{position:relative;margin:0 auto;width:100%;max-width:436px;isolation:isolate}
#vault{width:100%;height:auto;overflow:visible;position:relative;z-index:2}#art>.halo{position:absolute;inset:-26% -17% -13%;background:repeating-conic-gradient(from 6deg at 50% 53%,#faffcf06 0deg,transparent 5deg,transparent 12deg);mask-image:radial-gradient(ellipse at center,#000,transparent 67%);z-index:0}
#body3,#seal{transform-box:fill-box;transform-origin:center}#signal{transition:opacity 180ms}.hot #signal{opacity:1}#art.hot #body3{filter:drop-shadow(0 0 8px #f4cb69a0)}
.flora{position:absolute;left:0;top:8%;width:100%;height:100%;opacity:.8;z-index:1;pointer-events:none}
.glimmer{animation:light 3.2s ease-in-out infinite}.alt{animation-delay:-1.6s} @keyframes light{0%,100%{opacity:.18}50%{opacity:1}}
.stageHint{position:absolute;bottom:2px;inset-inline:0;color:#ffedb9;font-size:.81rem;min-height:19px;z-index:3;pointer-events:none}
#hold{padding:0 21px;position:relative;z-index:4}
#stats{display:grid;grid-template-columns:repeat(3,1fr);margin:7px 0 15px;align-items:center}
#stats button{position:relative;display:grid;justify-items:center;line-height:1.36;gap:4px;padding:1px 5px}
#stats button+button:after{content:'';position:absolute;right:0;top:12%;bottom:12%;width:1px;background:#d3d8b73d}
#stats b{font-size:1.3rem;color:#ffe4a8;font-variant-numeric:tabular-nums}#stats small{color:#e8f4e3;font-weight:400;font-size:.76rem}
#slot{position:relative;width:min(100%,345px);margin:0 auto 13px}
#slot:before{content:'';position:absolute;inset:2px 7px -4px;border-radius:15px;transform:rotate(-2.2deg);background:#d5a248;border:1px solid #f7cf72;box-shadow:0 8px 18px #01170966}
.ticket{width:100%;padding:0;min-height:91px;display:flex;align-items:stretch;position:relative;user-select:none;-webkit-user-select:none;touch-action:none;cursor:grab;color:#173c26;background:linear-gradient(115deg,#edd6a0 0%,#fff9e6 15%,#f8ebc7 68%,#f5dfac);border-radius:14px;box-shadow:inset 0 0 0 1px #fffceb;text-align:right;isolation:isolate;overflow:hidden}
.ticket:after{content:'';position:absolute;inset:5px;border:1px solid #ad873f7a;border-radius:10px;pointer-events:none;z-index:-1}
.ticket .main{flex:1;padding:13px 15px;display:flex;align-items:center;gap:10px}.ticket .main>div{text-align:right}
.ticket .sealstamp{width:43px;height:43px;flex-shrink:0;filter:drop-shadow(0 2px 2px #9354194d)}
.ticket .info{display:flex;flex-direction:column;justify-content:center;line-height:1.72}
.ticket .code{font:700 1.06rem/1.5 ArabicRegular,Arial;direction:ltr;letter-spacing:.7px}.ticket .note{font-weight:400;font-size:.75rem;color:#57481f}.ticket .note strong{color:#126140}
.stub{display:grid;justify-items:center;align-content:center;flex:0 0 24%;border-inline-start:1.5px dashed #96702d8f;position:relative;gap:3px;padding:7px;color:#604411;font-size:.72rem}
.stub:before,.stub:after{content:'';position:absolute;width:18px;height:18px;right:-10px;border-radius:50%;background:#06331e}.stub:before{top:-11px}.stub:after{bottom:-11px}
.bar{width:77%;height:30px;background:repeating-linear-gradient(90deg,#2c4229 0px 2px,transparent 2px 3px,#2c4229 3px 4px,transparent 4px 7px,#2c4229 7px 10px,transparent 10px 12px,#2c4229 12px 13px,transparent 13px 16px)}
.fly{position:fixed;pointer-events:none;z-index:20;margin:0;transform-origin:50% 50%;transition:none;box-shadow:0 6px 21px #00170c90}
.actions{align-items:stretch;justify-content:center}
.gold,.primary,.outline{display:flex;align-items:center;justify-content:center;gap:8px;border-radius:14px;min-height:52px;font-weight:700;padding:8px 14px;font-size:.92rem}
.gold{flex:1;color:#143a23;background:linear-gradient(112deg,#e1b363,#ffefb4 44%,#eac572 95%);box-shadow:inset 0 1px 1px #fff9d6,0 5px 16px #00180c44;border:1px solid #ffe4a7}
.primary{color:white;background:#0f4a2b}.outline{border:1px solid #b5caae88;color:#fff1c8}
#helptext{font-size:.75rem;color:#c4dfc7;margin:10px 0 6px;min-height:21px}
#foot{border-top:1px solid #d5ebc12b;margin:10px 18px 0;display:grid;grid-template-columns:1fr 1fr 1fr;padding-top:5px}
#foot button{display:flex;align-items:center;justify-content:center;gap:6px;color:#f1fbe8;font-size:.8rem;padding:0 3px}#foot button:last-child{color:#ffe49d}
#foot button .ic{width:18px;height:18px}
.footerNote{font-size:.68rem;color:#b1cdb7;letter-spacing:.05px;padding:1px 5px}
[data-mode="playing"] #stats,[data-mode="playing"] #foot{display:none}
#now{font-size:.85rem;color:#feecb4;display:flex;align-items:center;justify-content:center;gap:9px;min-height:49px}
#now:before{content:'';height:9px;width:9px;border-radius:50%;background:#e8bd65;box-shadow:0 0 0 5px #ffe47821}
#now.live:before{background:#9df89b;box-shadow:0 0 0 5px #9df89b22}
#toast{position:fixed;left:50%;transform:translateX(-50%);bottom:6%;max-width:380px;width:max-content;max-width:min(90vw,390px);border:1px solid #b19146;padding:9px 18px;background:#fff3ce;color:#0f4a2b;box-shadow:0 8px 23px #00170f55;border-radius:15px;z-index:80;font-weight:bold;font-size:.85rem;pointer-events:none}
.banner{padding:17px 14px 14px;border:1px solid #e5d7a24a;border-radius:18px;background:linear-gradient(150deg,#ffffff10,#fff2b004);text-align:center;position:relative}
.banner p{color:#ebf7e5;font-size:.83rem;margin:6px 0 10px}.banner b{color:#ffe4a5;font-size:1.06rem}
.banner .gold{width:100%}.banner h2{color:#ffe5a8;font-size:1.4rem}
#awardlist{min-height:98px}.reveal{animation:pop .46s both}
@keyframes pop{from{transform:translateY(13px) scale(.96);opacity:.2}to{transform:none;opacity:1}}
.winner{display:flex;align-items:center;gap:10px;justify-content:space-between;border-top:1px solid #f2eccc40;padding:10px 1px;font-size:.83rem;text-align:right}.winner b{font-size:.88rem;white-space:nowrap;direction:ltr}.winner.mine{color:#f9df92}
dialog{background:var(--ivory);border:none;color:var(--ink);color-scheme:light;max-height:91dvh;width:min(100%,486px);padding:0 0 env(safe-area-inset-bottom);position:fixed;margin:auto auto 0;border-radius:25px 25px 0 0;box-shadow:0 -16px 70px #001b1b38;overscroll-behavior:contain}
dialog[open]{animation:up .22s ease-out}dialog::backdrop{background:#00130ede;backdrop-filter:blur(4px)}.draw-body:has(dialog[open]){overflow:hidden}
@keyframes up{from{transform:translateY(35px);opacity:0}to{transform:none;opacity:1}}
dialog .flex{position:sticky;top:0;background:var(--ivory);padding:9px 17px 6px;border-bottom:1px solid var(--border);z-index:3}
dialog .iconbtn{background:#e8eee1;color:#153923;border:0}
dialog h2{font-size:1.14rem}dialog h3{margin-top:16px;font-size:1rem;margin-bottom:7px}
dialog p,dialog li{font-size:.88rem;color:var(--soft);margin:6px 0 10px}dialog ul{padding-inline-start:21px;margin:6px 0}
#content{padding:10px 20px 21px;font-size:.93rem}dialog .primary,dialog .outline{width:100%;margin-top:10px}
dialog .outline{border-color:#87a182;color:var(--ink)}
.item{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--border);line-height:1.55}.item small{color:#52634b;display:block;font-size:.77rem}.item .wide{flex:1;min-width:0;overflow-wrap:anywhere}
.emblem{width:44px;height:44px;flex-shrink:0;background:#f8e9be;color:#755014;display:grid;place-items:center;border-radius:14px}.item .tag{font-size:.74rem;border-radius:7px;padding:4px 7px;background:#e2eddd;color:#154628;white-space:nowrap}.item .tag.wait{background:#f8e9bf;color:#714c11}
label{display:block;font-size:.82rem;font-weight:bold;margin:8px 0 0;min-width:0}input,select{margin-top:4px;background:white;border:1px solid #88a088;border-radius:10px;padding:6px 9px;width:100%;min-height:48px;font-weight:400;font-size:.9rem;display:block}
dialog .notice{background:#e7efe0;color:#234933;padding:12px 13px;border-radius:12px;font-size:.83rem;margin:10px 0}
dialog .error{color:#95260a;font-weight:bold}dialog .minirow>*{flex:1}
fieldset{min-width:0;padding:7px 12px 12px;border:1px solid #bbc9ae;border-radius:14px;margin:12px 0}legend{font-size:.88rem;font-weight:bold}
#prizeFields fieldset .minirow label:first-child{flex:1.8}
input[type=datetime-local]{direction:ltr;min-width:0;max-width:100%}
[hidden]{display:none!important}
@media(min-width:650px){dialog{margin:auto;max-height:86dvh;border-radius:24px}}
@media(max-width:355px){#hold{padding:0 12px}.ticket .main{gap:7px;padding:11px 9px}.ticket .sealstamp{width:33px;height:33px}.ticket .note{font-size:.7rem}.actions button{font-size:.83rem;padding:8px 10px}#foot{margin-inline:9px}#foot button{font-size:.72rem;gap:3px}#content{padding-inline:13px}#stats small{font-size:.7rem}}
@media(max-height:790px) and (min-width:360px){#art{width:min(95%,360px)}#stats{margin-block:4px 10px}.heading{padding-top:0}h1{font-size:1.49rem}.topbar{margin-top:-4px}#helptext{margin:6px 0}#foot{margin-top:7px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}

#timeBox>small{font-size:.71rem;align-self:start;color:#ffe8b7;line-height:1.55;margin-left:3px}
#toast{bottom:auto;top:calc(10px + env(safe-area-inset-top))}
#slot:has(.ticket[disabled]) .ticket:not(.fly){opacity:.22!important}
[data-mode=playing] .topbar button{visibility:hidden}
[data-mode=done] #art{max-width:330px}
[data-mode=done] #stats{margin-block:0 10px}
[data-mode=done] .banner{padding:10px 12px}
#app[data-mode=done] .winner{padding:7px 0}
[data-mode=done] .banner p{margin:2px auto 6px}
@media(max-width:355px){#timeBox{gap:4px}#timeBox b{min-width:40px;padding-inline:3px}#timeBox>small{font-size:.67rem}}
@media(min-width:356px) and (max-width:650px){#art{max-width:min(100%,45svh + 9px)}}
@media(orientation:landscape) and (max-height:520px){#art{max-width:290px}}
@media(min-width:600px){#art{max-width:384px}}
@media(max-width:370px){#stats button{padding-inline:1px}}
.draw-body{color-scheme:light;background:#f4f7f0;scroll-padding-top:76px}
.draw-body{background:radial-gradient(ellipse at 75% 16%,#fffdf3,transparent 55%),#f2f6ef;color:#143d2b;padding:0}
.draw-body.still *{animation:none!important;transition:none!important}
#switch{display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:18;background:#fffffcf5;backdrop-filter:blur(16px);border-bottom:1px solid #d5e0d1;gap:8px;min-height:64px;padding:5px clamp(15px,4vw,85px)}
.suite,.tools,#switch button,#switch nav,.eyebrow,.actionList,.desktopLinks,.link,.label,#activeTip,.quick,.quick b,.promoText,.showcase,.ship,.when,.mon-head,.prz{display:flex;align-items:center;gap:8px}
.suite{direction:ltr;font:700 1.15rem/1.1 PlayfairBold,serif;color:#0f4628;letter-spacing:-.4px}
.suite em{font-size:.83em;color:#9e7224}.suite b,.label{background:#e5efdf;color:#275639;border-radius:20px;padding:4px 11px;font:700 .73rem/1.6 ArabicRegular;letter-spacing:0;display:inline-flex;white-space:nowrap;vertical-align:middle}
.label.honey{background:#fff0c8;color:#815715}
#switch nav{border-radius:16px;background:#edf2eb;gap:2px;padding:4px}
#switch button{min-height:40px;font-size:.86rem;justify-content:center;line-height:1.55;border-radius:12px;padding:5px 16px;color:#425d4e}
#switch button .ic{width:18px;height:18px}
#switch button[aria-pressed=true]{color:white;background:#104c31;box-shadow:0 2px 6px #0f352524}
#switch #sound{padding:0;min-width:42px;width:42px;color:#16412a;background:#edf2eb}
#switch #sound .ic{width:21px;height:21px}
#activeTip{background:#ffedc3;justify-content:center;gap:14px;font-size:.82rem;text-align:center;padding:4px 10px}
#work{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,416px);max-width:1060px;padding:32px 32px 56px;margin:auto;gap:clamp(28px,6vw,92px);align-items:start}
#app{width:100%;margin:0 auto;color:#fffbec;box-shadow:0 22px 56px #13342329,0 4px 14px #20351615;min-height:0;padding:10px 0 15px}
#studio{align-self:start;margin-top:30px}
#studio h2{margin:8px 0;font-size:clamp(1.7rem,3vw,2.4rem);line-height:1.55;overflow-wrap:anywhere}
.eyebrow{font-weight:bold;font-size:.86rem;color:#467755}
#studio p,#monitor p{color:#4b6556;font-size:.95rem;line-height:1.9}
#studio .caption,#monitor .caption{font-size:.78rem;color:#546a5b;margin-top:14px}
.hero{margin:22px 0 12px;border:1px solid #dae1cd;background:radial-gradient(circle at 20% 40%,#fffaf1,#f3eacc 25%,transparent 51%),linear-gradient(130deg,#f8e9be,#fffefa 75%);display:flex;align-items:center;justify-content:space-between;text-align:right;width:100%;border-radius:24px;padding:12px 23px 12px 13px;gap:7px;min-height:195px;box-shadow:0 8px 20px #65782b0a}
.hero:hover{filter:brightness(.992);box-shadow:0 12px 24px #415f2610}
.hero>div:first-child{min-width:0;flex:1}
.hero strong{display:block;font-size:1.33rem;overflow-wrap:anywhere;margin-top:6px;line-height:1.45}
.hero small{display:block;color:#546a5b;font-weight:400;font-size:.86rem}
.hero span:last-child{margin-top:19px;color:#115e37;font-size:.83rem;display:flex;gap:8px;align-items:center}
.asset{flex-shrink:0;display:grid;place-items:center;width:58px;aspect-ratio:1/1}
.asset>svg,.asset>img{width:100%;height:auto;max-height:100%;display:block;object-fit:contain;aspect-ratio:1/1}
.asset>img{border-radius:16px}
.hero .asset{width:42%;max-width:182px;transition:transform .32s ease}
.hero:hover .asset{transform:translateY(-4px) rotate(3deg)}
.deskStats{margin:10px auto 22px;display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:4px;border-block:1px solid #dce5d8;padding:15px 0}
.deskStats span{text-align:center;display:grid;gap:5px;font-size:.83rem;color:#496254}
.deskStats span+span{border-inline-start:1px solid #dce5d8}
.deskStats b{font-size:1.1rem;color:#113d29}
.actionList{flex-wrap:wrap;margin:11px 0}.actionList>*{flex:1 1 124px}
#monitor .outline,#studio .outline{color:#15452d;background:#ffffffa8;border-color:#94ab95}
.link{color:#19683e;justify-content:center;min-height:40px;padding:3px 1px;font-size:.83rem}
.link .ic{height:17px;width:17px}
.desktopLinks{justify-content:space-between;flex-wrap:wrap}
#app h1{max-width:100%;overflow-wrap:anywhere}
#app .orn:before,#app .orn:after{flex-shrink:1}
#app #bell{position:relative}
#app #bell.has:after{content:'';position:absolute;top:4px;left:5px;background:#f7d388;width:9px;height:9px;border-radius:50%;border:2px solid #113d29}
#promo{padding:0}
.quick{border:1px solid #f4edb62f;width:100%;border-radius:14px;margin:9px 0;color:#ffefbd;padding:9px 11px;text-align:right;line-height:1.65;background:#ffffff08}
.quick span{flex:1;min-width:0;display:block;font-size:.83rem}
.quick strong,.quick small{display:block;overflow-wrap:anywhere}
.quick small{color:#d7e8d8;font-weight:400;font-size:.72rem}
.quick b{font-size:.73rem;line-height:1.8}
.quick:not(.winTop) b{background:#f4edbb17;border-radius:9px;padding:6px}
.quick .asset{width:51px}.quick .ic{width:16px;height:16px}
.winTop{padding:3px 8px 3px 12px}
.meter{height:4px;border-radius:4px;margin:3px 0;background:#ffffff24}.meter i{height:100%;display:block;background:var(--g);border-radius:3px}
.promoText{justify-content:center;font-size:.8rem;margin:auto;color:var(--g)}
#app #foot{margin-top:4px;padding-top:1px}
#app[data-mode=playing] #art{margin-top:16px}
#callout{min-height:66px;color:#ffe5a7;display:flex;gap:14px;align-items:center;justify-content:center;font-size:1rem}
.showcase{gap:14px;line-height:1.5;text-align:right;min-height:78px}
.showcase small,.showcase strong{display:block;overflow-wrap:anywhere}
.showcase .asset{width:72px}
.count{font-size:2rem;color:#fee3a2;text-shadow:0 0 22px #ffec98a0}
#awardlist{min-height:154px}
#app .winner,dialog .winner{gap:7px;font-size:.79rem;line-height:1.5;padding:6px 0}
.winner span{flex:1;min-width:0;overflow-wrap:anywhere}
.winner .asset{width:37px}.winner b{font-size:.82rem}
#app[data-mode=done] .banner .outline{width:100%;min-height:40px;margin-top:5px}
#app .banner>p{overflow-wrap:anywhere}
#art{scroll-margin-top:24px}
.prz{padding:11px 0;border-bottom:1px solid var(--border);gap:14px}
.prz small,.prz strong{display:block;overflow-wrap:anywhere}
.prz .asset{width:81px}.prz .link{min-height:38px}.prz .label{margin-bottom:4px}.prz small{color:#536454}
#content .winner{color:#15452d;border-color:var(--border)}
#content .winner.mine{background:#ffedc3}
#content .warn{color:#905114;background:#fff0d6;padding:10px 13px;border-radius:14px}
#content input[type=range]{accent-color:#17633f}
.samples{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.samples .outline{font-size:.83rem;padding:4px 7px;margin:0;min-height:46px}
#monitor{max-width:1120px;padding:32px 28px 72px;margin:auto}
.mon-head,.ship,.when{justify-content:space-between}
.mon-head{margin-bottom:20px;flex-wrap:wrap}
.mon-head h1{overflow-wrap:anywhere;line-height:1.8}
.mon-head label{width:min(100%,345px)}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:18px}
.kpi,#monitor section{border:1px solid #dbe5d9;padding:16px 21px;background:white;border-radius:18px;box-shadow:0 6px 15px #1c462304}
.kpi:first-child{color:#fffde8;background:linear-gradient(150deg,#105333,#0b3523)}
.kpi b{display:block;font-size:1.3rem;overflow-wrap:anywhere}
.kpi small{opacity:.88}
.mon-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.mon-grid>*{min-width:0}
#monitor section{margin-bottom:18px}
#monitor section h2{font-size:1.15rem;margin-bottom:9px}
#monitor section h3{margin:18px 0 5px;font-size:1rem}
#monitor p{font-size:.84rem;margin:6px 0 10px}
#monitor p.notice{padding:11px 14px;background:#eaf1e5;color:#1c4d2f;border-radius:12px;margin-block:12px}
.ship,.when{font-size:.88rem;text-align:right;width:100%;padding:9px 0;border-bottom:1px solid #e6ecdf}
.ship>span:nth-child(2),.when span{flex:1;min-width:0;overflow-wrap:anywhere}
.ship small{display:block;color:#496654;font-weight:400}
.when b{font-size:.8rem}
.when.past .ic{color:#1b8444}
#monitor .logs{max-height:400px;overflow:auto;font-size:.88rem}
#monitor .minirow label{flex:1}
#monitor .actionList{align-items:stretch}
#monitor .actionList button{font-size:.85rem}
@media(min-width:861px) and (max-height:920px){
#work{padding-top:19px}#app #art{width:min(100%,337px)}#app h1{font-size:1.5rem}.heading{padding-top:0}
#app #stats{margin-block:5px 10px}#app #timeBox{margin-top:6px}#app .ticket{min-height:80px}
}
@media(max-width:980px){
#switch{padding-inline:13px}#switch button{padding-inline:11px}#switch #tour{font-size:0;padding:0;gap:0}
#work{gap:24px;padding-inline:20px}
}
@media(max-width:860px){
#studio{display:none}#work{display:block;max-width:none;padding:17px 0}
#app{max-width:450px;margin:auto}
.suite div,.suite b{display:none}
#switch{min-height:58px}
#monitor{padding:22px 16px 50px}.kpis{grid-template-columns:1fr 1fr}.mon-grid{grid-template-columns:1fr;gap:0}
}
@media(max-width:649px){
.draw-body{background:#062519;scroll-padding-top:62px}.draw-body:has(#work:not([hidden])){background:#062519}
.suite{display:none}#work{padding:0}#app{min-height:calc(100svh - 58px);border-radius:0;padding-top:7px;box-shadow:none;padding-bottom:calc(10px + env(safe-area-inset-bottom))}
#switch{padding:4px 8px;gap:4px}#switch nav{flex:1;gap:0;padding:3px}
#switch #tabsNav button{flex:1;min-width:max-content;white-space:nowrap;padding-inline:6px;font-size:.79rem;gap:4px;min-height:42px}
#switch #tabsNav .ic{width:16px;height:16px}
.tools{gap:1px}#switch #tour{min-width:35px}
#app h1{font-size:1.52rem}#app .heading{padding-top:0}
#app #art{width:min(100%,41svh,360px)}#app #timeBox{margin-top:6px}
#app #stats{margin-block:5px 10px}#app .ticket{min-height:80px}
#app #slot{margin-bottom:11px}
#app #helptext{margin:7px 0 5px}
#app #hold{padding-inline:16px}
#app #promo{display:flex;flex-direction:column;gap:7px}
#app .quick{margin:0}#app .winTop{order:2}
#app #foot{margin-top:8px}
#monitor{padding:15px 12px 35px}
#monitor section{padding:14px}#monitor .kpi{padding:11px}.kpi b{font-size:1.1rem}.kpi small{font-size:.7rem;display:block}
.mon-head{gap:2px}.mon-head h1{font-size:1.4rem}.mon-head label{width:100%}.ship .asset{width:44px}
#activeTip{font-size:.74rem;gap:11px}
}
@media(max-width:408px){#switch #tabsNav .ic{display:none}#switch nav button{gap:0}#switch #tabsNav button{font-size:.78rem}#switch #sound{width:38px;min-width:38px}}
@media(max-width:359px){#switch #tabsNav button{min-width:auto;font-size:.72rem;padding-inline:4px}#switch #tour{min-width:31px}#switch{padding-inline:4px}#app #hold{padding-inline:11px}.quick{padding-inline:6px}.quick b{font-size:.7rem}.samples .outline{font-size:.75rem}.ship{gap:5px;font-size:.78rem}.ship .asset{width:37px}.when{font-size:.8rem}.when b{font-size:.71rem}.label{font-size:.7rem;padding-inline:7px}}
#app #art{padding-bottom:6px}#app #hint{bottom:0}#app[data-mode=playing] #art{padding-bottom:0}#app #panel .winner{box-sizing:border-box}
#app[data-mode=scheduled] #pile{visibility:hidden}#app .banner .link{color:#ffe8b3;margin:6px auto 0}
#app .banner+#promo,#app #hold:has(.banner) #promo:not(:empty){margin-top:9px}
#app .banner .outline{padding-inline:10px}
#monitor .ship .ic{flex-shrink:0}
#admin .da-note{overflow-wrap:anywhere}
#content .prz>div:nth-child(2){min-width:0}
@media(min-width:861px) and (max-width:970px){.hero{padding:10px}.hero>div:first-child{flex-basis:50%}.hero .asset{width:37%}}
.clPanel{overflow-wrap:anywhere;line-height:1.55}
.clHero{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid #d5bc74;border-radius:17px;background:radial-gradient(ellipse at 87% 45%,#397c50,transparent 58%),linear-gradient(118deg,#062b21,#13583b);color:#fff9de}
.clHero small,.clHero strong,.clProduct small{display:block}
.clHero small{color:#e1edd6}.clHero strong{font-size:1.03rem;margin:3px 0}
.clHero span{display:inline-flex;align-items:center;gap:6px;color:#ffdc95;font-size:.81rem;font-weight:bold}
.clHero .ic,.clSteps .ic{width:16px;height:16px;stroke-width:2.4}
.clArt{flex:none;width:80px;height:80px}
.clArt img{width:100%;height:100%;object-fit:contain;border-radius:9px}
.clProduct{display:grid;grid-template-columns:46px minmax(0,1fr) max-content;gap:7px;align-items:center;font-size:.84rem;padding:6px 0;border-bottom:1px solid var(--border);font-weight:bold}
.clProduct small{color:var(--soft);font-weight:400}
.clThumb{width:46px;height:46px}
.clQty{display:inline-flex;align-items:center;text-align:center;border-radius:15px;background:#ecf0e2}
.clQty button{font:600 1.15rem/1 Arial;min-width:44px;min-height:44px;padding:0;border-radius:12px;color:#155332}
.clQty button:disabled{opacity:.35}
.clQty button:enabled:hover{background:#dce7cb}
.clQty b{min-width:24px}
.clPaper{background:#fffdf6;border:1px solid #e8dfbf;border-radius:13px;padding:9px 13px;margin:12px 0}
.clLine{display:flex;justify-content:space-between;align-items:baseline;gap:14px;font-size:.84rem;color:var(--soft);padding:3px 0}
.clLine b{color:var(--ink);text-align:left}
.clLine span{flex-shrink:0}
.clGain b{color:#167846}
.clSum{font-size:.92rem;font-weight:700;color:var(--ink);margin-top:5px;border-top:1px dashed #cdb579;padding-top:8px}
.clRule{font-size:.81rem;margin:6px 0 0;color:#705419}
.clSteps{display:flex;gap:0;justify-content:space-between;margin:18px 0}
.clSteps>div{flex:1;position:relative;text-align:center;color:#576d5e;font-size:.75rem}
.clSteps>div+div:before{content:'';position:absolute;right:-50%;width:100%;height:3px;top:15px;background:#d6e0cb}
.clSteps span{display:grid;position:relative;place-items:center;width:32px;height:32px;background:#e6ecdf;color:#405844;border-radius:50%;margin:0 auto 6px}
.clSteps .clPast span,.clSteps>div.clPast:before{background:#176641;color:white}
.clSteps .clPast b{color:#12542d}
.clSteps div[aria-current] span{box-shadow:0 0 0 2px var(--ivory),0 0 0 4px #d6aa54}
.clMore summary{cursor:pointer;padding:12px 0;color:var(--ink);font-weight:bold;font-size:.84rem}
.clDemo{display:block;text-align:center;color:var(--soft);margin-top:10px}
@media(max-width:365px){.clArt{height:60px;width:60px}.clHero{gap:9px;padding:10px}.clThumb{width:34px;height:34px}.clProduct{grid-template-columns:34px minmax(0,1fr) max-content}.clProduct,.clLine{font-size:.8rem}.clPaper{padding:7px 10px}.clPanel .primary{padding-inline:7px}}
#app .draw-winner,#content .draw-winner{align-items:center;text-align:right;gap:9px;min-height:55px;line-height:1.55;padding:7px 0}
.draw-name{display:block;color:inherit;font-weight:bold;font-size:.94rem;line-height:1.55;overflow-wrap:anywhere;white-space:normal}
.draw-who small{display:block;line-height:1.55;font-size:.76rem;overflow-wrap:anywhere;color:#d8e7d8}
.draw-winner .draw-code,#panel .mine-ticket .draw-code{color:#ffebaa;background:#ffedc00e;border:1px solid #e8c67d55;font-size:.82rem;font-weight:bold;padding:3px 7px;border-radius:8px;white-space:nowrap;letter-spacing:.25px}
#panel .mine-ticket{margin:2px 0 12px;color:#ffefb6}
#panel .mine-ticket .draw-name{font-size:1.1rem}
#panel .mine-ticket .draw-code{display:inline-block;margin-inline-start:5px}
#panel .mine-ticket .gold{margin-top:11px}
#content .draw-winner{padding:10px 0}
#content .draw-winner .draw-code{color:#734811;background:#fff2cf;border-color:#edd597}
#content .draw-winner .draw-name{color:#104731}
#content .draw-winner small{color:#455f52}
#content .draw-winner.mine{border-radius:11px;padding-inline:5px}
#content .draw-winner.mine .draw-code{background:#fffae7}
#app #awardlist{min-height:172px}
#app #awardlist .draw-winner:first-child .draw-name{color:#ffe49e;font-size:1.01rem}
#app #awardlist .draw-winner:first-child .draw-code{color:#19432d;background:linear-gradient(100deg,#e7bf70,#ffedb5,#eed698)}
#app #awardlist .draw-winner:first-child .draw-who small{color:#fffde8}
#app[data-mode=playing] #art{margin-top:28px}
#app[data-mode=playing] #panel .banner{padding:9px 13px 10px}
#app[data-mode=playing] #callout{min-height:75px}
#app[data-mode=playing] .showcase{gap:10px;min-height:75px}
#app[data-mode=playing] .showcase .asset{width:63px}
#app[data-mode=playing] .showcase span{min-width:0}
#app[data-mode=playing] #now{min-height:32px}
#app[data-mode=playing] .actions button{min-height:44px;margin-top:3px}
#app[data-mode=playing] #awardlist .draw-winner:first-child{min-height:58px}
#app[data-mode=done] #art{max-width:235px}
#app[data-mode=done] .banner h2{font-size:1.23rem}
#app[data-mode=done] #now{min-height:34px}
#app[data-mode=done] #sub{display:none}
#app[data-mode=done] .winner.mine{padding-inline:7px;border-radius:9px;background:#ffe4a314}
#app[data-mode=done] .draw-winner{padding-block:6px}
@media(max-height:794px){
 #app[data-mode=playing] #art{max-width:min(38svh,301px);margin-top:22px}
 #app[data-mode=playing] #sub{display:none}
 #app[data-mode=playing] #awardlist{min-height:157px}
 #app[data-mode=playing] #callout,#app[data-mode=playing] .showcase{min-height:62px}
 #app[data-mode=playing] .showcase .asset{width:55px}
 #app[data-mode=playing] .draw-winner{min-height:50px;padding-block:4px}
 #app[data-mode=playing] .topbar{height:36px}
}
@media(max-height:708px){
 #app[data-mode=playing] #awardlist .draw-winner:nth-child(n+3){display:none}
 #app[data-mode=playing] #awardlist{min-height:108px}
 #app[data-mode=playing] .topbar{display:none}
 #app[data-mode=done] #art{max-width:163px}
}
@media(max-height:590px){
 #app[data-mode=playing] #awardlist .draw-winner:nth-child(n+2){display:none}
 #app[data-mode=playing] #awardlist{min-height:60px}
}
@media(max-width:365px){
 #app #panel .draw-winner,#content .draw-winner{gap:6px}
 #app #panel .draw-winner .draw-name,#content .draw-winner .draw-name{font-size:.865rem}
 .draw-winner .draw-code{padding:3px 5px;font-size:.77rem}
 .draw-winner .draw-who small{font-size:.71rem}
 .winner.draw-winner .asset{width:31px}
 #app[data-mode=playing] #panel .banner{padding-inline:9px}
}
#app #panel>button[data-act=winnerPreview]{margin-top:10px;min-height:44px;width:100%}
.pTop,.lockup,.pCircle,.mcLine,.rankToken,.pProgress,.memberTabs,.featureP,.fStack b,.featureTabs,.historyBtns button,.capLine,#manageMenu,.capHead,.adminOps,.note,.notifTitle,.balanceBar,.sender,.monthSteps,.plusBack,#pushCard,#pushCard button{display:flex;align-items:center;gap:9px}
.plusBack{justify-content:center;gap:9px;line-height:1.05}.plusBack .returnIc{border-radius:50%;background:#ffffff1a;padding:3px}.returnIc>.ic{width:17px;height:17px}.plusBack small{margin-bottom:3px}
[data-mode=playing] .topbar .plusBack{visibility:visible;opacity:1;pointer-events:none}
[data-mode=playing] .topbar .plusBack .returnIc{display:none}
.draw-body,#app{background:#053c30!important}
#app {max-width:100%;margin:0 auto;border:0;border-radius:0}
#work{display:block!important}
.topbar .brand{opacity:.88}.heading{margin-top:0} #app[data-mode=playing] .topbar{display:none}
.draw-body :is(b,strong,h1,h2,h3,label,button){font-family:ArabicBold,ArabicRegular,Tahoma,sans-serif}
.draw-body button.brand{font-family:PlayfairBold,serif}
.draw-body #panel .draw-code,.draw-body .ticket .code {font-size:clamp(.78rem,3.8vw,1.04rem);word-break:break-all;white-space:normal}
.draw-body #app .banner .outline{width:100%;margin-top:8px}
</style><div class="draw-body" dir="rtl" lang="ar"><svg width="0" height="0" aria-hidden="true" style="position:absolute;overflow:hidden"><defs><radialGradient id="leaf" cx=".45" cy=".35" r=".7"><stop offset="0.0%" stop-color="#c9f49c" stop-opacity="1"/><stop offset="33.33%" stop-color="#83cb56" stop-opacity="1"/><stop offset="66.67%" stop-color="#35833e" stop-opacity="1"/><stop offset="100.0%" stop-color="#135727" stop-opacity="1"/></radialGradient><g id="flower"><path d="M298 992C293 990 278 972 269 959C266 955 263 950 261 948C256 940 251 932 246 922C230 889 231 892 228 881C223 864 222 861 221 855C220 851 219 848 219 847C218 844 216 830 215 823C215 819 215 815 214 812C214 810 214 804 214 799L213 791L219 785L224 779L216 771L208 763L203 767C196 774 194 775 174 772C153 770 146 768 133 764C130 763 126 762 125 761C104 755 75 741 61 732C58 730 54 727 51 725C33 713 16 698 13 690C12 689 12 688 12 684C13 682 13 677 14 674C15 662 18 647 25 623C29 609 39 588 48 571C52 563 54 560 60 551C63 547 71 537 76 531C78 529 81 525 83 523C85 520 89 516 92 514C95 511 101 505 105 501L113 493L104 484C94 474 92 472 84 460C80 455 76 450 75 448C65 436 56 419 49 402C48 398 46 394 45 392C43 388 38 372 36 364C35 361 34 356 33 353C32 349 31 346 31 346C31 345 30 343 30 341C30 339 29 335 29 333C28 330 28 326 28 325C27 321 26 303 25 294C25 283 25 283 31 276C44 262 93 233 116 227C118 226 123 225 127 224C130 222 137 221 142 220C147 218 152 217 155 216C168 213 178 212 193 212C205 212 204 212 211 219L216 223L224 215L233 207L227 201C224 198 222 196 222 195C222 189 224 176 227 161C228 158 228 154 229 151C230 144 232 138 235 129C244 104 246 98 252 87C254 83 256 80 256 80C256 79 257 77 259 74C261 72 263 68 264 67C273 51 290 30 305 17C315 8 316 7 330 10C335 10 340 11 341 11C342 11 345 11 347 12C349 12 353 13 357 13C364 14 373 16 376 17C377 17 379 18 382 19C385 19 388 20 389 21C390 21 395 23 404 26C412 28 415 29 424 34C430 36 435 38 435 38C435 39 438 40 441 42C444 44 448 47 451 48C453 50 457 52 459 53C461 54 463 56 464 56C466 57 474 63 478 66C485 72 490 76 502 88L515 102L526 91C531 86 537 80 538 79C547 72 554 67 556 66C580 52 612 38 627 35C628 34 632 33 636 32C640 31 644 30 645 30C654 28 659 27 666 27C670 26 675 25 677 25C683 24 694 23 702 23L709 23L712 27C720 35 730 48 736 57C737 58 739 62 741 64C742 66 744 70 745 71C746 73 748 77 750 81C755 88 762 102 764 108C765 110 766 114 767 117C768 120 770 125 771 128C776 143 778 149 782 174C784 184 785 192 785 202L785 210L779 216L774 221L783 229L791 238L796 233C803 226 803 226 822 228C837 229 847 231 859 235C863 236 866 237 867 237C868 237 877 240 881 241C883 242 887 244 890 245C894 246 898 248 899 249C901 250 907 253 912 254C916 256 929 264 931 266C932 266 935 268 937 269C942 272 953 279 954 281C955 282 961 286 963 288C964 288 967 290 970 293C985 304 989 311 988 319C988 321 987 325 987 329C987 333 987 338 986 341C986 344 985 348 985 350C985 353 984 356 984 357C984 358 983 361 982 364C976 393 961 431 944 456C934 473 926 481 914 493L903 504L909 511C913 514 917 518 918 518C919 519 930 531 933 535C944 550 958 573 963 585C968 597 975 615 975 617C975 617 975 618 975 619C977 622 985 656 986 665C988 677 989 703 987 706C986 708 981 714 977 717C975 719 971 722 968 724C959 732 955 735 953 737C952 738 949 740 947 741C929 754 887 774 866 779C864 780 860 781 856 782C853 783 849 784 848 784C846 784 843 785 841 785C834 787 818 789 806 789C793 789 794 789 788 783L783 778L774 786L766 795L771 800C777 806 777 806 776 817C776 822 776 827 775 828C775 830 774 835 774 841C769 879 753 916 725 957C717 968 706 981 701 984L698 985L691 985C685 985 677 984 671 983C670 983 667 982 665 982C657 981 646 978 638 976C636 975 633 975 631 974C614 969 595 962 580 954C577 953 574 951 572 950C569 948 565 946 562 944C560 943 558 942 557 942C556 942 554 941 553 940C549 936 546 934 540 930C531 924 525 919 513 907L503 897L497 903C494 906 491 910 490 911C487 915 482 921 478 923C476 925 473 927 471 929C468 931 465 934 463 935C462 936 459 938 457 940C454 943 442 951 437 953C435 954 430 957 427 959C416 965 381 979 369 982C368 982 364 983 361 984C357 985 353 986 351 986C349 987 344 987 340 988C336 989 331 990 328 990C326 991 322 991 321 991C317 992 300 992 298 992Z" fill="#fff9df" stroke="none" stroke-width="1" /><path d="M298 988C293 986 281 972 272 959C270 955 266 950 265 948C259 940 254 932 250 922C233 889 234 892 231 881C226 864 225 861 224 855C223 851 222 848 222 847C222 844 219 830 219 823C218 819 218 815 218 812C217 804 217 791 217 790C219 789 224 788 229 789C234 789 241 788 254 787C268 785 292 780 302 777C324 770 354 756 365 749C367 747 370 746 371 745C375 743 383 737 390 731C394 728 405 721 406 721C407 721 407 724 407 729C407 738 408 744 412 760C413 764 415 769 415 773C416 776 417 780 417 781C418 783 419 786 419 789C421 798 429 818 432 823C433 824 435 829 438 834C445 849 455 865 465 878C467 881 471 885 472 887C475 891 482 899 486 904C489 907 489 908 486 912C483 915 480 918 474 923C471 925 468 928 467 929C466 930 464 931 463 932C461 933 459 935 457 936C454 939 442 947 437 950C435 951 430 953 427 955C416 961 381 975 369 978C368 979 364 980 361 981C357 981 353 982 351 983C349 983 344 984 340 985C336 986 331 986 328 987C326 987 322 988 321 988C317 989 300 989 298 988ZM689 982C685 981 677 980 673 980C670 979 667 979 665 978C657 977 646 975 638 973C636 972 633 971 631 971C614 966 595 959 580 951C577 949 574 947 572 947C569 945 565 943 562 941C560 940 558 939 557 938C556 938 554 937 553 937C549 933 546 931 540 927C529 920 518 910 518 908C518 906 521 902 524 898C525 896 530 890 534 884C538 879 542 873 543 872C548 866 551 861 554 855C556 851 559 846 560 844C563 839 568 829 570 824C571 822 571 820 572 820C572 820 574 815 576 809C582 794 588 767 590 751C590 748 590 744 591 742C591 741 591 738 591 737C592 736 592 735 592 734C593 734 597 737 603 741C611 748 613 750 616 751C617 752 622 755 625 758C637 765 640 768 643 769C644 769 650 772 656 775C662 778 668 781 671 782C681 786 684 787 690 789C704 794 711 796 714 796C716 797 720 798 723 798C735 801 750 803 761 804C771 804 772 804 773 807C773 809 773 823 772 828C772 830 771 835 770 841C765 879 750 916 721 957C721 959 717 963 714 967C702 982 701 982 689 982ZM501 893C500 893 498 890 496 888C494 885 491 881 490 879C489 878 486 874 484 871C482 869 479 865 478 864C477 862 475 859 473 856C472 854 470 851 469 849C466 843 462 837 461 833C460 831 457 824 454 819C448 806 445 798 442 785C440 779 438 773 437 770C434 760 431 745 428 727C428 721 428 704 428 701C429 698 433 693 446 678C454 668 459 661 462 655C464 653 467 647 469 644C474 636 477 630 481 620C488 604 489 601 494 587L498 577L499 580C499 583 502 593 503 597C504 598 505 602 506 606C508 609 509 615 510 618C513 626 526 652 532 663C534 665 536 668 537 670C538 673 541 677 546 683C547 685 550 688 551 689C555 696 558 699 562 703C567 709 571 714 572 717C573 723 567 763 564 774C563 776 562 781 560 786C556 802 555 807 548 821C547 824 545 829 543 831C538 844 524 867 518 876C516 879 513 882 512 883C507 890 503 894 501 893ZM796 785C793 785 793 785 793 778C793 774 792 768 792 765C791 761 791 755 791 752C790 742 786 725 782 709C776 692 775 686 772 679C766 663 764 660 758 648C756 645 753 641 751 637C749 632 746 629 737 616C729 605 728 604 730 604C731 604 734 604 737 603C739 603 744 602 746 601C756 600 765 598 778 594C780 594 784 593 785 593C787 592 790 592 792 591C794 591 797 590 800 589C804 588 815 584 826 579C829 577 835 574 839 572C842 571 847 568 849 567C851 566 854 564 855 563C859 561 867 555 871 552C873 550 876 548 878 547C879 546 882 545 883 543C885 542 889 539 892 537C895 534 900 530 903 527C912 520 912 520 914 520C916 520 918 522 923 528C934 539 952 569 959 585C964 597 971 615 971 617C971 617 972 618 972 619C973 622 981 656 982 665C984 676 985 703 984 706C983 708 980 711 977 714C975 715 971 718 968 721C959 729 955 732 953 734C952 734 949 736 947 738C929 751 887 771 866 776C864 776 860 777 856 778C853 779 849 780 848 780C846 781 843 781 841 782C831 785 807 786 796 785ZM756 784C736 782 722 779 704 772C699 771 694 769 691 768C685 766 674 762 671 760C670 759 667 758 663 756C660 754 656 752 655 751C654 751 652 749 650 749C648 748 646 746 644 745C643 744 639 743 637 741C623 733 613 726 600 713C593 706 593 706 592 699C592 696 591 690 591 687C591 684 590 679 590 675C590 671 589 666 589 664C587 651 585 641 584 638C584 637 583 634 582 632C578 615 569 594 556 569C552 562 552 562 556 564C561 566 570 570 576 574C587 580 607 588 614 589C618 590 631 594 634 595C635 595 638 596 641 597C645 598 648 599 658 600C660 601 664 601 666 602C670 603 671 603 681 603C699 603 702 604 712 617C717 625 719 626 722 631C728 639 730 643 733 648C736 653 737 656 744 669C746 671 748 676 750 680C751 683 753 687 753 688C757 696 761 709 765 725C767 729 768 738 768 740C768 740 769 742 769 744C771 753 772 761 772 764C772 766 773 769 773 771C774 777 774 783 773 784C771 785 764 785 756 784ZM173 769C153 766 145 764 133 760C130 760 126 758 125 758C104 752 75 738 61 728C58 726 54 723 51 721C33 709 19 697 16 690C15 689 15 688 16 684C16 682 17 677 17 674C18 665 21 651 24 640C30 617 31 615 37 599C46 579 60 555 71 541C73 538 76 535 78 533C80 531 85 525 90 519C91 518 94 515 97 512C103 507 103 507 110 513C113 516 118 520 121 523C124 525 129 528 132 531C135 533 140 537 143 538C145 540 150 543 152 544C155 546 160 549 165 552C169 554 174 557 175 558C178 560 184 562 194 566C205 571 207 572 215 574C220 576 226 578 230 579C239 581 243 582 252 584C266 586 275 588 275 590C275 590 274 592 273 593C271 595 270 597 269 598C268 599 266 602 263 605C258 610 245 629 240 639C233 650 218 682 214 692C209 707 207 715 205 731C204 735 203 740 203 742C202 745 201 747 200 760C199 768 199 769 196 769C192 770 184 770 173 769ZM219 767C219 762 221 751 221 749C222 748 222 746 222 745C222 740 230 710 234 701C234 700 235 697 236 694C237 691 240 685 241 682C248 668 249 665 252 661C253 659 256 653 258 649C260 645 264 639 266 635C269 632 272 627 273 625C278 618 281 615 288 608C292 604 297 598 299 596C303 593 304 591 307 590L310 588L325 588C338 588 340 588 345 587C347 586 353 586 357 585C371 583 378 581 398 575C403 573 409 571 411 571C413 570 417 568 420 567C424 565 427 564 428 563C429 563 431 562 433 561C434 561 437 560 439 558C442 557 443 557 444 557C444 557 441 564 438 570C436 574 434 578 431 587C429 590 427 595 426 597C424 601 419 618 418 624C417 627 416 631 416 633C415 636 414 641 413 645C410 659 408 669 408 678C407 688 407 689 402 695C399 697 396 701 394 702C393 703 390 705 389 706C382 712 372 720 366 724C362 727 350 734 349 734C349 734 344 737 337 740C331 743 324 746 322 747C321 748 318 749 316 750C314 750 311 752 309 753C307 753 304 755 302 756C295 759 290 761 273 764C269 765 265 766 263 766C262 766 259 767 257 767C246 769 234 770 224 770L219 770L219 767ZM567 677C560 671 538 632 528 610C526 604 519 583 516 571C514 561 510 539 511 537C511 536 518 543 522 549C527 556 538 577 542 584C551 603 552 606 554 614C555 617 557 622 559 626C561 633 566 650 566 654C566 656 567 659 568 662C569 667 569 678 569 678C568 678 567 678 567 677ZM431 661C432 656 433 651 433 647C434 641 436 634 437 630C438 629 439 625 440 621C443 610 444 606 449 595C451 592 453 587 454 584C461 567 470 550 482 535C485 532 486 530 487 530C488 530 489 531 487 538C485 547 483 556 482 560C481 565 479 573 477 578C475 584 469 597 468 599C468 601 466 604 465 607C463 612 459 620 456 627C453 633 443 649 438 656C432 663 430 665 431 661ZM711 584C709 584 708 583 705 580C703 578 699 575 697 573C690 567 687 565 683 561C677 555 675 554 666 548C650 537 648 536 641 533C638 531 633 528 630 526C625 523 620 520 611 517C607 516 599 514 593 512C588 510 581 508 579 507C575 506 575 506 578 505C580 504 585 502 590 501C594 499 600 497 603 497C605 496 608 495 609 494C610 494 614 492 618 491C631 485 635 484 644 479C660 470 674 461 693 447C694 445 699 442 702 439C705 436 709 432 710 432C711 431 713 430 713 429C719 424 726 423 739 426C745 427 752 429 755 429C758 429 765 431 769 432C770 432 774 433 778 434C786 436 804 442 809 445C810 445 812 446 814 447C818 448 838 458 842 460C843 461 846 463 848 464C851 465 855 468 857 469C860 470 863 472 864 473C866 474 870 478 875 482C881 488 884 490 887 492C895 497 900 501 900 504C900 508 891 516 871 531C863 536 846 546 833 552C830 553 825 556 822 558C807 566 790 572 781 574C778 574 775 575 773 576C766 577 753 579 744 581C742 581 738 582 735 582C723 585 715 586 711 584ZM675 582C674 582 671 582 668 582C665 581 661 581 660 580C658 580 656 579 654 579C649 578 635 576 633 575C632 574 631 574 630 574C629 574 605 566 600 564C597 563 593 561 591 560C583 557 577 554 571 550C568 548 563 545 560 544C551 540 548 538 545 536C544 534 541 532 538 530C532 526 527 521 525 518L524 516L528 516C530 516 533 516 535 516C537 516 540 517 541 517C543 517 558 520 562 521C563 521 566 522 568 522C574 524 587 528 593 531C594 531 596 532 598 533C610 537 618 541 625 545C628 547 632 549 634 550C637 552 642 555 646 559C647 560 650 562 653 564C658 566 667 572 670 575C671 575 673 577 675 579C680 583 680 584 675 582ZM289 569C286 569 283 568 275 567C273 567 269 566 266 566C259 565 253 564 236 559C230 558 218 553 214 551C211 550 204 547 195 543C173 534 167 531 162 528C152 521 146 517 140 513C134 510 122 499 120 496C118 493 124 488 151 471C161 465 170 461 189 453C211 444 238 437 263 434C277 432 279 432 287 432C297 432 297 432 305 440C309 444 313 447 316 449C318 451 321 453 322 454C326 456 334 462 337 463C338 464 340 466 342 467C347 470 357 477 360 478C362 478 366 481 370 483C378 486 385 489 393 493C395 493 402 496 409 498C416 501 422 503 422 503C422 503 415 506 404 510C400 511 394 513 392 514C389 515 385 517 382 518C373 521 346 534 343 536C343 537 340 538 337 540C330 544 322 549 321 551C320 551 317 553 315 555C313 557 309 560 306 562C297 570 296 570 289 569ZM332 568C332 567 337 563 352 554C359 549 373 542 379 539C400 529 409 526 426 522C432 521 439 519 441 519C443 518 445 518 445 518C446 518 448 517 451 516C457 515 472 514 472 514C472 517 462 525 444 535C437 540 435 541 432 542C431 542 427 544 423 546C415 549 410 551 402 553C399 553 395 555 393 556C383 559 368 563 356 564C354 565 351 565 349 565C348 566 345 566 342 566C340 567 337 567 336 568C333 568 332 568 332 568ZM527 493C527 492 527 490 535 483C546 472 556 465 572 457C574 456 580 454 584 451C588 449 592 447 592 447C593 447 596 446 600 444C611 439 631 433 641 432C643 431 646 431 649 430C651 430 654 429 656 429C659 428 667 427 676 425C680 425 685 425 685 426C685 427 675 436 671 439C662 446 654 451 644 456C640 458 634 461 631 463C626 467 612 474 607 475C605 476 603 477 601 477C594 481 582 485 575 486C574 486 569 487 564 489C555 491 546 492 538 493C535 493 532 494 530 494C528 494 527 494 527 493ZM463 492C461 492 458 491 455 491C449 490 442 488 437 487C434 486 431 485 429 485C427 484 425 484 424 484C422 483 420 482 417 482C415 481 411 480 407 478C396 473 388 469 382 466C376 464 369 461 362 457C354 454 344 447 337 441C331 434 331 434 333 434C338 435 344 436 348 437C351 438 356 439 360 440C368 442 373 444 379 446C394 450 398 452 403 454C405 455 408 456 408 457C415 459 442 473 449 479C451 480 454 482 455 482C456 483 458 484 460 485C461 487 464 488 465 489C466 490 467 491 467 492C467 493 467 493 463 492ZM906 485C904 482 899 478 897 476C894 474 891 471 890 470C885 466 875 458 875 458C874 456 866 451 861 449C859 448 854 445 852 444C835 433 816 425 803 421C796 419 788 416 777 413C769 410 764 409 753 408C744 406 738 405 737 404C737 403 739 400 749 386C758 375 763 365 775 340C785 318 792 296 796 276C796 271 797 266 798 264C799 258 800 245 800 241C800 229 800 229 822 231C837 233 847 235 859 238C863 239 866 240 867 240C868 240 877 243 881 245C883 245 887 247 890 249C894 250 898 252 899 252C901 253 907 256 912 258C916 259 929 267 931 269C932 270 935 271 937 273C943 276 953 283 954 284C955 285 958 288 963 291C980 302 986 310 985 319C984 321 984 325 984 329C984 333 983 338 983 341C982 344 982 348 982 350C981 353 981 356 981 357C980 358 980 361 979 364C974 388 962 419 948 445C942 456 924 480 918 486C913 491 913 491 906 485ZM488 481C481 475 459 437 451 418C440 393 436 382 434 367C433 364 432 359 432 356C429 345 427 321 429 321C429 321 431 324 434 327C445 340 457 361 467 386C468 388 470 392 471 395C476 405 481 420 482 429C483 431 484 435 484 437C485 439 485 442 485 443C485 445 486 448 487 451C489 461 490 467 490 475C490 483 490 483 488 481ZM103 479C101 478 96 472 87 460C84 455 80 450 78 448C69 436 59 419 53 402C51 398 50 394 49 392C47 388 42 372 40 364C39 361 37 356 36 353C35 349 34 346 34 346C34 345 34 343 33 341C33 339 32 335 32 333C32 330 31 326 31 325C29 315 28 286 29 283C32 276 48 264 79 247C94 239 106 233 116 230C118 230 123 228 127 227C130 226 137 224 142 223C147 222 153 220 156 220C173 215 203 214 205 217C205 218 206 220 206 223C206 246 209 274 214 292C215 295 216 299 217 301C218 307 225 326 229 335C231 340 233 344 233 344C233 345 244 366 245 368C247 371 252 379 257 385C259 388 261 392 263 394C265 397 268 401 271 404C277 412 277 412 271 412C270 412 266 413 263 413C260 414 256 414 255 414C251 414 244 415 238 417C235 418 231 419 229 419C227 419 224 420 222 420C220 421 216 422 213 423C210 423 206 424 204 425C202 426 199 427 198 427C195 428 183 433 181 434C180 435 179 436 178 436C167 439 134 459 117 471C112 475 105 480 105 480C104 480 104 480 103 479ZM511 475C511 473 513 457 514 452C515 450 516 445 517 440C522 424 524 416 527 408C530 400 542 377 544 374C544 373 545 371 546 370C547 367 551 360 553 358C554 357 556 354 559 350C561 347 564 343 565 342C566 340 569 337 570 335C576 327 583 320 584 320C586 320 584 336 582 344C581 347 580 353 579 358C577 367 573 381 568 391C567 393 566 397 565 399C560 411 557 419 552 426C550 430 547 435 546 437C541 448 527 466 517 473C513 476 512 477 511 475ZM443 454C422 441 395 429 377 424C373 423 368 422 366 421C360 419 355 418 341 416C336 416 330 414 326 414C316 411 314 411 311 411C306 411 301 408 293 398C291 394 287 389 284 387C279 381 278 379 276 375C275 374 272 369 269 365C261 353 260 351 257 345C256 342 255 339 255 339C250 334 236 293 232 277C230 268 229 264 229 261C228 260 228 257 228 256C225 245 224 225 225 221C227 216 227 216 232 215C237 215 255 217 264 220C266 220 270 222 274 222C291 226 295 227 312 234C315 235 321 238 325 240C330 242 334 244 336 245C338 246 341 248 345 250C353 253 359 257 366 262C369 264 374 268 377 270C381 272 384 275 386 276C391 280 403 292 405 293L407 295L407 302C407 305 408 314 408 321C409 345 410 352 413 368C419 394 420 395 422 401C426 414 435 433 441 442C445 450 448 455 447 455C446 455 445 454 443 454ZM570 437C570 436 570 435 571 433C574 429 579 417 583 407C585 403 587 398 588 396C591 388 598 367 600 359C600 357 601 353 602 351C603 347 604 338 605 330C605 329 606 322 606 315L606 302L608 299C612 290 627 279 653 265C670 256 679 252 686 250C689 248 694 247 696 246C702 244 710 241 721 238C741 233 741 233 769 231C776 230 780 231 781 232C782 233 782 241 780 247C779 252 778 260 777 269C775 279 771 295 767 305C762 318 756 330 753 337C752 339 750 344 748 348C743 358 735 371 727 380C725 383 723 386 722 387C715 398 712 401 709 402L707 404L696 404C688 404 684 404 681 405C670 407 667 407 657 408C652 409 640 411 633 414C630 415 625 416 622 417C615 419 599 424 596 426C594 427 590 428 587 430C575 435 570 437 570 438C570 438 570 437 570 437ZM500 418C500 416 498 410 497 406C494 399 493 397 488 383C483 369 476 354 472 347C470 344 467 340 467 339C466 337 463 334 461 331C459 328 456 324 455 322C449 313 444 307 440 303C436 298 431 292 430 290C429 287 429 283 431 269C431 266 432 263 432 261C433 245 439 223 445 211C447 208 449 203 450 200C452 193 456 185 457 182C458 181 460 178 461 175C464 168 466 164 471 157C473 154 476 149 478 147C479 144 482 141 484 139C489 132 494 126 496 123C499 119 510 107 512 106C513 106 516 105 517 106C521 109 537 131 544 144C546 147 548 150 549 152C551 155 552 158 556 166C558 169 559 173 560 175C561 177 563 181 564 185C565 188 566 192 567 192C567 193 568 196 569 198C570 201 571 204 572 204C574 208 577 219 578 225C581 243 583 254 584 258C584 260 584 264 585 266C586 279 586 286 584 291C583 292 577 299 567 308C563 312 560 315 557 319C555 322 551 327 549 330C547 332 545 335 544 337C543 338 541 341 540 342C534 349 527 360 522 372C512 393 509 401 505 415C504 419 502 422 502 423C502 423 501 421 500 418ZM607 269C606 269 606 266 606 263C606 261 606 255 605 252C604 248 604 242 603 239C601 227 596 208 592 197C580 165 576 156 568 144C562 135 561 133 559 130C556 124 550 117 546 112C539 106 530 93 530 91C530 90 536 84 540 81C555 70 553 71 567 63C589 52 614 41 627 38C628 38 632 37 636 36C640 35 644 34 645 33C654 32 659 31 666 30C670 29 675 29 677 28C683 27 694 26 702 27L709 27L710 29C711 30 714 33 716 35C722 43 728 50 732 57C733 58 736 62 737 64C739 66 741 70 741 71C742 73 745 77 747 81C752 88 759 102 761 108C761 110 763 114 764 117C765 120 766 125 767 128C773 143 775 149 779 174C781 186 782 206 781 209C781 211 780 211 769 211C764 212 759 212 757 212C756 212 752 213 750 213C732 215 724 216 717 218C714 219 711 220 709 221C695 225 665 236 662 238C662 238 658 240 654 243C635 252 628 257 618 263C607 270 607 270 607 269ZM405 266C404 265 400 262 396 260C392 257 387 253 385 252C383 250 378 247 375 245C370 241 361 235 360 235C360 235 358 235 357 234C356 233 352 231 348 229C345 227 340 225 338 223C329 218 320 214 309 211C306 210 302 209 299 208C293 207 284 204 281 204C275 203 268 202 261 200C257 200 252 199 249 199C247 199 244 198 242 198C241 198 236 197 233 197C229 196 226 196 226 195C225 195 227 179 231 161C231 158 232 154 232 151C234 144 235 138 238 129C247 104 250 98 256 87C258 83 260 80 260 80C260 79 261 77 263 74C264 72 266 68 267 67C276 51 293 30 307 19C315 11 317 11 330 13C335 14 340 14 341 14C342 14 345 15 347 15C349 15 353 16 357 17C364 18 373 19 376 20C377 20 379 21 382 22C385 23 388 24 389 24C390 25 395 27 404 29C412 32 415 33 424 37C430 40 435 42 435 42C435 42 438 44 441 46C444 47 448 50 451 52C453 53 457 55 459 57C461 58 463 59 464 60C473 64 499 87 499 90C499 92 494 99 484 109C479 115 474 120 473 121C473 122 470 126 467 129C460 137 459 139 455 145C453 148 450 152 449 153C447 157 432 185 428 195C424 206 420 217 417 229C417 232 416 236 415 238C413 244 412 249 411 256C411 259 411 261 410 262C410 263 410 264 409 266C409 268 409 268 405 266Z" fill="url(#leaf)" stroke="none" stroke-width="1" fill-rule="evenodd"/></g></defs></svg>
<div id="work">


<main id="app">
<div class="topbar"><button class="iconbtn" data-act="info" aria-label="كيف أشارك؟" data-icon="info"></button><button class="brand plusBack" aria-label="العودة إلى Plus" data-act="hub"><span><small>PLUS</small>NatureCare</span><span class="returnIc" data-icon="back"></span></button><button class="iconbtn" data-act="rounds" aria-label="سجل القرعات" id="bell" data-icon="time"></button></div>
<div class="heading"><h1 class="orn" id="heading">قرعة الأسبوع</h1><p id="sub"></p></div>
<div id="timeBox" aria-label="الوقت المتبقي"></div><div id="now" hidden></div>
<div id="art"><div class="halo"></div><svg class="flora" viewBox="0 0 400 302" aria-hidden="true" id="flora"></svg>
<svg id="vault" viewBox="0 0 400 302" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="au" x2="100%" y2="0%"><stop offset="0.0%" stop-color="#74400f" stop-opacity="1"/><stop offset="10.0%" stop-color="#eeb650" stop-opacity="1"/><stop offset="20.0%" stop-color="#ffefad" stop-opacity="1"/><stop offset="30.0%" stop-color="#a8631a" stop-opacity="1"/><stop offset="40.0%" stop-color="#f3c768" stop-opacity="1"/><stop offset="50.0%" stop-color="#fff9cd" stop-opacity="1"/><stop offset="60.0%" stop-color="#e0a64c" stop-opacity="1"/><stop offset="70.0%" stop-color="#9a5c14" stop-opacity="1"/><stop offset="80.0%" stop-color="#edb54c" stop-opacity="1"/><stop offset="90.0%" stop-color="#fff1ab" stop-opacity="1"/><stop offset="100.0%" stop-color="#8a5214" stop-opacity="1"/></linearGradient><linearGradient id="am" x1=".15" y1="0" x2=".95" y2=".8"><stop offset="0.0%" stop-color="#91541c" stop-opacity="1"/><stop offset="14.29%" stop-color="#fffecc" stop-opacity="1"/><stop offset="28.57%" stop-color="#f1c16d" stop-opacity="1"/><stop offset="42.86%" stop-color="#a26120" stop-opacity="1"/><stop offset="57.14%" stop-color="#f5ce71" stop-opacity="1"/><stop offset="71.43%" stop-color="#fff5b1" stop-opacity="1"/><stop offset="85.71%" stop-color="#99571c" stop-opacity="1"/><stop offset="100.0%" stop-color="#cf9c42" stop-opacity="1"/></linearGradient><linearGradient id="line" x2="0%" y2="100%"><stop offset="0.0%" stop-color="#fff9be" stop-opacity="1"/><stop offset="20.0%" stop-color="#ffe6a2" stop-opacity="1"/><stop offset="40.0%" stop-color="#bc741d" stop-opacity="1"/><stop offset="60.0%" stop-color="#78410c" stop-opacity="1"/><stop offset="80.0%" stop-color="#c48e33" stop-opacity="1"/><stop offset="100.0%" stop-color="#fffaaf" stop-opacity="1"/></linearGradient><linearGradient id="side" x2="85%" y2="18%"><stop offset="0.0%" stop-color="#4e2a12" stop-opacity="1"/><stop offset="14.29%" stop-color="#b2762d" stop-opacity="1"/><stop offset="28.57%" stop-color="#f5b748" stop-opacity="1"/><stop offset="42.86%" stop-color="#fffbcc" stop-opacity="1"/><stop offset="57.14%" stop-color="#f1c770" stop-opacity="1"/><stop offset="71.43%" stop-color="#a87029" stop-opacity="1"/><stop offset="85.71%" stop-color="#774f24" stop-opacity="1"/><stop offset="100.0%" stop-color="#fef2b1" stop-opacity="1"/></linearGradient><linearGradient id="lacquer" x2="100%" y2="0%"><stop offset="0.0%" stop-color="#07261b" stop-opacity="1"/><stop offset="12.5%" stop-color="#0b4b37" stop-opacity="1"/><stop offset="25.0%" stop-color="#1a7251" stop-opacity="1"/><stop offset="37.5%" stop-color="#0c4934" stop-opacity="1"/><stop offset="50.0%" stop-color="#07251d" stop-opacity="1"/><stop offset="62.5%" stop-color="#104531" stop-opacity="1"/><stop offset="75.0%" stop-color="#1c6243" stop-opacity="1"/><stop offset="87.5%" stop-color="#0c311f" stop-opacity="1"/><stop offset="100.0%" stop-color="#031c14" stop-opacity="1"/></linearGradient><linearGradient id="shade" x2="0%" y2="100%"><stop offset="0.0%" stop-color="#000f0b" stop-opacity="0.65"/><stop offset="33.33%" stop-color="#081d15" stop-opacity="0.05"/><stop offset="66.67%" stop-color="#103c29" stop-opacity="0.04"/><stop offset="100.0%" stop-color="#00150e" stop-opacity="0.6"/></linearGradient><linearGradient id="lid" x2="0%" y2="100%"><stop offset="0.0%" stop-color="#1c634b" stop-opacity="1"/><stop offset="33.33%" stop-color="#105137" stop-opacity="1"/><stop offset="66.67%" stop-color="#0c3f2d" stop-opacity="1"/><stop offset="100.0%" stop-color="#0e3125" stop-opacity="1"/></linearGradient><linearGradient id="glass" x2="100%" y2="0%"><stop offset="0.0%" stop-color="#447460" stop-opacity=".65"/><stop offset="14.29%" stop-color="#86c8ac" stop-opacity=".23"/><stop offset="28.57%" stop-color="#c5faf3" stop-opacity=".14"/><stop offset="42.86%" stop-color="#37836b" stop-opacity=".15"/><stop offset="57.14%" stop-color="#8ab19a" stop-opacity=".28"/><stop offset="71.43%" stop-color="#2e8b6a" stop-opacity=".25"/><stop offset="85.71%" stop-color="#9ef8da" stop-opacity=".32"/><stop offset="100.0%" stop-color="#164c37" stop-opacity=".75"/></linearGradient><linearGradient id="glare" x1=".15" y1="0" x2=".95" y2=".8"><stop offset="0.0%" stop-color="#e3fff4" stop-opacity="0"/><stop offset="25.0%" stop-color="#d9fff7" stop-opacity=".37"/><stop offset="50.0%" stop-color="#ffffff" stop-opacity=".02"/><stop offset="75.0%" stop-color="#f9fffc" stop-opacity=".18"/><stop offset="100.0%" stop-color="#d0ffd9" stop-opacity="0"/></linearGradient><linearGradient id="sealrim" x1=".15" y1="0" x2=".95" y2=".8"><stop offset="0.0%" stop-color="#fffde1" stop-opacity="1"/><stop offset="20.0%" stop-color="#fed373" stop-opacity="1"/><stop offset="40.0%" stop-color="#c28326" stop-opacity="1"/><stop offset="60.0%" stop-color="#fffbd5" stop-opacity="1"/><stop offset="80.0%" stop-color="#f4bf59" stop-opacity="1"/><stop offset="100.0%" stop-color="#774006" stop-opacity="1"/></linearGradient><radialGradient id="pinGold" cx=".45" cy=".35" r=".7"><stop offset="0.0%" stop-color="#ffffe6" stop-opacity="1"/><stop offset="33.33%" stop-color="#fce8a6" stop-opacity="1"/><stop offset="66.67%" stop-color="#d99b36" stop-opacity="1"/><stop offset="100.0%" stop-color="#865212" stop-opacity="1"/></radialGradient><radialGradient id="glassTint" cx=".45" cy=".35" r=".7"><stop offset="0.0%" stop-color="#5d9c71" stop-opacity="0.68"/><stop offset="33.33%" stop-color="#348463" stop-opacity="0.55"/><stop offset="66.67%" stop-color="#0f533d" stop-opacity="0.75"/><stop offset="100.0%" stop-color="#06271d" stop-opacity="1"/></radialGradient><radialGradient id="aura" cx=".5" cy=".5" r=".5"><stop offset="0.0%" stop-color="#ffffc4" stop-opacity="1"/><stop offset="33.33%" stop-color="#ffd467" stop-opacity=".42"/><stop offset="66.67%" stop-color="#ffd266" stop-opacity=".1"/><stop offset="100.0%" stop-color="#ffff78" stop-opacity="0"/></radialGradient><radialGradient id="baseGlow" cx=".5" cy=".5" r=".5"><stop offset="0.0%" stop-color="#00170e" stop-opacity="1"/><stop offset="50.0%" stop-color="#00170e" stop-opacity=".64"/><stop offset="100.0%" stop-color="#00170e" stop-opacity="0"/></radialGradient><clipPath id="window"><rect x="81" y="77" width="238" height="168" rx="8"/></clipPath><clipPath id="port"><rect x="0" y="-70" width="400" height="124"/></clipPath><g id="spark"><circle cx="0" cy="0" r="19" fill="url(#aura)" stroke="none" stroke-width="1"/><path d="M0 -16 Q1 -1 11 0 Q1 1 0 16 Q-1 1 -11 0 Q-1 -1 0 -16" fill="#fffadd" stroke="none" stroke-width="1" /></g><linearGradient id="pp0" x1=".15" y1="0" x2=".95" y2=".8"><stop offset="0.0%" stop-color="#fff6df" stop-opacity="1"/><stop offset="33.33%" stop-color="#fce9ad" stop-opacity="1"/><stop offset="66.67%" stop-color="#e7ab4b" stop-opacity="1"/><stop offset="100.0%" stop-color="#f1c776" stop-opacity="1"/></linearGradient><g id="t0"><rect x="-26" y="-12" width="54" height="27" rx="2" fill="#04180e" stroke="none" stroke-width="1" opacity=".45"/><path d="M-25 -13 H25 Q27 -13 27 -11 V-3 Q22 0 27 3 V11 Q27 13 25 13 H-25 Q-27 13 -27 11 V3 Q-22 0 -27 -3 V-11 Q-27 -13 -25 -13Z" fill="url(#pp0)" stroke="#efd38b" stroke-width="0.5" /><rect x="-24" y="-10" width="48" height="20" rx="1.5" fill="none" stroke="#935c20" stroke-width="0.65" /><path d="M-14 -10V10 M14 -10V10" fill="none" stroke="#935c20" stroke-width="0.65" stroke-dasharray="2,1.5"/><path d="M-10 -5H10 M-10 5H10" fill="none" stroke="#935c20" stroke-width="0.5" /><text y="2.4" text-anchor="middle" fill="#935c20" font-family="Fair" font-weight="700" font-size="7">NC</text><rect x="-21" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" /><rect x="-20" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" /><rect x="-18" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" /><rect x="-16" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" /><rect x="16" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" /><rect x="17" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" /><rect x="19" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" /><rect x="21" y="-6" width="0.7" height="12" rx="0" fill="#935c20" stroke="none" stroke-width="1" /></g><linearGradient id="pp1" x1=".15" y1="0" x2=".95" y2=".8"><stop offset="0.0%" stop-color="#f7ebc7" stop-opacity="1"/><stop offset="33.33%" stop-color="#fffef2" stop-opacity="1"/><stop offset="66.67%" stop-color="#fef2c3" stop-opacity="1"/><stop offset="100.0%" stop-color="#e9d2a7" stop-opacity="1"/></linearGradient><g id="t1"><rect x="-26" y="-12" width="54" height="27" rx="2" fill="#04180e" stroke="none" stroke-width="1" opacity=".45"/><path d="M-25 -13 H25 Q27 -13 27 -11 V-3 Q22 0 27 3 V11 Q27 13 25 13 H-25 Q-27 13 -27 11 V3 Q-22 0 -27 -3 V-11 Q-27 -13 -25 -13Z" fill="url(#pp1)" stroke="#efd38b" stroke-width="0.5" /><rect x="-24" y="-10" width="48" height="20" rx="1.5" fill="none" stroke="#886f37" stroke-width="0.65" /><path d="M-14 -10V10 M14 -10V10" fill="none" stroke="#886f37" stroke-width="0.65" stroke-dasharray="2,1.5"/><path d="M-10 -5H10 M-10 5H10" fill="none" stroke="#886f37" stroke-width="0.5" /><text y="2.4" text-anchor="middle" fill="#886f37" font-family="Fair" font-weight="700" font-size="7">NC</text><rect x="-21" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" /><rect x="-20" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" /><rect x="-18" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" /><rect x="-16" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" /><rect x="16" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" /><rect x="17" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" /><rect x="19" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" /><rect x="21" y="-6" width="0.7" height="12" rx="0" fill="#886f37" stroke="none" stroke-width="1" /></g><linearGradient id="pp2" x1=".15" y1="0" x2=".95" y2=".8"><stop offset="0.0%" stop-color="#1a8662" stop-opacity="1"/><stop offset="33.33%" stop-color="#0e6647" stop-opacity="1"/><stop offset="66.67%" stop-color="#106247" stop-opacity="1"/><stop offset="100.0%" stop-color="#0a362e" stop-opacity="1"/></linearGradient><g id="t2"><rect x="-26" y="-12" width="54" height="27" rx="2" fill="#04180e" stroke="none" stroke-width="1" opacity=".45"/><path d="M-25 -13 H25 Q27 -13 27 -11 V-3 Q22 0 27 3 V11 Q27 13 25 13 H-25 Q-27 13 -27 11 V3 Q-22 0 -27 -3 V-11 Q-27 -13 -25 -13Z" fill="url(#pp2)" stroke="#efd38b" stroke-width="0.5" /><rect x="-24" y="-10" width="48" height="20" rx="1.5" fill="none" stroke="#f4cc79" stroke-width="0.65" /><path d="M-14 -10V10 M14 -10V10" fill="none" stroke="#f4cc79" stroke-width="0.65" stroke-dasharray="2,1.5"/><path d="M-10 -5H10 M-10 5H10" fill="none" stroke="#f4cc79" stroke-width="0.5" /><text y="2.4" text-anchor="middle" fill="#f4cc79" font-family="Fair" font-weight="700" font-size="7">NC</text><rect x="-21" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" /><rect x="-20" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" /><rect x="-18" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" /><rect x="-16" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" /><rect x="16" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" /><rect x="17" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" /><rect x="19" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" /><rect x="21" y="-6" width="0.7" height="12" rx="0" fill="#f4cc79" stroke="none" stroke-width="1" /></g><linearGradient id="pp3" x1=".15" y1="0" x2=".95" y2=".8"><stop offset="0.0%" stop-color="#ffedbd" stop-opacity="1"/><stop offset="33.33%" stop-color="#f2c271" stop-opacity="1"/><stop offset="66.67%" stop-color="#e6a444" stop-opacity="1"/><stop offset="100.0%" stop-color="#b86c26" stop-opacity="1"/></linearGradient><g id="t3"><rect x="-26" y="-12" width="54" height="27" rx="2" fill="#04180e" stroke="none" stroke-width="1" opacity=".45"/><path d="M-25 -13 H25 Q27 -13 27 -11 V-3 Q22 0 27 3 V11 Q27 13 25 13 H-25 Q-27 13 -27 11 V3 Q-22 0 -27 -3 V-11 Q-27 -13 -25 -13Z" fill="url(#pp3)" stroke="#efd38b" stroke-width="0.5" /><rect x="-24" y="-10" width="48" height="20" rx="1.5" fill="none" stroke="#875021" stroke-width="0.65" /><path d="M-14 -10V10 M14 -10V10" fill="none" stroke="#875021" stroke-width="0.65" stroke-dasharray="2,1.5"/><path d="M-10 -5H10 M-10 5H10" fill="none" stroke="#875021" stroke-width="0.5" /><text y="2.4" text-anchor="middle" fill="#875021" font-family="Fair" font-weight="700" font-size="7">NC</text><rect x="-21" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" /><rect x="-20" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" /><rect x="-18" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" /><rect x="-16" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" /><rect x="16" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" /><rect x="17" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" /><rect x="19" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" /><rect x="21" y="-6" width="0.7" height="12" rx="0" fill="#875021" stroke="none" stroke-width="1" /></g><g id="pin"><circle cx="0" cy="0" r="3.8" fill="#3a1c06" stroke="none" stroke-width="1"/><circle cx="0" cy="-0.8" r="3.4" fill="url(#pinGold)" stroke="none" stroke-width="1"/><circle cx="-0.8" cy="-1.7" r="0.95" fill="#fffac7" stroke="none" stroke-width="1"/></g><g id="col"><rect x="-6" y="86" width="12" height="154" rx="3" fill="url(#side)" stroke="none" stroke-width="1" /><rect x="-2" y="87" width="1.5" height="145" rx="1" fill="#fffdd1" stroke="none" stroke-width="1" opacity=".6"/><rect x="-8" y="86" width="16" height="14" rx="2" fill="url(#au)" stroke="#855521" stroke-width="0.8" /><rect x="-8.5" y="86" width="17" height="2" rx="1" fill="url(#line)" stroke="none" stroke-width="1" /><rect x="-8.5" y="97" width="17" height="2.4" rx="1" fill="url(#line)" stroke="none" stroke-width="1" /><use href="#pin" transform="translate(0 93) scale(0.83)" /><rect x="-8" y="221" width="16" height="14" rx="2" fill="url(#au)" stroke="#855521" stroke-width="0.8" /><rect x="-8.5" y="221" width="17" height="2" rx="1" fill="url(#line)" stroke="none" stroke-width="1" /><rect x="-8.5" y="232" width="17" height="2.4" rx="1" fill="url(#line)" stroke="none" stroke-width="1" /><use href="#pin" transform="translate(0 228) scale(0.83)" /></g></defs><ellipse cx="200" cy="279" rx="198" ry="19" fill="url(#baseGlow)"/><ellipse cx="200" cy="273" rx="144" ry="7" fill="#00170c" opacity=".8"/><g id="body3"><rect x="80" y="259" width="36" height="16" rx="6" fill="url(#au)" stroke="none" stroke-width="1" /><rect x="83" y="271" width="30" height="4" rx="2" fill="url(#line)" stroke="none" stroke-width="1" /><rect x="284" y="259" width="36" height="16" rx="6" fill="url(#au)" stroke="none" stroke-width="1" /><rect x="287" y="271" width="30" height="4" rx="2" fill="url(#line)" stroke="none" stroke-width="1" /><rect x="71" y="73" width="258" height="169" rx="6" fill="url(#glassTint)" stroke="#f6d179" stroke-width="2" /><path d="M80 80L109 64 H291 L320 80V240L291 220H108L80 240Z" fill="#22472e" stroke="none" stroke-width="1" opacity=".36"/><rect x="99" y="73" width="6" height="152" rx="2" fill="url(#am)" stroke="none" stroke-width="1" opacity=".56"/><rect x="295" y="73" width="6" height="152" rx="2" fill="url(#am)" stroke="none" stroke-width="1" opacity=".56"/><rect x="79" y="78" width="242" height="160" rx="1" fill="url(#glass)" stroke="none" stroke-width="1" /><rect x="79" y="78" width="242" height="160" rx="1" fill="url(#shade)" stroke="none" stroke-width="1" /><g clip-path="url(#window)"><g id="pile"></g><g id="fall"></g><rect x="80" y="77" width="240" height="167" rx="2" fill="url(#glare)" stroke="none" stroke-width="1" /><path d="M76 90L148 90L89 227L78 226Z M163 90 L175 90 L117 226H106Z M268 90H311L251 226H204Z" fill="#eefff7" stroke="none" stroke-width="1" opacity=".095"/><path d="M86 96V211 M313 96V211" fill="none" stroke="#eefff5" stroke-width="2.2" opacity=".68"/><path d="M93 99V193 M306 99V186" fill="none" stroke="#d2fff3" stroke-width="0.9" opacity=".40"/></g><use href="#col" transform="translate(77 0) scale(1)" /><use href="#col" transform="translate(323 0) scale(1)" /><rect x="67" y="229" width="266" height="37" rx="8" fill="url(#au)" stroke="#503510" stroke-width="1.2" /><rect x="63" y="254" width="274" height="12" rx="5" fill="url(#au)" stroke="none" stroke-width="1" /><rect x="64" y="259" width="272" height="4" rx="2" fill="url(#line)" stroke="none" stroke-width="1" /><rect x="68" y="232" width="264" height="25" rx="5" fill="url(#lacquer)" stroke="none" stroke-width="1" /><rect x="68" y="232" width="264" height="25" rx="5" fill="url(#shade)" stroke="none" stroke-width="1" /><rect x="63" y="226" width="274" height="8" rx="4" fill="url(#au)" stroke="#ffecab" stroke-width="0.75" /><rect x="65" y="227" width="270" height="2" rx="1" fill="url(#line)" stroke="none" stroke-width="1" /><use href="#pin" transform="translate(80 245) scale(1)" /><use href="#pin" transform="translate(320 245) scale(1)" /><text x="200" y="251" fill="#ffe5a7" font-size="17" font-family="Fair" font-weight="700" text-anchor="middle" direction="ltr">NatureCare</text><path d="M97 245H143M257 245H303" fill="none" stroke="#e4bc6b" stroke-width="0.8" /><use href="#spark" transform="translate(140 245) scale(0.25)" /><use href="#spark" transform="translate(260 245) scale(0.25)" /><g transform="translate(200 153)"><g id="seal"><circle cx="0" cy="4" r="45" fill="#0c281e88" stroke="none" stroke-width="1"/><circle cx="0" cy="2" r="44" fill="url(#side)" stroke="#513716" stroke-width="1"/><circle cx="0" cy="0" r="44" fill="url(#am)" stroke="#ffe9a8" stroke-width="1"/><circle cx="0" cy="0" r="40" fill="#144631" stroke="#805114" stroke-width="1.2"/><circle cx="0" cy="0" r="35.8" fill="url(#sealrim)" stroke="#ffedab" stroke-width="0.8"/><circle cx="0" cy="0" r="33.2" fill="#fcf2d7" stroke="#9c6a1a" stroke-width="0.6"/><circle cx="38.0" cy="0.0" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="37.72" cy="4.58" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="36.9" cy="9.09" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="35.53" cy="13.47" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="33.65" cy="17.66" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="31.27" cy="21.59" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="28.44" cy="25.2" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="25.2" cy="28.44" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="21.59" cy="31.27" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="17.66" cy="33.65" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="13.47" cy="35.53" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="9.09" cy="36.9" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="4.58" cy="37.72" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="0.0" cy="38.0" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-4.58" cy="37.72" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-9.09" cy="36.9" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-13.47" cy="35.53" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-17.66" cy="33.65" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-21.59" cy="31.27" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-25.2" cy="28.44" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-28.44" cy="25.2" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-31.27" cy="21.59" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-33.65" cy="17.66" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-35.53" cy="13.47" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-36.9" cy="9.09" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-37.72" cy="4.58" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-38.0" cy="0.0" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-37.72" cy="-4.58" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-36.9" cy="-9.09" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-35.53" cy="-13.47" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-33.65" cy="-17.66" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-31.27" cy="-21.59" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-28.44" cy="-25.2" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-25.2" cy="-28.44" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-21.59" cy="-31.27" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-17.66" cy="-33.65" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-13.47" cy="-35.53" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-9.09" cy="-36.9" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-4.58" cy="-37.72" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="-0.0" cy="-38.0" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="4.58" cy="-37.72" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="9.09" cy="-36.9" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="13.47" cy="-35.53" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="17.66" cy="-33.65" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="21.59" cy="-31.27" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="25.2" cy="-28.44" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="28.44" cy="-25.2" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="31.27" cy="-21.59" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="33.65" cy="-17.66" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="35.53" cy="-13.47" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="36.9" cy="-9.09" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><circle cx="37.72" cy="-4.58" r="0.73" fill="#ffd582" stroke="none" stroke-width="1"/><use href="#flower" transform="translate(-29 -29) scale(0.058)" /></g></g><rect x="61" y="62" width="278" height="30" rx="8" fill="url(#au)" stroke="#583b19" stroke-width="1.5" /><rect x="62" y="67" width="276" height="19" rx="5" fill="url(#lacquer)" stroke="none" stroke-width="1" /><rect x="62" y="67" width="276" height="19" rx="5" fill="url(#shade)" stroke="none" stroke-width="1" /><rect x="60" y="84" width="280" height="6" rx="3" fill="url(#au)" stroke="none" stroke-width="1" /><rect x="62" y="84" width="276" height="2" rx="1" fill="url(#line)" stroke="none" stroke-width="1" /><path d="M61 65 L84 37 Q87 34 95 34 H305 Q313 34 316 37 L339 65 Q341 70 332 70 H68 Q59 70 61 65Z" fill="url(#am)" stroke="#fbdf8b" stroke-width="0.9" /><path d="M69 64L89 39H311L331 64Z" fill="url(#lid)" stroke="#81511e" stroke-width="0.9" /><path d="M78 62L93 41H307L322 62Z" fill="none" stroke="#c99f57" stroke-width="0.8" /><rect x="58" y="65" width="284" height="7" rx="3.5" fill="url(#au)" stroke="none" stroke-width="1" /><rect x="61" y="66" width="278" height="1.5" rx="1" fill="#ffecab" stroke="none" stroke-width="1" /><path d="M105 78 H176 M224 78H295" fill="none" stroke="#e3c36f" stroke-width="0.75" /><use href="#spark" transform="translate(200 78) scale(0.4)" /><use href="#pin" transform="translate(76 78) scale(0.85)" /><use href="#pin" transform="translate(324 78) scale(0.85)" /><path d="M119 57L126 47H274L281 57Z" fill="url(#line)" stroke="#f0d483" stroke-width="1" /><path d="M127 54 L130 50 H270L273 54Z" fill="#00120d" stroke="#321d04" stroke-width="1" /><g id="signal" opacity="0"><ellipse cx="200" cy="53" rx="123" ry="22" fill="url(#aura)"/><rect x="127" y="51" width="146" height="3" rx="2" fill="#fff5a2"/></g><g clip-path="url(#port)"><g id="rising"></g></g><use href="#spark" transform="translate(67 68) scale(0.76)" class="glimmer"/><use href="#spark" transform="translate(327 231) scale(0.54)" class="glimmer alt"/><use href="#spark" transform="translate(231 123) scale(0.48)" class="glimmer alt"/></g><g id="sparks"></g></svg>
<div class="stageHint" id="hint" aria-live="polite"></div></div>
<div id="hold"><div id="stats">
<button data-act="history"><b id="ready">—</b><small>جاهزة للإيداع</small></button>
<button data-act="history"><b id="inside">—</b><small>داخل الصندوق</small></button>
<button data-act="prizes"><b id="total">—</b><small>الجوائز</small></button>
</div>
<div id="panel"></div><div id="promo"></div>
</div>
<div id="foot">
<button data-act="prizes" data-icon="gift">الجوائز</button>
<button data-act="history" data-icon="ticket">كوبوناتي</button>
<button data-act="rounds" data-icon="time">السجل</button>
</div>
<div class="footerNote">توقيت دمشق</div>
</main></div>
<dialog id="sheet" aria-labelledby="modalHeading"><div class="flex"><h2 id="modalHeading"></h2><button class="iconbtn" aria-label="إغلاق" data-icon="close" data-act="close"></button></div><div id="content"></div></dialog>
<div id="toast" role="status" hidden></div>
</div>`;
export function mountDraw(window, document, parent) {
  "use strict";
  const $ = (id) => document.getElementById(id),
    q = (s) => document.querySelector(s),
    all = (s) => Array.from(document.querySelectorAll(s)),
    ar = (v) => Number(v).toLocaleString("ar-EG", { maximumFractionDigits: 2 }),
    esc = (v) =>
      String(v).replace(
        /[&<>"']/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
      ),
    reduced = () => forceReduce || matchMedia("(prefers-reduced-motion: reduce)").matches;
  let forceReduce = false;
  const p = {
    volume: "M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19",
    muted: "M3 9H7L12 5V19L7 15H3ZM16 9L22 15M16 15L22 9",
    chart: "M4 20V12M10 20V6M16 20V10M22 20V3",
    cart: "M2 3H5L8 16H19L22 7H6M9 20H9.1M18 20H18.1",
    phone: "M7 2H17Q19 2 19 4V20Q19 22 17 22H7Q5 22 5 20V4Q5 2 7 2ZM10 18H14",
    bell: "M4 17H20L18 14V9A6 6 0 0 0 6 9V14ZM10 21H14",
    edit: "M15 5L19 9M4 16L17 3Q18 2 19 3L21 5Q22 6 21 7L8 20L3 21Z",
    plus: "M4 12H20M12 4V20",
    shield: "M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6ZM8 12L11 15L16 9",
    box: "M2 7L12 2L22 7V17L12 22L2 17ZM2 7L12 12L22 7M12 12V22M7 4.5L17 9.5V14",
    next: "M4 12H20M10 6L4 12L10 18",
    ticket: "M3 5H21V9A3 3 0 0 0 21 15V19H3V15A3 3 0 0 0 3 9Z M15 5V8 M15 11V13 M15 16V19",
    tune: "M4 6H14M18 6H20M4 12H7M11 12H20M4 18H14M18 18H20M18 6A2 2 0 1 1 14 6A2 2 0 1 1 18 6M11 12A2 2 0 1 1 7 12A2 2 0 1 1 11 12M18 18A2 2 0 1 1 14 18A2 2 0 1 1 18 18",
    info: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M12 11V17 M12 7V7.5",
    arrow: "M12 20V4M5 11L12 4L19 11",
    close: "M5 5L19 19M5 19L19 5",
    gift: "M3 9H21V13H3Z M5 13V21H19V13M12 9V21M12 9Q3 9 5 4Q8 0 12 9Q16 0 19 4Q21 9 12 9",
    play: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M10 7.5L16.5 12L10 16.5Z",
    check: "M4 12L9 17L20 6",
    time: "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M12 6V12L16 14",
    back: "M4 12H20 M14 6L20 12L14 18",
    flower: "M12 21V13 Q2 14 3 4Q13 4 12 13 Q13 7 21 7 Q21 16 12 16",
  };
  const ic = (k) => '<svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="' + p[k] + '"/></svg>';
  all("[data-icon]").forEach((x) => x.insertAdjacentHTML("afterbegin", ic(x.dataset.icon)));
  const button = (a, t, cl = "primary", icon = "") =>
    '<button type="button" class="' + cl + '" data-act="' + a + '">' + (icon ? ic(icon) : "") + t + "</button>";
  const row = (k, title, sub, tag = "", pending = false) =>
    '<div class="item"><div class="emblem">' +
    ic(k) +
    '</div><div class="wide"><strong>' +
    title +
    "</strong><small>" +
    sub +
    "</small></div>" +
    (tag ? '<b class="tag ' + (pending ? "wait" : "") + '">' + tag + "</b>" : "") +
    "</div>";
  const names = {
    start: "بداية احتساب المبيعات",
    end: "نهاية احتساب المبيعات",
    close: "إقفال إيداع الكوبونات",
    draw: "موعد السحب",
    show: "إعلان النتائج",
  };
  function txt(k, t) {
    $(k).textContent = t;
  }

  const root = q(".draw-body");
  const FX = {
    muted: false,
    mute(value) {
      this.muted = value;
    },
  };
  function fx(name) {
    if (!active || FX.muted || document.hidden) return;
    parent.sound(
      {
        paper: "slide",
        slot: "next",
        drop: "ok",
        shuffle: "slide",
        tick: "tap",
        reveal: "bell",
        earn: "ok",
        win: "win",
        confirm: "ok",
        error: "bell",
      }[name] || "tap",
    );
  }

  /* Hand-drawn NatureCare Plus prize set, with the supplied NatureCare flower contours. */
  const prizeArt = (() => {
    "use strict";
    let n = 0;
    const backing =
        "M298 992C293 990 278 972 269 959C266 955 263 950 261 948C256 940 251 932 246 922C230 889 231 892 228 881C223 864 222 861 221 855C220 851 219 848 219 847C218 844 216 830 215 823C215 819 215 815 214 812C214 810 214 804 214 799L213 791L219 785L224 779L216 771L208 763L203 767C196 774 194 775 174 772C153 770 146 768 133 764C130 763 126 762 125 761C104 755 75 741 61 732C58 730 54 727 51 725C33 713 16 698 13 690C12 689 12 688 12 684C13 682 13 677 14 674C15 662 18 647 25 623C29 609 39 588 48 571C52 563 54 560 60 551C63 547 71 537 76 531C78 529 81 525 83 523C85 520 89 516 92 514C95 511 101 505 105 501L113 493L104 484C94 474 92 472 84 460C80 455 76 450 75 448C65 436 56 419 49 402C48 398 46 394 45 392C43 388 38 372 36 364C35 361 34 356 33 353C32 349 31 346 31 346C31 345 30 343 30 341C30 339 29 335 29 333C28 330 28 326 28 325C27 321 26 303 25 294C25 283 25 283 31 276C44 262 93 233 116 227C118 226 123 225 127 224C130 222 137 221 142 220C147 218 152 217 155 216C168 213 178 212 193 212C205 212 204 212 211 219L216 223L224 215L233 207L227 201C224 198 222 196 222 195C222 189 224 176 227 161C228 158 228 154 229 151C230 144 232 138 235 129C244 104 246 98 252 87C254 83 256 80 256 80C256 79 257 77 259 74C261 72 263 68 264 67C273 51 290 30 305 17C315 8 316 7 330 10C335 10 340 11 341 11C342 11 345 11 347 12C349 12 353 13 357 13C364 14 373 16 376 17C377 17 379 18 382 19C385 19 388 20 389 21C390 21 395 23 404 26C412 28 415 29 424 34C430 36 435 38 435 38C435 39 438 40 441 42C444 44 448 47 451 48C453 50 457 52 459 53C461 54 463 56 464 56C466 57 474 63 478 66C485 72 490 76 502 88L515 102L526 91C531 86 537 80 538 79C547 72 554 67 556 66C580 52 612 38 627 35C628 34 632 33 636 32C640 31 644 30 645 30C654 28 659 27 666 27C670 26 675 25 677 25C683 24 694 23 702 23L709 23L712 27C720 35 730 48 736 57C737 58 739 62 741 64C742 66 744 70 745 71C746 73 748 77 750 81C755 88 762 102 764 108C765 110 766 114 767 117C768 120 770 125 771 128C776 143 778 149 782 174C784 184 785 192 785 202L785 210L779 216L774 221L783 229L791 238L796 233C803 226 803 226 822 228C837 229 847 231 859 235C863 236 866 237 867 237C868 237 877 240 881 241C883 242 887 244 890 245C894 246 898 248 899 249C901 250 907 253 912 254C916 256 929 264 931 266C932 266 935 268 937 269C942 272 953 279 954 281C955 282 961 286 963 288C964 288 967 290 970 293C985 304 989 311 988 319C988 321 987 325 987 329C987 333 987 338 986 341C986 344 985 348 985 350C985 353 984 356 984 357C984 358 983 361 982 364C976 393 961 431 944 456C934 473 926 481 914 493L903 504L909 511C913 514 917 518 918 518C919 519 930 531 933 535C944 550 958 573 963 585C968 597 975 615 975 617C975 617 975 618 975 619C977 622 985 656 986 665C988 677 989 703 987 706C986 708 981 714 977 717C975 719 971 722 968 724C959 732 955 735 953 737C952 738 949 740 947 741C929 754 887 774 866 779C864 780 860 781 856 782C853 783 849 784 848 784C846 784 843 785 841 785C834 787 818 789 806 789C793 789 794 789 788 783L783 778L774 786L766 795L771 800C777 806 777 806 776 817C776 822 776 827 775 828C775 830 774 835 774 841C769 879 753 916 725 957C717 968 706 981 701 984L698 985L691 985C685 985 677 984 671 983C670 983 667 982 665 982C657 981 646 978 638 976C636 975 633 975 631 974C614 969 595 962 580 954C577 953 574 951 572 950C569 948 565 946 562 944C560 943 558 942 557 942C556 942 554 941 553 940C549 936 546 934 540 930C531 924 525 919 513 907L503 897L497 903C494 906 491 910 490 911C487 915 482 921 478 923C476 925 473 927 471 929C468 931 465 934 463 935C462 936 459 938 457 940C454 943 442 951 437 953C435 954 430 957 427 959C416 965 381 979 369 982C368 982 364 983 361 984C357 985 353 986 351 986C349 987 344 987 340 988C336 989 331 990 328 990C326 991 322 991 321 991C317 992 300 992 298 992Z",
      petals =
        "M298 988C293 986 281 972 272 959C270 955 266 950 265 948C259 940 254 932 250 922C233 889 234 892 231 881C226 864 225 861 224 855C223 851 222 848 222 847C222 844 219 830 219 823C218 819 218 815 218 812C217 804 217 791 217 790C219 789 224 788 229 789C234 789 241 788 254 787C268 785 292 780 302 777C324 770 354 756 365 749C367 747 370 746 371 745C375 743 383 737 390 731C394 728 405 721 406 721C407 721 407 724 407 729C407 738 408 744 412 760C413 764 415 769 415 773C416 776 417 780 417 781C418 783 419 786 419 789C421 798 429 818 432 823C433 824 435 829 438 834C445 849 455 865 465 878C467 881 471 885 472 887C475 891 482 899 486 904C489 907 489 908 486 912C483 915 480 918 474 923C471 925 468 928 467 929C466 930 464 931 463 932C461 933 459 935 457 936C454 939 442 947 437 950C435 951 430 953 427 955C416 961 381 975 369 978C368 979 364 980 361 981C357 981 353 982 351 983C349 983 344 984 340 985C336 986 331 986 328 987C326 987 322 988 321 988C317 989 300 989 298 988ZM689 982C685 981 677 980 673 980C670 979 667 979 665 978C657 977 646 975 638 973C636 972 633 971 631 971C614 966 595 959 580 951C577 949 574 947 572 947C569 945 565 943 562 941C560 940 558 939 557 938C556 938 554 937 553 937C549 933 546 931 540 927C529 920 518 910 518 908C518 906 521 902 524 898C525 896 530 890 534 884C538 879 542 873 543 872C548 866 551 861 554 855C556 851 559 846 560 844C563 839 568 829 570 824C571 822 571 820 572 820C572 820 574 815 576 809C582 794 588 767 590 751C590 748 590 744 591 742C591 741 591 738 591 737C592 736 592 735 592 734C593 734 597 737 603 741C611 748 613 750 616 751C617 752 622 755 625 758C637 765 640 768 643 769C644 769 650 772 656 775C662 778 668 781 671 782C681 786 684 787 690 789C704 794 711 796 714 796C716 797 720 798 723 798C735 801 750 803 761 804C771 804 772 804 773 807C773 809 773 823 772 828C772 830 771 835 770 841C765 879 750 916 721 957C721 959 717 963 714 967C702 982 701 982 689 982ZM501 893C500 893 498 890 496 888C494 885 491 881 490 879C489 878 486 874 484 871C482 869 479 865 478 864C477 862 475 859 473 856C472 854 470 851 469 849C466 843 462 837 461 833C460 831 457 824 454 819C448 806 445 798 442 785C440 779 438 773 437 770C434 760 431 745 428 727C428 721 428 704 428 701C429 698 433 693 446 678C454 668 459 661 462 655C464 653 467 647 469 644C474 636 477 630 481 620C488 604 489 601 494 587L498 577L499 580C499 583 502 593 503 597C504 598 505 602 506 606C508 609 509 615 510 618C513 626 526 652 532 663C534 665 536 668 537 670C538 673 541 677 546 683C547 685 550 688 551 689C555 696 558 699 562 703C567 709 571 714 572 717C573 723 567 763 564 774C563 776 562 781 560 786C556 802 555 807 548 821C547 824 545 829 543 831C538 844 524 867 518 876C516 879 513 882 512 883C507 890 503 894 501 893ZM796 785C793 785 793 785 793 778C793 774 792 768 792 765C791 761 791 755 791 752C790 742 786 725 782 709C776 692 775 686 772 679C766 663 764 660 758 648C756 645 753 641 751 637C749 632 746 629 737 616C729 605 728 604 730 604C731 604 734 604 737 603C739 603 744 602 746 601C756 600 765 598 778 594C780 594 784 593 785 593C787 592 790 592 792 591C794 591 797 590 800 589C804 588 815 584 826 579C829 577 835 574 839 572C842 571 847 568 849 567C851 566 854 564 855 563C859 561 867 555 871 552C873 550 876 548 878 547C879 546 882 545 883 543C885 542 889 539 892 537C895 534 900 530 903 527C912 520 912 520 914 520C916 520 918 522 923 528C934 539 952 569 959 585C964 597 971 615 971 617C971 617 972 618 972 619C973 622 981 656 982 665C984 676 985 703 984 706C983 708 980 711 977 714C975 715 971 718 968 721C959 729 955 732 953 734C952 734 949 736 947 738C929 751 887 771 866 776C864 776 860 777 856 778C853 779 849 780 848 780C846 781 843 781 841 782C831 785 807 786 796 785ZM756 784C736 782 722 779 704 772C699 771 694 769 691 768C685 766 674 762 671 760C670 759 667 758 663 756C660 754 656 752 655 751C654 751 652 749 650 749C648 748 646 746 644 745C643 744 639 743 637 741C623 733 613 726 600 713C593 706 593 706 592 699C592 696 591 690 591 687C591 684 590 679 590 675C590 671 589 666 589 664C587 651 585 641 584 638C584 637 583 634 582 632C578 615 569 594 556 569C552 562 552 562 556 564C561 566 570 570 576 574C587 580 607 588 614 589C618 590 631 594 634 595C635 595 638 596 641 597C645 598 648 599 658 600C660 601 664 601 666 602C670 603 671 603 681 603C699 603 702 604 712 617C717 625 719 626 722 631C728 639 730 643 733 648C736 653 737 656 744 669C746 671 748 676 750 680C751 683 753 687 753 688C757 696 761 709 765 725C767 729 768 738 768 740C768 740 769 742 769 744C771 753 772 761 772 764C772 766 773 769 773 771C774 777 774 783 773 784C771 785 764 785 756 784ZM173 769C153 766 145 764 133 760C130 760 126 758 125 758C104 752 75 738 61 728C58 726 54 723 51 721C33 709 19 697 16 690C15 689 15 688 16 684C16 682 17 677 17 674C18 665 21 651 24 640C30 617 31 615 37 599C46 579 60 555 71 541C73 538 76 535 78 533C80 531 85 525 90 519C91 518 94 515 97 512C103 507 103 507 110 513C113 516 118 520 121 523C124 525 129 528 132 531C135 533 140 537 143 538C145 540 150 543 152 544C155 546 160 549 165 552C169 554 174 557 175 558C178 560 184 562 194 566C205 571 207 572 215 574C220 576 226 578 230 579C239 581 243 582 252 584C266 586 275 588 275 590C275 590 274 592 273 593C271 595 270 597 269 598C268 599 266 602 263 605C258 610 245 629 240 639C233 650 218 682 214 692C209 707 207 715 205 731C204 735 203 740 203 742C202 745 201 747 200 760C199 768 199 769 196 769C192 770 184 770 173 769ZM219 767C219 762 221 751 221 749C222 748 222 746 222 745C222 740 230 710 234 701C234 700 235 697 236 694C237 691 240 685 241 682C248 668 249 665 252 661C253 659 256 653 258 649C260 645 264 639 266 635C269 632 272 627 273 625C278 618 281 615 288 608C292 604 297 598 299 596C303 593 304 591 307 590L310 588L325 588C338 588 340 588 345 587C347 586 353 586 357 585C371 583 378 581 398 575C403 573 409 571 411 571C413 570 417 568 420 567C424 565 427 564 428 563C429 563 431 562 433 561C434 561 437 560 439 558C442 557 443 557 444 557C444 557 441 564 438 570C436 574 434 578 431 587C429 590 427 595 426 597C424 601 419 618 418 624C417 627 416 631 416 633C415 636 414 641 413 645C410 659 408 669 408 678C407 688 407 689 402 695C399 697 396 701 394 702C393 703 390 705 389 706C382 712 372 720 366 724C362 727 350 734 349 734C349 734 344 737 337 740C331 743 324 746 322 747C321 748 318 749 316 750C314 750 311 752 309 753C307 753 304 755 302 756C295 759 290 761 273 764C269 765 265 766 263 766C262 766 259 767 257 767C246 769 234 770 224 770L219 770L219 767ZM567 677C560 671 538 632 528 610C526 604 519 583 516 571C514 561 510 539 511 537C511 536 518 543 522 549C527 556 538 577 542 584C551 603 552 606 554 614C555 617 557 622 559 626C561 633 566 650 566 654C566 656 567 659 568 662C569 667 569 678 569 678C568 678 567 678 567 677ZM431 661C432 656 433 651 433 647C434 641 436 634 437 630C438 629 439 625 440 621C443 610 444 606 449 595C451 592 453 587 454 584C461 567 470 550 482 535C485 532 486 530 487 530C488 530 489 531 487 538C485 547 483 556 482 560C481 565 479 573 477 578C475 584 469 597 468 599C468 601 466 604 465 607C463 612 459 620 456 627C453 633 443 649 438 656C432 663 430 665 431 661ZM711 584C709 584 708 583 705 580C703 578 699 575 697 573C690 567 687 565 683 561C677 555 675 554 666 548C650 537 648 536 641 533C638 531 633 528 630 526C625 523 620 520 611 517C607 516 599 514 593 512C588 510 581 508 579 507C575 506 575 506 578 505C580 504 585 502 590 501C594 499 600 497 603 497C605 496 608 495 609 494C610 494 614 492 618 491C631 485 635 484 644 479C660 470 674 461 693 447C694 445 699 442 702 439C705 436 709 432 710 432C711 431 713 430 713 429C719 424 726 423 739 426C745 427 752 429 755 429C758 429 765 431 769 432C770 432 774 433 778 434C786 436 804 442 809 445C810 445 812 446 814 447C818 448 838 458 842 460C843 461 846 463 848 464C851 465 855 468 857 469C860 470 863 472 864 473C866 474 870 478 875 482C881 488 884 490 887 492C895 497 900 501 900 504C900 508 891 516 871 531C863 536 846 546 833 552C830 553 825 556 822 558C807 566 790 572 781 574C778 574 775 575 773 576C766 577 753 579 744 581C742 581 738 582 735 582C723 585 715 586 711 584ZM675 582C674 582 671 582 668 582C665 581 661 581 660 580C658 580 656 579 654 579C649 578 635 576 633 575C632 574 631 574 630 574C629 574 605 566 600 564C597 563 593 561 591 560C583 557 577 554 571 550C568 548 563 545 560 544C551 540 548 538 545 536C544 534 541 532 538 530C532 526 527 521 525 518L524 516L528 516C530 516 533 516 535 516C537 516 540 517 541 517C543 517 558 520 562 521C563 521 566 522 568 522C574 524 587 528 593 531C594 531 596 532 598 533C610 537 618 541 625 545C628 547 632 549 634 550C637 552 642 555 646 559C647 560 650 562 653 564C658 566 667 572 670 575C671 575 673 577 675 579C680 583 680 584 675 582ZM289 569C286 569 283 568 275 567C273 567 269 566 266 566C259 565 253 564 236 559C230 558 218 553 214 551C211 550 204 547 195 543C173 534 167 531 162 528C152 521 146 517 140 513C134 510 122 499 120 496C118 493 124 488 151 471C161 465 170 461 189 453C211 444 238 437 263 434C277 432 279 432 287 432C297 432 297 432 305 440C309 444 313 447 316 449C318 451 321 453 322 454C326 456 334 462 337 463C338 464 340 466 342 467C347 470 357 477 360 478C362 478 366 481 370 483C378 486 385 489 393 493C395 493 402 496 409 498C416 501 422 503 422 503C422 503 415 506 404 510C400 511 394 513 392 514C389 515 385 517 382 518C373 521 346 534 343 536C343 537 340 538 337 540C330 544 322 549 321 551C320 551 317 553 315 555C313 557 309 560 306 562C297 570 296 570 289 569ZM332 568C332 567 337 563 352 554C359 549 373 542 379 539C400 529 409 526 426 522C432 521 439 519 441 519C443 518 445 518 445 518C446 518 448 517 451 516C457 515 472 514 472 514C472 517 462 525 444 535C437 540 435 541 432 542C431 542 427 544 423 546C415 549 410 551 402 553C399 553 395 555 393 556C383 559 368 563 356 564C354 565 351 565 349 565C348 566 345 566 342 566C340 567 337 567 336 568C333 568 332 568 332 568ZM527 493C527 492 527 490 535 483C546 472 556 465 572 457C574 456 580 454 584 451C588 449 592 447 592 447C593 447 596 446 600 444C611 439 631 433 641 432C643 431 646 431 649 430C651 430 654 429 656 429C659 428 667 427 676 425C680 425 685 425 685 426C685 427 675 436 671 439C662 446 654 451 644 456C640 458 634 461 631 463C626 467 612 474 607 475C605 476 603 477 601 477C594 481 582 485 575 486C574 486 569 487 564 489C555 491 546 492 538 493C535 493 532 494 530 494C528 494 527 494 527 493ZM463 492C461 492 458 491 455 491C449 490 442 488 437 487C434 486 431 485 429 485C427 484 425 484 424 484C422 483 420 482 417 482C415 481 411 480 407 478C396 473 388 469 382 466C376 464 369 461 362 457C354 454 344 447 337 441C331 434 331 434 333 434C338 435 344 436 348 437C351 438 356 439 360 440C368 442 373 444 379 446C394 450 398 452 403 454C405 455 408 456 408 457C415 459 442 473 449 479C451 480 454 482 455 482C456 483 458 484 460 485C461 487 464 488 465 489C466 490 467 491 467 492C467 493 467 493 463 492ZM906 485C904 482 899 478 897 476C894 474 891 471 890 470C885 466 875 458 875 458C874 456 866 451 861 449C859 448 854 445 852 444C835 433 816 425 803 421C796 419 788 416 777 413C769 410 764 409 753 408C744 406 738 405 737 404C737 403 739 400 749 386C758 375 763 365 775 340C785 318 792 296 796 276C796 271 797 266 798 264C799 258 800 245 800 241C800 229 800 229 822 231C837 233 847 235 859 238C863 239 866 240 867 240C868 240 877 243 881 245C883 245 887 247 890 249C894 250 898 252 899 252C901 253 907 256 912 258C916 259 929 267 931 269C932 270 935 271 937 273C943 276 953 283 954 284C955 285 958 288 963 291C980 302 986 310 985 319C984 321 984 325 984 329C984 333 983 338 983 341C982 344 982 348 982 350C981 353 981 356 981 357C980 358 980 361 979 364C974 388 962 419 948 445C942 456 924 480 918 486C913 491 913 491 906 485ZM488 481C481 475 459 437 451 418C440 393 436 382 434 367C433 364 432 359 432 356C429 345 427 321 429 321C429 321 431 324 434 327C445 340 457 361 467 386C468 388 470 392 471 395C476 405 481 420 482 429C483 431 484 435 484 437C485 439 485 442 485 443C485 445 486 448 487 451C489 461 490 467 490 475C490 483 490 483 488 481ZM103 479C101 478 96 472 87 460C84 455 80 450 78 448C69 436 59 419 53 402C51 398 50 394 49 392C47 388 42 372 40 364C39 361 37 356 36 353C35 349 34 346 34 346C34 345 34 343 33 341C33 339 32 335 32 333C32 330 31 326 31 325C29 315 28 286 29 283C32 276 48 264 79 247C94 239 106 233 116 230C118 230 123 228 127 227C130 226 137 224 142 223C147 222 153 220 156 220C173 215 203 214 205 217C205 218 206 220 206 223C206 246 209 274 214 292C215 295 216 299 217 301C218 307 225 326 229 335C231 340 233 344 233 344C233 345 244 366 245 368C247 371 252 379 257 385C259 388 261 392 263 394C265 397 268 401 271 404C277 412 277 412 271 412C270 412 266 413 263 413C260 414 256 414 255 414C251 414 244 415 238 417C235 418 231 419 229 419C227 419 224 420 222 420C220 421 216 422 213 423C210 423 206 424 204 425C202 426 199 427 198 427C195 428 183 433 181 434C180 435 179 436 178 436C167 439 134 459 117 471C112 475 105 480 105 480C104 480 104 480 103 479ZM511 475C511 473 513 457 514 452C515 450 516 445 517 440C522 424 524 416 527 408C530 400 542 377 544 374C544 373 545 371 546 370C547 367 551 360 553 358C554 357 556 354 559 350C561 347 564 343 565 342C566 340 569 337 570 335C576 327 583 320 584 320C586 320 584 336 582 344C581 347 580 353 579 358C577 367 573 381 568 391C567 393 566 397 565 399C560 411 557 419 552 426C550 430 547 435 546 437C541 448 527 466 517 473C513 476 512 477 511 475ZM443 454C422 441 395 429 377 424C373 423 368 422 366 421C360 419 355 418 341 416C336 416 330 414 326 414C316 411 314 411 311 411C306 411 301 408 293 398C291 394 287 389 284 387C279 381 278 379 276 375C275 374 272 369 269 365C261 353 260 351 257 345C256 342 255 339 255 339C250 334 236 293 232 277C230 268 229 264 229 261C228 260 228 257 228 256C225 245 224 225 225 221C227 216 227 216 232 215C237 215 255 217 264 220C266 220 270 222 274 222C291 226 295 227 312 234C315 235 321 238 325 240C330 242 334 244 336 245C338 246 341 248 345 250C353 253 359 257 366 262C369 264 374 268 377 270C381 272 384 275 386 276C391 280 403 292 405 293L407 295L407 302C407 305 408 314 408 321C409 345 410 352 413 368C419 394 420 395 422 401C426 414 435 433 441 442C445 450 448 455 447 455C446 455 445 454 443 454ZM570 437C570 436 570 435 571 433C574 429 579 417 583 407C585 403 587 398 588 396C591 388 598 367 600 359C600 357 601 353 602 351C603 347 604 338 605 330C605 329 606 322 606 315L606 302L608 299C612 290 627 279 653 265C670 256 679 252 686 250C689 248 694 247 696 246C702 244 710 241 721 238C741 233 741 233 769 231C776 230 780 231 781 232C782 233 782 241 780 247C779 252 778 260 777 269C775 279 771 295 767 305C762 318 756 330 753 337C752 339 750 344 748 348C743 358 735 371 727 380C725 383 723 386 722 387C715 398 712 401 709 402L707 404L696 404C688 404 684 404 681 405C670 407 667 407 657 408C652 409 640 411 633 414C630 415 625 416 622 417C615 419 599 424 596 426C594 427 590 428 587 430C575 435 570 437 570 438C570 438 570 437 570 437ZM500 418C500 416 498 410 497 406C494 399 493 397 488 383C483 369 476 354 472 347C470 344 467 340 467 339C466 337 463 334 461 331C459 328 456 324 455 322C449 313 444 307 440 303C436 298 431 292 430 290C429 287 429 283 431 269C431 266 432 263 432 261C433 245 439 223 445 211C447 208 449 203 450 200C452 193 456 185 457 182C458 181 460 178 461 175C464 168 466 164 471 157C473 154 476 149 478 147C479 144 482 141 484 139C489 132 494 126 496 123C499 119 510 107 512 106C513 106 516 105 517 106C521 109 537 131 544 144C546 147 548 150 549 152C551 155 552 158 556 166C558 169 559 173 560 175C561 177 563 181 564 185C565 188 566 192 567 192C567 193 568 196 569 198C570 201 571 204 572 204C574 208 577 219 578 225C581 243 583 254 584 258C584 260 584 264 585 266C586 279 586 286 584 291C583 292 577 299 567 308C563 312 560 315 557 319C555 322 551 327 549 330C547 332 545 335 544 337C543 338 541 341 540 342C534 349 527 360 522 372C512 393 509 401 505 415C504 419 502 422 502 423C502 423 501 421 500 418ZM607 269C606 269 606 266 606 263C606 261 606 255 605 252C604 248 604 242 603 239C601 227 596 208 592 197C580 165 576 156 568 144C562 135 561 133 559 130C556 124 550 117 546 112C539 106 530 93 530 91C530 90 536 84 540 81C555 70 553 71 567 63C589 52 614 41 627 38C628 38 632 37 636 36C640 35 644 34 645 33C654 32 659 31 666 30C670 29 675 29 677 28C683 27 694 26 702 27L709 27L710 29C711 30 714 33 716 35C722 43 728 50 732 57C733 58 736 62 737 64C739 66 741 70 741 71C742 73 745 77 747 81C752 88 759 102 761 108C761 110 763 114 764 117C765 120 766 125 767 128C773 143 775 149 779 174C781 186 782 206 781 209C781 211 780 211 769 211C764 212 759 212 757 212C756 212 752 213 750 213C732 215 724 216 717 218C714 219 711 220 709 221C695 225 665 236 662 238C662 238 658 240 654 243C635 252 628 257 618 263C607 270 607 270 607 269ZM405 266C404 265 400 262 396 260C392 257 387 253 385 252C383 250 378 247 375 245C370 241 361 235 360 235C360 235 358 235 357 234C356 233 352 231 348 229C345 227 340 225 338 223C329 218 320 214 309 211C306 210 302 209 299 208C293 207 284 204 281 204C275 203 268 202 261 200C257 200 252 199 249 199C247 199 244 198 242 198C241 198 236 197 233 197C229 196 226 196 226 195C225 195 227 179 231 161C231 158 232 154 232 151C234 144 235 138 238 129C247 104 250 98 256 87C258 83 260 80 260 80C260 79 261 77 263 74C264 72 266 68 267 67C276 51 293 30 307 19C315 11 317 11 330 13C335 14 340 14 341 14C342 14 345 15 347 15C349 15 353 16 357 17C364 18 373 19 376 20C377 20 379 21 382 22C385 23 388 24 389 24C390 25 395 27 404 29C412 32 415 33 424 37C430 40 435 42 435 42C435 42 438 44 441 46C444 47 448 50 451 52C453 53 457 55 459 57C461 58 463 59 464 60C473 64 499 87 499 90C499 92 494 99 484 109C479 115 474 120 473 121C473 122 470 126 467 129C460 137 459 139 455 145C453 148 450 152 449 153C447 157 432 185 428 195C424 206 420 217 417 229C417 232 416 236 415 238C413 244 412 249 411 256C411 259 411 261 410 262C410 263 410 264 409 266C409 268 409 268 405 266Z";
    return function (type, id = "") {
      const key = "ncPrizeV" + ++n + "_";
      const iri = (x) => "url(#" + key + x + ")",
        painted = (c) => (c[0] === "@" ? iri(c.slice(1)) : c);
      let defs = "",
        logo = false;
      const grad = (label, stops, xy = "1 0", rad = false) => {
        const vs = stops.split(" "),
          coords = xy.split(" "),
          tag = rad ? "radialGradient" : "linearGradient";
        defs +=
          "<" +
          tag +
          ' id="' +
          key +
          label +
          '" ' +
          (rad
            ? 'cx="' + coords[0] + '" cy="' + coords[1] + '" r="' + coords[2] + '"'
            : 'x2="' + coords[0] + '" y2="' + coords[1] + '"') +
          ">" +
          vs
            .map((v, i) => {
              const a = v.split("/");
              return (
                '<stop offset="' +
                (i / (vs.length - 1)).toFixed(4) +
                '" stop-color="#' +
                a[0] +
                '" stop-opacity="' +
                (a[1] || 1) +
                '"/>'
              );
            })
            .join("") +
          "</" +
          tag +
          ">";
      };
      grad("brass", "8b4d13 f5bd5a fff9d9 ffe19c e9ac45 93510a fec460 ffffce b36e30", ".92 .72");
      grad("gold", "fff6ac ffe6a1 fff9df ecbc63 d4892e f4bd57 fff4ad", "1 .83");
      grad("bevel", "6f380c ffc459 fff7ce f4ad3a 9f5312 733d11 f4be54 fff8b6 b16d21");
      grad("edge", "ffe9a8 fff7d4 df963e 9d5916 653700 db9a3f", "0 1");
      grad("deep", "042619 0d4c32 1b6848 10442d 052617 0e5032 08351e");
      grad("jade", "29694a 4f9869 1a734b 105636 083a23 062e1f 0a4829", ".86 1");
      grad("emerald", "0a382c 19895a 4fb879 198457 0b5937 05361e 074a2c 1a7449 073727");
      grad("black", "241e18 837459 e0cdae 675f50 2e271e 100e09 4a4435 8f8067 1c1711");
      grad("cream", "d3bf8e f5e6bf fffff7 fffdf3 f8eed1 f9edc9 cdb27a b89659 e5d4b8");
      grad("gilt", "ffffd8 fff2ae fce18b e7ad4c b16c1b", ".3 .2 .9", true);
      grad("aura", "fff8b6/.88 fbd66e/.45 ffc045/.13 ffc045/0", ".5 .5 .5", true);
      grad("shadow", "00190e/.49 00170e/.35 00170e/.18 00170e/0", ".5 .5 .5", true);
      grad("glint", "ffffff/0 ffffff/.65 ffffff/0");
      const attr = (f, s = "none", w = 1, o = 1) =>
        ' fill="' + painted(f) + '" stroke="' + painted(s) + '" stroke-width="' + w + '" opacity="' + o + '"';
      const path = (d, ...a) => '<path d="' + d + '"' + attr(...a) + "/>";
      const rect = (x, y, w, h, r, ...a) =>
        '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '"' + attr(...a) + "/>";
      const oval = (x, y, a, b, ...colors) =>
        '<ellipse cx="' + x + '" cy="' + y + '" rx="' + a + '" ry="' + b + '"' + attr(...colors) + "/>";
      const cir = (x, y, r, ...a) => oval(x, y, r, r, ...a);
      const group = (t, body, o = 1) => '<g transform="' + t + '" opacity="' + o + '">' + body + "</g>";
      const at = (x, y, scale, body, rot = 0) =>
        group("translate(" + x + " " + y + ") rotate(" + rot + ") scale(" + scale + ")", body);
      const star = (x, y, k = 1) =>
        at(
          x,
          y,
          k,
          cir(0, 0, 17, "@aura") +
            path("M0 -13Q1 -1 9 0Q1 1 0 13Q-1 1 -9 0Q-1 -1 0 -13Z", "#fffcd7", "#ffe99d", 0.5),
        );
      const flower = (x, y, d) => {
        if (!logo) {
          grad("petals", "c4e78a 8cca55 63aa40 2c8742 075632", ".32 .14 .93", true);
          defs +=
            '<g id="' +
            key +
            'blossom">' +
            path(backing, "#ffffe8") +
            '<path d="' +
            petals +
            '" fill="' +
            iri("petals") +
            '" fill-rule="evenodd"/></g>';
          logo = true;
        }
        return at(x - d / 2, y - d / 2, d / 1000, '<use href="#' + key + 'blossom"/>');
      };
      function bow(x, y, k, rotate = 0) {
        const half =
          path("M-3 -1Q-41 -53 -52 -20Q-63 7 -3 3Z", "@brass", "#82491a", 1) +
          path("M-7 1Q-38 -19 -48 -10Q-53 1 -7 1Z", "@edge", "#97571c", 1) +
          path("M-6 2C-29 -14 -49 -25 -51 -11Q-51 -32 -37 -30Q-20 -26 -6 2Z", "@gold") +
          path("M-8 -3Q-31 -32 -46 -24", "none", "#ffffd7", 1.8, 0.85) +
          path("M-8 1Q-21 -10 -32 -12", "none", "#fff7ad", 1.3);
        return at(
          x,
          y,
          k,
          path("M-4 -1Q-15 17 -49 22L-39 27L-42 38Q-17 32 1 4Z", "@gold", "#a46523", 1) +
            path("M0 3Q6 26 33 46L32 32L49 31Q20 19 8 -2Z", "@brass", "#ac7921", 1) +
            half +
            group("scale(-1 1) rotate(6)", half) +
            rect(-10, -10, 20, 20, 6, "@bevel", "#b57527", 1) +
            rect(-7, -8, 14, 16, 5, "@gold") +
            star(-5, -6, 0.62),
          rotate,
        );
      }
      function coin(x, y, k, angle = 0, stamp = true) {
        let glint = "";
        for (let i = 0; i < 36; i++)
          glint += group(
            "rotate(" + i * 10 + ")",
            rect(-0.8, -33.5, 1.5, 3.8, 0.75, i % 3 ? "#ae641c" : "#fff4bf", "none", 1, 0.67),
          );
        return at(
          x,
          y,
          k,
          group("translate(3 5)", cir(0, 0, 36, "@bevel", "#8e4a0f", 1.4)) +
            cir(0, 0, 36, "@brass", "#a06925", 1.2) +
            cir(0, 0, 34, "@gold", "#fff3b7", 1.3) +
            glint +
            cir(0, 0, 28.5, "@gilt", "#985118", 1.4) +
            cir(0, 0, 26.8, "none", "#fff0a5", 1.1) +
            (stamp
              ? flower(0, 0, 45)
              : path("M0 -19L5 -6 19 -6 8 3 12 17 0 9 -12 17 -8 3 -19 -6 -5 -6Z", "@brass", "#a0681b", 1.8)) +
            star(-24, -24, 0.66),
          angle,
        );
      }
      function voucher() {
        const bag =
          path("M46 63Q41 13 74 13Q107 10 104 59", "none", "#814816", 9) +
          path("M46 63Q41 13 74 13Q107 10 104 59", "none", "@brass", 7) +
          path("M19 54L41 40L150 40L129 55Z", "#042a1a", "#e8bf6c", 2) +
          path("M129 55L150 40L162 133L140 158Z", "@deep", "#b89043", 1.5) +
          path("M139 146L147 101L152 136Z", "#042a1a", "none", 1, 0.6) +
          path("M19 54H129L140 158H8Z", "@jade", "#f1cd74", 2) +
          path("M24 59L124 59L134 152H14Z", "none", "#95c690", 1.2, 0.72) +
          path("M28 61L49 61L32 149H17Z", "#ffffe6", "none", 1, 0.1) +
          [47, 101].map((x) => cir(x, 66, 5.4, "@gold") + cir(x, 66, 2.7, "#10241c")).join("") +
          path("M47 66Q45 21 73 21Q101 20 101 66", "none", "#773f0f", 9) +
          path("M47 66Q45 21 73 21Q101 20 101 66", "none", "@bevel", 6.8) +
          flower(73, 107, 58);
        const t =
          "M-53 -33H53Q60 -33 60 -26V-8A8 8 0 0 0 60 8V26Q60 33 53 33H-53Q-60 33 -60 26V8A8 8 0 0 0 -60 -8V-26Q-60 -33 -53 -33Z";
        return (
          oval(93, 169, 94, 15, "@shadow") +
          group("rotate(-8 80 90)", bag) +
          at(
            125,
            141,
            1,
            group("translate(1 5)", path(t, "#85521c")) +
              path(t, "@gold", "#ac6a21", 1.3) +
              rect(-53, -26, 106, 52, 5, "none", "#b67d2b", 1.3) +
              '<path d="M22 -31V31" fill="none" stroke="#985518" stroke-width="2" stroke-dasharray="4 4"/>' +
              [29, 32, 36, 39, 44, 47].map((x, i) => rect(x, -18, i % 2 ? 1.5 : 2, 36, 0.5, "#604516")).join("") +
              path("M-30 14L-5 -14", "none", "#235d32", 5.9) +
              cir(-29, -11, 6.6, "none", "#215934", 5.2) +
              cir(-6, 11, 6.6, "none", "#215934", 5.2),
            12,
          ) +
          star(23, 54, 0.89) +
          star(163, 108, 1)
        );
      }
      function cash() {
        const block =
          path("M9 90L72 124L177 83V113L72 157L9 121Z", "#21613b", "#0c4e2a", 1.2) +
          Array.from({ length: 8 }, (_, i) =>
            path(
              "M10 " + (92 + i * 3.8) + "L72 " + (126 + i * 3.8) + "L176 " + (84 + i * 3.8),
              "none",
              i % 2 ? "#83bb7c" : "#a0cb91",
              1.65,
            ),
          ).join("") +
          path("M72 124L177 83V113L72 157Z", "#10412b", "none", 1, 0.44) +
          path("M9 90L115 50L177 83L72 124Z", "@jade", "#c9e6a3", 2.2) +
          path("M20 90L114 55L165 83L72 119Z", "#91c979", "#d9efaa", 1) +
          path("M27 89L112 58L158 83L72 115Z", "none", "#277641", 1.3) +
          group(
            "translate(90 86) rotate(-19)",
            oval(0, 0, 32, 15, "@jade", "#276940", 1) + oval(0, 0, 27, 12, "none", "#b7da96", 1.1),
          ) +
          oval(43, 91, 9, 5, "#0e633e") +
          oval(140, 83, 9, 5, "#217546") +
          path("M49 75L79 63L141 97L111 109Z", "@gold", "#a16e24", 0.9) +
          path("M111 109L141 97V129L111 141Z", "@bevel", "#925016", 1.2) +
          path("M115 110L137 101V127L115 136Z", "none", "#fce39c", 1.2) +
          path("M54 74L115 107M76 66L136 99", "none", "#9c732b", 0.9);
        return (
          oval(100, 166, 96, 19, "@shadow") +
          group("translate(0 11)", block) +
          group("translate(-3 -20)", block) +
          coin(151, 139, 0.95, 13, false) +
          coin(105, 155, 0.74, -16, true) +
          star(54, 58, 0.93) +
          star(170, 94, 0.7)
        );
      }
      function points() {
        const crown =
          path("M-47 -13L-23 4L0 -23L23 4L47 -13L36 20H-36Z", "@brass", "#b27324", 1.7) +
          path("M-34 11L-42 -6L-22 8L0 -17L22 8L42 -6L34 11Z", "@gold") +
          rect(-39, 12, 78, 11, 4, "@edge", "#b27420", 0.9) +
          path("M0 -6L6 2L0 10L-6 2Z", "@emerald", "#ffea90", 1.1) +
          [-45, 0, 45].map((x) => cir(x, x === 0 ? -23 : -13, 5, "@gilt", "#bd8329", 1)).join("");
        return (
          oval(102, 183, 76, 11, "@shadow") +
          coin(97, 116, 1.77, -11, true) +
          at(92, 36, 1, crown, -7) +
          star(149, 79, 1.05) +
          star(35, 137, 0.92) +
          star(165, 141, 0.51)
        );
      }
      function phone() {
        grad("shell", "b5caba 526953 274a3c 315b4b 123d27 0e2b1f", "1 1");
        grad("lens", "1e374e 375771 091712 040a11 102a46 091019", ".4 .4 .68", true);
        grad("screen", "21573e 0b2f22 14331d 086843 3a9d77 78b86b", ".15 1");
        const lens = (x, y) =>
          cir(x + 1.5, y + 1.5, 10.6, "#001909") +
          cir(x, y, 10.6, "@black", "#c7b78a", 1) +
          cir(x, y, 9.1, "#111613") +
          cir(x, y, 6.6, "@lens", "#050304", 0.8) +
          cir(x - 2.8, y - 2.7, 1.3, "#b4d7f0", "none", 1, 0.67) +
          cir(x + 0.75, y + 2, 1.4, "#4743c5", "none", 1, 0.6);
        const rear =
          rect(-42, -79, 84, 159, 15, "@black", "#635943", 1.8) +
          rect(-43, -79, 82, 158, 14, "@shell", "#c9d7b8", 1.1) +
          rect(-38, -73, 48, 53, 13, "@shell", "#5d8266", 1.2) +
          lens(-25, -60) +
          lens(-25, -34) +
          lens(-3, -47) +
          cir(-3, -63, 4, "#edebd7", "#9ea58b", 1.5) +
          cir(-3, -31, 4, "#051512") +
          rect(-44, -22, 2.5, 29, 1, "#6a6859");
        const front =
          rect(-41, -80, 85, 162, 15, "@black", "#15241e", 1) +
          rect(-39, -80, 83, 161, 13, "#070d0f", "#eee4c6", 1) +
          rect(-36, -77, 77, 155, 11, "@screen") +
          path("M-36 53V-14Q0 -24 20 -77H33Q13 -16 -18 13Q-34 25 -36 53Z", "#00613a") +
          path("M-36 57Q-35 22 3 -8Q33 -31 36 -75Q48 -36 15 0Q-25 43 -36 57Z", "@jade") +
          path("M-35 64Q-26 39 15 -1Q35 -20 40 -44M-36 12Q-10 -1 8 -24", "none", "#b8e296", 1.2, 0.73) +
          path("M-30 65Q7 17 41 18V58Q-2 36 -30 65Z", "#f4e3b2", "none", 1, 0.43) +
          path("M41 -65Q11 -34 -36 58V-6Q-4 -46 15 -77H29Q40 -77 41 -65Z", "#f8fce4", "none", 1, 0.12) +
          rect(-9, -73, 22, 6, 3, "#080e0a") +
          cir(9, -70, 1.2, "#204352") +
          rect(-9, 71, 22, 2, 1, "#f8f6df", "none", 1, 0.78);
        return (
          oval(101, 179, 87, 16, "@shadow") +
          at(66, 98, 0.97, rear, -11) +
          at(126, 99, 1, front, 10) +
          path("M35 126Q99 159 165 103L162 124Q98 179 40 148Z", "@gold", "#965e24", 1.1) +
          path("M36 129Q100 163 164 106M40 145Q100 174 163 120", "none", "#fff6bd", 1) +
          bow(105, 139, 0.8, -12) +
          star(153, 89, 0.85) +
          star(43, 27, 0.7)
        );
      }
      function parcel() {
        return (
          oval(99, 177, 89, 16, "@shadow") +
          path("M24 80L116 98L176 70V156L116 184L24 163Z", "@jade", "#19694a", 1.4) +
          path("M116 94L176 70V156L116 184Z", "@deep", "#1b5433", 1) +
          path("M57 92L83 97V177L57 171Z", "@bevel", "#e3bc69", 1) +
          path("M139 87L153 81V167L139 174Z", "@gold", "#c69143", 1) +
          path("M24 89L116 112L176 83V93L116 121L24 98Z", "#01190a", "none", 1, 0.38) +
          path("M17 71L116 93L183 60V83L116 114L17 91Z", "@jade", "#fac970", 1.7) +
          path("M116 92L183 60V83L116 114Z", "@deep", "#efd28a", 1.2) +
          path("M17 71L84 41L183 60L116 93Z", "@emerald", "#ffecb3", 1.5) +
          path("M55 79L80 85L145 53L121 48Z", "@gold", "#ae7222", 1) +
          path("M55 79L80 85V105L55 99Z", "@bevel", "#eaad4b", 1) +
          path("M44 59L62 51L160 71L142 80Z", "@gold", "#a27224", 1) +
          path("M142 80L160 71V94L142 102Z", "@brass", "#c78520", 1) +
          bow(99, 56, 1.09, -2) +
          at(
            70,
            128,
            0.71,
            cir(0, 0, 27, "@brass", "#91550c", 1.8) + cir(0, 0, 23, "#fffadc") + flower(0, 0, 40),
            4,
          ) +
          star(22, 70, 1) +
          star(154, 96, 0.86)
        );
      }
      function serum(x, y, k) {
        const bottle =
          rect(-13, -49, 26, 27, 6, "@deep") +
          path("M-11 -64V-77C-11 -94 11 -94 11 -77V-64Z", "@cream", "#c1ab84", 0.75) +
          rect(-25, -63, 50, 31, 5, "@bevel", "#825321", 1) +
          oval(0, -62, 23, 2.4, "@gold") +
          rect(-23, -58, 46, 20, 1, "none", "#ffd68a", 0.6) +
          path("M-25 -37H25M-24 -58H24", "none", "#fff5ba", 1.4, 0.74) +
          path(
            "M-21 -31Q-20 -26 -23 -25C-32 -22 -36 -16 -36 -6V66Q-36 81 -26 83Q0 88 26 83Q36 81 36 66V-6C36 -16 32 -22 23 -25Q20 -26 21 -31Z",
            "@emerald",
            "#1a5d36",
            1.4,
          ) +
          ellipseLabel() +
          path("M-24 -28Q-36 -16 -32 74Q-29 83 -18 83L-17 -24Z", "@glint", "none", 1, 0.58) +
          path("M30 -13V69Q30 76 25 78", "none", "#f8ffcb", 1.6, 0.6) +
          oval(0, 79, 31, 3, "@deep", "none", 1, 0.48);
        return at(x, y, k, bottle + star(-18, -60, 0.77));
      }
      function ellipseLabel() {
        return (
          path("M-36 5Q0 12 36 5V61Q0 68 -36 61Z", "@cream", "#ebc273", 0.9) +
          path("M-36 9Q0 16 36 9M-36 57Q0 64 36 57", "none", "#b5813a", 0.9) +
          flower(0, 32, 31) +
          rect(-12, 51, 24, 1.6, 0.8, "#7c5629")
        );
      }
      function cream(x, y, k) {
        return at(
          x,
          y,
          k,
          path("M-59 -15Q0 -29 59 -15V26Q59 40 48 43Q0 55 -48 43Q-59 40 -59 26Z", "@cream", "#b69762", 1.1) +
            oval(0, -11, 60, 10, "@bevel") +
            path("M-61 -38V-9C-61 7 61 7 61 -9V-38Z", "@bevel", "#995f22", 1.5) +
            path("M-61 -35V-14C-61 1 61 1 61 -14V-35Z", "@emerald") +
            oval(0, -38, 61, 13, "@gold", "#8d5d24", 1.3) +
            oval(0, -38, 57, 10, "@jade", "#fdf7bd", 0.94) +
            oval(0, -38, 48, 7.3, "none", "#c99d54", 0.65) +
            path("M-58 31Q3 49 58 31", "none", "#e3c88a", 1) +
            flower(0, 20, 34) +
            star(-49, -42, 0.86) +
            star(38, -6, 0.62),
        );
      }
      function products() {
        const sprig =
          path("M0 0C-22 -15 -10 -40 -37 -67C-5 -63 15 -33 0 0Z", "@jade", "#50a262", 1.4) +
          path("M2 -17Q-1 -44 -29 -60", "none", "#a0d99c", 1.5) +
          path("M-12 -37C-20 -55 -8 -76 3 -83C1 -64 23 -47 -12 -37Z", "@emerald") +
          path("M-7 -40Q4 -57 1 -73", "none", "#76ca8c", 1.6);
        if (id === "cream")
          return oval(100, 164, 92, 16, "@shadow") + at(66, 109, 0.91, sprig, -12) + cream(100, 100, 1.38);
        if (id === "set")
          return (
            oval(100, 177, 97, 17, "@shadow") +
            at(148, 130, 1.13, sprig, 32) +
            serum(62, 95, 0.95) +
            cream(126, 133, 0.99)
          );
        return (
          oval(100, 182, 65, 13, "@shadow") +
          at(133, 147, 1.11, sprig, 36) +
          at(67, 163, 0.86, sprig, -22) +
          serum(100, 97, 1) +
          star(146, 123, 0.88)
        );
      }
      const body =
        type === "cash"
          ? cash()
          : type === "voucher"
            ? voucher()
            : type === "points"
              ? points()
              : type === "gift"
                ? phone()
                : type === "product"
                  ? products()
                  : parcel();
      return (
        '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" width="100%" height="100%" viewBox="0 0 200 200" stroke-linecap="round" stroke-linejoin="round"><defs>' +
        defs +
        "</defs>" +
        body +
        "</svg>"
      );
    };
  })();

  function drawFullName(r) {
    return r.fullName || "";
  }
  function drawPerson(r) {
    return '<bdi class="draw-name" dir="auto">' + esc(drawFullName(r)) + "</bdi>";
  }
  function winnerRow(r) {
    return (
      '<div class="winner draw-winner reveal' +
      (r.mine ? " mine" : "") +
      '">' +
      asset(cfg.prizes[r.index]) +
      '<span class="draw-who">' +
      drawPerson(r) +
      "<small>" +
      (r.mine ? "ربحتِ · " : "") +
      esc(r.prize) +
      "</small></span>" +
      '<bdi class="draw-code" dir="ltr">' +
      esc(r.code) +
      "</bdi></div>"
    );
  }
  function fillRisingTicket(ticket) {
    ticket.innerHTML =
      '<rect x="-111" y="-29" width="222" height="58" rx="9" fill="url(#am)" stroke="#ffefba"/>' +
      '<rect x="-108" y="-26" width="216" height="52" rx="7" fill="#fff3cd"/>' +
      '<path d="M-65 -24 V24" stroke="#996425" stroke-dasharray="3,3"/>' +
      '<use href="#flower" transform="translate(-103 -17) scale(.034)"/>' +
      '<g text-anchor="middle" font-family="ArabicBold, sans-serif" font-weight="700">' +
      '<text id="chosenName" x="21" y="-5" direction="rtl" font-size="16" fill="#133f2e"></text>' +
      '<text id="chosen" x="21" y="18" direction="ltr" font-size="17" letter-spacing=".8" fill="#7b4c12"></text></g>';
  }
  function setRisingTicket(r) {
    txt("chosen", r.code);
    txt("chosenName", drawFullName(r));
    for (const id of ["chosen", "chosenName"]) {
      const line = $(id);
      line.removeAttribute("textLength");
      line.removeAttribute("lengthAdjust");
      if (line.getComputedTextLength() > 159) {
        line.setAttribute("lengthAdjust", "spacingAndGlyphs");
        line.setAttribute("textLength", 159);
      }
    }
  }

  const dates = Object.keys(names);
  const dataPhases = {
    scheduled: "مجدولة",
    open: "استقبال المبيعات",
    grace: "مهلة الإيداع",
    locked: "الصندوق مغلق",
    held: "بانتظار إعلان النتائج",
    away: "صدرت النتائج",
    paused: "متوقّفة مؤقتاً",
  };
  const ms = (t) => Date.parse(t),
    ts = (t) =>
      new Intl.DateTimeFormat("ar-SY", {
        timeZone: "Asia/Damascus",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(new Date(ms(t)));
  const fmt = (n) => ar(n) + " ل.س",
    money = (n) => (masked ? "•••" : fmt(n));
  const badge = (txt, tone = "") => '<span class="label ' + tone + '">' + txt + "</span>";
  function art(z) {
    if (!z) return "";
    if (/^https:\/\//i.test(z.image || ""))
      return '<img decoding="async" loading="lazy" referrerpolicy="no-referrer" src="' + esc(z.image) + '" alt="">';
    const key =
      z.type === "gift" && !/هاتف|جوال|موبايل|phone|Galaxy|سامسونغ|آيفون|أيفون/i.test(z.name) ? "parcel" : z.type;
    return prizeArt(key, z.productId);
  }
  const shipText = (z) =>
    z.type === "voucher"
      ? "لشراء المنتجات مع توصيل مجاني"
      : z.type === "product"
        ? "المنتج والتوصيل مجاناً"
        : z.type === "gift"
          ? "توصيل أو شحن مجاني"
          : z.type === "cash"
            ? "يُضاف إلى رصيدكِ المالي"
            : "تُضاف إلى رصيد نقاطكِ";
  const asset = (z) => '<div class="asset">' + art(z) + "</div>";
  const prizeName = (z) => esc(z.name);
  let masked = false,
    R,
    cfg,
    phase,
    inside,
    wait,
    result,
    played,
    mode = "",
    busy = false,
    drag = null,
    drawId = 0,
    tipTimer;
  let delta = 0,
    nextCheck = 0,
    tickTimer,
    detached = false,
    active = false,
    revision = 0;
  const now = () => Date.now() + delta;
  const count = () => cfg.prizes.reduce((a, b) => a + Number(b.count), 0);
  const canPut = () => phase === "open" || phase === "grace";
  const ruleText = () =>
    cfg.rule === "order"
      ? "كل طلب مُسلّم بـ " + fmt(cfg.min) + " أو أكثر يمنحكِ كوبوناً"
      : "كوبون عن كل " + fmt(cfg.min) + " من مجموع المبيعات المُسلّمة";
  const hide = () => {
    if ($("sheet").open) $("sheet").close();
  };
  function tip(t) {
    if (detached) return;
    clearTimeout(tipTimer);
    let el = $("toast");
    if ($("sheet").open) $("sheet").appendChild(el);
    else root.appendChild(el);
    el.textContent = t;
    el.hidden = false;
    tipTimer = setTimeout(() => (el.hidden = true), 3200);
  }
  function notifyFailure() {
    tip("تعذّر تأكيد العملية. حدّثي حالة القرعة قبل إعادة المحاولة.");
    fx("error");
  }
  let ticketFocus;
  function hydrate(state) {
    R = { ...state, tickets: state.tickets.map((t, i) => ({ seq: i + 1, ...t })) };
    cfg = R.cfg;
    phase = R.phase;
    played = R.played;
    const serverTime = ms(R.now);
    delta = Number.isFinite(serverTime) ? serverTime - Date.now() : 0;
    result = phase === "away" ? R.result.map((w) => ({ ...w, prize: cfg.prizes[w.index].name })) : [];
    if (phase === "away" && (played || !result.length)) phase = "done";
    inside = R.tickets.filter((t) => t.deposited);
    wait = R.tickets.filter((t) => !t.deposited);
    // Selecting a saved coupon changes only the first card on this visit. Its original
    // sequence number, the order of the rest and the server's counts stay unchanged.
    if (ticketFocus && R.id === ticketFocus.id) {
      const index = wait.findIndex((t) => t.uid === ticketFocus.uid);
      if (index > 0) wait.unshift(...wait.splice(index, 1));
    }
  }
  function render() {
    const blocked = !cfg || phase === "paused";
    $("hold").hidden = blocked;
    $("timeBox").hidden = blocked;
    $("now").hidden = blocked;
    $("foot").hidden = blocked;
    q('.topbar [data-act="info"]').disabled = blocked;
    if (blocked) {
      txt("heading", cfg?.name || "قرعة المبيعات");
      txt("sub", cfg ? "أوقفت الإدارة القرعة مؤقتاً." : "لا توجد قرعة متاحة حالياً.");
      txt("hint", "");
      $("app").dataset.mode = "";
      return;
    }
    renderRound();
  }
  function clock() {
    if (!active || document.hidden || !cfg) return;
    const key = { scheduled: "start", open: "end", grace: "close", locked: "draw", held: "show" }[phase];
    if (!key) return;
    const t = Math.max(0, Math.ceil((ms(cfg[key]) - now()) / 1000));
    [Math.floor(t / 86400), Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60].forEach((v, i) => {
      const el = $("d" + i);
      if (!el) return;
      const val = String(v)
        .padStart(2, "0")
        .replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
      if (el.textContent !== val) {
        el.textContent = val;
        if (!reduced())
          el.animate(
            [
              { opacity: 0.42, transform: "translateY(-2px)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 160 },
          );
      }
    });
    // Only refetch when the scheduled boundary passes. The client never advances a
    // round, draws winners or exposes an unannounced result on its local clock.
    if (t === 0 && Date.now() >= nextCheck && !$("sheet").open && !busy && !drag) reload(R.id, true);
  }
  async function reload(id, live = false) {
    if (busy || drag || phase === "playing" || detached) return;
    busy = true;
    const tag = ++revision;
    try {
      const state = await parent.drawRequest("view", { id });
      if (detached || tag !== revision) return;
      const reveal =
        live &&
        state.id === R.id &&
        state.phase === "away" &&
        phase !== "away" &&
        !document.hidden &&
        !$("sheet").open;
      const gained = state.id === R.id && state.waiting > wait.length;
      hide();
      hydrate(state);
      render();
      if (gained) fx("earn");
      if (reveal) playDraw("live");
    } catch {
      if (detached) return;
      if (!live) notifyFailure();
      else txt("hint", "بانتظار تحديث حالة القرعة من الخادم");
    } finally {
      busy = false;
      nextCheck = Date.now() + 5000;
    }
  }
  function saveProgress(done) {
    if (!R?.id) return;
    const id = R.id,
      watchAt = Math.max(0, Math.round(R.watchAt || 0));
    parent.drawRequest("replay", { id, watchAt, played: done }).catch(() => {
      if (done && !detached && R.id === id) tip("لم يُحفظ موضع العرض بعد. يمكنكِ مراجعة النتيجة من السجل.");
    });
  }
  function noteFor(t) {
    return cfg.rule === "order"
      ? (t.id ? "طلب " + ar(t.id) + " · " : "") + money(t.amount)
      : "الشريحة " + ar(t.seq) + " · " + fmt(cfg.min);
  }
  function coupon(t) {
    return (
      '<button type="button" class="ticket" id="coupon" aria-label="أودعي الكوبون ' +
      esc(t.code) +
      ' في الصندوق"><span class="main"><svg class="sealstamp" aria-hidden="true" viewBox="0 0 1000 1000"><use href="#flower"/></svg><span class="info"><span class="code">' +
      esc(t.code) +
      '</span><span class="note">' +
      noteFor(t) +
      '</span></span></span><span class="stub"><span class="bar"></span>فرصة واحدة</span></button>'
    );
  }

  function header() {
    txt("heading", cfg.name);
    txt(
      "sub",
      phase === "scheduled"
        ? "قريباً · " + ruleText()
        : phase === "open"
          ? ruleText()
          : phase === "grace"
            ? "انتهى احتساب المبيعات، بقي وقت لإيداع كوبوناتكِ"
            : phase === "locked"
              ? "أُقفل الصندوق، بانتظار السحب"
              : phase === "held"
                ? "تم السحب وحُفظت النتيجة بانتظار إعلانها"
                : phase === "away"
                  ? "صدرت النتائج، ادخلي لمشاهدة السحب"
                  : phase === "playing"
                    ? mode === "live"
                      ? "عم نكشف أسماء الرابحات وكوبوناتهن"
                      : "نفس نتيجة السحب المحفوظة"
                    : "نتائج القرعة",
    );
    const timed = ["scheduled", "open", "grace", "locked", "held"].includes(phase);
    $("timeBox").hidden = !timed;
    $("now").hidden = timed;
    if (timed) {
      $("timeBox").innerHTML =
        "<small>" +
        {
          scheduled: "بدء القرعة",
          open: "نهاية البيع",
          grace: "إقفال الصندوق",
          locked: "موعد السحب",
          held: "نشر النتائج",
        }[phase] +
        "<br>بعد</small>" +
        ["يوم", "ساعة", "دقيقة", "ثانية"]
          .map((m, i) => '<span><b id="d' + i + '">٠٠</b>' + m + "</span>")
          .join('<i aria-hidden="true">:</i>');
      queueMicrotask(clock);
    } else {
      $("now").className = phase === "playing" && mode === "live" ? "live" : "";
      txt(
        "now",
        phase === "playing"
          ? mode === "live"
            ? "مباشر"
            : "إعادة العرض · مرة واحدة"
          : phase === "away"
            ? "النتائج متاحة"
            : ar(result.length) + " جوائز · " + ts(cfg.show),
      );
    }
  }
  function renderRound() {
    $("app").dataset.mode = phase;
    header();
    txt("ready", wait.length ? ar(wait.length) : "٠");
    txt("inside", ar(inside.length));
    txt("total", ar(count()));
    $("stats").firstElementChild.querySelector("small").textContent =
      phase === "scheduled" || canPut() ? "جاهزة للإيداع" : "لم تُودَع";
    txt(
      "hint",
      phase === "scheduled"
        ? "بداية القرعة · " + ts(cfg.start)
        : phase === "open"
          ? "آخر موعد للإيداع · " + ts(cfg.close)
          : phase === "grace"
            ? "أودعي كوبوناتكِ قبل الإقفال"
            : phase === "playing"
              ? ""
              : phase === "done"
                ? ""
                : "إعلان النتائج · " + ts(cfg.show),
    );
    let panel = $("panel");
    all(".topbar button").forEach((el) => (el.disabled = phase === "playing"));
    if (phase === "scheduled") {
      panel.innerHTML =
        '<div class="banner reveal"><b>تبدأ القرعة قريباً</b><p>حضّري مبيعاتكِ. نحتسب الطلبات التي يتم تسليمها خلال فترة القرعة.</p>' +
        "</div>";
    } else if (phase === "open" || phase === "grace") {
      if (wait.length) {
        panel.innerHTML =
          '<div id="slot">' +
          coupon(wait[0]) +
          '</div><div class="actions">' +
          button("put", "ضعي الكوبون", "gold", "arrow") +
          (wait.length > 1 ? button("all", "ضعي الكل (" + ar(wait.length) + ")", "outline") : "") +
          '</div><p id="helptext">اسحبي الكوبون نحو الفتحة أو اضغطي عليه</p><p class="footerNote">عند الفوز يظهر اسمكِ الكامل مع رقم الكوبون والجائزة.</p>';
        attach();
      } else if (inside.length) {
        panel.innerHTML =
          '<div class="banner reveal"><b>فرصكِ داخل الصندوق · ' +
          ar(inside.length) +
          "</b><p>كل كوبوناتكِ داخل الصندوق. احتفظنا برقم كل كوبون بسجلّكِ.</p>" +
          button("history", "كوبوناتي", "gold", "ticket") +
          "</div>";
      } else {
        panel.innerHTML =
          '<div class="banner"><b>بانتظار أول كوبون</b><p>' +
          ruleText() +
          "</p>" +
          button("history", "راجعي الطلبات", "gold", "ticket") +
          "</div>";
      }
    } else if (phase === "away") {
      panel.innerHTML =
        '<div class="banner"><b>' +
        (R.watchAt ? "كمّلي المشاهدة" : "فاتكِ السحب؟") +
        "</b><p>" +
        (R.watchAt
          ? "حفظنا آخر موضع وصلتي له. بتقدري تكمّلي من هون."
          : "عند فتح القرعة رح تشوفي السحب المسجّل مرة واحدة، وبعدها بتوصلي لقائمة الفائزات مباشرة.") +
        "</p>" +
        button("enter", "الدخول إلى القرعة", "gold", "play") +
        "</div>";
    } else if (phase === "done") {
      const mine = result.find((t) => t.mine);
      const personal = mine
        ? '<div class="mine-ticket">' +
          drawPerson(mine) +
          esc(mine.prize) +
          ' <bdi dir="ltr" class="draw-code">' +
          esc(mine.code) +
          "</bdi>" +
          button("claim", "استلام جائزتي", "gold", "gift") +
          "</div>"
        : "<p>" +
          (inside.length ? "ما طلع رقمكِ هالمرة. كل كوبوناتكِ المودعة شاركت." : "ما كان عندكِ كوبونات داخل الصندوق.") +
          "</p>";
      panel.innerHTML =
        '<div class="banner reveal"><h2>' +
        (mine ? "مبروك، ربحتِ!" : "اكتمل السحب") +
        "</h2>" +
        personal +
        "<div>" +
        result.slice(0, 3).map(winnerRow).join("") +
        "</div>" +
        button("results", "كل النتائج والتفاصيل", "outline") +
        "</div>" +
        button("rounds", "سجل القرعات", "outline", "time");
    } else if (phase === "playing") {
      panel.innerHTML =
        '<div class="banner"><div id="callout" aria-live="polite">استعدّي للسحب</div><div id="awardlist" aria-live="polite"></div><div class="actions">' +
        button("skip", "تخطّي الحركة", "outline") +
        "</div></div>";
    } else {
      panel.innerHTML =
        '<div class="banner"><b>أُغلق الصندوق</b><p>الكوبونات المودعة فقط تدخل السحب. النتيجة متاحة يوم ' +
        ts(cfg.show) +
        ".</p>" +
        button("reload", "تحديث الحالة", "gold", "time") +
        "</div>";
    }
    promo();
  }
  function show(title, html) {
    $("toast").hidden = true;
    txt("modalHeading", title);
    $("content").innerHTML = html;
    if (!$("sheet").open) $("sheet").showModal();
    $("sheet").scrollTop = 0;
  }
  function schedule() {
    return dates.map((k) => row("time", names[k], ts(cfg[k]))).join("");
  }
  function info() {
    show(
      "كيف بتزيدي فرصكِ؟",
      '<p class="notice">' +
        ruleText() +
        boostText() +
        "، وتدخل القرعة فقط الكوبونات التي تضعينها في الصندوق.</p><ul><li>اسحبي الكوبون إلى الصندوق أو اضغطي عليه. اختاري «ضعي الكل» لإيداع كل الكوبونات الجاهزة معاً.</li><li>نحتسب صافي قيمة منتجات الشركة بعد الحسومات والمرتجعات، من دون التوصيل أو ربح المسوّقة أو الطلبات الشخصية أو الهدايا.</li><li>كل كوبون صالح له فرصة متساوية في السحب الأول. تفوز المشاركة بجائزة واحدة فقط وتخرج بقية كوبوناتها من السحوبات التالية.</li><li>عند الفوز يظهر اسمكِ الكامل مع رقم الكوبون والجائزة أثناء السحب وفي النتائج. يصلكِ إشعار خاص لمراجعة الفوز واستلام الجائزة.</li><li>المشاهدة اختيارية. إذا فاتكِ العرض بتشوفي إعادة واحدة، ثم تبقى النتائج متاحة.</li></ul><h3>مواعيد الدورة بتوقيت دمشق</h3>" +
        schedule(),
    );
  }
  function boostText() {
    if (!cfg.double) return "";
    return (
      " · " +
      esc(cfg.doubleName || "المنتج المحدد") +
      " من " +
      ts(cfg.doubleStart) +
      " حتى " +
      ts(cfg.doubleEnd) +
      "، " +
      (cfg.rule === "order" ? "للطلب المستوفي كوبونان" : "تُحسب قيمة المنتج مرتين")
    );
  }

  const ns = "http://www.w3.org/2000/svg";
  function node(tag, parent, attrs = {}) {
    let n = document.createElementNS(ns, tag);
    for (let k in attrs) n.setAttribute(k, attrs[k]);
    parent.append(n);
    return n;
  }
  let seed = 372074,
    rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  let pieces = [];
  function scatter() {
    $("pile").replaceChildren();
    pieces = [];
    seed = 372074;
    for (let i = 0; i < 46; i++) {
      let row = Math.floor(i / 9),
        x = 87 + (i % 9) * 27 + rand() * 14,
        y = 224 - row * 13 + rand() * 10 - 15 * Math.cos(((i % 9) * Math.PI) / 4);
      if (row === 4) y += 6;
      place(x, y, rand() * 94 - 47, 0.72 + rand() * 0.32, i % 4);
    }
  }
  function place(x, y, a, s, type) {
    let el = node("use", $("pile"), { href: "#t" + type });
    let piece = { el, x, y, a, s, r: rand(), phase: rand() * Math.PI * 2 };
    pieces.push(piece);
    move(el, x, y, a, s);
  }
  function move(el, x, y, rot, s, sy = s) {
    el.setAttribute(
      "transform",
      "translate(" +
        x.toFixed(2) +
        " " +
        y.toFixed(2) +
        ") rotate(" +
        rot.toFixed(1) +
        ") scale(" +
        s.toFixed(3) +
        " " +
        sy.toFixed(3) +
        ")",
    );
  }
  function garnish() {
    for (let side of [0, 1]) {
      let g = node("g", $("flora"), { transform: side ? "translate(400,0) scale(-1,1)" : "" });
      node("path", g, {
        d: "M-16 285C107 190 -32 137 45 34",
        fill: "none",
        stroke: "#c3cf7a",
        "stroke-width": 0.85,
        opacity: 0.5,
      });
      for (let i = 0; i < 9; i++) {
        let y = 53 + i * 21,
          x = 20 + 13 * Math.cos(i * 0.79),
          angle = i % 2 ? -50 : 41;
        node("path", g, {
          d: "M0 0Q-16 -23 2 -44Q13 -21 0 0Z",
          fill: i % 3 === 0 ? "#abcc79" : "#68bd7b",
          opacity: 0.28,
          transform: "translate(" + x + " " + y + ") rotate(" + angle + ") scale(.92)",
        });
      }
      for (let i = 0; i < 19; i++) {
        let x = rand() * 65,
          y = rand() * 258 - 16;
        if (i < 5)
          node("use", g, {
            href: "#spark",
            transform: "translate(" + x + " " + y + ") scale(" + (rand() * 0.48 + 0.18) + ")",
            class: i % 2 ? "glimmer" : "glimmer alt",
          });
        else
          node("circle", g, { cx: x, cy: y, r: rand() * 1.4 + 0.3, fill: "#ffe18d", opacity: rand() * 0.55 + 0.3 });
      }
    }
  }
  function tween(duration, fn) {
    if (detached) return Promise.resolve();
    if (reduced() || duration === 0) {
      fn(1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let start = performance.now();
      function tick(t) {
        if (detached) return resolve();
        let p = Math.max(0, Math.min(1, (t - start) / duration));
        fn(p);
        if (p < 1) requestAnimationFrame(tick);
        else resolve();
      }
      requestAnimationFrame(tick);
    });
  }
  const ease = (t) => 1 - (1 - t) ** 3,
    smooth = (t) => t * t * (3 - 2 * t),
    clamp = (x) => Math.max(0, Math.min(1, x)),
    lerp = (a, b, t) => a + (b - a) * t;
  function burst(x, y, n = 15) {
    if (reduced()) return;
    let sparks = [];
    for (let i = 0; i < n; i++) {
      let a = (i / n) * 6.283 + rand() * 0.38,
        v = 36 + rand() * 89;
      let el =
        i % 3 === 0
          ? node("use", $("sparks"), { href: "#spark" })
          : node("rect", $("sparks"), {
              width: 5,
              height: 10,
              rx: 1,
              fill: ["#ffe6a0", "#fff7cc", "#9be886", "#ffbd47"][i % 4],
            });
      sparks.push({ el, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, s: 0.34 + rand() * 0.61 });
    }
    tween(1000, (t) => {
      for (let v of sparks) {
        move(v.el, x + v.vx * t, y + v.vy * t + 95 * t * t, t * 480, v.s * Math.cos(8 * t), v.s);
        v.el.setAttribute("opacity", 1 - t ** 2);
      }
    }).then(() => sparks.forEach((v) => v.el.remove()));
  }
  function bounce() {
    if (reduced()) return;
    $("body3").animate(
      [
        { transform: "translateY(0)" },
        { transform: "translateY(3px) scale(1.012,.98)", offset: 0.25 },
        { transform: "translateY(-2px)" },
        { transform: "none" },
      ],
      { duration: 420, easing: "ease-out" },
    );
    $("seal").animate([{ transform: "scale(1)" }, { transform: "scale(1.078)" }, { transform: "scale(1)" }], {
      duration: 540,
    });
  }
  function makeFly(el) {
    let r = el.getBoundingClientRect(),
      f = el.cloneNode(true);
    f.removeAttribute("id");
    f.removeAttribute("disabled");
    f.style.opacity = "1";
    f.classList.add("fly");
    f.setAttribute("aria-hidden", "true");
    f.tabIndex = -1;
    Object.assign(f.style, {
      width: r.width + "px",
      height: r.height + "px",
      left: r.left + "px",
      top: r.top + "px",
    });
    root.append(f);
    el.style.opacity = ".13";
    return {
      f,
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      w: r.width,
      h: r.height,
      dx: 0,
      dy: 0,
      scale: 1,
      rot: 0,
    };
  }
  function pose(d, dx, dy, s, a) {
    Object.assign(d, { dx, dy, scale: s, rot: a });
    d.f.style.transform = "translate3d(" + dx + "px," + dy + "px,0) rotate(" + a + "deg) scale(" + s + ")";
  }
  function target() {
    let r = $("vault").getBoundingClientRect(),
      k = r.width / 400;
    return { x: r.x + r.width / 2, y: r.y + 53 * k, k };
  }
  function attach() {
    const el = $("coupon");
    el.onpointerdown = (e) => {
      if (busy || drag || e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      drag = { pid: e.pointerId, x: e.clientX, y: e.clientY, d: null };
    };
    el.onpointermove = (e) => {
      if (!drag || drag.pid !== e.pointerId) return;
      let dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.d && Math.hypot(dx, dy) < 6) return;
      if (!drag.d) fx("paper", 0.62);
      let d = (drag.d ??= makeFly(el)),
        g = target(),
        p = clamp(-dy / (d.y - g.y));
      pose(d, dx, dy, 1 - 0.6 * p, Math.max(-10, Math.min(10, dx * 0.14)));
      $("art").classList.toggle("hot", p > 0.47);
    };
    el.onpointerup = (e) => {
      if (!drag || drag.pid !== e.pointerId) return;
      let d = drag.d;
      drag = null;
      if (!d) {
        deposit(1);
        return;
      }
      let t = target();
      if (d.y + d.dy > t.y - 85 * t.k && d.y + d.dy < t.y + 145 * t.k && Math.abs(d.x + d.dx - t.x) < 155 * t.k)
        deposit(1, d);
      else restore(d, el);
    };
    el.onpointercancel = () => {
      if (drag?.d) restore(drag.d, el);
      drag = null;
    };
    el.onclick = (e) => {
      if (e.detail === 0 && !e.pointerType && !busy) deposit(1);
    };
  }
  async function restore(d, el) {
    busy = true;
    $("art").classList.remove("hot");
    let { dx, dy, scale, rot } = d;
    await tween(230, (t) =>
      pose(d, dx * (1 - ease(t)), dy * (1 - ease(t)), lerp(scale, 1, ease(t)), rot * (1 - t)),
    );
    d.f.remove();
    el.style.opacity = "";
    busy = false;
  }
  async function deposit(n, d) {
    if (busy || !wait.length || !["open", "grace"].includes(phase)) return;
    if (now() >= ms(cfg.close)) {
      d?.f.remove();
      if ($("coupon")) $("coupon").style.opacity = "";
      reload(R.id);
      return;
    }
    busy = true;
    let ticket = $("coupon");
    if (!d && target().y < 74) {
      $("art").scrollIntoView({ block: "start" });
    }

    const g = target(),
      batch = wait.slice(0, n);
    $("art").classList.add("hot");
    all("#panel button").forEach((e) => (e.disabled = true));
    txt("helptext", "جارٍ تأكيد الإيداع…");
    try {
      const state = await parent.drawRequest(
        "deposit",
        n === 1 ? { id: R.id, uid: batch[0].uid } : { id: R.id, all: true, uids: batch.map((t) => t.uid) },
      );
      if (detached) return;
      hydrate(state);
    } catch {
      d?.f.remove();
      busy = false;
      if (!detached) {
        $("art").classList.remove("hot");
        render();
        notifyFailure();
      }
      return;
    }
    const confirmed = new Set(inside.map((t) => t.uid));
    const preview = batch.filter((t) => confirmed.has(t.uid)).slice(0, 4);
    if (!preview.length) {
      d?.f.remove();
      busy = false;
      $("art").classList.remove("hot");
      render();
      tip("تغيّرت أهلية الكوبونات. راجعي السجل.");
      return;
    }
    txt("helptext", "تمّ تثبيت الإيداع");
    let flown = d || makeFly(ticket);
    let job = async (i) => {
      if (i === 0 || !reduced()) fx("paper", i === 0 ? 1 : 0.6);
      let f = i === 0 ? flown : makeFly(ticket);
      if (i > 0) {
        f.f.querySelector(".code").textContent = preview[i].code;
        f.f.querySelector(".note").textContent = noteFor(preview[i]);
      }
      let { dx, dy, scale, rot } = f,
        sw = (g.k * 133) / f.w,
        ty = g.y - f.y - f.h * sw * 0.55,
        tx = g.x - f.x;
      await tween(i === 0 ? 480 : 340, (t) => {
        let a = smooth(t);
        pose(
          f,
          lerp(dx, tx, a) + (d ? 0 : Math.sin(t * Math.PI) * (i % 2 ? -35 : 35)),
          lerp(dy, ty, a),
          lerp(scale, sw, ease(t)),
          rot * (1 - a) + (d ? 0 : Math.sin(Math.PI * t) * 12),
        );
      });
      await tween(210, (t) => {
        pose(f, tx, ty + f.h * sw * t, sw, 0);
        f.f.style.clipPath = "inset(0 0 " + 100 * t + "% 0)";
      });
      f.f.remove();
      if (detached) return;
      burst(200, 53, 9);
      if (i === 0 || !reduced()) fx("slot", i === 0 ? 0.85 : 0.45);
      let el = node("use", $("fall"), { href: "#t1" }),
        x = 104 + rand() * 190,
        y = 151 + rand() * 43,
        a = rand() * 85 - 42;
      await tween(420, (t) => {
        move(
          el,
          200 + (x - 200) * t + 9 * Math.sin(6 * t),
          73 + (y - 73) * t * t,
          a * t + Math.sin(7 * t) * 20,
          1.55 - t * 0.6,
          1.1 - 0.55 * Math.sin(t * 7) ** 2,
        );
      });
      el.remove();
      if (detached) return;
      place(x, y, a, 0.98, 1);
      if (i === 0 || !reduced()) fx("drop", i === 0 ? 0.92 : 0.46);
    };
    await Promise.all(
      preview.map(async (t, i) => {
        if (i > 0 && !reduced()) await new Promise((r) => setTimeout(r, 245 * i));
        if (!detached) await job(i);
      }),
    );
    busy = false;
    if (detached) return;
    $("art").classList.remove("hot");
    bounce();
    fx("confirm", 0.74);
    render();
    tip("تمّ الإيداع · فرصكِ الآن " + ar(inside.length));
  }
  function mix(t, energy) {
    for (let v of pieces) {
      let a = v.phase + t * (3.1 + v.r * 2.7),
        d = Math.cos(a),
        rad = 78 + v.r * 19;
      let x = 200 + Math.sin(a) * rad,
        y = 159 + Math.sin(a * 1.83 + v.r * 5) * 45;
      let z = 0.74 + d * 0.26;
      move(
        v.el,
        lerp(v.x, x, energy),
        lerp(v.y, y, energy),
        v.a + energy * 65 * Math.sin(a) + t * 150 * energy,
        lerp(v.s, z, energy),
        lerp(v.s, z * (0.3 + 0.7 * Math.abs(Math.cos(a * 1.7))), energy),
      );
      v.el.setAttribute("opacity", 1 - energy * (0.26 - 0.26 * d));
    }
  }
  function stopRitual() {
    drawId++;
    $("rising").replaceChildren();
    $("fall").replaceChildren();
    $("sparks").replaceChildren();
    $("art").classList.remove("hot");
    $("seal").style.transform = "";
    mix(0, 0);
  }

  function finish() {
    if (phase !== "playing") return;
    stopRitual();
    played = true;
    saveProgress(true);
    phase = "done";
    render();
    burst(200, 100, 38);
    bounce();
    fx("win", result.some((r) => r.mine) ? 1 : 0.73);
  }
  function playDraw(kind) {
    if (phase === "playing") return;
    if (played) {
      phase = "done";
      render();
      return;
    }
    if (phase !== "away" || !result.length) return;
    mode = kind;
    phase = "playing";
    hide();
    $("toast").hidden = true;
    root.scrollIntoView({ block: "start" });
    render();
    if (reduced()) {
      finish();
      return;
    }
    const id = ++drawId,
      total = result.length,
      step = total <= 7 ? 2140 : total <= 15 ? 1700 : 1360,
      intro = 2700,
      duration = intro + total * step + 580;
    const ticket = node("g", $("rising"), {});
    ticket.setAttribute("visibility", "hidden");
    fillRisingTicket(ticket);
    let last = -1,
      shown = -1,
      tick = -1,
      shuffled = -1,
      saved = -1;
    function animate(t) {
      if (id !== drawId) return;
      let ti = Math.max(0, t - intro),
        index = Math.floor(ti / step),
        u = ti / step - index;
      let power = clamp(t / 680) * clamp((duration - t) / 750);
      mix(t / 1000, power);
      $("seal").style.transform = "scale(" + (1 + 0.055 * Math.sin(t * 0.008) * power) + ")";
      if (shuffled !== Math.floor(t / 2370) && duration - t > 750) {
        shuffled = Math.floor(t / 2370);
        fx("shuffle", shuffled === 0 ? 0.85 : 0.4);
      }
      if (t < intro && tick !== Math.floor(t / 900)) {
        tick = Math.floor(t / 900);
        $("callout").innerHTML =
          '<strong class="count reveal">' + ar(3 - tick) + "</strong> استعدّي لإعلان الرابحات";
        fx("tick");
        bounce();
      }
      if (t >= intro && index < total) {
        if (index !== last) {
          last = index;
          let v = result[index],
            z = cfg.prizes[v.index];
          setRisingTicket(v);
          $("callout").innerHTML =
            '<div class="reveal showcase">' +
            asset(z) +
            "<span><small>" +
            (z.grand ? "الجائزة الكبرى" : "الجائزة " + ar(index + 1) + " من " + ar(total)) +
            "</small><strong>" +
            prizeName(z) +
            "</strong></span></div>";
          $("art").classList.add("hot");
          fx("paper", 0.77);
        }
        ticket.setAttribute("visibility", u > 0.08 && u < 0.94 ? "visible" : "hidden");
        let f = clamp((u - 0.08) * 2.95);
        move(ticket, 200, 72 - 71 * ease(f), -5 * Math.sin(f * 3.14), 0.56 + 0.44 * ease(f));
        ticket.setAttribute("opacity", 1 - clamp((u - 0.81) * 8.0));
        if (u > 0.29 && shown < index) {
          for (let i = Math.max(shown + 1, index - 2); i <= index; i++)
            $("awardlist").insertAdjacentHTML("afterbegin", winnerRow(result[i]));
          shown = index;
          fx(result[index].mine ? "win" : "reveal", 0.92);
          $("art").classList.remove("hot");
          burst(200, 52, index === 0 ? 32 : 17);
          while ($("awardlist").childElementCount > 3) $("awardlist").lastElementChild.remove();
        }
      } else ticket.setAttribute("visibility", "hidden");
      if (t >= duration) {
        finish();
        return;
      }
      if (Math.floor(t / 1000) !== saved) {
        R.watchAt = t;
        saved = Math.floor(t / 1000);
        if (saved && saved % 8 === 0) saveProgress(false);
      }
    }
    let t0 = performance.now() - Math.min(R.watchAt || 0, duration - 650);
    function raf(t) {
      if (id !== drawId) return;
      if (document.hidden) {
        suspendFilm();
        return;
      }
      animate(Math.max(0, t - t0));
      if (id === drawId) requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);
  }
  function suspendFilm() {
    if (phase !== "playing") return;
    stopRitual();
    saveProgress(false);
    phase = "away";
    render();
  }

  function promo() {
    const top = cfg.prizes[0],
      rem = Number(R.weightedSales ?? R.eligibleSales) % cfg.min;
    const progress =
      cfg.rule === "sum" && !masked
        ? '<span class="meter"><i style="width:' +
          (100 * rem) / cfg.min +
          '%"></i></span>بقي ' +
          fmt(cfg.min - rem) +
          " للكوبون التالي"
        : "";
    $("promo").innerHTML =
      phase === "playing"
        ? ""
        : (phase === "open"
            ? '<button class="quick" data-act="history"><span><strong>صافي مبيعاتكِ · ' +
              money(R.eligibleSales) +
              "</strong><small>" +
              progress +
              "</small></span><b>عرض الكوبونات</b></button>"
            : "") +
          (cfg.double && phase === "open"
            ? '<button class="promoText" data-act="info">فرص مضاعفة مع ' +
              esc(cfg.doubleName || "المنتج المحدد") +
              " " +
              ic("info") +
              "</button>"
            : "") +
          '<button class="quick winTop" data-act="prizes">' +
          asset(top) +
          "<span><small>" +
          (top.grand ? "الجائزة الكبرى" : "الجائزة الأولى") +
          "</small><strong>" +
          prizeName(top) +
          "</strong></span><b>كل الجوائز " +
          ic("next") +
          "</b></button>";
  }
  function historySheet(page = 0) {
    const expired = !canPut(),
      a = wait.concat(inside),
      offset = page * 12;
    const rows = a
      .slice(offset, offset + 12)
      .map((t) =>
        row(
          "ticket",
          '<bdi dir="ltr">' + esc(t.code) + "</bdi>",
          noteFor(t) + (t.double ? " · مضاعفة" : ""),
          t.deposited ? "مُودَع" : expired ? "خارج السحب" : "جاهز",
          !t.deposited,
        ),
      )
      .join("");
    const chance = R.total ? ar((100 * inside.length) / R.total) + "٪" : "—";
    show(
      "كوبوناتي",
      '<p class="notice">داخل الصندوق ' +
        ar(inside.length) +
        " من " +
        ar(a.length) +
        " · " +
        (expired ? "أُقفل الإيداع" : "كل كوبون غير مُودَع يبقى خارج السحب.") +
        "</p><p>" +
        ruleText() +
        boostText() +
        "</p>" +
        (wait.length && !expired ? button("sheetAll", "ضعي الكل في الصندوق", "primary", "arrow") : "") +
        (expired ? "" : row("cart", "صافي المبيعات المؤهّلة", money(R.eligibleSales))) +
        (R.excluded ? row("info", "المستبعدة بعد مراجعة الأهلية", ar(R.excluded)) : "") +
        (rows || "<p>لا يوجد كوبون مؤهّل حتى الآن.</p>") +
        '<div class="minirow">' +
        (offset > 0 ? button("hist-" + (page - 1), "السابق", "outline") : "") +
        (a.length > offset + 12 ? button("hist-" + (page + 1), "التالي", "outline") : "") +
        "</div><p>فرصتكِ في الجائزة الأولى " +
        (canPut() ? "حالياً " : "عند الإقفال ") +
        chance +
        " من " +
        ar(R.total) +
        " كوبوناً. تتغيّر بعد كل فوز.</p>" +
        button("reload", "تحديث", "outline"),
    );
  }
  function prizes() {
    show(
      "جوائز القرعة",
      '<p class="notice">العدد المحدد ' +
        ar(count()) +
        " · جائزة واحدة لكل رابحة. يبدأ السحب حسب الترتيب التالي.</p>" +
        cfg.prizes
          .map(
            (z) =>
              '<div class="prz">' +
              asset(z) +
              "<div>" +
              (z.grand ? badge("الجائزة الكبرى", "honey") : "") +
              "<strong>" +
              prizeName(z) +
              "</strong><small>" +
              shipText(z) +
              " · عدد الرابحات " +
              ar(z.count) +
              "</small></div></div>",
          )
          .join("") +
        (result.some((w) => w.mine) ? button("claim", "استلام جائزتي", "primary", "gift") : ""),
    );
  }
  function results() {
    show(
      "نتائج " + cfg.name,
      '<p class="notice">أُعلنت في ' +
        ts(cfg.show) +
        " · " +
        ar(R.total) +
        " كوبوناً مؤهلاً.</p>" +
        (result.some((w) => w.mine) ? button("claim", "استلام جائزتي", "primary", "gift") : "") +
        (result.map(winnerRow).join("") || "<p>لا توجد نتائج لهذه الدورة.</p>"),
    );
  }
  function rounds() {
    show(
      "سجل القرعات",
      R.rounds
        .map(
          (r, i) =>
            '<button data-act="round-' +
            i +
            '" class="outline">' +
            esc(r.name) +
            " · " +
            esc(dataPhases[r.phase] || "عرض") +
            "</button>",
        )
        .join("") + button("reload", "تحديث الحالة", "primary"),
    );
  }
  function claim() {
    const w = result.find((x) => x.mine);
    if (!w) return;
    const z = cfg.prizes[w.index],
      receipt = w.receipt || {},
      status = w.stage || receipt.stage || "pending";
    const labels = {
      pending: "بانتظار الاستلام",
      credited: "أُضيفت الجائزة",
      voucher: "القسيمة متاحة",
      requested: "طُلب التسليم",
      shipped: "قيد التوصيل",
      delivered: "تمّ التسليم",
    };
    let html =
      '<div class="clHero"><div class="clArt">' +
      art(z) +
      "</div><div><small>" +
      esc(cfg.name) +
      "</small><strong>" +
      prizeName(z) +
      "</strong><span>" +
      esc(labels[status] || "متابعة") +
      "</span></div></div><p>" +
      shipText(z) +
      "</p>";
    if (status === "pending") {
      if (z.type === "gift")
        html +=
          '<label>اسم المستلمة<input id="recipient" maxlength="100" autocomplete="name"></label><label>رقم الهاتف<input id="phone" type="tel" dir="ltr" maxlength="20" autocomplete="tel"></label><label>العنوان مع المحافظة والمنطقة<input id="address" maxlength="400" autocomplete="street-address"></label>';
      if (z.type === "voucher" || z.type === "product")
        html +=
          "<p>بعد التأكيد تنتقل الجائزة إلى قسائمكِ الشخصية. راجعي شروط الاستخدام والعنوان قبل إتمام الطلب.</p>";
      html += button("confirmClaim", "تأكيد الاستلام", "primary", "check");
    } else {
      if (receipt.id) html += row("check", "رقم الإيصال", esc(receipt.id));
      if (status === "credited" && !masked && receipt.before != null && receipt.after != null) {
        const format = z.type === "points" ? ar : fmt;
        html +=
          row("chart", "الرصيد قبل الإضافة", format(receipt.before)) +
          row("check", "الرصيد بعد الإضافة", format(receipt.after));
      }
      if (status === "voucher") html += button("vouchers", "فتح قسائمي", "primary", "ticket");
      html += button("reload", "تحديث الحالة", "outline");
    }
    show("جائزتي", '<div class="clPanel">' + html + "</div>");
  }
  async function confirmClaim() {
    const w = result.find((x) => x.mine);
    if (!w || busy) return;
    const payload = { id: R.id };
    if (cfg.prizes[w.index].type === "gift") {
      payload.name = $("recipient").value.trim();
      payload.address = $("address").value.trim();
      payload.phone = $("phone")
        .value.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
        .replace(/[ ()-]/g, "");
      if (payload.name.length < 2 || payload.address.length < 8 || !/^\+?[0-9]{8,15}$/.test(payload.phone)) {
        tip("أكملي اسم المستلمة ورقم الهاتف والعنوان بالتفصيل.");
        return;
      }
    }
    busy = true;
    const submit = q("[data-act=confirmClaim]");
    submit.disabled = true;
    try {
      const state = await parent.drawRequest("claim", payload);
      if (detached) return;
      hydrate(state);
      render();
      claim();
      fx("confirm");
    } catch {
      notifyFailure();
    } finally {
      busy = false;
      submit.disabled = false;
    }
  }
  function handleClick(e) {
    const action = e.target.closest("[data-act]")?.dataset.act;
    if (!active || !action || busy || drag) return;
    if (phase === "playing" && action !== "skip") return;
    fx("tap");
    if (action.startsWith("round-")) return reload(R.rounds[Number(action.slice(6))].id);
    if (action.startsWith("hist-")) return historySheet(Number(action.slice(5)));
    switch (action) {
      case "hub":
        return parent.endDraw();
      case "vouchers":
        return parent.endDraw("vouchers");
      case "close":
        return hide();
      case "history":
        return historySheet();
      case "prizes":
        return prizes();
      case "info":
        return info();
      case "put":
        return deposit(1);
      case "sheetAll":
      case "all":
        hide();
        return deposit(wait.length);
      case "enter":
        return playDraw("replay");
      case "skip":
        return finish();
      case "results":
        return results();
      case "claim":
        return claim();
      case "confirmClaim":
        return confirmClaim();
      case "rounds":
        return rounds();
      case "reload":
        return reload(R.id);
    }
  }
  function visibility() {
    if (!active) return;
    if (document.hidden) {
      suspendFilm();
    } else if (!$("sheet").open && !drag && !busy) reload(R.id);
  }
  function leave() {
    if (detached) return;
    suspendFilm();
    detached = true;
    active = false;
    revision++;
    clearInterval(tickTimer);
    clearTimeout(tipTimer);
    document.removeEventListener("visibilitychange", visibility);
    root.removeEventListener("click", handleClick);

    hide();
  }

  const bridge = {
    open(state, mute, reduce, hidden = false) {
      forceReduce = !!reduce;
      masked = !!hidden;
      root.classList.toggle("still", reduced());
      FX.mute(!!mute);
      active = true;
      detached = false;

      root.addEventListener("click", handleClick);
      document.addEventListener("visibilitychange", visibility);
      clearInterval(tickTimer);
      tickTimer = setInterval(clock, 1000);
      garnish();
      scatter();
      ticketFocus = state.ticketFocus && { ...state.ticketFocus, id: state.id };
      hydrate(state);
      render();
      if (ticketFocus?.history && cfg && phase !== "paused") {
        const index = wait.concat(inside).findIndex((t) => t.uid === ticketFocus.uid);
        if (index >= 0) historySheet(Math.floor(index / 12));
      }
    },
    refresh(state) {
      if (!active || busy || drag || $("sheet").open || phase === "playing" || state.id !== R.id) return;
      // The parent also refreshes at show time and can beat the clock in this
      // view. Only a visible, already open round should start its live reveal.
      const live =
        state.phase === "away" &&
        ["open", "grace", "locked", "held"].includes(phase) &&
        !document.hidden;
      hydrate(state);
      render();
      if (live) playDraw("live");
    },
    leave,
  };
  window.bridge = bridge;
  return bridge;
}
