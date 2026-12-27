/* The approved V3 plates. The same renderer runs in the web canvas and in the local Android surface. */
export function mountPlates(art,field,onSeen){ const ART = Object.create(null);
/* Painted for a 180-unit square. Each plate is drawn at device density, including the seal's metalwork. */
(()=>{
 const tau=2*Math.PI, {sin,cos,pow,PI}=Math, clamp=x=>Math.min(1,Math.max(0,x)), ease=x=>1-(1-clamp(x))**3;
 let c;
 function grad(g,colors){colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g}
 function linear(x,y,a,b,...colors){return grad(c.createLinearGradient(x,y,a,b),colors)}
 function radial(x,y,r,...colors){return grad(c.createRadialGradient(x,y,0,x,y,r),colors)}
 const metal=(x,y,a,b)=>linear(x,y,a,b,'#9b592d','#f6ca63','#fff9c1','#c28b40','#ffe7a4','#bb6e24','#fff5a8');
 function finish(p,f,s,w=1){if(f){c.fillStyle=f;c.fill(p)}if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke(p)}}
 function path(d,...a){finish(new Path2D(d),...a)}
 function oval(x,y,rx,ry,f,s,w){let p=new Path2D();p.ellipse(x,y,rx,ry,0,0,tau);finish(p,f,s,w)}
 function gem(x,y,r,ice=false){
  oval(x,y,r,r,radial(x-r*.32,y-r*.43,r*1.5,...(ice?['#ffffff','#bbf5ff','#428fb7','#133e58','#d4f7ff']:['#fffce7','#ffe79b','#d49142','#854115','#fff9c8'])),'#ffecb3ac',.45)
 }
 function glow(x,y,r,a='#ffcf5444'){oval(x,y,r,r,radial(x,y,r,a,a.slice(0,7)+'00'))}
 function flash(x,y,r,col='#fffaca'){
  if(r<.1)return;
  glow(x,y,r*1.7,col+'57');c.save();c.translate(x,y);c.scale(r*.73,r);
  path('M0 -1Q.06 -.06 1 0Q.06 .06 0 1Q-.06 .06 -1 0Q-.06 -.06 0 -1',col);c.restore();
 }
 function effect(s){return sin(PI*clamp(s.r/2.35))}
 function start(ctx){c=ctx;c.lineJoin=c.lineCap='round'}
 function rays(x,y,n,r,t,clr='#ffe1a3'){
  for(let i=0;i<n;i++){
   let f=(i*.618+t)%1,a=i*2.39+f*.42,dist=r*(.48+.65*f);
   c.globalAlpha=sin(f*PI)*.92;
   flash(x+cos(a)*dist,y+sin(a)*dist,(i%3===0?5:1.75)*sin(f*PI),clr)
  }c.globalAlpha=1
 }
 function facets(n,outer,inner,colors,edge){
  let p=new Path2D();for(let i=0;i<n*2;i++){
   let a=PI*i/n-PI/2,b=a+PI/n,r=i%2?inner:outer,h=i%2?outer:inner;
   let x=cos(a)*r,y=sin(a)*r,X=cos(b)*h,Y=sin(b)*h;
   path('M0 0L'+x+' '+y+'L'+X+' '+Y+'Z',linear(0,0,x,y,colors[i%colors.length],colors[(i+2)%colors.length],colors[(i+4)%colors.length]),'#fffae65c',.4);
   p.lineTo(x,y)
  }p.closePath();finish(p,null,edge,1)
 }
 ART.stars=(ctx,s)=>{
  start(ctx); let b=effect(s),t=s.t;
  glow(90,86,87,'#d7c36e41');rays(90,89,29,76,t*.09);
  c.save();c.translate(90,89);c.scale(.7+.3*ease(t*1.4),.7+.3*ease(t*1.4));c.rotate(-.8*(1-ease(t/1.5))+.05*sin(.92*t)+b*.14);
  let z=metal(-52,-60,47,63);
  for(let i=0;i<3;i++){c.save();c.rotate(i*PI/3-.5+t*.06+ease(s.r/2.35)*PI*2);oval(0,0,76,40,null,z,.7);gem(76,0,2.7);gem(-76,0,2);c.restore()}
  c.save();c.rotate(PI/8);
  facets(8,53,24,['#c09249','#874017','#ffebac','#bd7a29','#ffe1a4','#87451d'],z);c.restore();
  facets(8,65,21,['#fff4bf','#ae6728','#fbd866','#fffacc','#a95516','#ffeaa4','#ffcb5b','#a7671a'],z);
  oval(0,0,21,21,z,'#8e4d1f',1.1);oval(0,0,17,17,radial(-4,-9,24,'#c2ffb3','#28b584','#075342','#0a322a','#7ffcad'),'#fffabe',1.2);
  facets(8,15.2,10,['#56e4a4b0','#017e6085','#0136276d','#026e4589','#a3eec289','#073513aa'],'#e7ffcf99');flash(-6,-8,8);
  c.restore();flash(90,25,6+4*sin(2.6*t));flash(136,135,5-3*sin(2.6*t));
  if(b>0){
   let u=clamp(s.r/1.7);
   c.save();c.globalAlpha=b;for(let i=0;i<3;i++){let x=s.x+(u-.39)*193+12*i,y=s.y-52*sin(u*PI)+26+10*i;
    let g=linear(x-89,y,x,y,'#ecc25e00','#fff5bf');path('M'+(x-89)+' '+(y+28)+'q45 -32 89 -28',null,g,1.35-i*.3);flash(x,y,12-i*3)
   }c.restore()
  }
 };
 ART.off=(ctx,s)=>{
  start(ctx);let b=effect(s);if(!b)return;
  for(let j=0;j<3;j++){let u=clamp((s.r-.25*j)/1.8);c.globalAlpha=.82*sin(PI*u);
   oval(s.x,s.y,6+u*85,4+u*31,null,'#fff4bf',1.45-1.2*u)}
  glow(s.x,s.y,54*b,'#ffee9945')
 };
 ART.snow=(ctx,s)=>{
  start(ctx);let t=s.t,b=effect(s);
  glow(90,85,85,'#85e8ff72');rays(90,87,15,65,t*.07,'#dbfeff');
  c.save();c.translate(90,86+sin(t*.7)*3-6*b);c.rotate(sin(t*.4)*.078+(ease(s.r/2.35)-1)*tau/3-(1-ease(t/2))*.65);
  let h=metal(-60,-62,61,60);
  for(let i=0;i<6;i++){
   c.rotate(PI/3);c.save();let p=.1+.9*ease((t-i*.075)/.84);c.scale(p,p);
   path('M0 0L-3 -28L-19 -42L-17 -49L-3 -38L-3 -53L-10 -60L0 -74L10 -60L3 -53L3 -38L17 -49L19 -42L3 -28L0 0Z',linear(-10,-50,13,-12,'#dcffff','#8ed8eb','#377792','#e7fff5'),h,1.4);
   path('M0 -1V-72L8 -60L0 -54V-34L17 -47L0 -30Z','#fffdf4bc');
   path('M0 -20V-69M-16 -46L0 -33L16 -46',null,'#ffffff',.9);
   gem(0,-60,3.8,true);gem(0,-76,2.4);gem(0,-31,2.2);
   c.rotate(PI/6);path('M0 -8L-5 -32L0 -46L5 -32Z',linear(-4,-21,5,-21,'#417990','#d8ffff','#7fc2d7'),h,1.2);gem(0,-45,2,true);c.restore()
  }
  facets(6,31,20,['#b1e6fa','#056a91','#d8ffff','#5facd4','#ebfff9','#88cdee'],h);
  oval(0,0,12,12,h);gem(0,0,9.5,true);flash(-4,-4,7);flash(0,-60,4+4*sin(t*2));c.restore();
  if(b>0){c.save();c.globalAlpha=b;rays(s.x,s.y,36,22+clamp(s.r/1.6)*76,s.r*.55,'#ffffff');c.restore()}
 };
 function leaf(x,y,angle,l){
  c.save();c.translate(x,y);c.rotate(angle);c.scale(l,l);
  path('M0 0Q-39 -37 0 -85Q40 -47 0 0Z',linear(-19,-50,18,-41,'#164331','#27826b','#bbefa2','#14895d','#045143'),metal(-10,-30,18,-70),1);
  path('M0 -2Q-4 -46 0 -84Q-25 -37 0 -2','#063e3666');
  path('M0 -2Q-3 -51 0 -79M-2 -34L-13 -50M-1 -48L10 -60M-1 -24L12 -40',null,'#effdafb8',.8);gem(-6,-48,3.3,true);gem(6,-32,2.3,true);c.restore()
 }
 ART.rain=(ctx,s)=>{
  start(ctx);let t=s.t,b=effect(s),bounce=sin(s.r*10)*b;
  glow(89,80,84,'#68e4d432');
  for(let i=0;i<4;i++){let u=(t*.65+i*.25)%1;c.globalAlpha=sin(u*PI)*.66;oval(90,141,12+u*81,3+u*16,null,'#abfff7',1.5-u)}
  c.globalAlpha=1;
  for(let sign of [-1,1]){leaf(90,138,sign*(1.12+b*.22),.93);leaf(90,136,sign*(.73+.06*sin(t+sign)),1.02)}
  c.save();c.translate(90,92+sin(t*1.4)*3-(1-ease(t/.84))*73+12*bounce);c.scale(1+.15*bounce,1-.16*bounce);
  let d='M0 -73C-6 -50 -38 -24 -38 3C-38 54 37 54 37 3C37 -22 5 -51 0 -73Z';
  glow(0,-7,63,'#7cefff61');path(d,radial(-10,6,56,'#1d535acb','#0d889ec9','#46cfcf','#12648c','#6de9ff'),metal(-38,-54,29,26),1.7);
  path('M-34 7C-24 34 21 -10 32 -7Q37 33 0 36Q-25 34 -34 7',linear(-20,17,24,29,'#3fbcbca8','#0a5b74','#54e5c4','#d4fffc'));
  path('M0 -62Q-6 -34 -27 -1Q-34 18 -13 28C-46 17 -31 -15 -19 -31Z',linear(-28,-53,-18,27,'#f8fffe','#80ffff','#065f7799'));
  path('M6 -47Q60 18 5 35Q39 20 24 -9Z','#d4ffff70');
  oval(-21,-14,3,7,'#e6ffffa9');flash(-24,-17,8);gem(17,11,3.3,true);gem(10,18,1.5,true);
  c.restore();
  if(b)for(let i=0;i<3;i++){let u=clamp((s.r-.18*i)/1.85);c.globalAlpha=sin(u*PI);oval(s.x,s.y,u*90,32*u,null,'#bfffff',1.8-u)}
 };
 ART.member=(ctx,s)=>{
  start(ctx); let b=effect(s),t=s.t,p=ease((t-.75)/.48),hit=clamp((t-.27)/.54),lift=ease((t-1.08)/.75);
  glow(90,99,81,'#f3c45f45');rays(90,96,26,70,t*.07+b*.2);
  if(p>0){
   c.save();c.translate(90,93);c.scale(.54+.46*p,.54+.46*p);c.rotate(-.16*(1-p)+b*.1*sin(s.r*7));
   let ring=metal(-45,-48,32,55),jade=linear(-20,-48,37,48,'#24826a','#093e35','#096047','#082d28');
   for(let i of [-1,1]){
    c.save();c.scale(i,1);
    path('M7 43L36 24L60 71L36 65L26 81Z',linear(18,68,47,52,'#ae314b','#ec7e7b','#8b243c','#eb665e'),ring,1.5);
    path('M15 42L30 71M34 33L52 64',null,'#ffe9a7',1);c.restore();
   }
   for(let i=0;i<32;i++){
    c.rotate(tau/32);
    oval(0,-54,8.5,9.3,'#99572a');oval(0,-54,8,8,ring)
   }
   oval(0,0,58,58,ring,'#75441b',1.2);oval(0,0,54,54,jade,'#efc576',1);
   for(let i=0;i<40;i++){c.rotate(tau/40);gem(0,-50,i%5?1.18:2)}
   oval(0,0,45,45,null,ring,1.6);oval(0,0,41,41,null,'#f8cb756e',.7);
   for(let i of [-1,1]){c.save();c.scale(i,1);path('M0 39Q39 30 36 -7',null,ring,1.4);
    for(let j=0;j<7;j++){
     let a=.08+j*.221;
     c.save();c.translate(36*cos(a),36*sin(a));c.rotate(a-.6);
     path('M0 2Q-8 -4 0 -12Q6 -4 0 2',ring);c.restore()
    }c.restore()
   }
   c.textAlign='center';c.direction='ltr';c.font='bold 43px PF,Georgia,serif';c.fillStyle='#061d1a';c.fillText(s.years??'✦',0,14);c.fillStyle=linear(-4,-23,10,16,'#fff0a0','#fffde0','#fbc972','#c88538');c.fillText(s.years??'✦',0,12);
   c.font='bold 11px NC';c.fillStyle='#ffedb9';c.fillText(!s.years?'':s.years===1?'سنة':s.years===2?'سنتان':'سنوات',0,28);
   c.translate(0,-32);facets(5,8,3.8,['#ffefb5','#d28e4b','#fff7a4','#f4bd6d','#fff8d9'],ring);c.restore();
   if(b){for(let j=0;j<11;j++){let u=clamp((s.r-.031*j)/1.94);let a=2.4*j,x=90+70*sin(a)*u,y=92+(48*cos(a)-71)*u+84*u*u;c.globalAlpha=sin(u*PI);flash(x,y,5+3*sin(j))}}
   c.globalAlpha=1;flash(47+80*ease((t-1.57)/1.2),45,9+4*b);
  }
  if(lift<1){
   c.save();c.translate(90,93-175*(1-hit*hit)-lift*215);c.scale(1,1-.08*sin(PI*clamp((t-.78)/.29)));
   oval(0,2,57,20,'#0004');let g=metal(-48,-24,45,0);
   path('M-54 -12Q-55 13 0 13Q55 13 54 -12L46 -25H-45Z',g,'#ffe4a3',1);
   oval(0,-17,50,16,'#994f1d','#edbf68',3);oval(0,-20,42,12,g);
   path('M-26 -21Q-7 -40 -18 -54C-52 -97 52 -97 18 -54Q7 -40 26 -21Q0 -13 -26 -21',linear(-27,0,27,0,'#051c14','#13a773','#075343','#01291a','#25a876'),g,1.2);
   oval(0,-45,15,4,g);c.restore()
  }
 };
 const seed=n=>{let v=sin(n*612.56+39.85)*1342.97;return v-Math.floor(v)};
 ART.field=(ctx,k,s)=>{
  start(ctx);let t=s.t,b=effect(s),snow=k==='snow',rain=k==='rain',n=(rain?39:snow?26:7)*(rain||snow?s.density:1),wind=sin(t*.72)*5+15*b;
  if(snow){
   let g=linear(0,166,0,181,'#efffff','#9fdeff','#2591c7');
   path('M-1 166Q16 162 25 169T56 173T85 176Q98 171 116 177L176 180H-1Z',g);
   path('M303 180Q318 173 330 174Q355 166 364 169V180Z',g);
  }
  for(let i=0;i<n;i++){
   let f=seed(i+4),z=seed(i+195),q=seed(i+221),x=f*384-8,y=z*176;
   if(snow){
    y=((z+(t*(.09+.19*q)))%1)*193-10;
    x+=sin(t*.83+i*.5)*7+wind+sin(y/44+i)*b*25;
    c.globalAlpha=(x>184?.28:.9)*(.5+q*.5);oval(x,y,1.8*q+.64,1.8*q+.64,'#f6ffff');
    if(q>.88)glow(x,y,6,'#efffffab')
   }else if(rain){
    let u=(z+t*(.96+q*1.25))%1;y=u*212-22;x-=y*.286;
    c.globalAlpha=(x>179?.19:.68)*(.56+.44*q);
    let len=8+q*20;path('M'+x+' '+y+'l'+(-.286*len)+' '+len,null,'#b3ecff',.6+q*.63);
    if(u>.84&&q>.48)oval(x,177,(u-.84)*54,1.33,null,'#ccfffd',.7)
   }else if(k!=='off'){
    c.globalAlpha=(x>181?.19:.65);flash(x,y,1.9+1.6*sin(i+2.6*t));
   }
  }c.globalAlpha=1
 };
})();
;
/* A small atelier of Damascene miniatures. All dimensions in the 180-unit artwork. */
(()=>{
const PI=Math.PI,{sin,cos}=Math,tau=2*PI,
 clamp=x=>Math.max(0,Math.min(1,x)),sm=x=>clamp(x)**2*(3-2*clamp(x)),pulse=x=>x<=0||x>=1?0:sin(x*PI)**2,
 brass=['#744520','#e7a848','#fff6bd','#de9839','#955621','#ffe494','#9c672f'],
 wood=['#462718','#9e5e31','#683415','#a8673b','#3e2318'],
 gilt=['#fff9c9','#f5bd56','#ab652a','#eeb350','#fff6c1'],jade=['#021e23','#117862','#4ab599','#096758','#002723'],
 pale='#ffe8a6',warm='#f5b858',ink='#301a14',night='#01362f';
// Retain a single raster per stationary layer, redrawn only at a new pixel scale.
const plates=new Map();
function plate(target,name,render,w=180,h=180){
 const m=target.getTransform(),density=Math.min(3,Math.max(1,Math.ceil(Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d))*2-1e-6)/2));
 let node=plates.get(name);
 if(!node||node.width!==density*w){
  node=document.createElement('canvas');node.width=density*w;node.height=density*h;
  const g=node.getContext('2d');g.scale(density,density);render(g,tools(g));plates.set(name,node)
 }
 target.drawImage(node,0,0,w,h)
}
function tools(c){
 const mix=(g,colors)=>{colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g},
 L=(x,y,a,b,...colors)=>mix(c.createLinearGradient(x,y,a,b),colors.length===1?colors[0]:colors),
 V=(a,b,f=gilt)=>L(0,a,0,b,f),H=(a,b,f=brass)=>L(a,0,b,0,f),
 draw=(fill,stroke,w)=>{if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.lineWidth=w||.75;c.strokeStyle=stroke;c.stroke()}},
 path=(p,f,s,w)=>{const a=typeof p==='string'?new Path2D(p):p;if(f){c.fillStyle=f;c.fill(a)}if(s){c.lineWidth=w||.75;c.strokeStyle=s;c.stroke(a)}return a},
 box=(x,y,a,b,f,s,w)=>{if(f){c.fillStyle=f;c.fillRect(x,y,a,b)}if(s){c.strokeStyle=s;c.lineWidth=w||.75;c.strokeRect(x,y,a,b)}},
 oval=(x,y,r,f,s,w,h=r)=>{c.beginPath();c.ellipse(x,y,r,h,0,0,tau);draw(f,s,w)},
 glow=(x,y,r,k=1,cl='#ffb63d')=>{if(k<=0)return;c.save();c.globalAlpha*=clamp(k);const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,cl);g.addColorStop(.28,cl+'7f');g.addColorStop(1,cl+'00');oval(x,y,r,g);c.restore()},
 at=(x,y,angle,fn,sx=1,sy=sx)=>{c.save();c.translate(x,y);c.rotate(angle);c.scale(sx,sy);fn();c.restore()},
 star=(x,y,r,n=4,f=pale,b=.26,theta=0,s=null,w=.5)=>{if(r<=0)return;c.beginPath();for(let i=0;i<2*n;i++){let a=theta+i*PI/n,d=i%2?r*b:r;c.lineTo(x+d*sin(a),y-d*cos(a))}c.closePath();draw(f,s,w)},
 spark=(x,y,r)=>{if(r<.1)return;glow(x,y,r*3.1,.64);star(x,y,r,4,'#fff7c0',.18);oval(x,y,r*.16,'#fff')},
 dust=(t,r,n=32)=>{for(let i=0;i<n;i++){let a=i*2.399,d=54+(i*17%28),x=90+d*sin(a),y=90+.98*d*cos(a),k=.3+.65*Math.pow(cos(i*7+Math.min(t,3.5)*2),4);if(i%6===0)spark(x,y,(1.5+3*k)*(1+pulse((r-i*.022)/1.1)));else oval(x,y,.42+k*.49,'rgba(255,235,156,'+k+')')}},
 arch=(x,y,w,h)=>new Path2D('M'+(x-w)+' '+(y+h)+' V'+(y+w*1.35)+' Q'+(x-w)+' '+(y+w*.56)+' '+x+' '+y+' Q'+(x+w)+' '+(y+w*.56)+' '+(x+w)+' '+(y+w*1.35)+' V'+(y+h)+'Z'),
 leaf=(x,y,a,l,bright)=>at(x,y,a,()=>{path('M0 0 Q-6 -5 0 -15 Q7 -7 0 0Z',V(-15,0,bright?['#faf1ab','#98b34f','#19724a']:['#a8cd71','#2f8458','#013f3a']),'#ffd97888',.36);path('M0 0 Q2 -6 0 -13',null,'#f9d471bb',.5)},l/15);
 c.lineJoin='round';c.lineCap='round';
 return {L,V,H,path,box,oval,glow,at,star,spark,dust,arch,leaf};
}
// Project a tricolour over a gently corrugated silk surface. The stars share the same warp.
ART.liberation=(c,s)=>{
 const {L,V,H,path,box,oval,glow,at,star,spark,dust,arch,leaf}=tools(c),{t,r}=s;
 const wave=pulse(r/2.39),dawn=sm(t/1.3);
 glow(89,80,85,.39+.22*dawn,'#fdd076');dust(t,r,27);
 plate(c,'street',(c,{path,oval,V,at,H,box,leaf,arch})=>{
 oval(90,147,77,'#001c1a68',null,0,11);
 // Fine rays behind the skyline
 for(let i=-6;i<=6;i++)at(90,100,i*.18,()=>{path('M0 0L-1 -89L1 -89Z',V(-89,0,['#ffeaaa00','#ffeaaa80','#ffeaaa00']))});
 oval(90,75,56,null,'#ffdc8366',.55);oval(90,75,59,null,'#ffdc8366',.5);
 for(let i=0;i<2;i++)at(90,0,0,()=>{
  path('M-28 46H-45V64Q-55 43 -65 64V70H-75V96H-28Z',V(46,96,['#be9955','#015148']),'#eeca87',.55);
  box(-59,37,5,39,H(-59,-54));box(-61,42,9,2,pale);
  path('M-61 36H-52L-56.5 22Z','#074740',warm);oval(-56.5,23,1,warm)
 },i===0?1:-1,1);
 function facade(x,y,sc) {
  at(x,y,0,()=>{
   const p=new Path2D('M-41 0H41V99H-41Z');
   path(p,H(-41,41,['#673e22','#edc282','#aa7046','#e6bc7e','#6b3422']),ink,1.3);
   for(let j=0;j<13;j++)box(-40,3+j*8,80,3.8,'#502f20ac');
   for(let i=-1;i<=1;i++)at(i*24,0,0,()=>{
    path(arch(0,7,10.7,40),'#56331a',pale,1.15);
    const pane=arch(0,10,8.6,35);
    path(pane,'#0c5042',warm,.75);
   });
   box(-41,0,82,14,V(0,14,['#27120ed9','#27120e00']));
   box(-46,-4,92,5,H(-46,46,wood),ink);box(-49,-6,98,2.4,H(-49,49),ink,.4);
   for(let i=-5;i<=5;i++)box(i*8-1.6,0,3.2,4.5,V(0,5,wood),warm,.5);
   box(-45,46,90,16,H(-45,45,wood),ink);
   for(let i=-7;i<=7;i++){const a=i*6;box(a-1,48,2,12,H(a-1,a+1));oval(a,54,1.7,warm)}
   for(let i of [45,59])box(-47,i,94,3.2,V(i,i+3),ink,.8);
   box(-39,63,78,36,'#321c1399');for(let i=-1;i<=1;i++)path(arch(i*23,67,8,31),V(67,99,['#281413','#c47a28','#fff0a0']),warm,1);
  },sc)
 }
 facade(43,60,.765);facade(137,60,.765);facade(90,31,1);
 // A flower box on either side of the balcony, fuller greenery at the base.
 for(const side of [-1,1])at(90,0,0,()=>{
  for(let i=0;i<9;i++)leaf(60,102,-1.3+i*.29,8+4*Math.sin(i*12)**2,i%3);
  for(let i=0;i<4;i++)at(53+i*4.8,96-(i*7%5),i,()=>{
   for(let j=0;j<5;j++)at(0,0,j*tau/5,()=>oval(0,-1.7,1.3,i%2?'#ff8d71':'#fff3c8',ink,.12,1.9));
   oval(0,0,1.1,'#ffb84c')
  });
  for(let i=0;i<11;i++)leaf(57,144,-1+i*.265,13+13*sin(i*8)**2,i%3);
 },side,1);
 });
 for(let [x,y,sc,idx] of [[43,60,.765,0],[137,60,.765,2],[90,31,1,1]]){
  c.save();
  if(idx!==1){c.beginPath();c.rect(idx===0?0:131,0,49,93);c.clip()}
  for(let i=-1;i<=1;i++)at(x+sc*i*24,y,0,()=>{
    const k=idx*3+1+i,lit=sm((t-.05-.12*k)/.46),blaze=pulse((r-.071*k)/.98);
    const pane=arch(0,10,8.6,35);    c.save();c.globalAlpha*=lit;path(pane,V(8,45,['#b65215','#f99f20','#fffaaa','#ffb033']));c.restore();
    path('M-8 26H8M0 11V45M-8 36H8M-8 27Q-3 25 0 20Q3 25 8 27M-6 16L0 22L6 16',null,ink,1.45);
    path('M-6 27V45M6 27V45',null,wood[1],1.3);
    glow(0,33,19,.4*lit+.58*blaze,'#ffcc48');glow(0,32,12,.8*blaze,'#fffabc');
    if(blaze>.02)spark(0,32,6*blaze);
   },sc);
  c.restore()
 }
 const drop=sm((t-1.02)/1.19),flap=pulse((t-1.27)/1.96)+.95*wave;
 if(drop>0){
  c.save();
  const map=(x,y)=>{const q=y/72;return [36+x+q*flap*4*sin(t*5+5*r*wave-q*3),79+y+2.9*sin(x*.122+.26)*(.45+.55*q)+3.5*flap*q*sin(x*.084+q*2.3-7*(t+r*wave))]};
  function stripe(a,b,f,outline=false){
   c.beginPath();for(let x=0;x<=108;x+=2)c.lineTo(...map(x,a));
   for(let x=108;x>=0;x-=2)c.lineTo(...map(x,b));c.closePath();
   if(f){c.fillStyle=f;c.fill()}if(outline){c.strokeStyle=pale;c.lineWidth=1.1;c.stroke()}
  }
  if(drop<1){stripe(0,72*drop);c.clip()}
  stripe(0,72,'#fffefa');stripe(0,24,'#009559');stripe(48,72,'#12171c');
  for(let i=0;i<3;i++){let [x,y]=map(24+i*30,36);star(x,y,10.15,5,'#dc1828',.382)}
  let silk=c.createLinearGradient(36,0,144,0);
  for(let i=0;i<=36;i++){
   let f=sin(i*.367+.8*flap*sin((r*wave+t)*4))+cos(i*.816)*.36;
   silk.addColorStop(i/36,f>0?'rgba(255,255,255,'+.19*f+')':'rgba(0,13,20,'+(-.29*f)+')')
  }
  stripe(0,72,silk,true);
  stripe(0,72,V(79,151,['#1d0a065e','#00000000','#00000000','#fff0ce19','#0000002a']));
  c.restore();
  if(drop<1){c.save();c.globalAlpha*=1-sm((drop-.84)/.16);stripe(Math.max(0,72*drop-3),72*drop+1,H(36,144),true);c.restore()}
 }
 box(35,76,110,3.5,V(76,80),ink);for(let x of [35,145])oval(x,77,3.5,V(73,81),ink);
 spark(35,77,3.6+5*pulse((t-1)/1.5));spark(145,77,3.9+5*pulse((t-1.7)/1.4));spark(125,29,3.5);
 // Doves lift away from the balcony.
 for(let i=0;i<3;i++){let p=clamp((r-i*.18)/1.96);if(!p||p===1)continue;
  const dir=i===1?-1:1;
  at(90+dir*(10+i*8+49*p),84-i*5-80*p,-dir*.36,()=>{
   c.globalAlpha*=Math.min(1,6*p,6*(1-p));const y=-5-6*sin(p*22+i);
   path('M-14 '+y+'Q-6 '+(y-2)+' 0 0 Q6 '+(y-2)+' 14 '+y+' Q6 '+(y+3)+' 1 4L-1 4Q-7 '+(y+3)+' -14 '+y,'#fffbe9','#ffda7c',.65);
  },.9-i*.13);
 }
};
// The pierced brass rail and the eight-point inlay are shared with the prayer window.
function chain(c,q,x,y,h,n=5){
 const {path,oval,V}=q;
 path('M'+x+' '+y+'v'+h,null,V(y,y+h),.65);
 for(let i=0;i<n;i++)oval(x,y+(i+.5)*h/n,1.22,V(y+(i+.5)*h/n-2,y+(i+.5)*h/n+2),ink,.28,1.7)
}
function moon(c,q,x,y,f,a=0){
 q.at(x,y,a,()=>{q.path('M-3 -12C-25 -5 -8 22 10 8C-5 13 -11 -4 -3 -12Z',q.V(-12,11),pale,.65);q.star(2,-3,4.5,5,pale,.39)},f)
}
ART.ramadan=(c,s)=>{
 const q=tools(c),{L,V,H,path,box,oval,glow,at,star,spark,dust,arch}=q,{r,t}=s;
 const turn=(s.x>90?-1:1),sway=.29*cos(4.6*t)*(1-sm(t/2.84))+.335*sin(5*r)*(1-sm(r/2.38))*turn;
 const fire=sm((t-.2)/.88),touch=pulse(r/1.82),warmth=.76+.24*(s.night===false?0:1);
 glow(90,91,84,.58*fire,'#eb9030');dust(t,r,29);
 // Honeycomb carving over the arched opening
 path('M20 69Q25 37 53 24Q77 16 90 6Q103 16 127 24Q155 37 160 69Q153 46 123 34Q103 27 90 17Q77 27 57 34Q27 46 20 69Z',
 H(20,160,jade),'#d4953f',1.2);
 for(let j of [-1,1])at(90,0,0,()=>{
  path('M0 5C28 25 62 16 71 69',null,V(5,69),2);
  for(let i=0;i<9;i++){
   let x=6+6.85*i,y=15+3.6*i+1.6*Math.max(0,i-5)**2;
   star(x,y,3.8-.115*i,4,pale,.56,.14);
  }
  chain(c,q,50,37,29+j*7);
  glow(50,66+j*7,16,.55);
  if(j===1)moon(c,q,51,78,.84,-.25);else star(50,64,8,8,V(56,72),.54,0,pale);
  chain(c,q,66,59,48,7);star(66,110,5.5,4,pale);
 },j,1);
 at(90,10,sway,()=>{
  chain(c,q,0,3,18,3);
  oval(0,22,4.2,null,pale,1.6);
  oval(0,27,3.2,V(24,30),ink,.5);
  // Hammered dome, narrow ribs and a vented crown
  path('M-26 52C-19 34 -7 41 0 26C7 41 19 34 26 52Z',H(-26,26),pale,.95);
  for(let i=-2;i<=2;i++)path('M0 29Q'+(i*9)+' 43 '+(i*9)+' 51',null,i===-1?'#fffbd9':'#8c4817',1.2);
  path('M-24 48H24L34 62H-34Z',H(-24,24,wood),pale,.8);
  for(let j=-3;j<=3;j++)path(arch(j*7.4,51,1.85,7),pale,'#b67a31',.65);
  // Main light well
  path('M-30 62H30L26 119H-26Z',H(-32,32,['#944019','#f9891d','#fff8a0','#fffde2','#ffbc32','#bf5214','#944019']),warm,1);
  path('M-29 63H29L25 118H-25Z',V(63,118,['#97401add','#ff970f66','#ffcd4400','#ff970f66','#a34b18db']));
  for(let j=-1;j<=1;j++){
   let x=j*19;
   at(x,0,0,()=>{
    path('M-9 63H9V84Q7 74 0 72Q-7 74 -9 84Z',H(-9,9,wood),pale,.9);
    path('M-9 118H9V103Q5 110 0 111Q-5 110 -9 103Z',H(-9,9,wood),pale,.9);
    star(0,67,2.4,4,pale);
    star(0,115,2.1,4,pale)
   },1,1)
  }
  for(const x of [-29,-10,10,29]){box(x-2,62,4,56,H(x-2,x+2),ink,.58);for(let y of [65,113])oval(x,y,3.1,V(y-3,y+3),ink,.58,2.2)}
  path('M-31 117H31L22 128H-22Z',H(-31,31,wood),pale,.85);
  for(let i=-3;i<=3;i++)star(i*7,123.4,2.65,4,pale,.58);
  path('M-24 128H24Q22 136 0 141Q-22 136 -24 128Z',H(-24,24),pale,.9);
  for(let [y,w] of [[48,26],[60,34],[117,32],[127,26],[138,8]]){box(-w,y-1,w*2,3.8,H(-w,w),ink,.7);box(-w,y-1,w*2,.68,pale)}
  oval(0,144,3.9,H(-4,4),pale,.5);path('M0 148Q-7 156 0 160Q7 156 0 148Z',H(-4,4),warm);
  glow(0,92,55,(.33+.52*fire+.2*touch)*warmth,'#ff9b17');
  glow(0,92,24,(.15+.65*fire)*warmth,'#fff6b8');
  star(0,92,10+6*touch,8,'#fffbea',.54,0,'#e79529',.9);
  spark(0,92,8*fire+5*touch);spark(-25,59,4.6);spark(24,127,3.6)
 });
 // A fleck of light spills from the brass star, following a looping path.
 const trail=(time,dx,dy)=>{
  if(time<0||time>1.3)return;
  for(let i=9;i>=0;i--){
   let p=clamp(time-i*.018),x=90+dx*p-16*sin(p*PI),y=100+dy*p-23*sin(p*PI),k=pulse((time-i*.018)/1.3);
   if(i)spark(x,y,(2.3-i*.2)*k);else spark(x,y,9*k)
  }
 };
 trail((t-.7)/1.76,53,35);trail(r/1.75,(s.x<90?-1:1)*56,.54*(s.y-90));spark(143,135,4.2*sm((t-1.6)/1.25));
};
// The sides of the lattice unfold on two different hinges. Their pattern is projected onto the sill.
ART.mawlid=(c,s)=>{
 const q=tools(c),{L,V,H,path,box,oval,glow,at,star,spark,dust,arch,leaf}=q,{r,t}=s;
 const lit=sm(t/2.65),beam=35+lit*79,gap=sm(r/.85)*(1-sm((r-1.45)/.91));
 const shape='M36 143V73Q36 43 62 30Q81 20 90 8Q99 20 118 30Q144 43 144 73V143Z';
 glow(90,82,90,.5,'#ffcc6d');dust(t,r,27);
 path(shape,H(36,144),ink,10);path(shape,null,H(36,144),8);path(shape,null,'#683a21',3.6);path(shape,null,pale,1.2);
 c.save();c.clip(new Path2D(shape));
 box(32,8,115,138,V(8,144,['#021d2c','#06735e','#ffba3a','#fff3ad']));
 glow(beam,96,72,.88,'#fff8be');
 // Silhouette seen when the shutters part
 at(90,140,0,()=>{
  for(let i of [-1,1])at(i*30,0,0,()=>{
   box(-3,-48,6,48,H(-3,3,jade),ink);
   box(-6,-47,12,4,V(-47,-43),ink);
   path('M-5 -47Q-4 -57 0 -62Q4 -57 5 -47Z',H(-5,5),ink);
   box(-2,-42,4,5,pale)
  });
  box(-25,-22,50,25,H(-25,25,jade),warm);
  for(let j=-2;j<=2;j++)path(arch(j*9,-19,2.9,19),V(-19,0),ink);
  path('M-24 -23C-31 -49 -8 -44 0 -61C8 -44 31 -49 24 -23Z',H(-24,24,jade),pale,1);
  for(let j=-2;j<=2;j++)path('M0 -59Q'+(j*11)+' -42 '+(j*8)+' -23',null,pale,.85);
  box(-27,-24,54,4,H(-27,27),ink);moon(c,q,1,-68,.52,-.4);spark(4,-69,4.8*gap)
 });
 // Intricate cutwork in each shutter
 function rose(x,y,radius,fill,{at,path,star,V,oval}=q){
  at(x,y,0,()=>{
   for(let j=0;j<8;j++)at(0,0,j*PI/4,()=>{
    path('M0 -4L-4.9 -10L0 -16L4.9 -10Z',fill,'#652e18',1.65);
    path('M0 -4L-4.9 -10L0 -16L4.9 -10Z',null,'#ffdc82',.77);
   });
   star(0,0,6.2,8,V(-6,6),.57,0,ink,.68);oval(0,0,2.2,'#0d6a53',pale,.67)
  },radius/16)
 }
 path('M36 65H144V6H36Z',V(10,65,['#09272a','#098367','#001b25']));
 plate(c,'top',(g,u)=>{for(let j=-2;j<=2;j++)rose(90+23*j,42+7*Math.abs(j),17,'#4ab49c69',u)},160,68);
 path('M36 65H144M36 61H144',null,H(36,144),2.6);
 rose(90,42,22,'#eca339cc');spark(90,42,5.6+6*gap);
 for(let i of [-1,1])at(90+i*54,0,0,()=>{
  plate(c,'shutter',(g,u)=>{
   const {box,star,H,oval}=u;
  box(0,66,54,78,'#83411442');
  for(let j=0;j<=2;j++)for(let m=0;m<=2;m++){
   let x=13.5+27*m,y=79+j*27;
   if(m<2)rose(x,y,13.4,(m+j)%2?'#ffb9314a':'#008e8444',u);
   if(j<2)star(x-13.5,y+13.5,11,8,'#095c50',.54,0,pale,1.4)
  }
  box(51.5,65,2.5,78,H(51,54),ink,.35);oval(48,105,3.2,H(45,51),ink,.66)
  },54,146);
 },-i*(1-.89*gap),1);
 glow(beam,98,56,.74-.64*gap,'#ffbf35');glow(beam,97,26,.77-.67*gap,'#fffaae');c.restore();
 for(let side of [-1,1])at(90,0,0,()=>{
  box(50,64,8,76,H(50,58),ink,.65);
  for(let y of [60,65,132,137])box(47,y,14,4,V(y,y+4),ink,.6);
  for(let j=0;j<7;j++)leaf(59,145,-.12+j*.29,18+7*sin(j*12)**2,!(j%2))
 },side,1);
 box(27,139,126,6,V(139,145),ink);box(32,145,116,5,H(32,148,wood),warm);
 // Broad beams from the grille, with an ornamental reflected star on the floor
 c.save();c.globalAlpha*=.8;for(let i=-3;i<=3;i++)at(beam,98,-i*.17+.15,()=>{
  path('M0 0L-5 68H5Z',V(0,68,['#fffbd9a8','#ffca5266','#ffce5c00']))
 });
 c.restore();
 for(let i=-3;i<=3;i++)at(90+i*17+(beam-90)*.26,157,0,()=>{star(0,0,10,8,'#df9f3566',.6,0,'#fadb8d88',1.25);star(0,0,4,8,'#023c34')},1,.48);
 glow(beam,151,23,.57);spark(beam-5,144,5+3*sin(lit*PI));spark(90,9,5.6);
};
// A broad gilded stroke from the upper horn to the lower. The ornament and ink use
// the same intersecting arcs so that both ends of the crescent taper cleanly.
ART.hijri=(c,s)=>{
 const q=tools(c),{L,V,H,path,box,oval,glow,at,star,spark,dust,arch,leaf}=q,{r,t}=s;
 const p=sm((t-.05)/1.69),lit=sm((t-1.42)/.76),impact=pulse(r/2.39),ang=-.53,R=66,d=31,inner=57,
 a=Math.acos((R**2-inner**2+d*d)/(2*R*d)),b=Math.atan2(R*sin(a),R*cos(a)-d),
 M=[85+d*cos(ang),89+d*sin(ang)],start=ang-a,stop=ang+a-tau,A=v=>start+(stop-start)*v;
 const polar=(a,r)=>[85+r*cos(a),89+r*sin(a)];
 const moon=new Path2D();moon.arc(85,89,R,start,stop,true);moon.arc(...M,inner,ang+b,ang-b+tau);moon.closePath();
 const ray=(z,k=.5)=>{const rho=d*cos(z-ang)+Math.sqrt(inner*inner-d*d*sin(z-ang)**2);return rho+(R-rho)*k};
 glow(84,91,89,.54,'#44b99b');dust(t,r,29);
 const rim=V(14,167,['#efa345','#fff2bc','#b47a2c','#fcd786']);
 oval(85,89,75,null,'#ffe49470',.56);
 for(let i=0;i<60;i++){
  let z=i*tau/60;const [x,y]=polar(z,74.8);
  if(i%5===0)star(x,y,3.8,4,pale,.49,z);else oval(x,y,.62,'#ffe299ad')
 }
 // The little pendant swings independently of the arc.
 at(115,20,.36*sin(r*6.8)*(1-sm(r/2.3))*(s.x>90?-1:1),()=>{
  chain(c,q,0,0,26,4);oval(0,0,2.4,H(-2.4,2.4),pale,.8);
  star(0,34,11.8,8,H(-10,10),.54,0,pale,.8);star(0,34,7,8,'#00644c',.66,0,ink,.5);spark(0,34,4.2+impact*4)
 });
 if(p>0){
  c.save();
  if(p<1){
   c.beginPath();c.moveTo(85,89);c.arc(85,89,78,start,A(p),true);c.closePath();c.clip()
  }
  path(moon,L(21,27,84,150,'#fffaaf','#ecae42','#ffef9d','#c47622','#f7be59','#fff9bd'),pale,1.3);
  c.save();c.clip(moon);
  oval(85,89,62,null,'#8e4c19',.87);oval(85,89,60.8,null,'#fff7b2',1);
  oval(...M,61.1,null,'#ab561b',.97);oval(...M,62.2,null,'#fff8bc',1.25);
  // Engraved repeating lozenges along the arc
  for(let i=1;i<=27;i++){
   const k=i/28,z=A(k),size=R-ray(z,0),[x,y]=polar(z,ray(z));
   if(size>17.5)at(x,y,z,()=>{
    path('M-3.5 0L0 -9L3.5 0L0 9Z','#9c541883','#a36324',.55);
    path('M0 -7L2 0L0 5Z','#fff2ad')
   },(size-17)/24);
   oval(...polar(z,R-2.4),.84,'#fff9c9');
  }
  for(let v of [.225,.36,.5,.64,.775]){
   const z=A(v),[x,y]=polar(z,ray(z)),size=R-ray(z,0),rad=(size-11)*.4;
   star(x,y,rad,8,'#804118',.65,z,pale,1.24);
   star(x,y,rad*.81,8,V(y-rad,y+rad,jade),.69,z,'#ffcb78',.72);
   star(x,y,rad*.55,4,'#ffe5a0',.41,z);
   spark(x,y,rad*pulse((r-v*1.65)/.59))
  }
  c.restore();c.restore();
  const end=A(p);spark(...polar(end,ray(end)),6+4*pulse(p));
  if(p<1)for(let i=0;i<8;i++){let z=A(clamp(p-i*.009));spark(...polar(z,ray(z,.37+.23*sin(i*7))),3-i*.36)}
 }
 // Embossed year with a second ink flash running across the gold after a touch.
 if(lit>0)at(108,93+6*(1-lit),0,()=>{
  glow(0,-2,47,.36*lit+.35*impact,'#ffe295');
  c.globalAlpha*=lit;c.textAlign='center';c.textBaseline='middle';c.direction='ltr';
  c.font='bold 34px Georgia, "Liberation Serif", serif';
  let label=String(s.hijri);
  c.fillStyle='#44240f';c.fillText(label,0,1.9,82);
  c.fillStyle=V(-13,10,['#fffef1','#ffedb2','#ffe08c','#d18e30','#ffe8a0']);c.fillText(label,0,0,82);
  if(impact>0){
   let i=-47+94*sm((r-.4)/1.35);
   c.fillStyle=H(i-21,i+21,['#ffffff00','#fffce7','#ffffff00']);c.fillText(label,0,0,82);
   spark(i,4,impact*4.6)
  }
  path('M-26 20H-7M7 20H26',null,rim,.8);star(0,20,4.1,4,pale,.55);
  for(let j of [-1,1])oval(j*29,20,1.24,pale);
 });
 // Contact sends a star around the outer meridian, then it fades into the top gem.
 if(r<2.39)for(let i=12;i>=0;i--){
  const v=clamp((r-i*.022)/2.12);if(!v||v===1)continue;
  const z=-1.161-2*PI*v;
  spark(...polar(z,75-2*sin(i*.8)),(i?3.5-i*.255:9.5)*Math.min(1,7*v,7-7*v))
 }
};
})();
;
/* Each blossom is articulated around its own origin; no external assets or timers. */
(()=>{
 const {sin,cos,PI}=Math,clamp=x=>Math.min(1,Math.max(0,x)),phase=(x,t,d)=>clamp((x-t)/d),ease=(x,t,d)=>{let p=phase(x,t,d);return (3-2*p)*p*p},pulse=(x,t,d)=>sin(PI*phase(x,t,d)),rad=PI/180;
 const cache=new Map(),fixed=d=>{if(!cache.has(d))cache.set(d,new Path2D(d));return cache.get(d)};
 function tools(c,s){
  function begin(x=0,y=0,a=0,w=1,h=w,alpha=1){c.save();c.translate(x,y);if(a)c.rotate(a*rad);if(w!==1||h!==1)c.scale(w,h);c.globalAlpha*=clamp(alpha)}
  function end(){c.restore()}
  function paint(path,fill,stroke,width=.7){if(fill){c.fillStyle=fill;c.fill(path)}if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(path)}}
  const path=(d,...a)=>paint(typeof d==='string'?fixed(d):d,...a);
  function oval(x,y,w,h,...a){let p=new Path2D();p.ellipse(x,y,w,h,0,0,2*PI);paint(p,...a)}
  function dot(x,y,w,...a){oval(x,y,w,w,...a)}
  const stops=(grad,colors)=>{colors.forEach((v,i)=>grad.addColorStop(i/(colors.length-1),v));return grad};
  const line=(x,y,u,v,...colors)=>stops(c.createLinearGradient(x,y,u,v),colors);
  const ball=(x,y,r,...colors)=>stops(c.createRadialGradient(x,y,0,x,y,r),colors);
  const gold=(x,y,u,v)=>line(x,y,u,v,'#ffe899','#d79438','#ffef9f','#fffad5','#bd6b16','#f5c364');
  const pearl=(x,y,r)=>{dot(x,y,r,ball(x-r*.35,y-r*.38,r*1.35,'#fffffc','#ffecaa','#e4a241','#985214'),'#ffed9b',r*.12);dot(x-r*.36,y-r*.42,r*.27,'#fff')};
  function glow(x,y,r,col='#ffdc6870'){dot(x,y,r,ball(x,y,r,col,col.slice(0,7)+'00'))}
  function star(x,y,z){if(z<.1)return;begin(x,y,0,z);glow(0,0,2.4,'#ffe76874');path('M0 -1.35 Q.06 -.09 .93 0 Q.06 .09 0 1.35 Q-.06 .09 -.93 0Q-.06 -.09 0 -1.35Z','#ffeda9');dot(0,0,.24,'#fff');end()}
  function dust(points){
   for(let i=0;i<27;i++){let a=i*2.39,r=61+14.5*cos(i*27),p=phase(s.t,i/45,2),shine=pulse(s.r,i/32,1.14);
    dot(90+cos(a)*(r+6*shine),90+sin(a)*(r+(1-p)*9)-7*shine,.39+(i%6)*.1+shine*.62,i%3?'#ffe38b95':'#fff7ddcf')}
   points.forEach(([x,y,z],i)=>star(x,y,z*(.95+.49*pulse(s.t,i*.33,1.45)+.84*pulse(s.r,i*.3,1.1))));
  }
  function leaf(x,y,dir,size,k=0,stretch=1) {
   if(size<.02)return;
   begin(x,y,dir,size*stretch,size);
   let g=k===2?line(-8,-28,3,1,'#ffec9e','#e7ab3a','#ab4b17'):k===1?line(4,-32,-4,0,'#e7f68a','#86bc45','#127049','#04553e'):line(7,-31,-4,0,'#a6efaa','#309e65','#006346','#042c2a');
   path('M0 0C-12 -6 -11 -17 0 -32C4 -23 17 -11 0 0Z',g,gold(-7,-27,6,-3),.73);
   path('M0 -31Q-6 -15 0 0C-11 -7 -10 -16 0 -31Z','#d4fff731');
   path('M0 -31Q-5 -14 0 0Q0 -7 4 -14Q1 -10 -1 -6Q-3 -17 0 -31','#ffeca2ba');
   path('M-6 -18L-2 -13L2 -21M-7 -12Q-2 -8 0 -4',null,'#fdf8c181',.42);end()
  }
  function stem(d,w=2,hue='#daad41'){
   path(d,null,'#47281091',w+1.05);path(d,null,hue,w);
   begin(-.3,-.25);path(d,null,'#ffef9d',w*.35);end()
  }
  c.lineJoin=c.lineCap='round';
  return {begin,end,path,dot,oval,line,ball,gold,pearl,glow,star,dust,leaf,stem}
 }
 ART.fitr=(c,s)=>{
  c.save();
  const {begin,end,path,dot,oval,line,ball,gold,pearl,glow,star,dust,leaf,stem}=tools(c,s),{t,r}=s;
  glow(90,85,83,'#b1ce684d');
  dust([[33,51,4],[114,20,3.8],[160,104,4],[28,136,2.7],[127,140,5]]);
  let breeze=pulse(r,0,2.35);
  begin(43,165,3*breeze);c.translate(-43,-165);
  stem('M43 165C86 144 68 111 101 86Q132 63 139 40M75 132Q54 114 60 77M96 91Q96 64 77 41M79 123Q117 125 142 96M90 97Q116 92 137 76M68 145Q39 135 29 99',2.45,'#988133');
  stem('M71 138Q97 145 106 124M76 128Q64 103 29 104M84 108C79 90 72 69 44 59M97 93Q87 44 105 27M127 68Q145 67 152 51',1.25);
  for(const [x,y,a,z,k] of [[58,86,-66,1.38,1],[57,112,-99,1.43,0],[79,119,63,1.9,0],[85,122,103,1.7,1],[72,139,-63,1.32,1],[66,147,98,1.17,0],[129,65,57,1.18,1],[98,68,-7,1.37,0],[115,73,6,1.52,1],[77,63,-29,1.38,0],[57,78,-22,1.52,0],[59,109,-30,1,1],[82,117,6,1.41,1],[106,113,83,1.51,0],[51,130,-28,.96,2],[77,137,123,.81,2]])leaf(x,y,a-5*breeze,z*(.62+.38*ease(t,.03,.69)),k);
  for(const [x,y,a] of [[148,56,35],[103,32,14],[43,59,-43],[28,103,-67],[138,42,19],[104,128,44]]){
    begin(x,y,a);path('M0 0C-6 -3 -5 -14 0 -14Q7 -11 0 0',line(-4,-10,5,-4,'#fff9e2','#fff','#ba9852'),'#fff5b2');path('M-5 -7Q-1 -5 0 -1L4 -6Q3 1 0 3Z','#82a945','#ffdf92',.4);end()
  }
  function flower(x,y,z,offset,delay,index){
   const f=ease(t,delay,.98),p=pulse(r,.13*index,1.34);
   if(f<.95){
    begin(x,y,[-21,36,-47][index]-12*f,z*(1+.58*f),z*(1-.46*f),1-ease(f,.04,.72));
    path('M0 5C-10 -1 -9 -15 -3 -20Q2 -24 5 -17Q12 -4 0 5',line(-7,-12,6,-6,'#ffeeb9','#fffef6','#fff4dc','#daa658'),'#fff3bb',.86);
    path('M-3 -18Q4 -16 2 0Q6 -16 -3 -18','#cdb282');
    path('M-8 -7Q-2 -4 0 0L7 -7Q6 2 0 7Q-5 3 -8 -7Z',line(1,-6,2,7,'#c2e973','#419143','#045136'),'#ffdf95',.72);end()
   }
   begin(x,y,offset-43*(1-f)+p*16,z*(.23+f*.77+p*.074),z*(.23+f*.77+p*.074),ease(f,0,.26));
   glow(0,0,46,'#fff6b8af');
   for(let i=0;i<7;i++){
    let open=ease(t,delay+i*.038,.87);
    begin(0,0,i*(360/7),.56+.44*open,.65+.35*open);
    path('M0 3C-8 -3 -18 -21 -7 -33C-1 -40 16 -34 11 -19C9 -10 3 -2 0 3',line(-1,-33,1,-1,'#fff','#fffeef','#ffe9b7','#c08928'),'#dfba76',.8);
    path('M-5 -33Q-18 -21 -2 -5C-8 -16 0 -24 7 -33Q0 -38 -5 -33','#ffffffaf');
    path('M-4 -28Q-11 -20 -1 -7Q-7 -19 -4 -28M-1 -6Q-3 -17 7 -29Q-4 -19 -1 -6','#c8ae7e44');
    path('M-1 -5Q4 -19 10 -20Q2 -17 -1 -5','#fffffff0');end()
   }
   for(let i=0;i<10;i++){let a=i*.6283;pearl(cos(a)*6.45,sin(a)*6.45,1.91)}pearl(0,0,4.7);star(2,-3,3.45+5*p);end()
  }
  flower(79,48,.85,0,.18,0);flower(125,84,.95,-10,.74,1);flower(61,97,1.13,18,1.22,2);
  if(r<2.4)for(let i=0;i<16;i++){
   let f=phase(r,i*.04,1.72),a=i*2.3999,rho=13+66*f;
   begin(90+rho*cos(a+f),91+rho*sin(a+f),140*i+360*f,1,.6+.4*sin(i+15*f),sin(f*PI));path('M0 0Q-7 -8 -2 -10Q5 -11 0 0',line(1,-10,1,0,'#fff','#ffedc7'),'#ffe5b6',.3);end()
  }
  end();c.restore()
 };
 ART.mother=(c,s)=>{
  c.save();
  const {begin,end,path,dot,oval,line,ball,gold,pearl,glow,star,dust,leaf,stem}=tools(c,s),{t,r}=s;
  let p=ease(t,.1,1.66),wave=pulse(r,.05,1.7);
  dust([[22,67,3.7],[138,31,3],[163,102,4.8],[39,147,3.5],[121,155,2.2]]);
  glow(90,78,79,'#ffad735a');
  begin(84,163,-4*wave);c.translate(-84,-163);
  stem('M84 163Q106 119 92 89M95 128Q139 117 151 64M95 136Q67 110 38 116M95 122Q46 119 24 83',2.7,'#ad8b3c');
  for(const [x,y,a,z,k] of [[46,105,-39,1.4,2],[131,101,28,1.47,2],[86,128,-71,2.54,0],[106,120,56,2,1],[92,138,-76,1.68,1],[94,135,80,2.03,0],[89,147,113,.93,2]])leaf(x,y,a-.07*(1-p)*a,z*(.37+.63*ease(t,0,.78)),k,.88);
  for(let i=0;i<4;i++){pearl(126+i*7,120-i*8,2.3-.17*i);pearl(35+i*6,117+i*4,2.14-.17*i)}
  begin(90,78,-17+8*p+wave*6,1,.96);
  const rose=(i,j,z,rotation)=>{
    let stage=ease(t,.14+i*.169+j*.051,1.08),pp=pulse(r,i*.11,1.17);
    begin(0,0,rotation+19*(1-stage)+pp*8,z*(.42+.58*stage)*(1+.06*pp),z*(.24+.76*stage)*(1+.11*pp));
    path('M-4 9Q-36 -17 -35 -37C-37 -52 -20 -61 0 -59Q33 -62 35 -40C36 -26 23 -4 -4 9Z',line(-4,-60,11,-8,...(i%2?['#ffb49a','#fa4467','#b00b49','#650f38']:['#ffded0','#ff7082','#db2255','#7f0733'])),'#8e173b',1.15);
    path('M-35 -37Q-32 -62 0 -59Q34 -60 34 -41Q19 -56 0 -53Q-20 -51 -35 -37',line(-32,-51,29,-39,'#ff8490','#ffebe1','#ffc3a5','#f95b82'),'#ffd099',.8);
    path('M-35 -37L-17 -49L-7 -12Z','#ffd4c567');
    path('M-17 -49L0 -53L-7 -12Z','#fff2c92c');
    path('M-7 -12L19 -51L32 -42L15 -13Z','#86002255');
    path('M-34 -40Q-5 -70 30 -47',null,'#fff1c8b3',1.2);
    end()
  };
  if(p<1){
   begin(0,0,-12+46*p,1,1,1-p);
   path('M-34 -19L3 -49L34 -24L28 21L0 41L-30 20Z',line(-21,-47,0,21,'#ffd3bf','#ff697c','#c21b4e'),'#ffe099',1.2);
   path('M-34 -19L28 21L0 41Z','#f76571','#ffdcc2');path('M34 -24L-30 20L0 41Z','#ff9e8d','#ffecce');end()
  }
  begin(0,0,0,1,1,ease(t,.16,.53));
  [5,5,4,3,3].forEach((n,i)=>{for(let j=0;j<n;j++)rose(i,j,[1,.79,.585,.406,.235][i],360*j/n+37*i-7*j/n)});
  path('M-8 1Q0 -11 9 -3Q9 9 -2 7Q5 3 2 -1Q-1 -3 -8 1',line(0,-8,3,4,'#ffcb94','#ff4961','#90032d'),'#ffd695',.54);
  star(-33,-39,3.5+5*wave);star(31,20,2.6+3*pulse(r,.58,1));end();end();end();
  if(r<2.4)for(let i=0;i<10;i++){
    let q=phase(r,i*.085,1.58),side=i%2?1:-1,z=.6+.19*(i%3);
    begin(90+side*(42+18*sin(PI*q)+9*cos(5*q+i)),129-109*q-11*cos(i),19*side*cos(i+6*q),z,z,sin(q*PI));
    path('M0 6C-13 -2 -5 -10 0 -4C5 -10 13 -2 0 6Z',line(-5,-6,5,6,'#ffe5bd','#ff7183','#b4073d'),'#ffdda0',.95);end()
  }
  c.restore()
 };
 ART.spring=(c,s)=>{
  c.save();
  const {begin,end,path,dot,oval,line,ball,gold,pearl,glow,star,dust,leaf,stem}=tools(c,s),{t,r}=s;
  const wind=pulse(t,.2,2.4)*sin(t*3.2)+pulse(r,0,2.18)*sin(r*3.5);
  dust([[26,37,3.8],[111,26,4.2],[160,69,2.8],[35,103,4.6],[116,140,3.5]]);
  glow(90,81,75,'#68bf946e');
  stem('M23 162C58 113 99 129 152 85M59 135Q101 150 138 119M62 134Q55 101 31 98M121 105Q148 102 159 88',2.45,'#a86828');
  stem('M52 139Q50 122 22 119M103 137Q127 138 140 126M83 125Q102 120 124 122',1.14);
  for(const [x,y,a,z,k] of [[74,138,78,1.81,0],[64,137,111,1.48,1],[57,136,-41,1.67,1],[94,135,80,1.33,2],[118,108,87,1.52,0],[40,146,-32,1,0],[129,101,47,1.46,1]])leaf(x,y,a-13*wind,z,k,.76);
  for(const [x,y,z] of [[29,100,.67],[27,119,.9],[49,122,.73],[112,122,1],[135,119,.6],[150,87,.86],[128,134,.49],[67,141,.44]]){
    begin(x,y,14*wind+x,z,z);
    for(let i=0;i<5;i++){begin(0,0,i*72);oval(0,-5,3.6,5,line(0,-10,0,-1,'#fff7dd','#ffbba4','#e84a61'),'#ffecb6',.55);end()}pearl(0,0,2.49);end()
  }
  const f=ease(t,0,2.32),u=ease(r,0,2.28),q=sin(u*PI),h=(1-f),dx=clamp((s.x??90)/180)*2-1;
  let x=88-52*h*h+40*h*sin(f*PI*2)+q*(dx*17+20*sin(2*PI*u)),y=101-36*sin(PI*f)-47*h*h-28*q;
  for(let i=0;i<11;i++){let p=phase(t,.08*i,1.12),a=phase(r,.06*i,1.29);if(q)star(80+dx*23*a+28*sin(i*1.83),105-58*a+12*sin(i),3*sin(a*PI));if(h)star(19+68*p+9*cos(i),42+34*p+19*sin(i),3*sin(p*PI))}
  let flight=(h?pulse(t,0,2.65)*1.5:0)+q;
  let flap=.91-(.1+.36*clamp(flight))*(1+sin((h?t:r)*18))*clamp(7*flight);
  let size=.97-.56*h-.24*sin(PI*f)-.25*q;begin(x,y,14+15*sin(6*f)*h+19*q*sin(u*8),size,size);glow(0,-14,64,'#ffec9181');
  for(let side of [-1,1]){
    begin(0,0,0,side*(flap+(side*.057)),1);
    let border=gold(2,-48,42,19);
    path('M0 -7C25 -17 53 -12 47 6Q46 20 34 19Q28 23 25 15Q20 21 18 24Q16 15 11 15Q0 14 0 -7',line(18,-12,28,21,'#13575a','#22878c','#053a3c'),border,1.56);
    path('M5 -4Q31 -10 42 1Q39 18 28 11Q16 12 5 -4',line(10,-6,32,14,'#dc9737','#f7a173','#ffdec1'),'#ffedac',1);
    path('M5 -6Q23 3 28 12Q18 7 11 8M7 -6Q26 -1 38 11',null,border,1.26);
    dot(31,5,5,'#173937',border,1.15);dot(31,5,2.67,'#fff0ae');
    path('M1 -5C4 -29 25 -57 66 -57Q54 -42 62 -29Q59 -23 55 -23Q61 -18 50 -11Q46 -3 26 -6Q13 -8 3 -2Z',line(5,-35,58,-16,'#168e80','#062f33','#102832'),border,1.8);
    path('M4 -7Q19 -44 56 -52Q44 -42 46 -29Q41 -15 4 -7',line(7,-7,42,-52,'#1c7666','#57d2be','#a6f4ce','#ffdc7f'),border,1.12);
    path('M5 -6Q23 -31 46 -29Q35 -9 5 -6',line(8,-6,41,-29,'#114b57','#229ca4','#9ce1d7'),border,.96);
    path('M7 -10Q23 -36 52 -48M12 -14Q25 -31 49 -41M5 -8Q26 -15 42 -26M28 -9Q17 -7 8 -6',null,'#063732',1.19);
    path('M6 -8Q22 -28 40 -32M4 -6Q24 -22 42 -28M32 -27L42 -19',null,border,.86);
    for(let [x0,y0,j] of [[53,-42,2],[52,-35,2.64],[53,-28,3.06],[49,-20,2.1],[43,-15,2.45],[37,-11,1.62],[29,-10,1.22],[43,8,1.2],[22,14,1.4]])pearl(x0,y0,j);
    path('M0 -19Q2 -29 11 -33',null,border,1.02);pearl(11,-33,1.4);end()
  }
  oval(0,-3,3.4,18,line(-3,-8,3,-8,'#49291b','#edbd5b','#543113'),'#ffe68e',.9);
  oval(0,-10,4,8,line(-3,-8,3,-8,'#ffef9d','#57744d','#033536'),'#ffe699',.95);
  pearl(0,-18,3.05);star(-39,-42,3+3*q);star(28,-6,2.6+3*q);
  end();c.restore()
 };
 ART.founding=(c,s)=>{
  c.save();
  const {begin,end,path,dot,oval,line,ball,gold,pearl,glow,star,dust,leaf,stem}=tools(c,s),{t,r}=s;
  let pop=ease(t,0,.59),grow=ease(t,.28,1.34),wave=pulse(r,.04,2.1);
  dust([[30,51,3.5],[149,40,4],[25,116,3.2],[151,119,4]]);
  glow(90,73,80,'#c7e87143');glow(90,144,31,'#ffef8a8b');
  let metal=gold(66,148,114,155);
  oval(90,152,55,10,'#092523b5',gold(37,149,140,152),.83);
  oval(90,151,47,6.6,null,'#d4ab57',.63);oval(90,150,33,4.5,null,'#ebc478',1.13);
  for(const side of [-1,1]){
    begin(90,148,side*(46*pop),side*(1-pop*.2),1-pop*.21);
    path('M0 0Q-16 -5 0 -30Q15 -4 0 0',line(-7,-12,6,-14,'#a86226','#ffce68','#ffefae','#ab6310'),'#ffea9d',.87);
    path('M0 -25Q-5 -3 3 -2',null,'#914913',.83);end()
  }
  begin(90,149,0,.14+.86*grow,.01+.99*grow);c.translate(-90,-149);
  let trunk='M66 150C95 144 80 114 86 99Q90 90 107 75Q86 96 94 118Q94 143 114 149Q95 146 92 141L94 150Q84 146 66 150Z';
  path(trunk,gold(81,117,97,117),'#ffdf84',1.27);
  path('M88 132C99 79 60 108 41 74Q57 91 76 90Q87 100 88 104Q74 65 96 47Q80 66 94 83C104 106 127 89 143 67Q138 96 110 99Q91 100 91 120Z',line(45,76,133,111,'#fff8c2','#d89235','#ffe68d','#b66d24','#ffed95','#d38021'),'#ffe595',.85);
  path('M82 90Q87 98 88 110Q91 86 83 74Q83 82 85 92M94 111Q96 95 118 97Q93 100 94 111M86 97Q72 93 66 86Q78 96 86 97','#865523');
  path('M82 146Q92 141 89 112Q94 141 82 146','#90501a');
  const branches=[
   'M60 89Q43 93 27 82M47 81Q49 59 34 58M71 91Q49 62 68 48M84 91Q79 70 61 65M89 67Q92 50 86 38',
   'M95 97Q113 87 129 95Q144 99 153 85M108 90Q104 55 130 46M88 87Q113 77 103 41M122 91Q116 76 130 66',
   'M67 89Q50 90 42 101M113 85Q132 86 140 59M84 115Q73 104 62 106M94 113Q104 109 118 105'
  ];
  branches.forEach((v,i)=>stem(v,2.48-i*.41,'#c79030'));
  end();
  let leaves=[
   [86,44,5,1.06,1],[86,43,-35,.92,0],[101,52,22,1.13,0],[109,61,44,1.22,1],[74,60,-26,1.13,1],[68,51,-59,.92,2],[68,72,-48,1.14,0],
   [56,70,-58,1.14,1],[47,74,-80,1.13,0],[47,85,-69,1.02,1],[48,88,-97,.97,0],[57,92,-121,1.07,1],[61,83,-10,.85,1],
   [127,61,50,1,0],[119,67,65,1.14,1],[133,77,59,1.12,0],[132,85,79,1,1],[130,95,85,1.16,0],[121,98,118,1.13,1],
   [72,99,-118,.95,0],[87,78,-28,.91,1],[93,75,13,.85,0],[107,78,29,.92,2],[110,89,61,.96,0],[72,89,-23,.65,2],
   [83,113,-124,.84,1],[97,113,117,.75,0],[87,127,-66,.82,0],[95,127,68,.89,1],[102,108,78,.75,2]
  ];
  for(let [x,y,a,z,k] of leaves){
    let h=phase(t,1.08+(126-y)*.009+.09*cos(x),.67),q=pulse(r,(126-y)*.009+.13,.91);
    if(h>0){leaf(x,y,a+16*(1-h)-9*q,z*(1-(1-h)**3+.06*sin(PI*h)+.14*q),k,.88);
     if(q>.01)glow(x+sin(a*rad)*z*22,y-cos(a*rad)*z*22,18*q,'#ffdc647c')}
  }
  for(const [x,y,i] of [[34,99,1],[97,35,3],[59,42,4],[141,67,2],[70,92,3],[125,74,1],[100,59,5],[109,102,4],[52,68,2],[117,43,5]]){
    let f=ease(t,1.85+i*.113,.49),q=pulse(r,i*.2,1.12);if(f>0){glow(x,y,(12+q*7)*f,'#ffdd6487');pearl(x,y,(3.4+q*1.7)*f);star(x-1,y-1,(2.7+q*3)*f)}
  }
  star(88,132,3*grow+5*wave);star(79,98,3*grow+4*wave);star(122,149,2.2+3*wave);c.restore()
 };
})();
;
(()=>{
const {PI:p,cos,sin,abs,pow}=Math,tau=p*2,
 u=(v,a=0,b=1)=>Math.max(0,Math.min(1,(v-a)/(b-a))),
 ease=(v,a,b)=>{v=u(v,a,b);return v*v*(3-2*v)},
 pulse=(v,a,b)=>sin(p*u(v,a,b)),
 q=(v,a,b)=>Math.pow(pulse(v,a,b),2),
 edge='#ffdf8a',hi='#fff9d8',dark='#492315',golds=['#93531b','#ffcf69','#fff9bd','#d79226','#fced99','#9d611c'],jade=['#d9ffd8','#4acb9e','#00775f','#002d2a'],
 paths=new Map();
function brush(c){
 c.lineCap=c.lineJoin='round';
 const scope=(x,y,r,k,h,fn)=>{c.save();c.translate(x,y);if(r)c.rotate(r);c.scale(k,h);fn();c.restore()},
 grad=(g,A)=>{A.forEach((v,i)=>g.addColorStop(i/(A.length-1),v));return g},
 L=(x,y,X,Y,...a)=>grad(c.createLinearGradient(x,y,X,Y),a),
 R=(x,y,r,...a)=>grad(c.createRadialGradient(x,y,0,x,y,r),a),
 gold=(x,y,X,Y)=>L(x,y,X,Y,...golds),
 draw=(P,f,s,w=.7)=>{if(f){c.fillStyle=f;c.fill(P)} if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke(P)}},
 O=(x,y,a,b,f,s,w,r=0)=>{if(a>0&&b>0){const P=new Path2D();P.ellipse(x,y,a,b,r,0,tau);draw(P,f,s,w)}},
 D=(d,f,s,w)=>{if(!paths.has(d))paths.set(d,new Path2D(d));draw(paths.get(d),f,s,w)},
 glow=(x,y,a,rgb='255,194,88',v=.56)=>O(x,y,a,a,R(x,y,a,'rgba('+rgb+','+v+')','rgba('+rgb+',0)')),
 spark=(x,y,a,s=hi,r=0)=>{if(a>.1)scope(x,y,r,a,a,()=>{glow(0,0,1.9);D('M0 -1Q.08 -.08 .76 0Q.08 .08 0 1Q-.08 .08 -.76 0Q-.08 -.08 0 -1',s)})},
 jewel=(x,y,a,pal=golds)=>{O(x,y,a,a,R(x-a*.38,y-a*.48,a*1.52,...pal),edge,.46);O(x-a*.27,y-a*.43,a*.24,a*.14,hi,null,0,-.55)},
 shoot=(x,y,r,k,pal=jade)=>scope(x,y,r,k,k,()=>{
 D('M0 0Q-16 -23 0 -38Q15 -16 0 0',L(-6,-18,8,-20,...pal),'#fada88',.55);
 D('M0 1Q-2 -18 0 -37M-.8 -10L4 -16M-.8 -15L-5 -23M-.7 -21L3 -26',null,'#ffe9a8',.52)
 }),
 halo=(x,y,a,t,r)=>{glow(x,y,a,'123,255,194',.25);
 for(let i=0;i<19;i++){const A=i*2.3999,rad=a*(.78+(i%6)*.04),X=x+cos(A)*rad,Y=y+sin(A)*rad,k=q(t,.11*i,.11*i+1.3)+q(r,.04*i,.04*i+1.5);
 if(i%3===0)spark(X,Y,(3+i%5)+k*5,hi,k*.52);else O(X,Y,.72+k,.72+k,i%2?edge:'#effdc3')}
 },
 base=(x,y,a)=>scope(x,y,0,a,a,()=>{
 O(0,3,70,9,'#001c1888');
 O(0,1,63,5.8,gold(-64,1,64,1));
 O(0,0,62,4.6,L(0,-4,0,5,'#b77937','#f5d894','#ffffc7'),'#fffdd1',.65);
 O(0,-.2,59.7,3.8,L(-60,0,60,0,'#006044','#022b27','#037258'));
 O(0,7,3,1.8,edge);
 });
 return {scope,L,R,gold,O,D,glow,spark,jewel,shoot,halo,base};
}
ART.adha=(c,{t,r})=>{
 c.save();
 const {scope,L,R,gold,O,D,glow,spark,jewel,shoot,halo,base}=brush(c),
 step=ease(t,.05,1.4),stride=sin(step*tau),hop=q(r,.2,1.05),bob=2.8*abs(stride)+15*hop-2*q(r,0,.24),
 turn=ease(t,1.34,2.1),flick=(v)=>q(v,0,.4)-.45*q(v,.4,.72)+.22*q(v,.72,1.06),
 wool=['#fffef4','#fffbe8','#ffe8bf','#c6865a'], skin=['#c67a4d','#924526','#542d21','#351b19'],
 cloud=(x,y,a)=>O(x,y,a,a,R(x-a*.34,y-a*.54,a*1.62,...wool));
 halo(90,85,79,t,r);glow(70,54,55,'255,195,103',.32);
 D('M98 21A49 49 0 1 0 111 99A45 45 0 1 1 98 21',gold(24,18,94,110),edge,.8);
 spark(72,35,7+5*hop);
 base(90,149,1.09);
 for(let i of [-1,1]){shoot(90+i*60,147,i*.41,.79);shoot(90+i*60,147,-i*.58,.56,golds)}
 scope(80-14*(1-step),149-bob,0,1,1,()=>{
 O(2,bob,51-10*hop,4,'#00181083');
 function leg(x,f,far){
 let s=f*stride,dist=Math.max(0,s)*7+hop*3-2.8*abs(stride);
 scope(x+s*5,-dist,s*.1,1,1,()=>{
 D('M-8 -29Q-7 -16 -5 -4Q0 0 6 -4L8 -26Z',far?'#6a3623':L(-6,0,6,0,...skin),'#633c2b');
 D('M-5 -8Q-1 -11 6 -9L8 -2Q2 1 -6 -1Z',L(-6,0,6,0,'#683a21','#291912','#100d10'),dark);
 D('M-6 -9L5 -10',null,edge,.85)
 }) }
 leg(-16,-1,true);leg(33,1,true);
 scope(-41,-45,.33*flick(t-1.6)+.76*flick(r-.17),1,1,()=>{cloud(-10,-5,9);cloud(-6,-3,8)});
 O(1,-47,44,32,R(-8,-61,56,...wool));
 leg(-32,1);leg(20,-1);
 for(let i=0;i<14;i++){const a=i*tau/14;cloud(cos(a)*35,-49+sin(a)*24,11+(i*3%4))}
 O(0,-50,37,27,R(-14,-61,52,...wool));
 O(15,-55,19,17,R(21,-62,21,'#93431636','#a96c2400'));
 for(let [x,y,a] of [[-33,-55,9],[-11,-47,8],[-26,-37,6],[4,-34,5],[-11,-66,6]]){
 scope(x,y,0,a/9,a/9,()=>{D('M-6 2C-10 -7 5 -11 7 -2C9 6 0 7 -1 3',null,'#d6995c66',1.25);D('M-6 4Q-9 -4 0 -5',null,'#fffefa',1.7)})}
 O(35,-60,18,19,R(26,-68,34,...wool));
 D('M15 -72Q21 -26 58 -45L55 -53Q28 -40 22 -75Z',L(20,-52,58,-52,'#13372b','#109372','#073527'),edge,1);
 scope(37,-43,stride*.34+.53*sin(r*13)*q(r,0,1.65),1,1,()=>{
 jewel(0,1,3.1);jewel(0,14,2.7);
 D('M-8 12C-5 10 -7 3 0 3C7 3 5 10 8 12Q0 15 -8 12',gold(-8,1,8,2),edge);
 D('M-8 12Q0 15 8 12',null,edge,1.5);
 });
 scope(37+4*(1-turn),-76-5*turn,-.05-.165*(1-turn)+.17*q(r,.92,1.8),1,1,()=>{
 const f=flick(t-1.96)+flick(r-1),blink=q(t,2.2,2.43)+q(r,1.29,1.55);
 for(let d of [-1,1])scope(d*21,-8,d*(d>0?-.74*f:-.22*f),d*(d>0?.89:1.04),1,()=>{
 D('M-4 -5C5 -16 30 -1 18 12C8 19 -2 6 -4 -5',L(11,-9,4,14,...skin),'#ffdfb6',.72);
 D('M2 -4Q15 -5 16 9Q9 11 2 -4',L(11,-4,8,9,'#f1a388','#98432a'));
 });
 O(0,-1,26,29,R(-8,-16,48,...skin),'#582c21');
 O(2,12,22,17,R(-3,4,28,'#ffdea5','#dc9768','#a05a3e'));
 scope(7.5*(1-turn),1,0,1,1,()=>{
 for(let d of [-1,1]){
 const x=d*(11-1.4*(1-turn));
 O(x,6,5,2.5,'#f28a7480');O(x,-2,5.1,6.1-.01,R(x-1,-3,8,'#ffdeb0','#bf774a','#73402a'));
 O(x,-2,4.4,5.7*(1-blink*.98),'#160f11');
 if(blink<.6){O(x-1.2,-4,1.47,1.47,'#fffffe');O(x+1.25,-1,.67,.67,'white')}
 }
 D('M-4 9Q0 7 4 9Q3 12 0 12Q-3 12 -4 9','#3a1a1b');
 D('M0 12V14Q-3 18 -6 15M0 14Q3 18 6 15',null,'#50251b',1.24);
 });
 for(let [x,y,a] of [[-20,-17,9],[19,-19,10],[-11,-25,11],[7,-27,12],[0,-19,10]])cloud(x,y,a);
 spark(18,-29,3.6+f*2);
 })
 });
 spark(119-14*(1-step),116-bob,3+hop*5);c.restore();
};
ART.christmas=(c,{t,r})=>{
 c.save();
 const {scope,L,R,gold,O,D,glow,spark,jewel,shoot,halo}=brush(c),
 flash=q(t,1.44,2.7)+q(r,.22,1.35),wave=q(r,0,2.3);
 halo(90,84,76,t,r);
 for(let [x,y] of [[36,67],[90,13],[148,57]]){
 D('M'+x+' 7V'+y,null,'#fbe7a6a6',.72);
 jewel(x,y,2.5);if(x!==90)spark(x,y+5,5+wave*3)}
 for(let d of [-1,1])scope(90,153,d*.05*wave,d*.866,1,()=>{
 for(let i=0;i<4;i++)scope(7+11*i,-3*i,.49*i-.21+.12*wave,1,1,()=>{
 D('M0 0Q7 -19 0 -52',null,'#b38649',1.56);
 for(let j=0;j<13;j++)for(let f of [-1,1]){let y=-j*3.4,l=(15-j*.9)*f;
 c.beginPath();c.moveTo(3*sin(j*.26),y);c.quadraticCurveTo(l*.48,y-5,l,y-12);
 c.strokeStyle=['#036453','#41ad80','#72d59d','#277e68','#c1efb9'][(i+j+f+2)%5];c.lineWidth=j%3===2?.8:1.48;c.stroke()}
 });
 shoot(12,1,1.47,1,golds);shoot(20,1,1.84,.77);shoot(37,-1,1.21,.8);
 for(let [x,y,a] of [[44,-17,6],[52,-9,5],[41,-6,4],[12,0,7]])jewel(x,y,a,['#ffe7c2','#f55a3c','#ad171f','#4e0e1a']);
 jewel(28,-6,5);spark(50,-11,3.8+3*wave)
 });
 scope(90,75,-.16*(1-ease(t,0,1.7))+.22*sin(r*4)*wave,1,1,()=>{
 glow(0,0,80,'255,186,63',.48);
 for(let j=0;j<8;j++){
 const i=j%2?4+(j-1)/2:j/2,k=ease(t,.09*j,.09*j+.95),h=(i%2?.79:1)*(.35+.65*k+.06*flash);
 scope(0,0,i*p/4,.12+.88*k,h,()=>{
 D('M0 3L-12 -27L0 -64L12 -27Z',L(-11,-22,4,-47,'#df9f37','#ffec96','#fffde4'),hi,.9);
 D('M0 3L0 -64L12 -27Z',L(0,-63,12,0,'#fff6b8','#d59224','#8d4513','#ffe489'),edge,.48);
 D('M0 0L-7 -28L0 -54L7 -28Z',null,'#ffffda',.67);
 D('M0 0L-9 -24L0 -32L9 -24Z',L(-10,-12,10,-10,'#fff3b3','#e5b34f','#9a4a15'),hi,.5);
 D('M0 0V-63',null,hi,.72);
 for(let j=0;j<4;j++)O(3,-38+2.7*j,.63,.63,hi);
 jewel(0,-27,2.45,jade)
 }) }
 jewel(0,0,14);jewel(0,0,10,jade);
 glow(0,0,19+33*flash,'255,250,195',.23+.61*flash);spark(0,0,7+18*flash,hi,.38*flash);
 });
 if(wave>0)for(let j=0;j<22;j++){let v=u(r,j*.03,1.65+j*.03),a=j*2.4,rad=12+68*v;
 spark(90+rad*cos(a),76+rad*.86*sin(a)+31*v*v,4*sin(v*p),j%2?edge:hi,v)}
 jewel(90,155,8);spark(87,152,4);c.restore();
};
ART.easter=(c,{t,r})=>{
 c.save();
 const {scope,L,R,gold,O,D,glow,spark,jewel,shoot,halo,base}=brush(c),
 progress=ease(t,0,1.52),bloom=ease(t,1.08,2.1),ring=q(r,.1,1.7),
 turn=(progress-1)*p*.5+.121*sin(8*(t-1.52))*q(t,1.3,2.3)+.18*sin(r*7)*q(r,0,2),
 coral=['#fff5d5','#ffa793','#db4872','#952046'],
 rosette=(x,y,n,a,rot,col)=>scope(x,y,rot,a,a,()=>{
 for(let j=0;j<n;j++)scope(0,0,tau*j/n,1,1,()=>{
 D('M0 0C-8 -6 -11 -20 0 -21C11 -20 8 -6 0 0',L(0,-21,3,0,...col),hi,.55);
 D('M0 -3V-16M0 -7L3 -13M0 -7L-3 -13',null,'#ffffca94',.65)
 });
 jewel(0,0,5);O(0,0,2,hi)
 });
 halo(90,83,77,t,r);base(90,147,1.02);
 for(let d of [-1,1]){
 shoot(90+d*36,145,.48*d,1.69);shoot(90+d*43,145,.99*d,1.06,golds);
 shoot(90+d*52,142,.59*d,1.2);
 }
 let x=90+(progress-1)*20+10*turn*.23,y=146-Math.hypot(sin(turn)*45,cos(turn)*59)-2*q(t,.42,1.65)-3*ring;
 scope(x,y,turn,1,1,()=>{
 const egg='M0 -60C-24 -60 -45 -16 -45 11C-45 44 -25 59 0 59C25 59 45 44 45 11C45 -16 24 -60 0 -60Z';
 D(egg,R(-19,-24,87,'#cafded','#59e0c3','#108577','#034335','#132a2c'),gold(-44,-49,48,54),1.85);
 c.save();c.clip(new Path2D(egg));
 for(let d of [-1,1])scope(0,d===-1?-34:39,0,1,d,()=>{
 D('M-54 -3Q0 -17 54 -3V3Q0 -11 -54 3Z',gold(-44,0,43,0),edge,.67);
 D('M-54 7Q0 -8 54 7',null,edge,.85);
 D('M-54 20Q0 5 54 20',null,edge,.85);
 for(let j=-4;j<=4;j++)scope(j*11,j*j*.32,j*.044,1,1,()=>{
 D('M-5 6L0 0L5 6L0 12Z',gold(-6,0,6,0),hi,.5);
 jewel(0,6,2.36,coral);O(-5.4,6,1,1,edge)
 })
 });
 for(let i=0;i<6;i++)scope(0,3,i*tau/6,1,1,()=>{
 D('M0 -12C-15 -12 -15 -25 0 -31C15 -25 15 -12 0 -12Z',L(-9,-25,8,-14,'#5affdb','#047765','#054136'),edge,.89);
 D('M0 -21Q11 -34 17 -24Q25 -12 28 -12',null,edge,1);
 jewel(15,-24,2.6,coral)
 });
 O(0,3,24,24,R(0,3,24,'#1da686','#006b66','#053733'),gold(-22,0,22,0),1.65);
 rosette(0,3,8,.12+bloom*.85+ring*.24,ease(r,0,1.75)*tau,coral);
 for(let i=0;i<8;i++){const a=i*tau/8+.393;jewel(cos(a)*20,3+sin(a)*20,1.21)}
 D(egg,L(-38,-26,40,44,'#ffffff25','#ffffff00','#12422000','#051d2b44'));
 O(-19,-30,6,15,L(-24,-36,-13,-23,'#ffffffb6','#ffffff00'),null,0,.54);
 c.restore();
 spark(-24,-31,5+5*bloom);spark(20,25,4+12*ring);
 });
 for(let d of [-1,1]){
 shoot(90+d*13,149,1.31*d,.85);shoot(90+d*36,148,d*1.7,.73,golds);
 rosette(90+d*47,136,5,.59,-.34*d,['#ffffff','#fff8dc','#ffdfb6','#e4b46c']);
 rosette(90+d*31,147,5,.38,.28*d,coral)
 }
 if(r<2.35)for(let i=0;i<12;i++){
 let k=u(r,.042*i,.042*i+1.79),a=tau*i/12+.9*k,l=8+69*ease(k,0,1);
 scope(90+cos(a)*l,90+sin(a)*l+11*k,4*k+a,sin(k*p),sin(k*p),()=>{
 D('M0 7Q-8 -3 0 -6Q9 -3 0 7',i%2?'#ff8b82':'#fff4d6',edge,.5)
 })
 }
 c.restore();
};
ART.newyear=(c,{t,r,year})=>{
 c.save();
 const {scope,L,R,gold,O,D,glow,spark,jewel,shoot,halo,base}=brush(c),
 turn=ease(t,.28,1.64),cheer=q(r,0,1.74),bounce=q(r,.09,.69),swipe=ease(t,1.53,2.26),
 fireworks=(x,y,a,v,n)=>{
 if(v<=0||v>=1.32)return;
 const k=u(v,0,1.32),len=1-pow(1-k,3);
 scope(x,y,0,a,a,()=>{
 c.save();c.globalAlpha*=1-ease(k,.38,1);
 glow(0,0,24,'255,189,86',.46*(1-k));
 for(let j=0;j<n;j++)scope(0,0,j*tau/n,1,j%2?.63:1,()=>{
 let y=-25*len;
 c.beginPath();c.moveTo(0,y);c.lineTo(0,Math.min(0,y+Math.max(.5,8*sin(k*p))));
 c.strokeStyle=j%3?edge:'#ee9375';c.lineWidth=1.21;c.stroke();
 O(0,y-3,1,1,hi)
 });
 c.restore()
 })
 };
 halo(90,85,80,t,r);
 fireworks(34,39,.96,Math.min(.47,t-1.61),18);fireworks(138,35,1.09,Math.min(.50,t-2.03),20);
 if(r<2.4){fireworks(119,29,1.02,r-.16,16);fireworks(46,45,1.14,r-.46,18);fireworks(148,119,.84,r-.95,14)}
 base(90,151,1.09);
 for(let d of [-1,1]){shoot(90+d*49,149,.4*d,1.35);shoot(90+d*45,149,.89*d,1.02,golds)}
 scope(90,94-9*bounce,(-.072-.018*turn)+.073*cheer*sin(r*7),1,1,()=>{
 const frame='M-47 -50H47Q54 -50 54 -43V44Q54 51 47 51H-47Q-54 51 -54 44V-43Q-54 -50 -47 -50Z',
 page='M-51 -25H51V38Q51 46 45 46H-45Q-51 46 -51 38Z',
 printYear=(n,ink)=>{
 c.save();c.direction='ltr';c.textAlign='center';c.textBaseline='middle';c.font='bold 36px Georgia, "Liberation Serif",serif';c.fillStyle=ink;c.fillText(n,0,6,85);c.restore();
 };
 scope(4,5,0,1,1,()=>D(frame,L(-52,0,55,0,...jade),edge,1));
 D(frame,gold(-54,-44,57,51),hi,1.15);
 D('M-51 -26V-41Q-51 -47 -44 -47H44Q51 -47 51 -41V-26Z',L(0,-47,0,-26,'#2ea682','#055645','#01342e'),edge,.87);
 D(page,L(-46,-16,48,44,'#fff8dd','#fffdf0','#f8dea0'),'#b9792e',1);
 D('M-46 -19H46V34Q46 41 39 41H-39Q-46 41 -46 34Z',null,'#d7ad60',.76);
 D('M-32 31Q0 27 32 31',null,'#d1a256',.74);
 printYear(year,L(0,-9,0,22,'#1c9a72','#005346','#002f24'));
 if(swipe>0)scope(-36,0,0,swipe,1,()=>{
 D('M0 26Q25 21 72 25Q26 24 0 28Z','#087753');
 spark(72,25,8*q(t,1.53,2.41))
 });
 if(turn<1){
 c.save();
 c.translate(0,-25);
 const lift=Math.max(-.80,cos(turn*p)),travel=sin(turn*p);
 c.transform(1+travel*.045,0,-.08*travel,lift,0,0);
 c.translate(0,25);c.globalAlpha*=1-ease(turn,.52,.86);
 D(page,L(0,-25,0,47,'#d7a254','#fff9de','#fffef2','#f8cd76'),'#dbaf63',.95);
 if(turn<.5){
 const n=Number(String(year).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
 if(Number.isFinite(n))printYear(/[٠-٩]/.test(year)?String(n-1).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[+d]):String(n-1),'#9f6b2b');
 }
 else D('M-29 -2H29M-29 5H29M-29 12H29',null,'#edc683',1);
 c.restore()
 }
 for(let x of [-35,-21,21,35]){
 O(x,-37,4.2,4.2,'#00271e',edge,.65);
 scope(x,-47,0,1,1,()=>{
 D('M-2.6 9V-7Q-2.6 -11 0 -11Q2.6 -11 2.6 -7V9Q0 13 -2.6 9Z',gold(-3,0,3,0),hi,.61);
 D('M-1.3 -7V7',null,'#fffaca',.78)
 })
 }
 for(let j=-2;j<3;j++)scope(0,-31,.47*j,.27,.25,()=>shoot(0,0,0,1,golds));
 spark(-47,-44,5+8*cheer);
 spark(51,41,5+7*q(t,1.8,2.87))
 });
 const party=v=>{
 if(v<=0||v>=2.4)return;
 for(let i=0;i<26;i++){
 const k=u(v,.016*i,1.97+.016*i),a=2.4*i;
 if(k===0||k===1)continue;
 const x=90+sin(a)*76*(1-(1-k)**4),y=72-170*k*(.76+.18*cos(a*3))+198*k*k;
 scope(x,y,a+6*k,sin(12*k+i),sin(k*p),()=>{
 D('M-1.4 -4H1.4V4H-1.4Z',['#ff8274','#ffc751','#ffffd7','#9dfdc4'][i%4])
 })
 }
 };
 party(t-1.03);party(r);c.restore();
};
})();
;
 function drawArt(el,k,state,old){
  const c=el.getContext('2d'),scale=el.width/180;
  c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,180,180);
  function paintItem(i,s,alpha=1){c.save();c.globalAlpha=alpha;ART[i](c,s);c.restore()}
  if(old&&state.t<.55){paintItem('ramadan',{...state,t:3.6,r:99});c.globalCompositeOperation='destination-in';c.fillStyle='rgba(0,0,0,'+(1-state.t/.55)+')';c.fillRect(0,0,180,180);c.globalCompositeOperation='source-over';if(state.t>.25)paintItem(k,{...state,t:state.t-.25})}
  else paintItem(k,old?{...state,t:Math.max(0,state.t-.25)}:state)
 }
 let frame=0,stamp,options,seen=false;
 const s={t:0,r:99,x:90,y:90};
 function stop(){cancelAnimationFrame(frame);frame=0;stamp=undefined}
 function render(){
   const {key,fromRamadan}=options;
   drawArt(art,key,s,fromRamadan);
   const c=field.getContext('2d');
   c.save();c.setTransform(field.width/360,0,0,field.height/180,0,0);c.clearRect(0,0,360,180);ART.field(c,key,s);c.restore();
   if(!seen && options.live && s.t>=3.44){seen=true;onSeen()}
   if(options.live&&!options.reduce&&(s.t<4||s.r<2.4||['snow','rain','stars'].includes(key)))frame=requestAnimationFrame(loop)
 }
 function loop(now){
   frame=0;
   const dt=stamp===undefined?0:Math.min(.1,Math.max(0,(now-stamp)/1000));
   stamp=now;s.t+=dt;s.r+=dt;if(s.r>=2.4)s.r=99;
   render();
 }
 function update(next){
   stop();
   if(!options || next.key!==options.key || next.cycle!==options.cycle){
     s.t=next.enter?0:4;s.r=99;seen=false;
   } else if(next.tap && options.tap!==next.tap){
     s.r=0;s.x=next.x;s.y=next.y;
   } else if(options.replay!==next.replay){s.t=0;s.r=99}
   options=next;
   if(next.reduce){s.r=99;s.t=4}
   Object.assign(s,{year:next.year,hijri:next.year,years:next.years,night:next.night,density:next.density});
   render();
 }
 return {update,stop}
}
