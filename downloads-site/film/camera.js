'use strict'
const F=1880,W=1440,H=1152,rad=Math.PI/180,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(v,b)),mix=(a,b,p)=>a+(b-a)*p
const smooth=(a,b,t)=>{let p=clamp((t-a)/(b-a));return p*p*(3-2*p)}
const qio=p=>p<.5?2*p*p:1-2*(1-p)*(1-p)
const logmix=(a,b,p)=>Math.exp(mix(Math.log(a),Math.log(b),p))
const steparea=(a,b,t)=>{const x=clamp((t-a)/(b-a));return (b-a)*(x*x*x-.5*x*x*x*x)+Math.max(0,t-b)}
// Analytic integral of the cruise-speed envelope. There are no spatial key interpolations during the flight.
function advance(t){return .5*steparea(0,.6,t)+.5*steparea(1.25,1.6,t)-.88*steparea(7.3,8.3,t)}
function speed(t){return .5*smooth(0,.6,t)+.5*smooth(1.25,1.6,t)-.88*smooth(7.3,8.3,t)}
function camera(t,M){
 const {height:h,hero:hh,landmarks:L}=M, midpoint=x=>x.y+x.h/2
 const cruise=(midpoint(L[2])-midpoint(L[0]))/(advance(8)-advance(1.6)),origin=midpoint(L[0])-cruise*advance(1.6)
 const glide=origin+cruise*advance(t),theta=56*rad*(1-smooth(8.15,8.95,t)),c=Math.cos(theta),s=Math.sin(theta)
 const u=clamp((steparea(7.75,8.35,t)-steparea(8.95,9.25,t))/1.05)
 const overhead=F*h/(H-84),dBase=1360+340*(1-Math.pow(1-clamp(t/7.75),3))
 let d=logmix(dBase,overhead,u),at=mix(glide,h-534*d/(F*c+534*s),smooth(8.30,8.65,t))
 const v=qio(clamp((t-9.47)/.5)),push=smooth(10.6,14.5,t)
 if(t>=9.25){
   d=overhead/(1+.035*clamp((t-9.25)/.22))
   at=h/2
   if(t>=9.47){
     d=logmix(overhead/1.035,F*W/1018,v)/(1+.02*push)
     const top=(H-h*F*1.035/overhead)/2*(1-smooth(9.47,9.55,t))+283*smooth(9.69,9.97,t)
     at=(H/2-top)*d/F
   }
 }
 const tail=smooth(9.49,9.862,t)
 const maskHeight=mix(h,hh,tail),radius=mix(24,38*d/F,tail)
 // The focus follows the crossed subject at its present elevation.
 const prof=(y,r)=>Math.exp(-Math.pow((at-y)/r,4))
 const centre=(id,fallback)=>{const l=M.layers?.find(r=>r.id===id);return l?midpoint(l):fallback}
 // Use measured centres for each section rather than assuming a fixed page height.
 const lift=Math.max(24*prof(centre('phone',370),300),86*prof(centre('photo0',1224),186),
   36*prof(centre('tour-phone',1745),219),35*prof(centre('lesson0',2285),206),
   32*prof(centre('team',2806),211),37*prof(centre('rosette',3283),204),
   31*prof(centre('goal',3790),213),30*prof(centre('garden',4269),176),
   105*prof(midpoint(L[1])+40,187),33*prof(centre('offer',5298),133),16*prof(midpoint(L[2]),146))
 const focus=d-(1-smooth(7.75,8.35,t))*lift
 return {d,at,s,c,focus,glide,cruise,velocity:speed(t)*cruise,maskHeight,radius,v,tail,theta}
}
function project(cam,x,y,z=0){
 const dy=y-cam.at,D=cam.d-cam.s*dy-cam.c*z
 return [W/2+F*(x-W/2)/D,H/2+F*(cam.c*dy-cam.s*z)/D,D]
}
window.EVENTS=[{name:'rise',t:8.66},{name:'dive',t:9.8},{name:'landing',t:9.97},{name:'line',t:10.12},{name:'tail',t:10.36}]
window.motion={camera,project,advance,speed}
