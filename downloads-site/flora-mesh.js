/* NatureCare • three concentric whorls. Units in outer radii, +Z towards the viewer.
   The diffuse UVs pick small areas of clean venation from the supplied botanical study.
   The contours, folds, solid sides, inlay, droplets, normals and articulation are geometry. */
;(function(root){
'use strict'
const {PI,cos,sin,pow,sqrt,abs,min,max}=Math
const TAU=2*PI, clamp=(x,a=0,b=1)=>min(b,max(a,x))
function smooth(a,b,x){x=clamp((x-a)/(b-a));return x*x*(3-2*x)}
function unit(v){const d=Math.hypot(...v)||1;return v.map(n=>n/d)}
const sub=(p,q)=>p.map((v,k)=>v-q[k]), cross=([x,y,z],[i,j,k])=>[y*k-z*j,z*i-x*k,x*j-y*i]
const mix=(a,b,t)=>a+(b-a)*t
function lut(ys,t){const f=clamp(t)*(ys.length-1), i=Math.floor(f);return mix(ys[i],ys[min(i+1,ys.length-1)],f-i)}
const lengths=[1,.753,.456]
function width(k,t){
 if(k===0){
  const x=clamp((t-.697)/.303)
  const tip=.289*(1-x*x*.75-x*.25)
  return min(t*.415,tip)
 }
 // A circular lens with a continuous tangent from the axis to each cusp.
 const w=k===1?.164:.056, a=lengths[k]/2, r=(w*w+a*a)/(2*w)
 return sqrt(r*r-a*a*(2*t-1)**2)+w-r
}
function sampleUV(k,i,t,u){
 // Never project the logo as a whole. Map a botanical leaf patch to each sculpted surface.
 let r, p, a=0
 if(k===0){
  const f=clamp((t-.493)/.507)
  r=337+f*314
  const left=[3,30,65,108,165,158,145,116,88,47,4]
  const right=[12,42,74,110,175,167,146,118,86,46,5]
  const turn=i%3===1?-1:1
  p=turn*u*lut(u*turn<0?left:right,f)*.96
  a=PI/8
 }else if(k===1){
  const f=clamp((t-.14)/.86)
  r=106+f*373
  p=(i%3===0?-1:1)*u*lut([3,13,34,65,88,99,92,75,57,36,7],f)+3.5
 }else{
  r=42+202*t;p=1+u*lut([5,12,16,18,18,18,16,15,12,11,7],t)
  a=PI/8
 }
 return [(625+cos(a)*p+sin(a)*r)/1254,(624+sin(a)*p-cos(a)*r)/1254]
}
function surface(k,i,t,u){
 const len=lengths[k], w=width(k,t), av=abs(u)
 const height=[.104,.085,.042][k], bulge=pow(max(.00001,1-u*u),.74)
 const s=sin(PI*t), twist=sin(i*4.53+k*2.23)
 const arch=k===0?.48*sin(PI*(t-.38)*1.52):.21*s
 const fold=sqrt(u*u+.006)-.077
 const ridge=.13*Math.exp(-av*13)
 const shell=height*(bulge*.63+arch+.41*fold+ridge-.1)*pow(max(.00001,s),.54)
 const z=[-.090,.072,.201][k]+shell+height*(
  .43*Math.pow(t,6)+(.154*sin(6*t+i*1.4)*u+.18*twist*u+.035*sin(u*7+t*12+i*1.41))*s+
  .17*av*av*smooth(.68,.97,t)*sin(PI*t))
 return [u*w+.024*twist*w*s,len*t,z]
}
function normal(k,i,t,u){
 const e=.0008
 return unit(cross(sub(surface(k,i,t,min(u+e,1)),surface(k,i,t,max(u-e,-1))),
 sub(surface(k,i,min(.99999,t+e),u),surface(k,i,max(.00001,t-e),u))))
}
const dew=[
 // layer, index, longitudinal, lateral, radius
 [0,7,.752,-.329,.032],[0,7,.731,-.551,.0125],[0,7,.814,-.29,.006],
 [0,2,.785,-.354,.037],[0,2,.846,-.19,.011],[0,2,.767,-.147,.006],
 [0,4,.836,.23,.023],[0,4,.792,.122,.0055],
 [1,1,.657,.37,.017],[1,1,.716,.36,.006],
 [1,5,.58,-.4,.013]
]
function build(detail=1){
 const v=[],idx=[],pieces=[],stride=15
 let start,angle,layer,leaf
 function point(p,n,uv,t,u,type,coord=[0,0]){
  const rot=([x,y,z])=>[x*cos(angle)+y*sin(angle),y*cos(angle)-x*sin(angle),z]
  v.push(...rot(p),...rot(n),...uv,t,u,leaf,layer,type,...coord)
  return v.length/stride-1
 }
 function quad(a,b,c,d){idx.push(a,b,c,c,d,a)}
 function grid(cols,rows,fn,invert=false){
  let base=v.length/stride
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
   fn(j/rows,i/cols)
   if(j&&i){
    const n=base+j*(cols+1)+i
    if(invert)quad(n-cols-2,n-1,n,n-cols-1)
    else quad(n-cols-2,n-cols-1,n,n-1)
   }
  }
 }
 function finish(type){
  pieces.push({layer,leaf,type,start,count:idx.length-start})
  start=idx.length
 }
 for(layer=0;layer<3;layer++)for(leaf=0;leaf<8;leaf++){
  const k=layer,i=leaf
  angle=(i+(k===1?0:.5))*PI/4
  const cols=2*Math.round((k===2?6:11)*detail), rows=Math.round([44,38,28][k]*detail)
  const thick=[.023,.021,.015][k],rim=[.008,.016,.0135][k]
  start=idx.length
  function param(y,x){return [clamp(y,.0001,.9999),Math.sin((x-.5)*PI)]}
  grid(cols,rows,(y,x)=>{
   const [t,u]=param(y,x)
   point(surface(k,i,t,u),normal(k,i,t,u),sampleUV(k,i,t,u),t,u,0)
  })
  finish(0)
  // Rounded polished inlay following each side. Separate outward and downward normals.
  for(const sign of [-1,1]){
   grid(7,rows,(y,x)=>{
    const t=clamp(y,.0001,.9999),a=(x*1.04-.52)*PI
    const p=surface(k,i,t,sign), scale=min(1,pow(max(0,sin(PI*t)),.58)*2.2)
    const [dx,dy]=sub(surface(k,i,t+.00005,sign),surface(k,i,t-.00005,sign))
    const side=unit([sign*dy,-sign*dx,0])
    const n=[side[0]*cos(a),side[1]*cos(a),-sin(a)]
    const lip=rim*(cos(a)-.21)*scale
    const pp=[p[0]+side[0]*lip,p[1]+side[1]*lip,p[2]+(.5*thick*n[2]-.23*thick)*scale]
    point(pp,n,sampleUV(k,i,t,.93*sign),t,sign,1,[x,sign])
   },sign<0)
  }
  finish(1)
  grid(6,Math.ceil(rows/2),(y,x)=>{
   const [t,u]=param(y,x)
   const p=surface(k,i,t,u)
   p[2]-=thick*(.73+.54*(1-u*u))*min(1,pow(sin(PI*t),.58)*2.2)
   point(p,normal(k,i,t,u).map(q=>-q),sampleUV(k,i,t,u),t,u,2)
  },true)
  finish(2)
  for(const [l,j,t,u,r] of dew){
   if(l!==k||j!==i)continue
   const p=surface(k,i,t,u), N=normal(k,i,t,u), T=unit(cross([0,1,0],N)), B=cross(N,T)
   grid(Math.ceil(20*detail),Math.ceil(9*detail),(y,x)=>{
    const a=TAU*x,b=(1-y)*1.755
    const n=N.map((q,c)=>q*cos(b)+sin(b)*(T[c]*cos(a)+B[c]*sin(a)))
    const pp=n.map((q,c)=>p[c]+r*(q+.087*N[c]))
    point(pp,n,sampleUV(k,i,t,u),t,u,3,[sin(b)*cos(a),sin(b)*sin(a)])
   })
   finish(3)
  }
 }
 // Amber calyx: the eight blades terminate underneath one convex bead.
 layer=2;leaf=0;angle=0;start=idx.length
 grid(36,19,(y,x)=>{
  const a=TAU*x,b=(1-y)*PI
  const n=[sin(b)*cos(a),sin(b)*sin(a),cos(b)]
  point([.051*n[0],.051*n[1],.225+.038*n[2]],n,[.5,.5],0,0,4,[n[0],n[1]])
 })
 finish(4)
 return {vertices:Float32Array.from(v),indices:v.length/stride<65536?Uint16Array.from(idx):Uint32Array.from(idx),pieces,stride}
}
const api={build,surface,normal,sampleUV,width,dew}
if(typeof module!=='undefined'&&module.exports)module.exports=api
else root.NCBotany=api
})(globalThis)
