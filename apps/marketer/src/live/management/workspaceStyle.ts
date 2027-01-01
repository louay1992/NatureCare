// Approved statement, receipt and parts styling scoped to the sales web route.
export const workspaceStyle = `
.ncSalesLive .sales,.ncSalesLive .sales *{box-sizing:border-box}
.ncSalesLive .sales{font-family:Arabic,system-ui,sans-serif;text-align:right;line-height:1.6;color:var(--ink);font-size:15px;-webkit-tap-highlight-color:transparent;min-width:0;font-weight:400;direction:rtl;letter-spacing:0;font-variant-numeric:tabular-nums}
.ncSalesLive .sales :is(b,strong,h1,h2,h3,button,label,em){font:inherit;font-family:ArabicBold,system-ui,sans-serif;font-style:normal;font-weight:400;line-height:1.58}
.ncSalesLive .sales :is(h1,h2,h3,p){margin:0}
.ncSalesLive .sales svg,.sales img{flex:none;object-fit:contain;vertical-align:middle}
.ncSalesLive .sales button{color:inherit;background:transparent;cursor:pointer;border:0;padding:0;text-align:inherit;touch-action:manipulation;transition:scale .2s cubic-bezier(.21,.74,.21,1),background .23s,color .19s;user-select:none}
.ncSalesLive .sales button:active:not(:disabled){scale:.97;transition-duration:.09s}
.ncSalesLive .sales button:disabled{opacity:.44;cursor:default}
.ncSalesLive .sales :is(button,input,textarea,select):focus-visible{outline:3px solid #d79835;outline-offset:1px}
.ncSalesLive .sales [tabindex="-1"]{outline:none}
.ncSalesLive .sales small{color:var(--soft);font:13px/1.6 Arabic,system-ui,sans-serif}
.ncSalesLive .ncSummaryPending{min-height:132px;border-radius:var(--f8rad);background:var(--f8line)}
.ncSalesLive .sales h1,.ncSalesLive .sales h2{font-size:19px}
.ncSalesLive .sales .f8root{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;min-width:0;overflow-wrap:anywhere;color:var(--ink,#143626);font:14px/1.55 Arabic,system-ui,sans-serif;font-weight:520;--f8line:var(--line,#d8e4dc);--f8bg:var(--mint,#e9f4ea);--f8green:var(--pine,#0b523d);--f8rad:20px;--f8dur:.34s;font-variant-numeric:tabular-nums}
.ncSalesLive.n-original .sales .f8root{--f8rad:15px;--f8dur:.2s}
.ncSalesLive .sales .f8root :is(button,b,strong){font-family:ArabicBold,system-ui,sans-serif}
.ncSalesLive .sales .f8root :is(button,select){min-width:0;min-height:44px}
.ncSalesLive .sales .f8root button{display:flex;align-items:center;justify-content:center;gap:6px;color:var(--f8green);text-align:center;font-size:inherit}
.ncSalesLive .sales .f8root :is(bdi,time){white-space:nowrap;letter-spacing:-.12px}
.ncSalesLive .sales .f8root small{font:12.5px/1.65 Arabic,system-ui,sans-serif;display:block;color:var(--soft,#586959)}
.ncSalesLive .sales .f8root svg{flex-shrink:0}
.ncSalesLive .sales .f8root :is(.f8box,.f8paper,.f8ok),.ncSalesLive .sales .f8home{background:white;border:1px solid var(--f8line);border-radius:var(--f8rad);overflow:hidden;box-shadow:0 2px 5px #123f2410}
.ncSalesLive .sales .f8root .f8paper{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;padding:15px;overflow:visible}
.ncSalesLive .sales .f8root .f8bar{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;flex-wrap:wrap}
.ncSalesLive .sales .f8root .f8bar>bdi{font:14px/1.5 ArabicBold,system-ui;color:var(--f8green)}
.ncSalesLive .sales .f8root .f8link{display:flex;text-align:right;padding:10px 13px;align-items:center;min-height:54px;gap:8px;width:100%;justify-content:space-between}
.ncSalesLive .sales .f8root .f8link+.f8link{border-top:1px solid var(--f8line)}
.ncSalesLive .sales .f8root .f8link span{flex:1;min-width:0}
.ncSalesLive .sales .f8root .f8link bdi{font-size:15px}
.ncSalesLive .sales .f8root .f8link>svg:last-child,.ncSalesLive .sales .f8root .f8entry>svg:last-child{opacity:.57}
.ncSalesLive .sales .f8root .f8link:active,.ncSalesLive .sales .f8root .f8entry:active{background:var(--f8bg)}
.ncSalesLive .sales .f8home{gap:0;min-width:0;width:100%}
.ncSalesLive .sales .f8home .f8dirs{display:flex;border-top:1px solid var(--f8line);font-size:13px}
.ncSalesLive .sales .f8home .f8dirs button{flex:1}
.ncSalesLive .sales .f8root .f8cash{color:#fff;font:28px/1.44 ArabicBold,system-ui;display:block;white-space:nowrap;letter-spacing:-.65px}
.ncSalesLive .sales .f8root .f8cash small{color:#fff3d3;display:inline-block;font:14px/1.4 ArabicBold,review}
.ncSalesLive .sales .f8root :is(.f8main,.f8primary){color:#fff;background:var(--f8green)}
.ncSalesLive .sales .f8root .f8main{display:flex;align-items:center;justify-content:space-between;gap:9px;border-radius:var(--f8rad);text-align:right;flex-wrap:wrap;padding:16px;background:radial-gradient(ellipse 95% 125% at 5% 5%,#30674d,transparent),linear-gradient(136deg,#125338,#083524);font:14px/1.55 ArabicBold,review}
.ncSalesLive.n-original .sales .f8root .f8main{background:linear-gradient(125deg,#137456,#064835)}
.ncSalesLive .sales .f8root .f8main>span:nth-child(2){display:flex;align-items:center;gap:5px;color:#fff8db;font-size:13px;flex-wrap:wrap}
.ncSalesLive .sales .f8root .f8main>span:nth-child(2):has(bdi){flex-direction:column}
.ncSalesLive .sales .f8root .f8main>span:nth-child(2)>bdi{font-size:15px}
.ncSalesLive .sales .f8root button:is(.f8primary,.f8soft){display:flex;border-radius:15px;padding:9px 12px;min-height:48px;font-size:14px;width:100%;text-align:center}
.ncSalesLive .sales .f8root button.f8soft{background:var(--f8bg)}
.ncSalesLive .sales .f8root button:disabled{opacity:.53;cursor:default}
.ncSalesLive .sales .f8root .f8pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.ncSalesLive .sales .f8root.f8parts .f8bar{padding-inline:3px}
.ncSalesLive .sales .f8root.f8parts .f8bar>b{font:14px/1.7 ArabicBold,review}
.ncSalesLive .sales .f8root .f8math .f8bar{padding:10px 13px;border-bottom:1px solid var(--f8line);font-size:13.5px}
.ncSalesLive .sales .f8root .f8math .f8bar:last-child{background:var(--f8bg);border:none;font-family:ArabicBold,review}
.ncSalesLive .sales .f8root .f8dot{width:10px;height:10px;border-radius:50%;background:#8ddebd;flex-shrink:0;box-shadow:0 0 0 1px #103c2c2b inset}
.ncSalesLive .sales .f8root .c1{background:#3cbca7}
.ncSalesLive .sales .f8root .c2{background:#f5cc74}
.ncSalesLive .sales .f8root .c3{background:#efecd0}
.ncSalesLive .sales .f8root .f8empty{display:grid;gap:10px;padding:22px 16px;text-align:center;justify-items:center}
.ncSalesLive .sales .f8root .f8ok{text-align:right;justify-content:space-between;padding:12px;gap:9px;background:var(--f8bg)}
.ncSalesLive .sales .f8root .f8ok>span{flex:1}
.ncSalesLive .sales .f8root .f8hold{background:linear-gradient(145deg,#fff,#fffbeb);border-color:#e3d9b7}
.ncSalesLive .sales .f8root .f8hold .f8link{padding:1px 0;min-height:44px}
.ncSalesLive .sales .f8root label{min-width:0;display:grid;gap:6px;font:14px/1.7 ArabicBold,system-ui;grid-template-columns:minmax(0,1fr)}
.ncSalesLive .sales .f8root :is(input,select){font:15px/1.4 Arabic,system-ui;min-width:0;width:100%;max-width:100%;color:var(--ink);border-radius:13px;background:#fff;border:1px solid #163b2e33;padding:9px;min-height:46px;box-sizing:border-box}
.ncSalesLive .sales .f8root .f8input{display:flex;align-items:center;gap:7px;border-radius:14px;border:1px solid var(--f8line);padding:0 13px;height:53px;color:var(--f8green);background:#fbfdf9}
.ncSalesLive .sales .f8root .f8input>input{background:transparent;border:0;min-height:46px;font-size:21px;flex:1;padding:0 6px;outline:none}
.ncSalesLive .sales .f8root small[role="alert"]{color:#aa3b21}
.ncSalesLive .sales .f8root .f8input:focus-within,.ncSalesLive .sales .f8root .f8search:focus-within{outline:2px solid var(--f8green);outline-offset:1px}
@media(max-width:360px){
.ncSalesLive .sales .f8root{font-size:13px}
.ncSalesLive .sales .f8root .f8cash{font-size:23px}
.ncSalesLive .sales .f8root .f8link{padding:10px;gap:4px;font-size:13px}
.ncSalesLive .sales .f8root .f8link bdi{font-size:13px}
.ncSalesLive .sales .f8root .f8math .f8bar{font-size:12px;gap:3px}
.ncSalesLive .sales .f8root .f8math .f8bar>bdi{font-size:13px}}
@media(prefers-reduced-motion:no-preference){
.ncSalesLive .sales .f8cash,.ncSalesLive .sales .f8ok{animation:f8rise .38s cubic-bezier(.2,.76,.21,1) both}
.ncSalesLive.n-original .sales .f8cash{animation-duration:.21s}
@keyframes f8rise{from{opacity:.35;translate:0 4px}to{opacity:1;translate:0 0}}}

.ncSalesLive .sales .f8root .f8summary{container-type:inline-size}
.ncSalesLive .sales .f8root .f8summary .f8cash.f8long{font-size:clamp(19px,7.8cqi,28px)}
.ncSalesLive .sales .f8root .f8summary .f8cash.f8large{font-size:clamp(17px,7.15cqi,26px)}
.ncSalesLive .sales .f8root .f8summary .f8cash.f8max{font-size:clamp(15px,6.15cqi,24px)}
.ncSalesLive .sales .f8summary .f8held{flex-wrap:wrap}
.ncSalesLive .sales .f8root.f8statement{gap:8px}
.ncSalesLive .sales .f8root .f8summary{padding:10px 15px 1px;display:block;position:relative;isolation:isolate;overflow:hidden}
.ncSalesLive .sales .f8summary:before{content:'';position:absolute;left:-72px;top:-84px;width:212px;height:173px;transform:rotate(16deg);border-radius:50%;box-shadow:0 0 0 1px #eee0ac20,0 0 0 6px #eee0ac05,0 0 0 7px #eee0ac18,0 0 0 13px #eee0ac05,0 0 0 14px #eee0ac14,0 0 0 21px #eee0ac05,0 0 0 22px #eee0ac0c;pointer-events:none;z-index:-1}
.ncSalesLive .sales .f8root .f8summary button{color:#fff9e9}
.ncSalesLive .sales .f8root .f8summary .f8available{display:grid;gap:1px;justify-items:start;justify-content:start;text-align:right;font-size:13.5px;padding-block:4px;flex:1}
.ncSalesLive .sales .f8summary .f8available span{display:flex;align-items:center;gap:6px}
.ncSalesLive .sales .f8root .f8summary .f8collect{padding:7px 11px;border-radius:25px;background:linear-gradient(#fff6d6,#f7e0a5);color:#153b28;font-size:13px;border:1px solid #f8e9bb;box-shadow:0 3px 9px #08291432}
.ncSalesLive.n-original .sales .f8root .f8summary .f8collect{background:#e3f6ea;border-color:#a8ddc0}
.ncSalesLive .sales .f8summary .f8held{border-top:1px solid #ffffff33;margin-top:7px;font-size:12.5px}
.ncSalesLive .sales .f8summary .f8held button{gap:5px}
.ncSalesLive .sales .f8summary .f8held button:last-child{color:#f7e8b3}
.ncSalesLive.n-original .sales .f8summary .f8held button:last-child{color:#d1ffe4}
.ncSalesLive .sales .f8root .f8quick{display:flex;border:1px solid var(--f8line);background:white;border-radius:var(--f8rad);overflow:hidden}
.ncSalesLive .sales .f8root .f8quick button{flex:1;display:flex;flex-direction:column;gap:4px;font-size:12px;padding:8px 1px;line-height:1.4;min-height:63px;position:relative}
.ncSalesLive .sales .f8root .f8quick button+button:before{content:"";position:absolute;right:0;background:var(--f8line);width:1px;height:30px}
.ncSalesLive .sales .f8root .f8quick button:active{background:var(--f8bg)}
.ncSalesLive .sales .f8toolbar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px}
.ncSalesLive .sales .f8root .f8search{display:flex;align-items:center;gap:7px;width:100%;border:1px solid var(--f8line);min-width:0;border-radius:15px;padding-inline:12px 5px;background:white;color:var(--soft)}
.ncSalesLive .sales .f8root .f8search input{padding:0;min-height:44px;font-size:14px;outline:none;border:none;background:transparent;flex:1}
.ncSalesLive .sales .f8root .f8search button{flex:none;width:44px}
.ncSalesLive .sales .f8root .f8filterBtn,.ncSalesLive .sales .f8root .f8strip button,.ncSalesLive .sales .f8root .f8choices button{border-radius:16px;padding:6px 11px;font-size:13px;border:1px solid var(--f8line);background:#fff}
.ncSalesLive .sales .f8root .f8strip{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;scroll-snap-type:x proximity}
.ncSalesLive .sales .f8root .f8strip button{flex:none;scroll-snap-align:start}
.ncSalesLive .sales .f8root .f8strip .f8period{background:var(--f8bg);border-color:transparent;padding:5px 9px}
.ncSalesLive .sales .f8root .f8strip button[aria-pressed=true],.ncSalesLive .sales .f8root .f8choices button[aria-pressed=true],.ncSalesLive .sales .f8root button.f8filtered{background:var(--f8green);border-color:var(--f8green);color:white}
.ncSalesLive .sales .f8root .f8labels{display:flex;justify-content:space-between;gap:5px;align-items:center;font-size:12px;border-radius:14px;background:var(--f8bg);padding:0 10px}
.ncSalesLive .sales .f8root .f8labels button:first-child{flex:1;justify-content:start;text-align:right;padding:5px 0}
.ncSalesLive .sales .f8root .f8labels button:last-child{flex:none}
.ncSalesLive .sales .f8periodRow{background:white;border:1px solid var(--f8line);border-radius:16px;display:flex;align-items:center;justify-content:space-between;padding:3px 10px;gap:5px}
.ncSalesLive .sales .f8root .f8periodRow button:first-child{display:grid;grid-template-columns:minmax(0,1fr) auto;justify-items:start;text-align:right;gap:0 4px;font-size:13px}
.ncSalesLive .sales .f8periodRow button:first-child svg{grid-row:1/3;grid-column:2}
.ncSalesLive .sales .f8root .f8periodRow button small{font-size:11px}
.ncSalesLive .sales .f8root .f8periodRow button.f8pdf{font-size:12.5px;gap:5px}
.ncSalesLive .sales .f8root .f8stats{font-size:12px;gap:4px;padding:0 2px;margin:-6px 0 -7px}
.ncSalesLive .sales .f8root .f8stats span{color:var(--soft);font-size:11.5px}
.ncSalesLive .sales .f8root .f8stats span bdi{font:12.5px/1.55 ArabicBold,system-ui;color:var(--ink)}
.ncSalesLive .sales .f8root .f8day>.f8bar{padding:0 4px 6px;color:var(--f8green)}
.ncSalesLive .sales .f8root .f8day+.f8day{margin-top:5px}
.ncSalesLive .sales .f8root .f8entry{width:100%;display:grid;grid-template-columns:34px minmax(0,1fr) auto 13px;gap:8px;align-items:center;text-align:right;min-height:77px;padding:10px 12px;--f8amount:#11623f;--f8tile:#e6f4e9}
.ncSalesLive .sales .f8root .f8entry+.f8entry{border-top:1px solid var(--f8line)}
.ncSalesLive .sales .f8root .f8entry.f8out{--f8amount:#a33b26;--f8tile:#fff0e8}
.ncSalesLive .sales .f8root .f8entry.f8post{--f8amount:#825b20;--f8tile:#f9f2dc}
.ncSalesLive .sales .f8root .f8entry i{background:var(--f8tile);color:var(--f8amount);width:34px;height:34px;border-radius:50%;display:grid;place-items:center}
.ncSalesLive .sales .f8root .f8text b{font-size:14px;color:var(--ink)}
.ncSalesLive .sales .f8root .f8entry small{font-size:12px}
.ncSalesLive .sales .f8root .f8text small:last-child{font-size:11.5px}
.ncSalesLive .sales .f8root .f8right{text-align:left;color:var(--f8amount);font-size:15px;display:grid;gap:3px}
.ncSalesLive .sales .f8root .f8right small{font-size:11px}
.ncSalesLive .sales .f8root .f8choices{display:flex;gap:6px;flex-wrap:wrap}
.ncSalesLive .sales .f8root .f8choices button{flex:1 0 auto;min-height:44px}
.ncSalesLive .sales .f8root .f8choices.periods button{font-size:12px;padding:5px 7px}
.ncSalesLive .sales .f8root .f8dates{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.ncSalesLive .sales .f8root .f8dates input{font-size:13px;font-family:system-ui,sans-serif;padding:6px}
.ncSalesLive .sales .f8root .f8sticky{position:sticky;bottom:-1px;background:linear-gradient(#ffffff00,#fff 15%);padding:10px 0 4px;z-index:2}
.ncSalesLive .sales .f8root .f8suggest .f8link{min-height:44px;padding-block:3px}
.ncSalesLive .sales .f8root .f8suggest .f8link[aria-pressed=true]{background:var(--f8bg)}
.ncSalesLive .sales .f8root.f8filter .f8bar button{font-size:13px}
.ncSalesLive .sales .f8root .f8hint{text-align:center;padding:10px 8px}
@media(max-width:363px){
.ncSalesLive .sales .f8root .f8entry{grid-template-columns:28px minmax(0,1fr) auto 10px;gap:5px;padding:8px 7px}
.ncSalesLive .sales .f8root .f8entry i{height:28px;width:28px}
.ncSalesLive .sales .f8root .f8right,.ncSalesLive .sales .f8root .f8text b{font-size:12.5px}
.ncSalesLive .sales .f8root .f8text small{font-size:11px}
.ncSalesLive .sales .f8root .f8summary{padding-inline:11px}
.ncSalesLive .sales .f8summary .f8held{font-size:11.5px;gap:3px}
.ncSalesLive .sales .f8root .f8summary .f8collect{font-size:12px;padding:5px 9px}
.ncSalesLive .sales .f8root .f8quick button{font-size:10.8px}
.ncSalesLive .sales .f8root .f8periodRow .f8pdf{font-size:11.5px}
.ncSalesLive .sales .f8root .f8search input{font-size:12.5px}
.ncSalesLive .sales .f8root .f8stats{font-size:11px}}
@media(prefers-reduced-motion:no-preference){.ncSalesLive .sales .f8root .f8day{animation:f8rise var(--f8dur) ease-out both}}

.ncSalesLive .sales .mv8{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;overflow-wrap:anywhere;--mv8-edge:#dce4d8;--mv8-fr:#f1f6ed;--mv8-ink:#124e36;--mv8-em:#ffeabc;--mv8-dur:.34s}
.ncSalesLive.n-original .sales .mv8{--mv8-edge:var(--line);--mv8-fr:#eff8f3;--mv8-ink:var(--pine);--mv8-em:var(--silk);--mv8-dur:.2s}
.ncSalesLive .sales .mv8 button{display:flex;align-items:center;gap:8px;min-height:47px;padding:10px 15px;width:100%;text-align:right;color:var(--pine);font-size:14px}
.ncSalesLive .sales .mv8 button:focus-visible{outline-offset:-3px}
.ncSalesLive .sales .mv8 button:active{background:var(--mint)}
.ncSalesLive .sales .mv8 .mv8slip,.ncSalesLive .sales .mv8 .mv8box{isolation:isolate;background:#fff;border-radius:var(--panel);box-shadow:var(--shadow);overflow:hidden;border:1px solid var(--mv8-edge);min-width:0}
.ncSalesLive .sales .mv8 .mv8slip{border-radius:25px;box-shadow:0 6px 15px #1236200c;border-color:#d3ddc8}
.ncSalesLive .sales .mv8head{position:relative;isolation:isolate;overflow:hidden;padding:16px 18px 20px;color:#fff;background:radial-gradient(ellipse 77% 130% at 0% 6%,#39794b 0%,#27614199 40%,transparent 90%),linear-gradient(130deg,#0c3f2c,#0b3524 60%,#0b4d34);box-shadow:inset 0 0 0 1px #ecd79788;border-radius:24px 24px 0 0}
.ncSalesLive.n-original .sales .mv8head{background:linear-gradient(140deg,#14714f,#064836 86%);box-shadow:none}
.ncSalesLive .sales .mv8head:before{content:"";pointer-events:none;position:absolute;z-index:-1;inset:0;background:radial-gradient(circle at 45px -17px,transparent 88px,#f9dd9b35 89px,transparent 90px,transparent 99px,#f9dd9b33 100px,transparent 101px,transparent 110px,#f9dd9b22 111px,transparent 112px)}
.ncSalesLive.n-original .sales .mv8head:before{display:none}
.ncSalesLive .sales .mv8heading,.ncSalesLive .sales .mv8sum,.ncSalesLive .sales .mv8stamp{display:flex;align-items:center;justify-content:space-between;gap:9px}
.ncSalesLive .sales .mv8heading h2{font-size:18px;line-height:1.5;color:white}
.ncSalesLive .sales .mv8heading i,.ncSalesLive .sales .mv8sibling i{font-style:normal}
.ncSalesLive .sales .mv8heading>div>small{display:block;color:#ddf4e5;font-size:13px}
.ncSalesLive .sales .mv8 .mv8seal{width:46px;height:46px;border-radius:50%;background:linear-gradient(#fffef6,#ffeeca);display:grid;flex:none;place-items:center;color:var(--pine);border:2px solid #103827;box-shadow:0 0 0 1px #edd6a5}
.ncSalesLive.n-original .sales .mv8 .mv8seal{background:#dcf2e71a;box-shadow:none;color:var(--silk);border:1px solid #c2ffe031}
.ncSalesLive .sales .mv8sum{justify-content:flex-start;align-items:baseline;gap:9px;row-gap:3px;flex-wrap:wrap;margin:7px 0 10px}
.ncSalesLive .sales .mv8sum strong{font-size:clamp(26px,7.6vw,34px);letter-spacing:.04px;line-height:1.3}
.ncSalesLive .sales .mv8sum>small{color:var(--mv8-em);font-size:13px}
.ncSalesLive .sales .mv8stamp{border-top:1px solid #ffffff34;padding-top:9px;flex-wrap:wrap;row-gap:4px;font-size:12px;color:#effcf3}
.ncSalesLive .sales .mv8stamp>span{display:flex;gap:5px;align-items:center}
.ncSalesLive .sales .mv8stamp>span:first-child{color:var(--mv8-em);font-family:ArabicBold,system-ui,sans-serif}
.ncSalesLive .sales .mv8stamp bdi{font-family:ArabicBold,system-ui,sans-serif}
.ncSalesLive .sales .mv8tear{height:6px;margin-top:-5px;position:relative;background:radial-gradient(circle at 50% 100%,#fff 4px,transparent 4.7px) 0 0/13px 6px repeat-x}
.ncSalesLive .sales .mv8impact{display:grid;grid-template-columns:minmax(0,1fr) 25px minmax(0,1fr);align-items:center;gap:6px;padding:12px 13px 13px;text-align:center;font-size:clamp(15px,4.45vw,19px)}
.ncSalesLive .sales .mv8impact>i{width:25px;height:25px;display:grid;place-items:center;border-radius:50%;background:var(--mv8-fr);color:var(--pine)}
.ncSalesLive .sales .mv8impact>div>b{display:block;line-height:1.35}
.ncSalesLive .sales .mv8impact>div:last-child>b{color:var(--pine)}
.ncSalesLive .sales .mv8val{display:inline-block;font-family:ArabicBold,system-ui,sans-serif;direction:rtl;unicode-bidi:isolate;max-width:100%}
.ncSalesLive .sales .mv8val>small{font-size:.77em;color:inherit;font-family:inherit}
.ncSalesLive .sales .mv8sum .mv8val>small{font-size:.59em;color:#f7fff7}
.ncSalesLive .sales .mv8mask{font-family:ArabicBold,system-ui,sans-serif}
.ncSalesLive .sales .mv8flat,.ncSalesLive .sales .mv8net{background:var(--mv8-fr);color:var(--pine)}
.ncSalesLive .sales .mv8flat{font:13px/1.65 ArabicBold,system-ui,sans-serif;text-align:center;padding:9px}
.ncSalesLive .sales .mv8line,.ncSalesLive .sales .mv8part,.ncSalesLive .sales .mv8frame{display:flex;justify-content:space-between;align-items:center;padding:10px 15px;gap:10px;min-width:0;font-size:14px}
.ncSalesLive .sales .mv8line>span,.ncSalesLive .sales .mv8frame>span{font-size:13px;color:var(--soft);flex:none}
.ncSalesLive .sales .mv8line>:last-child{text-align:left}
.ncSalesLive .sales .mv8line>div>small,.ncSalesLive .sales .mv8part>span>small,.ncSalesLive .sales .mv8sibling>span>small{display:block;font-size:12px;line-height:1.65}
.ncSalesLive .sales .mv8 .mv8val>small{display:inline}
.ncSalesLive .sales .mv8part>b{flex:none}
.ncSalesLive .sales .mv8part>span{min-width:0}
.ncSalesLive .sales .mv8box>*+*,.ncSalesLive .sales .mv8math>*+*{border-top:1px solid #163d2514}
.ncSalesLive .sales .mv8 .mv8order{justify-content:space-between;background:var(--mv8-fr)}
.ncSalesLive .sales .mv8order>span,.ncSalesLive .sales .mv8order>b{display:flex;align-items:center;gap:6px}
.ncSalesLive .sales .mv8order>b{font-size:13px}
.ncSalesLive .sales .mv8box>.mv8hint,.ncSalesLive .sales .mv8math>p{padding:10px 15px;font-size:13px;line-height:1.7;color:var(--soft)}
.ncSalesLive .sales .mv8 .mv8why{scroll-margin-block:16px}
.ncSalesLive .sales .mv8 .mv8toggle{min-height:53px;background:var(--mint)}
.ncSalesLive .sales .mv8 .mv8toggle>b{flex:1}
.ncSalesLive .sales .mv8 .mv8eq{font-size:17px;font-family:ArabicBold,system-ui,sans-serif;color:var(--pine);background:#f3f7ee;padding:11px 8px;text-align:center}
.ncSalesLive .sales .mv8box h3{font-size:15px;padding:12px 15px 9px}
.ncSalesLive .sales .mv8sibling>span{flex:1}
.ncSalesLive .sales .mv8sibling>b{max-width:45%;text-align:left;font-size:13px}.ncSalesLive .sales .mv8sibling>span{min-width:0}.ncSalesLive .sales .mv8sibling>span>small{font-size:11px}
.ncSalesLive .sales .mv8 .mv8frame,.ncSalesLive .sales .mv8 .mv8basis{display:grid;align-items:center;gap:4px;grid-template-columns:64px minmax(0,1fr) 15px minmax(0,1fr);text-align:center;padding:9px 12px}
.ncSalesLive .sales .mv8 .mv8frame>span{text-align:right}
.ncSalesLive .sales .mv8 .mv8frame>svg{color:var(--pine)}
.ncSalesLive .sales .mv8 .mv8basis{padding-bottom:6px}
.ncSalesLive .sales .mv8 .mv8basis>small:first-child{grid-column:2}
.ncSalesLive .sales .mv8 .mv8basis>small:last-child{grid-column:4}
@media(max-width:355px){
 .ncSalesLive .sales .mv8 .mv8head{padding:14px 13px 17px}
 .ncSalesLive .sales .mv8 .mv8heading h2{font-size:16px}
 .ncSalesLive .sales .mv8 .mv8stamp,.ncSalesLive .sales .mv8 .mv8heading small{font-size:12px}
 .ncSalesLive .sales .mv8 .mv8impact{padding-inline:7px;gap:3px}
 .ncSalesLive .sales .mv8impact>div>small{font-size:12px}
 .ncSalesLive .sales .mv8 .mv8frame,.ncSalesLive .sales .mv8 .mv8basis{padding-inline:7px;font-size:12px;grid-template-columns:51px minmax(0,1fr) 15px minmax(0,1fr)}
 .ncSalesLive .sales .mv8 .mv8part,.ncSalesLive .sales .mv8 .mv8line,.ncSalesLive .sales .mv8 .mv8sibling{padding-inline:11px}
}
@media(prefers-reduced-motion:no-preference){
 .ncSalesLive .sales .mv8math{animation:mv8in var(--mv8-dur) cubic-bezier(.16,.78,.26,1) both}
 .ncSalesLive .sales .mv8seal{animation:mv8rise var(--mv8-dur) cubic-bezier(.21,.75,.35,1) both}
 @keyframes mv8rise{from{opacity:.4;transform:scale(.88) translateY(3px)}to{opacity:1;transform:none}}
 @keyframes mv8in{from{opacity:.55;transform:translateY(-4px)}to{opacity:1;transform:none}}
}
@media(prefers-reduced-motion:reduce){.ncSalesLive .sales .mv8 button{transition:none}.ncSalesLive .sales .mv8 button:active{scale:1}}

.ncSalesLive{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;--line:#dfe6da;--pine:#0b523d;--mint:#e8f4e9;--soft:#516959;--ink:#133123;--silk:#fff3cf;--shadow:0 4px 13px #1a392313;--panel:22px;--dur:.36s;--ease8:cubic-bezier(.2,.76,.21,1);--sheet:#f7f8f3}
.ncSalesLive.n-original{--dur:.22s;--panel:15px;--pine:#0e6346}
.ncSalesLive .ncStage{display:flex;flex:1;min-height:0;min-width:0;width:100%;flex-direction:column;background:var(--sheet);overflow:hidden;padding-top:env(safe-area-inset-top,0px);box-sizing:border-box}
.ncSalesLive .ncBody{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:12px 16px max(20px,env(safe-area-inset-bottom));scrollbar-width:thin}
.ncSalesLive .ncBody[hidden]{display:none}
.ncSalesLive .ncHeader{display:flex;align-items:center;flex-shrink:0;gap:5px;padding:8px 14px;min-height:73px;border-bottom:1px solid var(--line)}
.ncSalesLive .ncHeader button{border-radius:50%;height:44px;width:44px;display:grid;place-content:center;color:var(--pine);flex-shrink:0}
.ncSalesLive .ncHeader .ncBack{border:1px solid var(--line);background:white}
.ncSalesLive .ncHeader .ncCaption{min-width:0;flex:1;padding-inline:4px}
.ncSalesLive .ncHeader .ncCaption h1{font-size:18px;line-height:1.42;overflow-wrap:anywhere;outline:none}
.ncSalesLive .ncHeader .ncCaption small{display:block;font-size:12px;line-height:1.57;overflow-wrap:anywhere}
.ncSalesLive .ncHeader button:last-child{background:linear-gradient(#fff,#f9f7ef);box-shadow:0 2px 3px #2438251f,inset 0 0 0 1px var(--line)}
.ncSalesLive .ncHeader .ncInbox{position:relative;background:var(--mint)}
.ncSalesLive .ncHeader .ncUnread{direction:ltr;position:absolute;top:0;left:-3px;min-width:20px;padding:0 4px;color:white;background:#a9391d;border:1.5px solid #fff;border-radius:20px;font:11px/18px ArabicBold,system-ui}
.ncSalesLive .ncNav{display:flex;flex-shrink:0;background:linear-gradient(#fffef9,#f9f8e9);box-shadow:0 5px 17px #19280f21;border-radius:22px;border:1px solid var(--line);padding:3px 4px;margin:4px 10px max(8px,env(safe-area-inset-bottom));z-index:3}
.ncSalesLive .ncNav button{display:flex;flex:1;align-items:center;justify-content:center;flex-direction:column;color:var(--pine);font-size:13px;line-height:1.4;border-radius:18px;padding:3px 1px;min-height:56px}
.ncSalesLive .ncNav button[aria-pressed=true]{background:linear-gradient(#fff7db,#f9e1a2);box-shadow:inset 0 0 0 1px #d9bd765c}
.ncSalesLive.n-original .ncNav{background:#073a24;box-shadow:0 4px 12px #183b2a24;border:0;padding:4px;min-height:66px}
.ncSalesLive.n-original .ncNav button{color:#fff;gap:4px}
.ncSalesLive.n-original .ncNav button[aria-pressed=true]{color:var(--pine)}
.ncSalesLive.n-original .ncHeader .ncCaption small{font-size:11.5px;line-height:1.45}
.ncSalesLive.n-original .ncHeader .ncCaption{padding-inline:1px}
.ncSalesLive.n-original .ncNav button[aria-pressed=true]{background:var(--mint);box-shadow:none}
.ncSalesLive .sixBanner{color:white;background:radial-gradient(ellipse 90% 130% at 5% 5%,#30674d,transparent),linear-gradient(125deg,#072e23,#0c4433);border:1px solid #cdb675;border-radius:23px;box-shadow:var(--shadow)}
.ncSalesLive.n-original .sixBanner{background:linear-gradient(125deg,#064432,#0b674c);border:0;border-radius:16px}
.ncSalesLive .ncTrack{display:block;border-radius:5px;height:5px;background:#e7eee7;margin-top:6px}
.ncSalesLive .ncTrack i{display:block;background-color:#138961;height:100%;border-radius:inherit}
.ncSalesLive .ncDialog{position:fixed;inset:auto 0 0;margin:0 auto;max-height:88dvh;overflow:auto;overscroll-behavior:contain;width:min(100%,650px);max-width:100vw;border-radius:28px 28px 0 0;padding:14px 16px max(18px,env(safe-area-inset-bottom));border:none;color:var(--ink);font-family:Arabic,system-ui}
.ncSalesLive .ncDialog::backdrop{background:#092a1d70;backdrop-filter:blur(3px)}
.ncSalesLive .ncDialog>.f8bar{font-size:18px;margin-bottom:8px}
.ncSalesLive .ncDialog>.f8bar button{width:44px;border-radius:50%;background:var(--mint)}
.ncSalesLive .f8root .f8link[aria-pressed=true]{background:#e0f4e8}
.ncSalesLive .f8root .f8right{max-width:49vw}
.ncSalesLive .f8root .f8quick button{position:relative}
.ncSalesLive .sales .f8root .f8link>span{min-width:0}
.ncSalesLive .sales .f8root :is(.f8entry,.f8link) small bdi{white-space:normal;overflow-wrap:anywhere}
.ncSalesLive .sales button:focus-visible{outline:3px solid #d9a441;outline-offset:-3px}
@media(max-width:360px){
.ncSalesLive .ncHeader{padding-inline:7px;gap:1px}
.ncSalesLive .ncHeader .ncCaption h1{font-size:16px}
.ncSalesLive .ncBody{padding-inline:10px}
.ncSalesLive .ncNav{margin-inline:4px}
.ncSalesLive .ncNav button{font-size:11.5px}
}
@media(prefers-reduced-motion:no-preference){
.ncSalesLive .ncBody:not([hidden]),.ncSalesLive .ncHeader h1{animation:nc8page var(--dur) var(--ease8) both}
.ncSalesLive .ncDialog[open]{animation:nc8sheet var(--dur) var(--ease8) both}
@keyframes nc8page{from{opacity:.32;transform:translateY(11px)}to{opacity:1;transform:none}}
@keyframes nc8sheet{from{opacity:.32;transform:translateY(100%)}to{opacity:1;transform:none}}
}
@media(prefers-reduced-motion:reduce){.ncSalesLive .sales *,.ncSalesLive .ncBody{animation:none!important;transition:none!important;scale:1!important}}
.ncSalesLive .sales .f8root :is(input,select,textarea),.ncSalesLive .sales .f8root .f8search input,.ncSalesLive .sales .f8root .f8dates input{font-size:16px}
`;
