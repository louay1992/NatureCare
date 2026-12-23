/* NatureCare 4.2. The opening and the pull gesture share a botanical rig.
   Times below are seconds. Follow the first bead on leaf 7 as its midrib bends. */
;(()=>{
'use strict'
const {cos,sin,PI,max,min,exp}=Math
const clamp=x=>min(1,max(0,x))
const ease=(a,b,x)=>{let u=clamp((x-a)/(b-a));return u*u*(3-2*u)}
const swing=(a,b,f)=>a+(b-a)*f
function projectDrop(s){
 const a=PI*15/8,dx=sin(a),dy=cos(a),t=.752,off=-.087103,z=.002316,side=sin(a*3.)
 const start=.052*(1+cos(a+.5))+.018*side
 const visibility=1-ease(start,.9+start,s.show)
 const curl=s.bend*(.19+.62*t)*(.96+.065*cos(a*3))
 const contactZ=z+.003
 const x=off*cos(-off*curl*.62)-contactZ*sin(-off*curl*.62)
 const dr=.014*s.roll*(.40+.60*t)*(.9+.07*sin(4*a))
 const r=(t*(curl===0?1:sin(curl)/curl)-sin(curl)*contactZ*.55+dr)*(1-.20*visibility)
 const h=cos(curl)*contactZ+(curl===0?0:(1-cos(curl))*t/curl)+.31*curl*off*off+dr*(curl+.035)-.152*.62*visibility
 const f=visibility*.39,F=r*cos(f)-h*sin(f),H=r*sin(f)+h*cos(f)
 const X=dy*x*(1-.20*visibility)+dx*F,Y=dy*F-dx*x*(1-.20*visibility)
 const [ax,ay]=s.tilt
 const h2=Y*sin(ay)+H*cos(ay),X2=X*cos(ax)-h2*sin(ax),Y2=Y*cos(ay)-H*sin(ay)
 const w=(1-.085*visibility)/(1-.122*(X*sin(ax)+h2*cos(ax)))
 return [X2*w,Y2*w]
}
function opening(t,ratio=1){
 const release=ease(.29,1.28,t), settle=ease(.87,1.66,t), zoom=ease(.16,1.03,t)
 const relax=sin(PI*ease(.94,1.52,t))
 const shift=ease(.01,.68,t)
 const k={
  tilt:[-.31+.30*release+.069*settle,-.58+.51*release+.076*relax],
  light:[-.98+.78*shift-.33*settle,.8-.42*shift+.41*release,.70+.23*release],
  bend:.83*(1-release)-.071*relax,roll:sin(PI*shift),
  show:1.67*ease(.26,1.44,t),sheen:t<.58?-.6+1.5*t:1.6-2.5*ease(.58,1.59,t),
  scale:exp(swing(Math.log(7.4*ratio),Math.log(.942),zoom))*(1+.018*relax)
 }
 const focus=projectDrop(k),hold=1-ease(.24,.946,t)
 k.pan=focus.map((v,i)=>-v*k.scale*hold+(i?.044:-.035)*hold)
 return k
}
function pull(f){
 return {show:1.58-1.49*f,bend:.78*f,tilt:[.04-.18*f,.03-.29*f],roll:1.45*f,scale:.934+.05*f,light:[-.7+.4*f,.69,.95],sheen:1.2-1.9*f}
}
window.NCKinetics={ease,opening,pull}
})()
