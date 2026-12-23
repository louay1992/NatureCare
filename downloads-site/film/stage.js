'use strict'
const params=new URLSearchParams(location.search),render=params.has('render'),flow=params.has('flow')
if(render)document.documentElement.classList.add('render')
const diagnostic=flow&&params.has("plane")
const canvas=document.getElementById('film'),hi=render||params.has('hd')
const viewScale=flow?.25:hi?1:Math.min(1,Math.max(.45,Math.ceil(canvas.clientWidth*devicePixelRatio/144)*.1))
canvas.width=W*viewScale;canvas.height=Math.round(H*viewScale)
const gl=canvas.getContext('webgl2',{depth:false,stencil:false,antialias:false,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'})
const quad=`#version 300 es
precision highp float;
uniform vec4 lens; // distance, point of interest, sin and cos
uniform vec4 rect; // xy centre and extent
uniform vec4 pose; // z, incline, roll, screen-space switch
uniform float pad;
out vec2 uv,world;
out float eye;
void main(){
 vec2 a=vec2(gl_VertexID&1,gl_VertexID>>1)-.5;
 vec2 delta=a*(rect.zw+2.*pad);
 uv=delta/rect.zw+.5;
 float rot=pose.z;
 delta=mat2(cos(rot),sin(rot),-sin(rot),cos(rot))*delta;
 float z=pose.x-sin(pose.y)*delta.y;
 world=rect.xy+delta*vec2(1.,cos(pose.y));
 vec2 q=world-vec2(720.,lens.y);
 float d=lens.x-dot(vec2(lens.z,lens.w),vec2(q.y,z));
 vec2 xy=vec2(q.x,q.y*lens.w-z*lens.z)*1880.;
 if(pose.w>0.){
  d=pose.x;
  xy=(world-vec2(720.,576.))*d;
 }
 eye=d;
 gl_Position=vec4(xy/vec2(720.,-576.),0.,d);
}`
const screen=`#version 300 es
precision highp float;
out vec2 uv;
void main(){
 uv=vec2(gl_VertexID&1,gl_VertexID>>1);
 gl_Position=vec4(uv*2.-1.,0.,1.);
}`
const common=`
precision highp float;
layout(location=0)out vec4 color;
layout(location=1)out vec4 spread;
uniform vec4 lens;
uniform vec4 mask; // height, radius, focal distance, progress
float sdf(vec2 p,vec2 halfSize,float r){
 vec2 v=abs(p)-max(vec2(0.),halfSize-r);
 return length(max(v,0.))+min(max(v.x,v.y),0.)-r;
}
float boundary(vec2 world){
 vec2 halfsize=vec2(720.,mask.x*.5);
 return sdf(world-halfsize,halfsize,mask.y);
}
void storeDepth(float d,float a,float extra){
 float f=mask.z;
 float r=clamp((d<f ? 75.*(f-d) : 6.*(d-f))/max(d,.01),0.,120.);
 spread=vec4(max(r,extra)*a/120.,0.,0.,a);
}
`
const floorShader='#version 300 es\n'+common+`
in vec2 uv;
void main(){
 vec2 st=uv*2.-1.;
 vec3 paper=mix(vec3(249.,251.,251.),vec3(242.,243.,246.),clamp(dot(st,st)*.65,0.,1.))/255.;
 vec2 v=st*vec2(720.,-576.)/1880.;
 float den=lens.w+v.y*lens.z;
 float y=v.y*lens.x/den;
 float d=lens.x-y*lens.z;
 vec2 pos=vec2(720.+v.x*d,lens.y+y);
 float sc=1880./d;
 float gap=boundary(pos-vec2(1.,17.)/sc)*sc;
 float shadow=.115*exp(-.5*pow(max(0.,gap)/42.,2.))+.06*exp(-max(gap,0.)/8.);
 color=vec4(mix(paper,vec3(26.,33.,51.)/255.,shadow),1.);
 spread=vec4(0.,0.,0.,1.);
}`
const layerShader='#version 300 es\n'+common+`
in vec2 uv,world;
in float eye;
uniform sampler2D art;
uniform vec4 rect;
uniform vec4 effect; // 0 image 1 background 2 cast shadow 3 face tile 4 edge
uniform vec4 optics; // extra blur, explicit alpha, haze, y gate
const float PI=3.14159265;
void main(){
 vec4 src;
 float mode=effect.x;
 if(mode==2.){
   vec2 sz=vec2(textureSize(art,0));
   vec2 sigma=effect.y/rect.zw;
   float lod=max(0.,log2(sigma.x*sz.x*.94));
   float a=0.;
   for(int k=0;k<12;k++){
     float i=float(k)+.5, r=sqrt(-2.*log(1.-i/12.));
     vec2 p=uv+vec2(cos(2.399963*i),sin(2.399963*i))*sigma*r;
     if(min(min(p.x,p.y),min(1.-p.x,1.-p.y))>0.) a+=textureLod(art,p,lod).a;
   }
   a*=effect.z/12.;
   src=vec4(vec3(26.,33.,51.)/255.*a,a);
 }else if(mode==4.){
   float a=texture(art,uv).a;
   src=vec4(vec3(effect.z)*a,a);
 }else{
   src=texture(art,uv);
   if(mode==1.){
     float b=boundary(world);
     src*=1.-smoothstep(-max(.35,fwidth(b)),.0,b);
     if(world.y>800.)src.rgb=mix(src.rgb,vec3(.975,.983,.983)*src.a,mask.w);
   }
 }
 if(src.a<.002)discard;
 if(optics.z>.0)src.rgb=mix(src.rgb,vec3(.975,.983,.983)*src.a,optics.z);
 src*=optics.y;
 color=src;
 storeDepth(eye,src.a,optics.x);
}`
const post=`#version 300 es
precision highp float;
uniform sampler2D photo;
uniform sampler2D coc;
uniform vec2 resolution;
uniform float density;
uniform int taps;
in vec2 uv;
out vec4 frag;
void main(){
 float blur=120.*texture(coc,uv).r;
 vec4 base=textureLod(photo,uv,0.);
 if(blur*density<.7){frag=base;return;}
 float lod=max(0.,log2(max(1.,blur*density*2.4/sqrt(float(taps)))));
 vec3 acc=vec3(0.);
 vec2 dir=vec2(1.,0.);
 for(int j=0;j<40;j++){
  if(j>=taps)break;
  float r=sqrt((float(j)+.5)/float(taps));
  vec2 p=uv+dir*r*blur*density/resolution;
  acc+=textureLod(photo,p,lod).rgb;
  dir=mat2(-.73736888,.67549029,-.67549029,-.73736888)*dir;
 }
 frag=vec4(mix(base.rgb,acc/float(taps),smoothstep(.7,1.65,blur*density)),1.);
}`
function shader(type,code){
 let s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s)
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s
}
function program(v,f){
 const p=gl.createProgram()
 gl.attachShader(p,shader(gl.VERTEX_SHADER,v));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,f));gl.linkProgram(p)
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
 const names={}
 return {go:()=>gl.useProgram(p),u:n=>names[n]??(names[n]=gl.getUniformLocation(p,n))}
}
const tex={},C=document.createElement.bind(document),artPath='art/'
let M,ext,aniso,P,Q,R,frame,photo,coc
function bind(t,n=0){gl.activeTexture(gl.TEXTURE0+n);gl.bindTexture(gl.TEXTURE_2D,t)}
function texture(im,mip=true,ani=false){
 let t=gl.createTexture();bind(t);let T=gl.TEXTURE_2D
 for(let f of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(T,f,gl.CLAMP_TO_EDGE)
 gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR)
 gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true)
 if(im)gl.texImage2D(T,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im)
 else gl.texImage2D(T,0,gl.RGBA8,canvas.width,canvas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
 if(mip)gl.generateMipmap(T)
 if(ani&&ext)gl.texParameterf(T,ext.TEXTURE_MAX_ANISOTROPY_EXT,aniso)
 return t
}
function sheet(id,w,h,draw,k=2){
 const el=C('canvas');el.width=w*k;el.height=h*k
 const ctx=el.getContext('2d');ctx.scale(k,k);draw(ctx)
 tex[id]=texture(el,true,!flow);return {id,w,h}
}
function round(ctx,x,y,w,h,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
const words=[]
function typography(logo){
 sheet('tile',384,384,ctx=>{
   round(ctx,1,1,382,382,92,'#eef0ec');round(ctx,2,1,380,375,90,'#ffffff')
   ctx.drawImage(logo,52,49,280,280)
 })
 sheet('badge',216,90,c=>{
   c.shadowColor='#192c2520';c.shadowBlur=24;c.shadowOffsetY=7
   round(c,17,14,182,50,25,'white');c.shadowColor='transparent'
   c.drawImage(logo,37,24,30,30);c.fillStyle='#14301f';c.font='700 21px PF';c.textBaseline='middle';c.fillText('NatureCare',76,38)
 })
 function line(str,font,y,color,start,step,ital){
   const t=C('canvas').getContext('2d');t.font=font
   const pieces=str.split(' '),widths=pieces.map(w=>t.measureText(w).width),space=t.measureText(' ').width
   let x=720+(widths.reduce((a,b)=>a+b,0)+(pieces.length-1)*space)/2
   pieces.forEach((word,i)=>{
     const w=widths[i],id='type'+words.length,width=Math.ceil(w)+72
     const item=sheet(id,width,152,c=>{
       c.font=font;c.textAlign='center';c.direction='rtl';c.fillStyle=color
       let m=c.measureText(word)
       c.translate(width/2,76);if(ital)c.transform(1,0,-.15,1,0,0)
       c.fillText(word,0,ital?19:19)
     })
     words.push({...item,x:x-w/2,y,at:start+step*i})
     x-=w+space
   })
 }
 line('نحن نصنع فرصًا','700 74px NC',137,'#162a20',10.12,.06,false)
 line('لا مجرد مبيعات','82px Naskh',222,'#8b8b92',10.36,.05,true)
}
function settings(p,c){p.go();gl.uniform4f(p.u('lens'),c.d,c.at,c.s,c.c);gl.uniform4f(p.u('mask'),c.maskHeight,c.radius,c.focus,c.tail)}
function draw(id,x,y,w,h,z=0,angle=0,roll=0,mode=0,alpha=1,haze=0,blur=0,offset=0,shade=0,flat=false){
 if(alpha<.0001||!w||!h)return
 bind(tex[id])
 gl.uniform4f(Q.u('rect'),x,y,w,h)
 gl.uniform4f(Q.u('pose'),z,angle,roll,flat?1:0)
 gl.uniform4f(Q.u('effect'),mode,offset,shade,0)
 gl.uniform4f(Q.u('optics'),blur,alpha,haze,0)
 gl.uniform1f(Q.u('pad'),mode===2?offset*2.5:0)
 gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
}
function flat(id,x,y,w,h,eye,a=1,r=0,blur=0){draw(id,x,y,w,h,eye,0,r,3,a,0,blur,0,0,true)}
function pose(i,t,c){
 const k=i.id,{x,y,width:w,height:h}=i.clip
 let X=x+w/2,Y=y+h/2,tilt=0,z=24,spin=0
 if(diagnostic)return {k,X,Y,w,h,z:0,a:0,r:0,alpha:1,haze:0}
 const peak=(a,b,d,e)=>smooth(a,b,t)*(1-smooth(d,e,t))
 if(k==='phone'){z=25;tilt=6*peak(-1,0,1.3,2.2)}
 if(k==='superphone'){z=18;tilt=4*peak(-1,0,1.3,2.2)}
 if(k==='cta')z=16
 if(k==='members'||k==='ship'){
   const p=peak(.1,1.35,1.9,2.9);z=36+(k==='members'?44:32)*p;tilt=30*p
 }else if(k.startsWith('photo')){
   const delay=+k[5]*.035, p=peak(1.35+delay,2.32+delay,2.72,3.52)
   z=mix(21,[118,130,110][+k[5]],p);tilt=p*46;Y-=23*p
 }else if(k.startsWith('wing')){
   const p=peak(1.34,2.48,2.74,3.65),r=k==='wingR'?1:-1
   z=39+166*p;tilt=54*p;X+=r*96*p;Y+=180*p
 }else if(k==='quote'){
   let p=peak(5.45,6.3,6.73,7.51);z=22+90*p;tilt=30*p;Y+=40*p
 }else if(k.startsWith('far')||k.startsWith('near')){let p=Math.exp(-Math.pow((Y-c.at)/385,4));z=17+3*p;tilt=2*p}
 else if(k==='footer')z=15
 else if(['goal','lesson0','lesson1','lesson2','tour-phone','tour-tag','team','stats','product','garden','plan','wheel','petal-card','offer'].includes(k)){
   let p=Math.exp(-Math.pow((Y-c.at)/385,4));z=22+15*p;tilt=6*p
 }
 const settle=smooth(7.55,8.92,t)
 z*=1-settle;tilt*=1-settle
 const haze=Y>800?smooth(9.50,9.79,t):0
 const alpha=Y>800?1-smooth(9.785,9.817,t):1
 if(k==='rosette'){
   const crest=Math.exp(-Math.pow((Y-c.at)/257,4))
   z=(9+12*crest)*(1-settle);tilt=3.4*crest*(1-settle)
   // Keep the projected flower centre fixed on its orbit as the petals rise.
   X=720+(X-720)*(1-z/(c.c*c.d))
   Y+=z*(c.s-(Y-c.at)/c.d)/c.c
 }
 return {k,X,Y,w,h,z,a:rad*tilt,r:spin,alpha,haze}
}
function place(p,c){
 const {k,X,Y,w,h,z,a,r,alpha,haze}=p
 if(alpha<.001)return
 const top=project(c,X,Y-h*.5,z+Math.sin(a)*h*.5),bottom=project(c,X,Y+h*.5,z-Math.sin(a)*h*.5)
 if((top[1]>H+230&&top[2]>0)||top[2]<0||bottom[1]<-240&&bottom[2]>0)return
 if(z>0.1&&k!=='footer'){
   const shadow=.26*clamp(z/14)
   draw(k,X+.1*z,Y+4+.36*z,w,h*Math.cos(a),0,0,r,2,alpha,0,0,7+z*.5,shadow)
 }
 if(k==='quote'&&a>.001){
   const thick=34*clamp(a/(rad*30)),steps=Math.ceil(thick/2)
   for(let n=steps;n>0;n--)draw(k,X,Y,w,h,z-thick*n/steps,a,r,4,alpha,haze,0,0,.98-.13*n/steps)
 }
 draw(k,X,Y,w,h,z,a,r,0,alpha,haze)
}
function logos(t,c){
 const launch=smooth(.10,1.35,t),exit=smooth(1.45,2.62,t),returning=smooth(9.43,10.06,t),drift=clamp(t-10.1,0,5)
 const end=[[221,300,140,-12,0],[1228,287,114,14,0],[-37,1132,433,-19,54],[1430,1048,388,23,47]]
 const dest=[[-30,231,186,-19],[1438,202,162,18],[166,116,140,13],[1234,91,193,-12]]
 M.tiles.forEach((p,i)=>{
    let [tx,ty,size,rotation,soft]=end[i]
    const home=project(c,p.x+16,p.y+16,18),out=dest[i],f=launch
    let X=mix(home[0],out[0],smooth(.1,.98,t)),Y=mix(home[1],out[1]+85*smooth(1.2,1.6,t)-exit*495,smooth(.42,1.35,t)) + 125*Math.sin(Math.PI*smooth(.1,1.1,t))
    let d=mix(home[2],c.focus*.97,f),w=mix(32*F/home[2],out[2],f),r=out[3]*rad*f
    if(t>2.62){
      X=tx;Y=ty<500?-450:1580;w=size;d=c.focus;r=rotation*rad
      if(i===2&&t>4.75&&t<6.08){
        const u=clamp((t-4.75)/1.33);X=-92+142*Math.sin(u*Math.PI);Y=mix(1480,-410,u);w=305;d=c.focus*.56;r=rad*(-32+47*u)
      }
    }
    if(returning>0){
      X=mix(X,tx+7*Math.sin(drift*.74+i),returning);Y=mix(Y,ty+6*Math.cos(drift*.92+1.7*i),returning)
      d=c.focus*(soft?.58:1);w=size*(1+.04*Math.sin(drift*.5+i));r+=drift*.006
    }
    if(Y+w<0||Y-w>H||!Number.isFinite(X))return
    if(w<250)draw('tile',X+3,Y+10,w,w,c.focus,0,r,2,.87,0,0,Math.max(3,w*.115),.22,true)
    flat('tile',X,Y,w,w,d,1,r,returning*soft)
 })
 // A small in-focus repeat on the right of the closing composition.
 if(returning>0){
   let x=mix(1640,1415,returning)+4*Math.sin(drift),y=612+7*Math.cos(drift*.9)
   draw('tile',x,y+9,136,136,c.focus,0,-.23,2,.85,0,0,16,.18,true)
   flat('tile',x,y,136,136,c.focus,1,-.23)
 }
}
function seek(time,quick=false){
 const t=clamp(time,0,14.5),c=camera(t,M)
 if(diagnostic)c.focus=c.d
 gl.viewport(0,0,canvas.width,canvas.height);gl.bindFramebuffer(gl.FRAMEBUFFER,frame)
 gl.disable(gl.BLEND)
 settings(P,c);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
 gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
 settings(Q,c)
 for(let n=0;n<3;n++){
   const h=M.height/3
   if(n*h>c.maskHeight)break
   draw('base'+n,720,h*(n+.5),1440,h,0,0,0,1)
 }
 const parts=M.layers.map(l=>pose(l,t,c)).sort((a,b)=>a.z-b.z)
 for(const l of parts)place(l,c)
 if(!diagnostic)logos(t,c)
 if(t>10.02)flat('badge',720,50,216,90,c.focus,smooth(10.02,10.29,t))
 for(const w of words){
   if(t<=w.at)continue
   const e=1-Math.pow(1-clamp((t-w.at)/.34),3)
   flat(w.id,w.x,w.y+16*(1-e),w.w,w.h,c.focus,e,0,12*(1-e))
 }
 gl.disable(gl.BLEND);gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 R.go();bind(photo);gl.generateMipmap(gl.TEXTURE_2D);bind(coc,1)
 gl.uniform1i(R.u('photo'),0);gl.uniform1i(R.u('coc'),1);gl.uniform2f(R.u('resolution'),canvas.width,canvas.height)
 gl.uniform1f(R.u('density'),viewScale);gl.uniform1i(R.u('taps'),quick||flow?10:40);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
 return c
}
async function start(){
 if(!gl)throw Error('WebGL2 unavailable')
 gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE)
 ext=gl.getExtension('EXT_texture_filter_anisotropic')
 aniso=ext?Math.min(16,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1
 P=program(screen,floorShader);Q=program(quad,layerShader);R=program(screen,post)
 frame=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,frame)
 photo=texture(null);coc=texture(null,false)
 ;[photo,coc].forEach((x,i)=>gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,x,0))
 gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1])
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Framebuffer error')
 gl.bindFramebuffer(gl.FRAMEBUFFER,null)
 M=window.layout=window.filmLayout||await (await fetch('art/layout.json')).json()
 const load=async url=>{const img=new Image;img.src=url;await img.decode();return img}
 const logo=await load('../assets/rosette.webp')
 await Promise.all([document.fonts.load('700 74px NC','نحن'),document.fonts.load('82px Naskh','مجرد'),document.fonts.load('700 21px PF','NatureCare')])
 typography(logo)
 const ids=M.layers.map(t=>t.id).concat(['base0','base1','base2'])
 const small=flow||!hi&&viewScale<.9
 for(let i=0;i<ids.length;i+=5)await Promise.all(ids.slice(i,i+5).map(async id=>{
   let name=small?id.replace('base','small'):id
   const img=await load(artPath+name+'.webp')
   tex[id]=texture(img,true,!flow)
 }))
 window.seek=seek
 window.gpuInfo={anisotropic:aniso,renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||gl.RENDERER),error:gl.getError()}
 seek(0);return true
}
window.ready=start()
