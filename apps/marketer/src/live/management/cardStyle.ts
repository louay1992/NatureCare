// The approved two-column account card. Scope every rule to this single web component.
export const cardStyle = `
.ncSalesCard {--cashtint:#ffe19a;min-width:0}
.ncSalesCard button {appearance:none;border:none;background:transparent;cursor:pointer}
.ncSalesCard button:focus-visible {outline:2px solid #ffd98e;outline-offset:-3px}
.ncSalesCard .sales.cash5hero.f8account{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);align-items:stretch;padding:0;position:relative;background:linear-gradient(118deg,#edfadc1c,#e9fee809 77%);border:1px solid #edf9dd38;container-type:inline-size;color:#fffcf3}
.ncSalesCard .sales.f8account.f8wide{grid-template-columns:minmax(0,1fr)}
.ncSalesCard .sales.f8account button{font-family:ArabicBold,review,sans-serif;color:inherit;text-align:center;display:flex;align-items:center;justify-content:center;min-height:44px;padding:0;min-width:0;line-height:1.4}
.ncSalesCard .sales.f8account button:is(.f8heroValue,.p5points){grid-row:1;flex-direction:column;align-self:center;gap:3px;padding:13px 2px;position:relative;color:#fffdf2;border:0;background:transparent}
.ncSalesCard .sales.f8account button.f8heroValue{grid-column:1}
.ncSalesCard .sales.f8account button.p5points{grid-column:2;display:grid;grid-template-columns:auto minmax(0,max-content);align-items:center;column-gap:5px;padding:13px 0;width:100%}
.ncSalesCard .sales.f8account .p5points>svg:last-child{display:none}
.ncSalesCard .sales.f8account .p5points:before{content:"";width:1px;background:linear-gradient(transparent,#fff9d470 38%,#fff9d470 62%,transparent);height:76%;position:absolute;top:12%;right:0}
.ncSalesCard .sales.f8account .p5points:after{content:"";background:#ffe9af;width:5px;height:5px;rotate:45deg;position:absolute;top:calc(50% - 2px);right:-2px}
.ncSalesCard .sales.f8account .p5points>b{grid-column:1/-1;font:26px/1.35 ArabicBold,review;color:var(--cashtint)}
.ncSalesCard .sales.f8account :is(.f8heroValue,.p5points)>span{font:14px/1.5 ArabicBold,review;color:#fffdf4;display:flex;align-items:center;gap:6px}
.ncSalesCard .sales.f8account .p5points>:first-child{width:20px;min-width:20px;height:22px}
.ncSalesCard .sales.f8account button .f8cash{font:clamp(22px,8.3cqi,32px)/1.35 ArabicBold,review;letter-spacing:-.45px;color:white;white-space:nowrap}
.ncSalesCard .sales.f8account button .f8cash small{font-size:13px;font-weight:600;color:#fff6d9}
.ncSalesCard .sales.f8account .f8cardMenu{display:flex;grid-column:1/-1;grid-row:2;border-top:1px solid #fffae635;background:#01190b26}
.ncSalesCard .sales.f8account .f8cardMenu button{flex:1;gap:6px;font-size:13px;color:#fff8e2}
.ncSalesCard .sales.f8account .f8cardMenu button svg{color:var(--cashtint)}
.ncSalesCard .sales.f8account button:active{background:#ffffff14}
.ncSalesCard .sales.f8account .f8cardMenu:before{content:"";width:1px;height:18px;background:#ffffff38;order:1;align-self:center}
.ncSalesCard .sales.f8account .f8cardMenu button:last-child{order:2}
.ncSalesCard .sales .f8root button,.ncSalesCard .sales.f8account button{transition:transform .17s cubic-bezier(.22,.76,.17,1),background-color .19s}
.ncSalesCard .sales .f8root button:active,.ncSalesCard .sales.f8account button:active{transform:scale(.978)}
@media(prefers-reduced-motion:reduce){.ncSalesCard .sales *{animation:none!important;transition:none!important;transform:none!important}}
.ncSalesCard .sales.f8account button .f8cash.f8long{font-size:clamp(18px,7.85cqi,30px)}
.ncSalesCard .sales.f8account button .f8cash.f8large{font-size:clamp(17px,7.1cqi,26px)}
.ncSalesCard .sales.f8account button .f8cash.f8max{font-size:clamp(15px,6.1cqi,24px)}
.ncSalesCard .sales.f8account button.p5points{column-gap:3px}
@container(max-width:300px){
.ncSalesCard .sales.f8account :is(.f8heroValue,.p5points)>span{font-size:12px;gap:4px}
.ncSalesCard .sales.f8account .p5points>:first-child{min-width:16px;width:16px}
}
.ncSalesCard .sales.f8account{border-radius:17px;overflow:hidden}
.ncSalesCard.expanded .sales.f8account {grid-template-columns:minmax(0,1fr)}
.ncSalesCard.expanded .sales.f8account button.p5points {grid-column:1;grid-row:2;display:flex;gap:8px;padding:4px}
.ncSalesCard.expanded .sales.f8account .p5points:before,.ncSalesCard.expanded .sales.f8account .p5points:after{display:none}
.ncSalesCard.expanded .sales.f8account .f8cardMenu {grid-row:3}
.ncSalesCard .sales.f8account button:active{transform:scale(.978)}
@media(prefers-reduced-motion:no-preference){
.ncSalesCard button{transition:transform .17s cubic-bezier(.22,.76,.17,1),background-color .19s}
.ncSalesCard .f8cash{animation:nc8rise .38s cubic-bezier(.2,.76,.21,1) both}
.ncSalesCard.n-original .f8cash{animation-duration:.21s}
@keyframes nc8rise{from{opacity:.35;translate:0 4px}to{opacity:1;translate:0 0}}
}
`;
