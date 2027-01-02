// Sales-only surfaces. React owns theme selection and the live values.
export const surfaces = String.raw`
body.sales107{--time102:1}
.refined102{
 --gc:#0c5132;--dark:#063a25;--ink102:#112e22;--muted102:#526d5d;--linen:#f5f7f1;--quiet102:#e9f2e9;--line102:#dce7dc;--shine:#ffe7ab;--r102:23px;--rbtn:16px;
 --hero102:radial-gradient(ellipse at 7% 0%,#a7d67224,transparent 58%),linear-gradient(124deg,#1b603e,#0c452d 55%,#072e21);
 --lift102:0 6px 17px #1a46280e,0 1px 3px #18330d07;--highlight:linear-gradient(112deg,#22693f,#0a482a 74%);--dur102:calc(370ms * var(--time102,1));--ease102:cubic-bezier(.18,.79,.2,1);--family102:ArabicBold,system-ui,sans-serif
}
.o102{--gc:#087567;--dark:#075748;--ink102:#103f36;--muted102:#456866;--linen:#f3f9f8;--quiet102:#e5f6f1;--line102:#d7eae5;--shine:#c0f9dc;--r102:19px;--rbtn:14px;
 --hero102:radial-gradient(ellipse at 2% 5%,#8aecaf33,transparent 60%),linear-gradient(124deg,#098676,#066357 54%,#06443f);
 --lift102:0 5px 15px #09483a0e,0 1px 3px #11393506;--highlight:linear-gradient(110deg,#0b8d78,#06665e);
 --dur102:calc(282ms * var(--time102,1));--ease102:cubic-bezier(.2,.87,.23,1.05)
}
.refined102 .nIcon{display:block;flex-shrink:0;pointer-events:none;user-select:none;filter:drop-shadow(0 2px 2px #02291f14)}
.refined102 :is(.cta102,.rail102 button,.blank102,.choose102,.personal102flag){font-family:var(--family102);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;box-sizing:border-box}
@keyframes lift102{from{transform:translate3d(0,8px,0) scale(.989);opacity:.28}to{transform:none;opacity:1}}
@keyframes mark102{0%{transform:rotate(-12deg) translateY(3px) scale(.8)}64%{transform:rotate(3deg) translateY(-1px) scale(1.055)}100%{transform:none}}
@keyframes progress102{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes orb102{0%{transform:scale(.75) rotate(-8deg)}68%{transform:scale(1.12) rotate(3deg)}to{transform:none}}
@keyframes iris102{from{opacity:0;transform:scale(.65)}to{opacity:1;transform:none}}
@keyframes drop102{from{opacity:.15}to{opacity:1}}
.refined102 :is(.cta102,.rail102 button,[data-testid=customer-tools] [role=button],[data-testid=personal-head] [role=button],[data-testid=supervisor-app] [role=button],.blank102 [role=button]){
 touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:scale 145ms var(--ease102),box-shadow 180ms ease
}
.refined102 :is(.cta102,.rail102 button,[data-testid=customer-tools] [role=button],[data-testid=personal-head] [role=button],[data-testid=supervisor-app] [role=button],.blank102 [role=button]):active{scale:.973;transition-duration:68ms}
.refined102 :is(.cta102,.rail102 button):focus-visible{outline:2px solid #cd9839;outline-offset:2px}
.refined102 .nIcon{transition:rotate .22s ease,scale .25s var(--ease102)}
.refined102 :is(button,[role=button]):active .nIcon{rotate:-6deg;scale:.9}
.refined102 [data-testid=stage-track] *{ -webkit-user-select:none}
.refined102 [data-testid=stage-track] [data-place]:not([data-place="0"]) *{pointer-events:none!important}
.refined102 [data-testid=home-stage-frame]{isolation:isolate}
.refined102 :is([aria-label="البطاقة السابقة"],[aria-label="البطاقة التالية"]) svg{transition:translate .24s var(--ease102)}
.refined102 [aria-label="البطاقة السابقة"]:active svg{translate:3px 0}
.refined102 [aria-label="البطاقة التالية"]:active svg{translate:-3px 0}
/* Team compass */
.refined102 [data-testid=orbit-dismiss]{background:linear-gradient(145deg,#001f15a3,#021e18ac)!important;animation:drop102 calc(var(--dur102)*.55) ease-out}
.refined102 [data-testid^="satellite-"]{
 background:linear-gradient(150deg,#fff,#fffdf5)!important;border:1px solid #edd8ab!important;box-shadow:0 6px 19px #031b1654,inset 0 0 0 2px #fff;border-radius:22px!important;
 transition:background-color .15s,box-shadow .16s
}
.o102 [data-testid^="satellite-"]{background:linear-gradient(140deg,white,#ebfff9)!important;border-radius:19px!important;border-color:#94d5bc!important}
.refined102 [data-testid^="satellite-"][data-testid$="-hot"]{background:#ffefc7!important;box-shadow:0 0 0 4px #ffefa73e,0 7px 20px #02170f52}
.o102 [data-testid^="satellite-"][data-testid$="-hot"]{background:#c5f8ee!important;box-shadow:0 0 0 4px #7aecdc63,0 7px 20px #02170f52}
.refined102 [data-testid^=satellite-] .orbIcon{animation:orb102 var(--dur102) var(--ease102) both;margin-block:1px 0}
.refined102 [data-testid^=satellite-members] .orbIcon{animation-delay:calc(var(--dur102)*.09)}
.refined102 [data-testid^=satellite-finance] .orbIcon{animation-delay:calc(var(--dur102)*.18)}
.refined102 [data-testid^=satellite-] [dir=auto]{color:var(--dark)!important;font-size:calc(12px * var(--text102,1))!important;line-height:calc(20px * var(--text102,1))!important}
/* The choice plane is shared by orders, the personal cart and reward filters. */
.rail102{box-sizing:border-box;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));position:relative;isolation:isolate;background:var(--quiet102);gap:3px;padding:4px;border-radius:var(--rbtn);max-width:100%;width:100%;align-items:stretch}
.rail102 button{appearance:none;display:flex;align-items:center;justify-content:center;position:relative;outline-offset:1px;font:700 calc(12px * var(--text102,1))/1.49 var(--family102);border:none;cursor:pointer;background:transparent;margin:0;padding:5px 2px;min-height:44px;min-width:0;color:var(--dark);white-space:normal;z-index:1;transition:color .15s ease,scale .13s ease}
.rail102 button[aria-pressed=true]{color:white;text-shadow:0 1px 2px #001c1830}
.rail102 button:disabled{opacity:.68}
.rail102 .selected102{pointer-events:none;position:absolute;top:0;left:0;border-radius:calc(var(--rbtn) - 4px);background:var(--highlight);box-shadow:0 2px 5px #0f352825,inset 0 1px 0 #ffffff34;z-index:0}
.rail102 .selected102[data-ready]{transition:transform calc(var(--dur102)*.81) var(--ease102),height .18s ease,width .18s var(--ease102)}
.rail102.personal{grid-template-columns:.94fr .9fr 1.25fr}
.rail102.personal button{font-size:calc(13px * var(--text102,1));min-height:44px}
.rail102.orders-state{grid-template-columns:.63fr 1fr 1fr 1.48fr}
.rail102.reward-time{grid-template-columns:1.23fr 1fr 1fr 1fr}
.rail102.reward-kind{grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--line102);background:var(--surface102,#fff)}
.rail102.reward-kind button{font-size:calc(12px * var(--text102,1));line-height:calc(17px * var(--text102,1))}
@media(max-width:359px){.rail102.personal button{font-size:calc(12px * var(--text102,1))}.rail102.orders-state,.rail102.reward-kind,.rail102.reward-time{grid-template-columns:repeat(2,minmax(0,1fr))}}
.refined102 .blank102,.refined102 :is([data-testid=orders-empty],[data-testid=voucher-log-empty]){
 display:flex;flex-direction:column;justify-content:center;align-items:center;gap:7px!important;text-align:center;padding:22px 18px!important;box-sizing:border-box;
 border-radius:var(--r102)!important;box-shadow:var(--lift102);border:1px solid var(--line102)!important;background:linear-gradient(150deg,var(--surface102,#fff),var(--linen))!important;color:var(--ink102)
}
.blank102{animation:lift102 var(--dur102) var(--ease102) both}
.blank102>strong{font-size:calc(18px * var(--text102,1));line-height:1.5}.blank102>span{font-size:calc(14px * var(--text102,1));line-height:1.7;color:var(--muted102);margin-bottom:6px}
.crest102{position:relative;display:grid;place-items:center;isolation:isolate;width:84px;height:76px;margin-bottom:3px}
.crest102:before,.crest102:after{content:'';position:absolute;inset:4px 8px;z-index:-1;border-radius:56% 44% 58% 42%;background:var(--quiet102);rotate:-14deg}
.crest102:after{inset:2px 6px;rotate:26deg;background:none;border:1px solid #d5b57678}
.o102 .crest102:after{border-color:#5ac9ab69}
.crest102 img{animation:mark102 calc(1.4*var(--dur102)) var(--ease102) both}
.refined102 :is([data-testid=orders-clear],[data-testid=orders-expand],.blank102 [role=button]){border-radius:var(--rbtn)!important;background:var(--highlight)!important;min-height:44px!important;padding-inline:20px!important;margin-top:3px}
.refined102 :is([data-testid=orders-clear],[data-testid=orders-expand],.blank102 [role=button]) *{color:white!important}
/* Personal purchase */
.refined102 [data-testid=personal-head]{gap:12px!important;padding-bottom:12px!important}
.refined102 [data-testid=personal-intro]:not(:has([role=button])){display:none!important}
.refined102 :is([data-testid=personal-funds],[data-testid=personal-head]>div:has(>[data-testid=funds-value]),[data-testid=capacity-band]){
 isolation:isolate;overflow:hidden!important;background:var(--hero102)!important;color:white;border:0!important;border-radius:var(--r102)!important;
 box-shadow:0 8px 17px #082c2217,inset 0 1px 0 #ffffff26;min-height:126px;padding:17px 18px!important;gap:5px!important
}
.refined102 [data-testid=personal-head]>div:has(>[data-testid=funds-value]) :is([dir],span),.refined102 [data-testid=personal-funds] :is([dir],span){color:#eaf6ed!important}
.personal102flag{font-size:calc(13px * var(--text102,1));line-height:calc(22px * var(--text102,1));display:flex;align-items:center;gap:7px;color:var(--shine)!important;font-weight:bold;max-width:70%;margin-bottom:3px}
.refined102 [data-testid=funds-value]{padding-left:70px;min-height:76px;align-items:center}
.refined102 [data-testid=funds-value]>div>div:last-child{font-size:calc(clamp(23px,7vw,31px) * var(--text102,1))!important;line-height:1.55!important;color:white!important;font-variant-numeric:tabular-nums}
.refined102 [data-testid=personal-head]>div:has(>[data-testid=funds-value])>div:last-child{border-top:1px solid #ffffff30;padding-top:8px;font-size:calc(12.5px * var(--text102,1))!important;line-height:calc(20px * var(--text102,1))!important}
.refined102 [data-testid=self-refresh]{border:1px solid var(--line102)!important;border-radius:var(--rbtn)!important;background:var(--surface102,#fff)!important;min-height:44px!important;gap:9px!important}
.refined102 [data-testid=self-refresh]:before{display:block;content:'↻';font:600 calc(19px * var(--text102,1)) system-ui;color:var(--gc);transition:rotate .46s var(--ease102)}
.refined102 [data-testid=self-refresh]:active:before{rotate:230deg}

/* Customer pricing */
.refined102 [data-testid=customer-tools]{gap:9px!important;animation:lift102 var(--dur102) var(--ease102) both}
.refined102 [data-testid=customer-tools]>:is([data-testid=customer-help],[data-testid=customer-templates]){display:flex!important;width:100%!important;align-self:stretch!important;box-sizing:border-box;flex:0 0 auto!important;min-height:0!important;border-radius:var(--r102)!important;padding:0!important;overflow:hidden!important}
.refined102 [data-testid=customer-help]{background:var(--hero102)!important;color:white;box-shadow:0 5px 13px #092f2614}
.refined102 [data-testid=customer-templates]{background:var(--linen)!important;border:1px solid var(--line102)!important;color:var(--ink102)}
.choose102,.cta102{display:flex;position:relative;align-items:center;justify-content:flex-start;gap:12px;width:100%;padding:16px;text-align:right;min-width:0;isolation:isolate}
[data-testid=customer-templates] .choose102{padding-block:11px}
.choose102 i,.cta102 i{display:block;width:8px;height:8px;border-block-end:2px solid currentColor;border-inline-end:2px solid currentColor;rotate:45deg;opacity:.73;flex-shrink:0;margin-inline-end:5px}
.choose102 .illustration102{width:53px;height:53px;display:grid;place-items:center;position:relative;border-radius:17px;background:#ffffff1a;box-shadow:inset 0 0 0 1px #fff3;flex-shrink:0}
[data-testid=customer-templates] .illustration102{background:var(--surface102,#fff);border:1px solid var(--line102);height:44px}
.choose102 .title102,.cta102 span{flex:1;display:flex;flex-direction:column;gap:3px;min-width:0}
.choose102 strong,.cta102 strong{font-size:calc(16px * var(--text102,1));line-height:calc(24px * var(--text102,1))}
.choose102 span,.cta102 small{font-size:calc(12px * var(--text102,1));line-height:calc(19px * var(--text102,1));color:#f1fff6}
[data-testid=customer-templates] .choose102 span{color:var(--muted102)}
[data-testid=customer-templates] .choose102 strong{font-size:calc(15px * var(--text102,1))}
.refined102 [data-testid=customer-prices]{border-radius:var(--rbtn)!important;padding-inline:12px!important;background:var(--surface102,#fff)!important;border:1px solid var(--line102)!important;gap:8px!important;min-height:56px!important}
.refined102 [data-testid=customer-prices]>:first-child{line-height:calc(20px * var(--text102,1))!important;font-size:calc(13px * var(--text102,1))!important}
.refined102 [data-testid=customer-tools]>div:not([role]){font-size:calc(12.5px * var(--text102,1))!important;line-height:calc(20px * var(--text102,1))!important;color:var(--muted102)!important}
.refined102 [data-testid=customer-help] img,.refined102 .cta102 img{animation:mark102 calc(1.34*var(--dur102)) var(--ease102) both}
.refined102 [data-testid=customer-templates] img{animation:mark102 calc(var(--dur102)*1.3) 50ms var(--ease102) both}
.refined102 [data-testid=customer-help]:before,.refined102 .cta102:before,.refined102 .cta102:after{content:'';position:absolute;left:-42px;top:-42px;width:119px;height:119px;border-radius:50%;border:1px solid #fff2;box-shadow:0 0 0 13px #ffffff07,0 0 0 27px #ffffff06;z-index:-1;pointer-events:none}
.refined102 .cta102{background:var(--hero102);color:white;overflow:hidden;border:0;border-radius:var(--r102);box-shadow:var(--lift102);padding:14px 18px;cursor:pointer;animation:lift102 var(--dur102) var(--ease102) both}
.refined102 .cta102:after{left:28px;top:50px;width:61px;height:61px}
.refined102 [data-testid=reward-heading]{font-size:calc(17px * var(--text102,1))!important;line-height:calc(26px * var(--text102,1))!important}
/* Team workspace */
.refined102 :is([data-testid=sup-heading],[data-testid=supervisor-app]) [data-testid=supervisor-greeting]{font-size:calc(21px * var(--text102,1))!important;line-height:1.55!important;color:var(--ink102)!important}
.refined102 [data-testid=sup-heading]{padding-top:6px!important;padding-bottom:6px!important;border-bottom:1px solid var(--line102)}
.refined102 [data-testid=supervisor-team-close],.refined102 [data-testid=toggle-amounts]{border-radius:15px!important;border:1px solid var(--line102)!important;background-color:var(--surface102,#fff)!important;width:44px!important;height:44px!important}
.refined102 :is([data-testid=team-card],[data-testid=earnings]){border-radius:var(--r102)!important;overflow:hidden!important;box-shadow:var(--lift102)!important;border:1px solid var(--line102);animation:lift102 var(--dur102) var(--ease102)}
.refined102 :is([data-testid=team-card],[data-testid=earnings])>div{border-radius:0!important}
.refined102 :is([data-testid=pane-team-card],[data-testid=pane-earnings]){
 background:var(--hero102)!important;isolation:isolate;gap:12px!important;padding:17px!important;
}
.refined102 :is([data-testid=pane-team-card],[data-testid=pane-earnings])>div:first-child{left:-27px!important;top:-32px!important;opacity:.05!important}
.refined102 :is([data-testid=pane-team-card],[data-testid=pane-earnings])>div:nth-child(3){align-items:center!important}
.canopy102{pointer-events:none;position:absolute;left:17px;top:42px;display:grid;place-items:center;isolation:isolate;width:76px;height:76px}
.canopy102:before,.canopy102:after{content:'';position:absolute;border-radius:58% 42% 60% 40%;inset:-1px;z-index:-1;rotate:34deg;border:1px solid #e8c9864a;background:linear-gradient(130deg,#ffffff1c,#ffffff02)}
.canopy102:after{inset:-6px;background:none;border-color:#fff1;rotate:72deg}
.o102 .canopy102:before{border-color:#9af7df6e;border-radius:42% 58% 40% 60%}
.canopy102.funds{top:14px;left:10px;scale:.78}
.canopy102.net{top:36px;scale:.85}
.canopy102 .nIcon{animation:mark102 calc(var(--dur102)*1.34) var(--ease102) both}
.refined102 [data-testid=pane-team-card]>[data-testid=team-identity]{padding-left:86px!important}
.refined102 [data-testid=pane-team-card] [role=heading]{font-size:calc(clamp(20px,6.2vw,26px) * var(--text102,1))!important;line-height:1.56!important}
.refined102 [data-testid=earnings-net]>div:not(:last-child){padding-left:72px!important}
.refined102 [data-testid=earnings-net]>div:last-child{font-size:calc(clamp(23px,6.8vw,30px) * var(--text102,1))!important;line-height:1.62!important;font-variant-numeric:tabular-nums;letter-spacing:0!important}
.refined102 [data-testid=earnings-net]{gap:2px!important}
.refined102 [data-testid=expected102]{border:1px solid var(--line102);background:var(--linen)!important;border-radius:var(--rbtn)!important}
.refined102 :is([data-testid=earnings-open],[data-testid=statement-open],[data-testid=edit-name],[data-testid=edit-code],[data-testid=team-card] [role=button]){border-radius:var(--rbtn)!important;min-height:44px!important}
.refined102 [data-testid=team-card] [role=button]:not([data-testid=edit-name],[data-testid=edit-code]){min-height:45px!important}
.refined102 :is([data-testid=edit-name],[data-testid=edit-code],[data-testid=statement-open]){background:var(--quiet102)!important;border:1px solid var(--line102)}
.refined102 [data-testid=earnings-open]{background:var(--highlight)!important}
.refined102 [data-testid=team-pricing-open],.refined102 [data-testid=team-request-open],.refined102 [data-testid=points-entry]{border-radius:var(--rbtn)!important;border-color:var(--line102)!important;box-shadow:var(--lift102)!important}
.ratio102{box-sizing:border-box;display:flex;direction:rtl;width:100%;height:4px;max-width:118px;background:#ffffff30;overflow:hidden;border-radius:4px;margin-top:3px;align-self:flex-end}
.ratio102 i{display:block;height:100%;border-radius:4px;background:var(--shine);transform-origin:right;animation:progress102 calc(1.44*var(--dur102)) var(--ease102) both}
.slim102{align-self:flex-end;margin-bottom:3px;max-width:104px}
.refined102 [data-testid=capacity-band]{min-height:90px;padding:12px 15px!important;animation:lift102 var(--dur102) var(--ease102) both}
.refined102 [data-testid=capacity-band]>div:first-child{padding-right:44px;align-items:flex-end!important}
.refined102 [data-testid=capacity-band]>div:first-child>div:not(.ratio102){color:#fff!important}
.refined102 [data-testid=team-capacity-count]{font-size:calc(21px * var(--text102,1))!important;line-height:calc(30px * var(--text102,1))!important;font-variant-numeric:tabular-nums}
.peopleGroup102{position:absolute;right:0;top:10px;animation:mark102 var(--dur102) var(--ease102)}
.refined102 [data-testid=team-invite]{background:#faf6e9!important;border-radius:var(--rbtn)!important;min-height:44px!important}
.refined102 [data-testid=team-pending-shortcut]{border-radius:var(--rbtn)!important;border:1px solid var(--line102)!important;background:var(--surface102,#fff)!important;min-height:44px!important}
.refined102 [data-testid=team-pending-shortcut]:before{content:'';width:7px;height:7px;display:block;background:#b88536;border-radius:50%;box-shadow:0 0 0 4px #b885361b;margin-inline:8px;animation:iris102 var(--dur102) var(--ease102)}
.refined102 :is([data-testid=team-search],[data-testid=reward-search]){font-size:calc(14px * var(--text102,1))!important;min-width:0}
.refined102 [data-testid=supervisor-app] div:has(> input:is([data-testid=team-search],[data-testid=reward-search])){border-color:var(--line102)!important;border-width:1px!important;background:var(--surface102,#fff)!important;border-radius:var(--rbtn)!important;min-height:48px!important}
.refined102 [data-testid=supervisor-app] div:has(> input:focus){box-shadow:0 0 0 3px #14a9831f;border-color:var(--gc)!important}
.refined102 [data-testid=roster102]{background:var(--surface102,#fff);box-shadow:var(--lift102);border-radius:var(--r102);border:1px solid var(--line102);overflow:hidden;gap:0!important}
.refined102 [data-testid=roster102]>:first-child>div{box-shadow:none!important;border:0!important;border-radius:0!important;gap:7px!important}
.refined102 [data-testid=roster102]>div:nth-child(2){border-top:1px solid var(--line102);padding:7px 10px 9px}
.refined102 [data-testid=initial102]{background:var(--hero102)!important;box-shadow:0 0 0 2px var(--quiet102);margin-inline:2px}
.refined102 [data-testid=initial102] *{color:#fff!important}
.refined102 :is([data-testid=member-gift],[data-testid=member-report],[data-testid=team-filters]){min-height:44px!important;border-radius:13px!important}
.refined102 [data-testid=member-gift]{background:var(--quiet102)!important}
.refined102 :is([data-testid=orders-rule],[data-testid=orders-empty]+div){font-size:calc(12.5px * var(--text102,1))!important;line-height:calc(20px * var(--text102,1))!important}
@media(max-width:350px){
 .refined102 .canopy102{scale:.68;left:4px}.refined102 [data-testid=pane-team-card]>[data-testid=team-identity]{padding-left:63px!important}
 .refined102 [data-testid=capacity-band]{padding-inline:10px!important}.refined102 [data-testid=capacity-band]>div:first-child{padding-right:0}.peopleGroup102{display:none!important}
 .refined102 .choose102{padding-inline:11px;gap:8px}.refined102 .choose102 .title102 span{font-size:calc(11.5px * var(--text102,1))}
}
/* Scope reduced motion to our own effects. Reanimated needs its exit event to
   remove overlays such as the bell hint, including in the night theme. */
@media (prefers-reduced-motion:reduce){
 body.refined102{--dur102:0ms}
 .refined102 [data-testid=customer-templates] img{animation-delay:0s}
 .refined102 :is(.rail102 button,.rail102 .selected102,.cta102,.nIcon,[data-testid^="satellite-"],
  [data-testid=customer-tools] [role=button],[data-testid=personal-head] [role=button],
  [data-testid=supervisor-app] [role=button],.blank102 [role=button],
  [aria-label="البطاقة السابقة"] svg,[aria-label="البطاقة التالية"] svg,
  :is([data-testid=team-capacity],[data-testid=roster102]) :is([role=button],button) svg),
 .refined102 [data-testid=self-refresh]::before{transition:none!important}
}
.personal102flag{direction:rtl;justify-content:flex-start;align-self:flex-end}.personal102flag img{width:18px;height:18px}
.refined102 [data-testid=funds-value]>div>div:first-child{font-size:calc(13px * var(--text102,1))!important}

.refined102 [data-testid=customer-tools] [role=button] *{cursor:pointer}
.refined102 [data-testid=stage-track]>[data-face]{visibility:inherit}
.refined102 [data-testid=stage-track]>[data-face] *{overscroll-behavior-x:none}
.o102{--hero102:radial-gradient(ellipse at 2% 5%,#8aecaf33,transparent 60%),linear-gradient(124deg,#1d775b,#105440 54%,#073e30);--gc:#086148;--highlight:linear-gradient(118deg,#157f5f,#085038)}

.refined102 .cta102{direction:rtl}
.refined102 .cta102 img{filter:drop-shadow(0 3px 4px #0627184d)}
.refined102 [data-testid=team-capacity]>[data-testid=capacity-band]{min-height:94px!important;padding-block:12px!important}
.refined102 :is([data-testid=team-capacity],[data-testid=roster102]) :is([role=button],button) svg{transition:rotate 260ms var(--ease102),scale 260ms var(--ease102)}
.refined102 :is([data-testid=team-capacity],[data-testid=roster102]) :is([role=button],button):active svg{rotate:8deg;scale:.88}
.refined102 [data-testid=supervisor-app] [data-testid^="order-"]>div:first-child{border-radius:var(--r102)!important;border-color:var(--line102)!important;box-shadow:var(--lift102)!important}
.refined102 [data-testid=team-card] [data-testid=team-code-share]{border-radius:14px}

.refined102 [data-testid=stage-track]>[data-face][aria-hidden=true] [role=button]{pointer-events:none!important}
.refined102 .rail102 button{min-height:44px}
@media(min-width:430px){.refined102 .rail102 button{font-size:calc(13px * var(--text102,1))}.refined102 .rail102.personal button{font-size:calc(14px * var(--text102,1))}}
@media(max-width:355px){.refined102 .canopy102.funds{left:2px}.refined102 .canopy102.net{top:29px;left:0}.refined102 [data-testid=funds-value]{padding-left:56px}.refined102 .cta102 small{font-size:calc(11.5px * var(--text102,1))}}
.nct103{position:absolute;inset:0;pointer-events:none;z-index:18;isolation:isolate;direction:rtl;font-family:ArabicBold,Arial,sans-serif;--tdark:#11472f;--tink:#073424;--tmint:#f5fff3;--tgold:#e7bf6b;--tedge:#a4712f;--tstroke:#e6c777;--tcrest:#fff9dd;--tone:#fff6e3;--dur:185ms;--tactive:#ffedbb;--tshadow:#061f18;--spark:#ffde8c}
.o102 .nct103{--tdark:#0e6253;--tink:#074635;--tmint:#edfff8;--tone:#e3f9f0;--tactive:#bcfae2;--tstroke:#b3f1cd;--tcrest:#b3e8cf;--tgold:#b0d7b5;--tedge:#5c946e;--spark:#b9ffdd;--dur:146ms}
.nct103 *{box-sizing:border-box;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.nct103 [hidden]{display:none!important}
.nct103 button{display:block;position:absolute;margin:0;padding:0;appearance:none;color:var(--tdark);border:0;background:transparent;touch-action:none;cursor:pointer;font:700 13px/1.3 ArabicBold,Arial,sans-serif;outline:0}
.nct103 button:focus-visible{outline:3px solid #e4ad43;outline-offset:4px}
.nct103 button *{pointer-events:none}
.tm103-hub{pointer-events:auto;left:var(--hx);top:var(--hy);width:var(--diam);height:var(--diam);z-index:10;transform:translate(-50%,-50%);border-radius:50%;overflow:visible}
.tm103-disc,.tm103-cameo,.tm103-botany,.tm103-sheen{display:block;position:absolute;inset:0;border-radius:50%}
.tm103-disc{background:linear-gradient(147deg,#fff3bf 6%,#ae762e 23%,#f8e49f 45%,#fff5ba 54%,#b47a34 73%,#ffe4a1 94%);box-shadow:0 2px 3px #502d131f,0 5px 13px #153a2332,0 0 0 1px #fff9e4;will-change:transform}
.tm103-cameo{inset:2px;box-shadow:inset 0 0 0 1px #fffef9,inset 0 -3px 6px #92713730;background:radial-gradient(ellipse at 38% 18%,#fffef7,#fff8e4 54%,#ebd59f);overflow:hidden}
.tm103-botany{inset:3px;border:1px solid #dcb66080;background:repeating-conic-gradient(from 25deg,#f9c56427 0deg 5deg,transparent 11deg 23deg)}
.tm103-people{display:block;position:absolute;left:6%;top:5%;width:88%;height:88%;object-fit:contain;filter:drop-shadow(0 1.5px 1.3px #5337102d)}
.tm103-sheen{background:linear-gradient(110deg,transparent 30%,#fff4 44%,#fffc 49%,#fff4 53%,transparent 65%);transform:translateX(-104%);animation:tgleam103 6.7s ease-in-out 2.3s infinite;mix-blend-mode:screen}
@keyframes tgleam103{0%,79%{transform:translateX(-104%)}94%,100%{transform:translateX(104%)}}
.tm103-sprigs{position:absolute;left:50%;bottom:-1%;width:45%;height:22%;transform:translateX(-50%);color:#328655;filter:drop-shadow(0 1px .5px #0e3c2a52)}
.tm103-sprigs svg{position:absolute;bottom:0;right:0;width:54%;height:auto;transform-origin:5% 90%;transform:rotate(11deg);transition:transform .34s cubic-bezier(.15,.83,.3,1)}
.tm103-sprigs svg+svg{left:0;right:auto;transform-origin:95% 90%;color:#7d9d45;transform:scaleX(-1) rotate(11deg)}
.tm103-sprigs svg path:first-child{stroke:#ffffd4;stroke-width:1}
.tm103-show .tm103-sprigs svg{transform:translate(1px,0) rotate(26deg)}
.tm103-show .tm103-sprigs svg+svg{transform:translate(-1px,0) scaleX(-1) rotate(26deg)}
.tm103-pending{position:absolute;top:-3px;right:-5px;display:grid;place-items:center;min-width:21px;height:21px;border-radius:20px;padding:0 4px;color:#fff;font:700 11px/17px ArabicBold,Arial,sans-serif;background:linear-gradient(157deg,#db5838,#ae2716 68%);border:1.75px solid #fff9ea;box-shadow:0 2px 4px #86371e35;font-variant-numeric:tabular-nums;transition:opacity 160ms,transform 200ms}
.tm103-show .tm103-pending{opacity:0;transform:translate(-4px,4px) scale(.5)}
.nct103 .tm103-gauge{position:absolute;inset:-17%;height:134%;width:134%;z-index:0;pointer-events:none;overflow:visible;opacity:0}
.tm103-gauge>circle{fill:none;stroke-width:3.3;stroke-linecap:round}
.tm103-progress{stroke-dasharray:100;stroke-dashoffset:100;filter:drop-shadow(0 0 2px #dbab4188)}
.tm103-word{pointer-events:auto!important;position:absolute;top:calc(100% + 1px);left:50%;width:68px;transform:translateX(-50%);white-space:nowrap;line-height:calc(20px * var(--text102,1));color:var(--tdark);font-size:calc(13px * var(--text102,1));font-weight:700;transition:color .2s,top .25s}
.tm103-show .tm103-word{color:white;top:calc(100% + 9px)}
.tm103-corner .tm103-cameo{background:linear-gradient(145deg,#fffdf5,#f4fff8 52%,#c2e8d2);box-shadow:inset 0 0 0 1px white,inset 0 -2px 6px #11684b29}
.tm103-corner .tm103-disc{background:linear-gradient(136deg,#a4e7bd,#358577 21%,#deefc7 47%,#4fa185 77%,#d1ebbd);box-shadow:0 0 0 2px white,0 3px 9px #0b493633,0 10px 24px #06311e21}
.tm103-corner .tm103-people{top:0%;left:15.5%;width:69%;height:69%}
.tm103-corner .tm103-sprigs,.tm103-header .tm103-word{display:none}
.tm103-corner .tm103-word{width:53px;top:60%;font-size:calc(12px * var(--text102,1));line-height:calc(18px * var(--text102,1));color:#0c4a31}
.tm103-corner .tm103-botany{background:none;border-color:#78c7a670}
.tm103-corner .tm103-pending{top:-1px;right:-3px}
.tm103-header .tm103-pending{height:19px;min-width:19px;font-size:10px;right:-6px}
.nct103 .tm103-shade{position:absolute;inset:0;background:#021f19d9;z-index:1;visibility:hidden;opacity:0;pointer-events:none;touch-action:none}
.tm103-show .tm103-shade{pointer-events:auto}
.tm103-fan{position:absolute;inset:0;z-index:3;visibility:hidden;pointer-events:none}
.tm103-wash{position:absolute;inset:0;background:radial-gradient(ellipse 210px 175px at var(--wash-x) var(--wash-y),#36865269 0%,#3e8c572d 55%,transparent 100%);pointer-events:none}
.tm103-wires{position:absolute;inset:0;overflow:visible;pointer-events:none;fill:none;z-index:1}
.tm103-wires path{stroke-linecap:round}
.tw103-line,.tw103-fire{stroke:var(--tstroke);stroke-dasharray:1;stroke-width:1.5}
.tw103-back{stroke:#001d13;stroke-width:5}
.tw103-fire{stroke:#fffacc;stroke-width:2.55;filter:drop-shadow(0 0 4px #e9c55d)}
.tw103-string{stroke:#fff2af;stroke-width:1.75}
.tw103-bead{fill:#fffef9;stroke:var(--spark);stroke-width:2}
.nct103 .tm103-option{position:absolute;display:block;top:0;left:0;opacity:0;width:var(--bw);height:var(--bh);text-align:center;z-index:4;border-radius:26px;pointer-events:none;transform-origin:50% 50%;will-change:transform,opacity}
.tm103-show .tm103-option{pointer-events:auto}
.tm103-surface{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:inherit;box-shadow:0 9px 20px #000f0b52,inset 0 0 0 1px #ffe9af,inset 0 0 0 3px #fffefc;overflow:hidden;background:radial-gradient(ellipse at 50% 98%,#e9edd6,transparent 68%),linear-gradient(144deg,#fffef9,#fffcf1);transition:box-shadow var(--dur),color var(--dur)}
.tm103-surface:before{content:'';position:absolute;inset:0;border-radius:inherit;background:radial-gradient(ellipse at 46% -5%,#56905e,#11502f 74%);transition:opacity var(--dur);opacity:0}
.tm103-surface b{position:relative;font-size:var(--tmfont);line-height:1.5;white-space:nowrap;font-weight:700;transition:transform var(--dur)}
.tm103-mark{position:relative;display:grid;place-items:center;height:var(--tmbrush);width:var(--tmbrush);border-radius:50%;transition:background var(--dur);background:#fff0}
.tm103-mark img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 2px 2px #062d1430)}
.tm103-on .tm103-surface:before{opacity:1}
.tm103-on .tm103-surface{color:white;box-shadow:0 0 0 2px #ffdf97,0 0 0 5px #ffe69b4d,0 10px 24px #09281955}
.tm103-on .tm103-mark{background:var(--tone)}
.tm103-on .tm103-surface b{transform:translateY(-1px)}
.tm103-follow{position:absolute;width:calc(var(--bw) + 32px);height:calc(var(--bh) + 28px);pointer-events:none;z-index:2;left:0;top:0;opacity:0;border-radius:45px;background:radial-gradient(ellipse closest-side,#ffc453b5,transparent);box-shadow:0 0 28px #ffe4835e,inset 0 0 20px #ffe7a08a}
.tm103-follow i{display:block;position:absolute;top:-5px;left:50%;width:17px;height:17px;transform:translateX(-50%);background:#fff8bc;clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%)}
.tm103-follow i+i{height:8px;width:8px;top:1px;left:63%}
.tm103-hint{position:absolute;z-index:3;font-size:calc(13px * var(--text102,1));line-height:calc(24px * var(--text102,1));color:#ffefbe;text-shadow:0 1px 5px #022516;text-align:center;white-space:nowrap;pointer-events:none;font-weight:700}
.tm103-hint:before,.tm103-hint:after{content:'';display:inline-block;width:4px;height:4px;background:currentColor;opacity:.73;transform:rotate(45deg);margin:0 9px 3px}
.tm103-corner .tm103-option{border-radius:21px}
.tm103-corner .tm103-surface{background:linear-gradient(156deg,#fff,#edf9f2);box-shadow:0 8px 19px #031b1654,inset 0 0 0 1px #9de0c0,inset 0 0 0 3px #fff}
.tm103-corner .tm103-surface:before{background:linear-gradient(153deg,#27866c,#083b31)}
.tm103-corner .tm103-on .tm103-surface{box-shadow:0 0 0 2px #aff9cb,0 0 0 5px #91e9c154,0 10px 22px #031b1654}
.tm103-corner .tm103-follow{background:radial-gradient(ellipse closest-side,#51f2b0d1,transparent);box-shadow:0 0 28px #51f2b057,inset 0 0 20px #83f3bd75}
.tm103-cursor{width:27px;height:27px;position:absolute;top:0;left:0;z-index:12;pointer-events:none;border:1.7px solid #fffc;border-radius:50%;background:#fffcff68;box-shadow:0 0 0 6px #fff4,0 0 0 9px #042c2415}
@media(prefers-reduced-motion:reduce){.nct103 *{animation:none!important;transition:none!important}}

body:has(.nct103.tm103-inrow) [data-testid=team-label103]{opacity:0!important;pointer-events:none!important}
.tm103-hint{width:min(322px,100%);height:54px;padding:15px 0;background:linear-gradient(90deg,transparent,#062f248f 12%,#052c21e6 24% 76%,#062f248f 88%,transparent);-webkit-mask-image:linear-gradient(transparent,#000 27% 73%,transparent);mask-image:linear-gradient(transparent,#000 27% 73%,transparent);text-shadow:0 1px 3px #001e15}



/* Keep ink on an opaque substrate while the icon's setting changes. */
.nc104 .tm103-surface b,.nc104 .tm103-on .tm103-surface b{
  color:#0a3b2a;background:#fffdf4;font:700 var(--tmfont)/1.52 ArabicBold,Arial,sans-serif;
  border-radius:12px;padding:0 8px;transform:none;transition:none;position:relative;
}
.nc104 .tm103-corner .tm103-surface b{color:#093d34;background:#f4fff8}
.nc104 .tm103-surface{gap:1px}
.nc104 .tm103-on .tm103-surface{outline:2px solid var(--tactive);outline-offset:0}
.nc104 .tm103-mark img{transform-origin:50% 70%}

.nc104 .pressure104,.nc104 .contact104{display:block;position:absolute;inset:0;pointer-events:none;border-radius:50%;opacity:0}
.nc104 .pressure104{inset:-1px;border:1px solid var(--tstroke);box-shadow:0 0 15px var(--tstroke),inset 0 0 13px var(--tstroke)}
.nc104 .contact104{mix-blend-mode:screen;z-index:4}
.nc104 .tm103-sprigs svg{transition:none}
.nc104 .tm103-corner .tm103-sprigs{display:block;bottom:15%;width:35%;height:17%;left:50%}
.nc104 .tm103-corner .tm103-sprigs svg{width:53%;right:-70%;rotate:-35deg}
.nc104 .tm103-corner .tm103-sprigs svg+svg{left:-70%;right:auto;rotate:35deg}
.nc104 .tm103-corner .tm103-word{top:59%;font-size:calc(12px * var(--text102,1))}
.nc104 .tm103-corner .tm103-tick circle:nth-child(2){fill:#25ae79}
.nc104 .tm103-corner .tm103-hint{color:#dcffea}
.nc104 .tm103-corner .tw103-string,.nc104 .tm103-corner .tw103-fire{stroke:#ccffec}
.nc104 .tm103-corner .tw103-fire{filter:drop-shadow(0 0 3px #68e4b7)}
.nc104 .tm103-corner .tm103-follow i{background:#e2fff0}
.nc104 .tm103-corner .tm103-leaves path+path{fill:#fff4ab}
.nc104 .tm103-option{border-radius:29% 29% 24% 24%/33% 33% 27% 27%}
.nc104 .tm103-corner .tm103-option{border-radius:22px}
.nc104 .tm103-surface{padding-top:2px;gap:4px;box-shadow:inset 0 0 0 1px #e3c177,inset 0 0 0 3px #fffcf2,0 6px 16px #011b1440;background:linear-gradient(155deg,#fffefa,#fffaea);transition:box-shadow 95ms}
.nc104 .tm103-corner .tm103-surface{background:linear-gradient(165deg,#fff,#e6fff1);box-shadow:inset 0 0 0 1px #a0debc,inset 0 0 0 3px #f8fff8,0 5px 16px #011b143d}
.nc104 .tm103-on .tm103-surface{box-shadow:0 0 0 4px #ffe2a233,0 9px 16px #001c135c}
.nc104 .tm103-corner .tm103-on .tm103-surface{box-shadow:0 0 0 4px #90ffdb42,0 9px 16px #001c135c}
.nc104 .tm103-surface:before{inset:0 0 31% 0;border-radius:0 0 55% 55% / 0 0 15px 15px;background:radial-gradient(ellipse at 50% 119%,#427b4b 0%,#10432c 85%);transition:opacity 120ms}
.nc104 .tm103-corner .tm103-surface:before{background:radial-gradient(ellipse at 50% 118%,#24906f,#073e32);transition-duration:91ms}
.nc104 .tm103-surface b,.nc104 .tm103-on .tm103-surface b{padding:0 1px 1px;line-height:1.41;white-space:nowrap;box-shadow:none;background:transparent;z-index:3}
.nc104 .tm103-corner .tm103-surface b{background:transparent}
.nc104 .tm103-mark{border-radius:50%;width:var(--tmbrush);height:var(--tmbrush);flex:none;transform:translateY(-1px);transition:background .12s,box-shadow .12s}
.nc104 .tm103-on .tm103-mark{box-shadow:inset 0 0 0 1px #ffecad,0 1px 0 2px #fbe0a159,0 3px 8px #01251645;background:linear-gradient(#fffef8,#fcf0cb)}
.nc104 .tm103-corner .tm103-on .tm103-mark{box-shadow:inset 0 0 0 1px #d2ffe3,0 1px 0 2px #aaffcd4f,0 3px 8px #01251645;background:linear-gradient(#fffeef,#ddf7e9)}
.nc104 .part104{position:absolute;inset:2.5%;display:block;pointer-events:none;filter:drop-shadow(0 2px 1.6px #03130d2b)}
.nc104 .part104 img{position:absolute;inset:0;display:block;width:100%;height:100%;filter:none;object-fit:contain}
.nc104 .p0 .glyph104-body{clip-path:polygon(0 0,100% 0,100% 46%,66% 46%,65% 54%,65% 64%,55% 65%,52% 68%,52% 78%,55% 81%,66% 81%,67% 95%,100% 95%,100% 100%,0 100%)}
.nc104 .p0 .glyph104-a{clip-path:polygon(71% 47%,100% 47%,100% 100%,69% 100%,65% 94%,65% 81%,54% 81%,51% 77%,51% 68%,54% 64%,65% 64%,65% 51%);transform-origin:75.5% 72%}
.nc104 .p0:before{content:'';position:absolute;background:linear-gradient(135deg,#0f3920,#041f13);inset:60% 27% 6% 40%;border-radius:1% 83% 19% 23%;box-shadow:inset -1px -1px #b1874b}
.nc104 .p1 .glyph104-body{clip-path:polygon(32% 0,68% 0,66% 32%,63% 42%,58% 47%,69% 57%,76% 75%,76% 100%,23% 100%,23% 74%,30% 56%,42% 47%,36% 41%,34% 31%);z-index:3;transform-origin:50% 87%}
.nc104 .p1 .glyph104-a{clip-path:polygon(0 0,32% 0,34% 31%,36% 41%,42% 47%,30% 56%,23% 74%,24% 100%,0 100%);transform-origin:24% 75%}
.nc104 .p1 .glyph104-b{clip-path:polygon(68% 0,100% 0,100% 100%,76% 100%,76% 75%,69% 57%,58% 47%,63% 42%,66% 32%);transform-origin:76% 75%}
.nc104 .p2{inset:4%}
.nc104 .p2 .glyph104-body{clip-path:polygon(0 19%,23% 19%,23% 30%,71% 30%,71% 18%,100% 18%,100% 100%,0 100%);z-index:1}
.nc104 .p2 .glyph104-a{clip-path:polygon(23% 0,71% 0,71% 31%,23% 31%);transform-origin:48% 30%}
.nc104 .p2 .glyph104-b{clip-path:polygon(100% 50%,100% 74%,64% 74%,56% 70%,55% 60%,60% 51%);transform-origin:97% 60%;z-index:2}
.nc104 .p2 .glow104{display:block;position:absolute;top:-3%;width:48%;height:26%;left:24%;background:linear-gradient(103deg,transparent 28%,#fff5b0 42%,#fff 50%,transparent 65%);opacity:0}
.nc104 .tm103-on .tm103-surface:after{content:'';position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1.4px var(--tgold);pointer-events:none}
.nc104 .tm103-follow{border-radius:50%}
.nc104 .tm103-follow i{top:-1px}
.nc104 .tm103-follow i+i{top:3px}
.nc104 .tm103-cursor{width:24px;height:24px;background:#fffcff3d;border:1.5px solid white;box-shadow:0 0 0 5px #fff3,0 0 0 7px #042c2415}
.nc104 .tm103-corner .tm103-pending{right:-1px}
.nc104 .tm103-hint{font-weight:700}
@media (prefers-reduced-motion:reduce){.nc104 .nct103 *{transition:none!important;animation:none!important}}

.nc104 .heading104{position:relative!important;padding-inline-start:36px!important;box-sizing:border-box}
.nc104 .heading104:before{content:'';position:absolute;top:50%;right:0;transform:translateY(-50%);width:29px;height:29px;background:var(--icon104) no-repeat center/contain;pointer-events:none}
.nc104 .heading104.hide104{opacity:0!important}
.nc104 .flight104{position:fixed;inset:0;z-index:2147482000;pointer-events:none;user-select:none;isolation:isolate;overflow:hidden}
.nc104 .flight104>*{display:block;position:absolute;left:0;top:0;will-change:transform,opacity;pointer-events:none}
.nc104 .flight104 img{width:48px;height:48px;object-fit:contain;filter:drop-shadow(0 3px 4px #0f352742)}
.nc104 .flight104 b{font:700 calc(16px * var(--text102,1))/1.5 ArabicBold,Arial,sans-serif;white-space:nowrap;color:#103a29;background:#fffdf6f5;box-shadow:0 2px 6px #062e1f1f;border-radius:20px;padding:1px 3px}

.nc104 .flight104 img{background:radial-gradient(ellipse,#fffef7 42%,#fffdf2bc 65%,transparent 73%);border-radius:50%}
.nc104 .tm103-corner .tm103-sprigs{bottom:17%;width:31%;height:13%}
.nc104 .tm103-corner .tm103-sprigs svg{right:-85%}
.nc104 .tm103-corner .tm103-sprigs svg+svg{left:-85%;right:auto}
.nc104 .p2:before{content:'';position:absolute;top:10%;left:23.5%;width:47%;height:25%;border-radius:50% 50% 16% 16%;background:linear-gradient(90deg,#c39340,#f7e08b 9%,#b88433 15%,#f0ce84 74%,#bf9137 84%,#f3d37e 92%,#a2712a)}
.nc104 .tm103-header .tm103-sprigs{display:none}

.nc104 .flight104 .haze104{inset:0;position:absolute;pointer-events:none;background:radial-gradient(ellipse at 50% 50%,#11372ef2 0%,#0a261eda 64%,#08241aca 100%);opacity:1;will-change:opacity}
.nc104 .flight104 .fold104{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;background:linear-gradient(155deg,#fffefa,#fffaea);border-radius:24px;box-shadow:inset 0 0 0 1px #e3c177,0 6px 16px #011b1440;font:700 14px/1.4 ArabicBold,Arial,sans-serif;color:#0a3b2a}
.nc104 .flight104 .fold104.original104{background:linear-gradient(165deg,#fff,#e6fff1);box-shadow:inset 0 0 0 1px #a0debc,0 5px 16px #011b143d;border-radius:22px}
.nc104 .flight104 .fold104 img{width:53%;height:53%;object-fit:contain;display:block;background:none;filter:none;border-radius:0}


@keyframes nc105Leaf{0%,52%,100%{scale:1;rotate:0deg}68%{scale:1.021;rotate:-2deg}84%{scale:1.004;rotate:1.2deg}}
@media(prefers-reduced-motion:no-preference){
 .nc105 [data-testid=plus-seated105]{animation:nc105Leaf 4.65s ease-in-out infinite}
 .nc105 .o102 [data-testid=plus-seated105]{animation-duration:3.85s}
}
.nc105 .j102 [data-testid=shell-header]:has([data-testid=plus-orders-seat105]) [data-testid=cart-count]{left:0!important}
.nc105 [data-testid=portal-logo]:has([data-testid=plus-seated105]){clip-path:inset(0 round 25%);-webkit-user-select:none}

.nc106 [data-follow106=yes]{clip-path:var(--clip106)}
.nc106 .nct103[data-follow106=yes]:has(.tm103-hub[aria-expanded=true]),.nc106 .air106[data-follow106=yes]{clip-path:none}
.nc106 .frame106.air106>.frame106{translate:none!important;margin-top:0!important}
.nc106 .frame106{position:absolute;inset:0;pointer-events:none}

.goal107{display:none}
body.sales107{
 --accent107:#bb8130;--rim107:#fbe2a5;--deep107:#133e2d;--tint107:#fff5da;
 --mist107:#f7ecd669;--thin107:#d3ad5c88;--ink107:#154630;
 --lift107:0 8px 17px -10px #092f2260,0 1px 2px #092d1b0e;
 --ease107:cubic-bezier(.21,.78,.2,1);--elastic107:cubic-bezier(.18,.93,.34,1.19);
}
body.sales107.o102{--accent107:#238769;--rim107:#beffdf;--deep107:#005548;--tint107:#e0f9ee;--thin107:#6bb29766;--mist107:#def4eb8c;--ink107:#0b5949}
/* Only a thin reflex and a moving glint are above the live card, never over the shortcut anchors. */
body.sales107 [data-testid=stage-track]{border-radius:inherit}
body.sales107.o102 [data-testid=stage-track]{border-radius:26px 26px 0 0}
body.sales107 :is([data-testid=home-stage-frame],[data-testid=home-stage-frame]>div):has(>[data-testid=stage-track]){
 box-shadow:0 10px 18px -11px #06261382,0 1px 3px #13312220;
}
body.sales107 [data-testid=stage-track]::after,
body.sales107 [data-testid=stage-track]::before{
 content:"";position:absolute;pointer-events:none;inset:0;z-index:7;border-radius:inherit;
}
body.sales107 [data-testid=stage-track]::before{
 background:linear-gradient(120deg,transparent 30%,#fff5cd08 37%,#fff5cd27 47%,#fff7da0a 52%,transparent 62%);
 transform:translateX(-96%);opacity:0
}
body.sales107 [data-testid=stage-track]::after{
 background:radial-gradient(ellipse at 18% -16%,#fff9c028,transparent 46%),linear-gradient(145deg,#fff8eb0e 0%,transparent 33%,transparent 70%,#052d1715 100%);
 box-shadow:inset 0 0 0 1.1px var(--thin107),inset 0 1px 2px #fffad94d,inset 0 -2px 5px #001b181f
}
body.sales107 [data-testid=sales-active] [data-testid=stage-track]:before{animation:light107 calc(1000ms * var(--time102)) var(--ease107) both}
@keyframes light107{0%{transform:translateX(92%);opacity:0}30%,68%{opacity:.93}100%{transform:translateX(-92%);opacity:0}}
body.sales107 [data-testid=stage-track] [data-face]::after{
 content:"";position:absolute;z-index:6;pointer-events:none;width:56%;height:100%;left:0;top:0;background:var(--art107) left bottom/100% 100% no-repeat;opacity:.38;
}
body.sales107.o102 [data-testid=stage-track] [data-face]::after{opacity:.23}
body.sales107.j102 [data-testid=home-stage-frame]>div:has(>[aria-label="البطاقة السابقة"]){
 margin-inline:0;background:linear-gradient(to bottom,#ffffff80,#faffe87a 50%,#ffffff66),#f6f7ee;box-shadow:0 2px 6px #2138220a,inset 0 0 0 1px #cfc99438;border-radius:16px;
}
body.sales107.j102 [data-testid=home-stage] :is([aria-label="البطاقة التالية"],[aria-label="البطاقة السابقة"])::before{
 content:"";position:absolute;inset:6px;border-radius:50%;background:linear-gradient(160deg,#fffffe,#eff3e6);box-shadow:inset 0 0 0 1px #dfe6d6,0 2px 3px #1834170c
}
body.sales107.j102 [data-testid=home-stage] [role=progressbar][aria-label^="البطاقة"]{
 height:3px!important;border-radius:6px;background-color:#e6ecdb!important
}
body.sales107.j102 [data-testid=home-stage] [role=progressbar][aria-label^="البطاقة"]>div{
 background-image:linear-gradient(90deg,#af782e,#efc56f 25%,#296040)
}
body.sales107 [data-testid=home-shortcuts]::before{content:"";pointer-events:none;position:absolute;inset:-1px 0 -3px;border-radius:20px;background:linear-gradient(to bottom,#ffffff22,#fff8);box-shadow:0 3px 7px #052d1607}
body.sales107 :is([data-testid=home-rail-title-offers],[data-testid=rail-title-popular]){color:var(--ink107)!important}
body.sales107 :is([data-testid=home-see-all-offers],[data-testid=see-all-popular])::before{content:"";position:absolute;inset:3px -4px;border-radius:30px;background:var(--mist107);box-shadow:inset 0 0 0 1px #17633612;pointer-events:none}
body.sales107.j102 [data-testid=nc101-nav-light]{box-shadow:inset 0 0 0 1px #e6c77846,inset 0 -3px 7px #f4cf782a}
body.sales107 [data-testid=bottom-navigation] [role=tab][aria-selected=true] [data-testid^="nc101-jewel"]{filter:drop-shadow(0 2px 3px #0e361b29)}
body.sales107 [data-testid=bottom-navigation] [data-testid=nc101-jewel-2]:after{content:"";position:absolute;inset:0 3px;border-radius:50%;background:linear-gradient(125deg,#fff8dc29,transparent 60%);pointer-events:none}
body.sales107 :is([data-testid=shop-add],[data-testid=item-save],[data-testid=team-invite],[aria-label="أضيفي إلى السلة"]){background-image:linear-gradient(169deg,#fff4d519 0%,transparent 58%,#03190e0b 100%);box-shadow:inset 0 1px 1px #fff9e249,var(--lift107)!important}
body.sales107 [data-testid=shop-heart]>div:first-child{box-shadow:0 2px 6px #40240e14,inset 0 1px 0 #fff;transition:background-color .19s,border-color .17s}
body.sales107 [data-testid=shop-heart][aria-selected=true]>div:first-child{box-shadow:0 0 0 3px var(--mist107),0 3px 8px #4c271625,inset 0 0 0 1px #fff8}
body.sales107 [data-testid=category-circles] [aria-selected=true]>div:first-child,body.sales107 [data-testid=products-banner]{box-shadow:var(--lift107)}
body.sales107 [data-testid=selling-modes]{box-shadow:inset 0 1px 3px #082c2310}
body.sales107 [data-testid=cart-count]{box-shadow:0 1px 5px #00281622,inset 0 1px .75px #fffa}
body.sales107 [role=switch]>div:first-child{box-shadow:inset 0 2px 4px #001c141c,inset 0 -1px 0 #ffffff31;transition:background-color .25s,border-color .25s}
body.sales107 [role=switch]>div:first-child>div:first-child{box-shadow:0 1px 4px #00281542,0 2px 6px #3e60201a!important}
body.sales107 [role=switch][aria-checked=true]>div:first-child{background-image:linear-gradient(133deg,#fff2,transparent 60%)}
body.sales107 [aria-label^="الكل ("]{isolation:isolate}
body.sales107.j102 [data-testid=sales-active] button[aria-label*=" ("]:has(>div:nth-child(3):last-child[style*="linear-gradient"])::before{content:"";position:absolute;inset:3px -3px 5px;background:linear-gradient(to top,#f7edce9c,#f7edce33);border-radius:12px;pointer-events:none}
body.sales107 [aria-describedby^=order-summary-]{border-radius:15px}
body.sales107 [data-testid=sales-active] div:has(>[aria-describedby^=order-summary-]){box-shadow:0 5px 15px -6px #123b2721,0 1px 2px #123d2508!important}
body.sales107 [data-testid=sales-active] div:has(>[aria-describedby^=order-summary-])::after{content:"";position:absolute;inset:13px -1px 14px auto;width:3px;border-radius:4px;background:linear-gradient(180deg,var(--thin107),var(--accent107) 55%,var(--thin107));opacity:.58;pointer-events:none}
body.sales107 .tm103-on .tm103-surface{outline:1px solid var(--rim107);outline-offset:3px}
body.sales107 .tm103-on .tm103-mark::after{content:"";position:absolute;inset:-6px;border:1px solid var(--rim107);border-radius:50%;pointer-events:none;animation:team107 .46s var(--ease107) both}
@keyframes team107{0%{opacity:.85;transform:scale(.7)}100%{opacity:0;transform:scale(1.25)}}
/* Goal is bound to the local reward, in the same card and with the same CTA. */
body.sales107 div:has(>.goal107){
 background:radial-gradient(ellipse at 2% 20%,var(--mist107),transparent 64%),linear-gradient(137deg,#fffdfa,#fff)!important;
 border-color:var(--thin107)!important;box-shadow:0 6px 19px -10px #07361e3b!important;
}
body.sales107 div:has(>.goal107)>[dir=auto]{padding-left:78px;text-align:right}
body.sales107 div:has(>.goal107)>[dir=auto]:nth-child(2){
 font-family:ArabicBold!important;color:var(--deep107)!important
}
body.sales107 div:has(>.goal107) [aria-label="متابعة هدفي"]{
 background:var(--highlight)!important;border-color:transparent!important;box-shadow:0 3px 7px #0038181c
}
body.sales107 div:has(>.goal107) [aria-label="متابعة هدفي"] [dir=auto]{color:#fff!important}
body.sales107 div:has(>.goal107) [aria-label="متابعة هدفي"]::after{content:'';border:solid var(--shine);border-width:0 0 1.8px 1.8px;width:7px;height:7px;transform:rotate(45deg);pointer-events:none}
body.sales107 .goal107{width:80px;height:80px;position:absolute;left:15px;top:17px;display:grid;place-items:center;pointer-events:none;font:700 calc(14px * var(--text102,1))/1.1 ArabicBold;direction:ltr;color:var(--deep107);font-variant-numeric:tabular-nums}
.goal107 svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.goal107 .disc107{fill:#fffefa;stroke:var(--thin107);stroke-width:.7px}
.goal107 .trail107{fill:none;stroke:#0d493114;stroke-width:6}
.goal107 .arc107{fill:none;stroke:var(--accent107);stroke-linecap:round;stroke-width:5.5;transform:rotate(-90deg);transform-origin:center}
.goal107 .point107{fill:var(--accent107);stroke:white;stroke-width:1.75}
.goal107 span{display:flex;align-items:center;flex-direction:column;justify-content:center;gap:3px;z-index:1}
.goal107 img{width:27px;height:27px;filter:drop-shadow(0 2px 2px #654c1918);object-fit:contain}
body.sales107 [data-testid=sales-active] .goal107 .arc107{animation:arc107 calc(.88s * var(--time102)) var(--ease107) both}
body.sales107 [data-testid=sales-active] .goal107 .point107{animation:point107 calc(.3s * var(--time102)) calc(.59s * var(--time102)) ease both}
body.sales107 [data-testid=sales-active] .goal107 img{animation:gift107 calc(.68s * var(--time102)) var(--ease107)}
@keyframes arc107{from{stroke-dashoffset:100}}
@keyframes point107{from{opacity:0}}
@keyframes gift107{0%{transform:translateY(4px) scale(.8) rotate(-8deg)}57%{transform:translateY(-2px) scale(1.13) rotate(4deg)}}
@media(max-width:365px){
 body.sales107 .goal107{width:61px;height:61px;top:26px;left:10px;font-size:calc(12px * var(--text102,1))}
 body.sales107 .goal107 img{width:21px;height:21px}
 body.sales107 div:has(>.goal107)>[dir=auto]{padding-left:57px}
 body.sales107 div:has(>.goal107)>[dir=auto]:nth-child(3){font-size:calc(17px * var(--text102,1))!important}
}
.fx107,.fx107 *{box-sizing:border-box;pointer-events:none!important;touch-action:none;user-select:none;position:absolute;display:block;margin:0;padding:0}
.fx107{z-index:30}
.num107 i::before{content:attr(data-glyph)}
.num107{overflow:hidden;white-space:nowrap;direction:ltr;unicode-bidi:isolate}
.num107 i{font:inherit;font-style:normal;text-align:center;inset:0;white-space:nowrap}
body.sales107 .tm103-mark{position:relative}
body.sales107 [data-testid=sales-active] div:has(>input):focus-within{box-shadow:0 0 0 2px #37775626;transition:box-shadow .24s}
body.sales107 .selected102[data-ready]{transition-timing-function:cubic-bezier(.15,.83,.26,1.05)!important}
body.sales107 .ratio102 i{background-image:linear-gradient(90deg,#fff9,var(--shine) 38%,#fff4);box-shadow:0 0 4px var(--shine)}
body.sales107{--art107:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%22230%22%20height%3D%22240%22%20viewBox%3D%220%200%20230%20240%22%20preserveAspectRatio%3D%22none%22%3E%3Cg%20fill%3D%22none%22%20stroke%3D%22%23f3e5a1%22%20stroke-width%3D%22.89%22%3E%3Cpath%20opacity%3D%220.95%22%20d%3D%22M%20-6%20216%20Q%2051%20220%2091%20248%20M%20-7%2033%20Q%2055%2054%2094%20-8%22/%3E%3Cpath%20opacity%3D%220.845%22%20d%3D%22M%20-6%20209%20Q%2052%20213%2094%20244%20M%20-7%2040%20Q%2061%2057%20100%20-8%22/%3E%3Cpath%20opacity%3D%220.74%22%20d%3D%22M%20-6%20202%20Q%2053%20206%2097%20240%20M%20-7%2047%20Q%2067%2060%20106%20-8%22/%3E%3Cpath%20opacity%3D%220.635%22%20d%3D%22M%20-6%20195%20Q%2054%20199%20100%20236%20M%20-7%2054%20Q%2073%2063%20112%20-8%22/%3E%3Cpath%20opacity%3D%220.53%22%20d%3D%22M%20-6%20188%20Q%2055%20192%20103%20232%20M%20-7%2061%20Q%2079%2066%20118%20-8%22/%3E%3Cpath%20opacity%3D%220.42499999999999993%22%20d%3D%22M%20-6%20181%20Q%2056%20185%20106%20228%20M%20-7%2068%20Q%2085%2069%20124%20-8%22/%3E%3Cpath%20opacity%3D%220.31999999999999995%22%20d%3D%22M%20-6%20174%20Q%2057%20178%20109%20224%20M%20-7%2075%20Q%2091%2072%20130%20-8%22/%3E%3Cpath%20d%3D%22M-5%20161%20Q30%20121%2015%2069%20Q20%2085%2048%2073%20Q29%2067%2015%2069%20M15%2069%20Q-8%2043%20-2%2031%20Q18%2046%2015%2069%20M16%20117%20Q18%2094%2032%2091%20Q34%20109%2016%20117%20M12%20128%20Q13%20108%20-6%2092%20Q-3%20116%2012%20128%20M11%20133%20Q31%20139%2040%20122%20Q19%20123%2011%20133%22/%3E%3Ccircle%20cx%3D%2254%22%20cy%3D%2269%22%20r%3D%221.8%22/%3E%3Ccircle%20cx%3D%2223%22%20cy%3D%2256%22%20r%3D%221%22/%3E%3C/g%3E%3C/svg%3E")}
body.sales107 [data-testid=cart-count]{animation:badge107 calc(412ms * var(--time102)) var(--ease107)}
@keyframes badge107{0%{scale:.6}48%{scale:1.15}76%{scale:.965}100%{scale:1}}
body.sales107.j102 [data-testid=home-stage] :is([aria-label="البطاقة التالية"],[aria-label="البطاقة السابقة"])>svg{position:relative;z-index:1}
body.sales107 [data-testid=category-circles] [aria-selected=true]>div:first-child{border-radius:50%}
body.sales107 [data-testid=stage-track] [data-face]::after{
 mask-image:linear-gradient(to bottom,#000 38%,#0007 65%,#0002 79%,#0003 100%);
}
body.sales107 [data-testid=sales-active] [data-testid=stage-track][style*="--tilt107"]::before{
 animation:none;
 transform:translateX(calc(-86% * var(--tilt107)));
 opacity:.77;
}
@media (prefers-reduced-motion: reduce){
 body.sales107 [data-testid=sales-active] :is(.goal107 *,[data-testid=cart-count]),
 body.sales107 [data-testid=sales-active] [data-testid=stage-track]::before,
 body.sales107 .tm103-mark:after{animation:none!important}
}
/* Fit the temporary reward hint next to the floating flower on phones.
   Its original label and tap action stay available to assistive technology. */
@media(max-width:470px){
 body.o102.sales107 [data-testid=portal-capsule][aria-label^="جديد في مكافآتك"]:not(:focus-visible){
   min-width:36px!important;max-width:69px!important;min-height:33px!important;
   justify-content:center;padding-inline:8px!important;gap:4px!important;
 }
 body.o102.sales107 [data-testid=portal-capsule][aria-label^="جديد في مكافآتك"]:not(:focus-visible)>[dir]{display:none}
 body.o102.sales107 [data-testid=portal-capsule][aria-label^="جديد في مكافآتك"]:not(:focus-visible)::after{
  content:"جديد";font:700 12px/1.5 ArabicBold;color:var(--ink107)
 }
 body.o102.sales107 div:has(>.goal107) [aria-label="متابعة هدفي"]{padding-left:45px}
}
@media(max-width:359px){
 body.o102.sales107 [data-testid=portal-capsule][aria-label^="جديد في مكافآتك"]:not(:focus-visible)::after{content:none}
}
body.o102.sales107 [data-testid=sales-active] button[aria-label^="طلب "]:has([data-testid^=order-moment-]){
 box-shadow:0 6px 12px -9px #0e493b46,0 1px 5px #0d433209!important;
 border-color:#cfe4d9!important;
}
body.o102.sales107 [data-testid=sales-active] button[aria-label^="طلب "]:has([data-testid^=order-moment-])::after{
 content:"";position:absolute;inset:18px -1px 18px auto;width:3px;pointer-events:none;border-radius:4px;
 background:linear-gradient(to bottom,#8fd3b24d,#18765e9c,#9cd8b94d)
}
/* Palette-specific fills keep the shared structure and interaction states. */
body.palette107 .nct103:not(.tm103-corner,.tm103-show) .tm103-word{color:var(--gc)}
body.palette107 .rail102 .selected102{background:var(--gc)}
body.palette107 .rail102 button[aria-pressed=true]{color:var(--pressed102);text-shadow:none}
body.palette107 [data-testid=team-invite]{background:var(--quiet102)!important}
body.palette107 [data-testid=home-shortcuts]::before{background:linear-gradient(transparent,var(--surface102))}
body.palette107.j102 [data-testid=home-stage-frame]>div:has(>[aria-label="البطاقة السابقة"]),
body.palette107.j102 [data-testid=home-stage] :is([aria-label="البطاقة التالية"],[aria-label="البطاقة السابقة"])::before{
 background:var(--surface102);box-shadow:inset 0 0 0 1px var(--line102)
}
body.palette107.j102 [data-testid=home-stage] [role=progressbar][aria-label^="البطاقة"]{background-color:var(--alt102)!important}
body.palette107.j102 [data-testid=home-stage] [role=progressbar][aria-label^="البطاقة"]>div{background:var(--gc)!important}
body.palette107 div:has(>.goal107){background:linear-gradient(145deg,var(--surface102),var(--linen))!important}
body.palette107 .goal107 .disc107{fill:var(--surface102)}
body.palette107 .goal107 .trail107{stroke:var(--line102)}
body.palette107.o102 [data-testid=sales-active] button[aria-label^="طلب "]:has([data-testid^=order-moment-]){border-color:var(--line102)!important}
body.palette107.o102 [data-testid=sales-active] button[aria-label^="طلب "]:has([data-testid^=order-moment-])::after{background:var(--gc)}
body.night107 [data-testid^="satellite-"]{background:var(--surface102)!important;box-shadow:0 6px 19px #0006;border-color:var(--line102)!important}
body.night107 [data-testid^="satellite-"][data-testid$="-hot"]{background:var(--quiet102)!important;border-color:var(--gc)!important}
body.night107 :is(.cta102,[data-testid=customer-help]){box-shadow:inset 0 0 0 1px var(--gc)!important}
body.sales107 .rail102 button{overflow-wrap:anywhere}
@media(max-width:430px){
 body.large107 :is(.rail102.orders-state,.rail102.reward-time,.rail102.reward-kind){grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:359px){
 body.large107 .rail102.personal{grid-template-columns:1fr}
}
`;
