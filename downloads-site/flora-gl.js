/* NatureCare relief • one indexed draw call, one leaf atlas, no dependencies */
;(function(){
'use strict'
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec4 aLeaf;
layout(location=4) in vec3 aSurface;
uniform vec2 uTilt,uPan;
uniform vec3 uLight;
uniform float uBend, uRoll, uSeen[8], uShow, uLift[8], uGold[8], uScale;
out vec2 uv;
out vec3 n,p;
out vec4 leaf;
out vec3 part;
out float lit, visited;
out vec3 local;
mat2 spin(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec3 pose(vec3 x,vec2 axis,float turn){
 float r=dot(x.xy,axis);
 vec2 rz=spin(turn)*vec2(r,x.z);
 x.xy+=axis*(rz.x-r);
 x.z=rz.y;
 x.yz=spin(uTilt.y)*x.yz;
 x.xz=spin(uTilt.x)*x.xz;
 return x;
}
vec3 poseNormal(vec3 v,vec2 axis,float angle){
 float r=dot(v.xy,axis);
 vec2 z=spin(angle)*vec2(r,v.z);
 return vec3(v.xy+axis*(z.x-r),z.y);
}
void main(){
 float t=aLeaf.x,i=aLeaf.z,k=aLeaf.w;
 int l=int(i+.5);
 float phi=(i+(k==1.?0.:.5))*.7853981634;
 vec2 axis=vec2(sin(phi),cos(phi));
 float lift=uLift[l],q=uGold[l];
 if(k==1.){
   lift=.5*(lift+uLift[(l+7)%8]);
   q=.5*(q+uGold[(l+7)%8]);
 }
 visited=uSeen[l];
 float start=.235*k+.052*(1.+cos(phi+.5))+.018*sin(3.*phi);
 if(aSurface.x>3.5)start=.61;
 float opening=1.-smoothstep(start,.90+start,uShow);
 float rise=k==0.?.224:k==1.?.107:.081;
 float turn=rise*lift+.39*opening;
 vec3 v=aPos;
 vec3 normal=aNormal;
 // Integrate the bent midrib. The calyx stays attached even at the largest curl.
 if(abs(uBend)+abs(uRoll)>.00001 && aSurface.x<3.5){
   vec2 lateral=vec2(axis.y,-axis.x);
   float curl=uBend*(.19+.62*t)*(.96+.065*cos(phi*3.))*(1.-.16*k);
   float r=dot(v.xy,axis),off=dot(v.xy,lateral);
   float c=cos(curl),s=sin(curl);
   float arc=abs(curl)<.0001?1.:s/curl;
   float altitude=abs(curl)<.0001?.5*curl:(1.-c)/curl;
   float dr=(aSurface.x==3.)?.014*uRoll*(.40+.60*t)*(.9+.07*sin(4.*phi)):0.;
   float pitch=-off*curl*.62;
   float o=cos(pitch)*off-sin(pitch)*v.z;
   v.xy=axis*(r*arc-s*v.z*.55+dr)+lateral*o;
   v.z=c*v.z+altitude*r+.31*curl*off*off+dr*(curl+.035);
   normal=poseNormal(normal,axis,curl);
   normal=poseNormal(normal,lateral,pitch);
 }
 // independent hinges anchored in the calyx, with the tip of a leaf bending towards the viewer
 float bend=smoothstep(.35,1.,t);
 v.xy+=axis*((k==0.?.052:.01)*lift*bend);
 if(k==0.&&aSurface.x==1.)v.xy+=vec2(axis.y,-axis.x)*.019*max(0.,sin(aSurface.y*3.14159)-.26)*aLeaf.y*lift*smoothstep(.64,.74,t)*(1.-smoothstep(.961,1.,t));
 v.z-=lift*(k==0.?.218*min(t,.607):k==1.?.054*t:.026*t);
 v.z-=.152*min(t,.62)*opening;
 v.z+=.019*sin(t*3.14159)*lift;
 v.xy*=1.-opening*.20;
 p=pose(v,axis,turn);
 n=pose(normal,axis,turn);
 lit=q;
 uv=aUV;
 leaf=aLeaf;
 part=aSurface;
 local=aPos;
 float d=1.-p.z*.122;
 gl_Position=vec4(p.xy*uScale*(1.-.085*opening)+uPan*d,-p.z*.7,d);
}`
const fragment=`#version 300 es
precision highp float;
in vec2 uv;
in vec3 n,p,part,local;
in vec4 leaf;
in float lit, visited;
uniform sampler2D img;
uniform vec3 uLight;
uniform float uSheen;
out vec4 outColor;
float sat(float x){return clamp(x,0.,1.);}
float soft(float x,float b){return exp(-b*x*x);}
float shine(vec3 normal,vec3 halfV,float rough){return pow(max(0.,dot(normal,halfV)),rough);}
void main(){
 vec3 N=normalize(n);
 vec3 L=normalize(uLight), V=normalize(vec3(-p.xy*.122,1.));
 vec3 H=normalize(L+V);
 vec3 rim=normalize(vec3(.67,-.16,.78));
 float t=leaf.x,u=leaf.y,k=floor(leaf.w+.5);
 float side=floor(part.x+.5);
 float view=sat(dot(N,V)), fresnel=pow(1.-view,3.);
 float light=dot(N,L);
 vec3 tex=texture(img,uv).rgb;
 float r=length(local.xy);
 float tone=.5+.5*sin(3.993*leaf.z+k*6.);
 float sweep=soft(dot(p.xy,vec2(.86,.54))-uSheen,21.);
 vec3 c;
 // Approximate the penumbra of the nearest raised lens in its own tangent frame.
 float delta=k==0.?0.:.3926990817;
 vec2 ray=local.xy+vec2(-.019,.022);
 float da=mod(atan(ray.y,ray.x)-delta+.3926990817,.7853981634)-.3926990817;
 vec2 nearUV=length(ray)*vec2(abs(sin(da)),cos(da));
 float halfLen=k==0.?.3765:.228;
 float centerW=k==0.?.164:.056;
 float radius=(halfLen*halfLen+centerW*centerW)/(2.*centerW);
 float nearEdge=length(nearUV+vec2(radius-centerW,-halfLen))-radius;
 float occlusion=k==2.?1.-.65*(1.-smoothstep(.01,.12,r)):mix(.46,1.,smoothstep(-.04,.105,nearEdge));
 if(side<.5||side==2.){
   // Match the sampled cuticle to the curvature. Warm transmitted light across the lip.
   float edge=1.-smoothstep(.0,.135,1.-abs(u));
   float arc=cos(8.*atan(local.y,local.x));
   float above=k==0.?smoothstep(.48,.82,r-.078*arc):k==1.?smoothstep(.20,.49,r+.054*arc):.65+.35*t;
   float green=tex.g-tex.b;
   float fallback=1.-smoothstep(.04,.18,green);
   vec3 tint=mix(vec3(.074,.237,.064),vec3(.43,.70,.109),t);
   tex=mix(tex,tint,fallback*.95);
   // Plant pigment with slight variation among leaves
   c=mix(vec3(.032,.142,.037),tex,vec3(.70,.91,.79)+vec3(.05,.023,.022)*tone);
   c+=vec3(-.024,.008,.065)*(1.-t*.55);
   c*=mix(vec3(.50,.63,.52),vec3(1.035,1.06,1.08),above);
   c*=.65+.42*sat(light)+.145*max(dot(N,rim),0.);
   c*=1.-.061*edge;
   c*=occlusion;
   c+=vec3(.118,.090,.012)*edge*(.35+.65*t);
   float ridge=soft(abs(u),2450.)*(.26+.74*t);
   c+=vec3(.24,.207,.039)*ridge*above;
   float wax=.072*shine(N,H,16.)+.13*shine(N,H,87.)+.092*shine(N,normalize(rim+V),44.);
   c+=vec3(.82,.96,1.)*(wax+sweep*.068+fresnel*.16)*(.42+.58*above);
   float selected=lit*(k==0.?1.:.24);
   c=mix(c,vec3(c.g*.96+.098,c.g*.96+.09,c.b+.03),selected*.67);
   c+=selected*(.055+.07*edge)*vec3(1.,.86,.30)*above;
   if(side==2.)c*=.64;
 }else if(side<1.5){
   // Ivory enamel crimp / polished champagne metal at a selected tip
   vec3 R=reflect(-V,N);
   float s=sin(R.x*4.2+R.y*2.2-R.z*2.45);
   float f=.39+.20*light+.25*view+.16*s+.12*smoothstep(-.35,.95,N.y);
   vec3 metal=mix(vec3(.46,.302,.12),vec3(1.,.98,.815),sat(f+.22));
   vec3 gold=mix(vec3(.46,.199,.032),vec3(1.,.814,.265),sat(f+.22));
   float g=k==0.?sat(lit+visited*smoothstep(.67,.90,t)):0.;
   c=mix(metal,gold,g)*(.64+.38*view);
   if(k==0.)c=mix(mix(vec3(.147,.321,.058),vec3(.91,1.,.379),sat(f))*(.43+.60*t),c,g);
   c*=.69+.31*occlusion;
   c+=vec3(.97,.91,.83)*(.44*shine(N,H,18.)+.38*shine(N,normalize(rim+V),48.)+.15*sweep);
 }else{
   // Convex meniscus, caustic and two studio reflections on each transparent bead.
   float lum=sat(dot(N,normalize(vec3(-.58,.82,.28))));
   float d=length(part.yz);
   float caustic=sat(dot(N,normalize(vec3(.34,-.87,.14))));
   vec3 under=mix(tex,vec3(.39,.65,.126),.3);
   c=mix(under*.27,under*1.14+.16,.26+caustic*.74);
   c+=vec3(.81,.96,.54)*pow(caustic,3.)*.61;
   c=mix(c,vec3(.972,1.,.865),fresnel*.76+.29*smoothstep(.86,.995,d));
   if(side>3.5){
     c=mix(vec3(.48,.20,.051),vec3(1.,.88,.46),sat(.38+.50*caustic+.31*light+.31*view));
     c+=vec3(.28,.27,.2)*pow(caustic,2.);
     c=mix(c,vec3(1.,.901,.54),smoothstep(.86,1.,d));
   }
   c*=1.-.30*soft(d-.89,480.);
   vec3 R=reflect(-V,N);
   float cloud=smoothstep(.85,.92,dot(R,normalize(vec3(-.41,.74,.59))));
   float spot=smoothstep(.955,.982,dot(R,normalize(vec3(.32,.74,.48))));
   c+=vec3(.95,1.,.99)*(.85*cloud+.88*spot+.26*pow(lum,2.)+.65*shine(N,H,85.));
 }
 outColor=vec4(c,1.);
}`
function make(canvas,image,quality=1){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,premultipliedAlpha:true,depth:true,powerPreference:'low-power',preserveDrawingBuffer:false})
 if(!gl)throw Error('WebGL2 unavailable')
 const p=gl.createProgram()
 for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const s=gl.createShader(kind)
  gl.shaderSource(s,src);gl.compileShader(s)
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
  gl.attachShader(p,s); gl.deleteShader(s)
 }
 gl.linkProgram(p)
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
 gl.useProgram(p)
 const mesh=NCBotany.build(quality)
 const indices=mesh.indices instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT
 const count=mesh.indices.length
 const buffers=[]
 for(const [target,values] of [[gl.ARRAY_BUFFER,mesh.vertices],[gl.ELEMENT_ARRAY_BUFFER,mesh.indices]]){
  const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(target,b);gl.bufferData(target,values,gl.STATIC_DRAW)
 }
 let offset=0
 ;[3,3,2,4,3].forEach((size,i)=>{
  gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,mesh.stride*4,offset*4);offset+=size
 })
 const texture=gl.createTexture()
 gl.bindTexture(gl.TEXTURE_2D,texture)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
 gl.generateMipmap(gl.TEXTURE_2D)
 const aniso=gl.getExtension('EXT_texture_filter_anisotropic')
 if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL)
 const [seen,bend,roll,pan,tilt,light,show,lift,gold,scale,sheen]=['uSeen[0]','uBend','uRoll','uPan','uTilt','uLight','uShow','uLift[0]','uGold[0]','uScale','uSheen'].map(name=>gl.getUniformLocation(p,name))
 if(gl.getError()!==gl.NO_ERROR)throw Error('Texture not ready')
 const zero=new Float32Array(8)
 function draw(s={}){
  gl.viewport(0,0,canvas.width,canvas.height)
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  gl.uniform1fv(seen,s.seen||zero);gl.uniform1f(bend,s.bend||0);gl.uniform1f(roll,s.roll||0)
  gl.uniform2fv(pan,s.pan||[0,0]);gl.uniform2fv(tilt,s.tilt||[.055,-.07]);gl.uniform3fv(light,s.light||[-.64,.74,.98])
  gl.uniform1f(sheen,s.sheen??4);gl.uniform1f(show,s.show??2);gl.uniform1f(scale,s.scale??.889)
  gl.uniform1fv(lift,s.lift||zero);gl.uniform1fv(gold,s.gold||s.lift||zero)
  gl.drawElements(gl.TRIANGLES,count,indices,0)
 }
 function release(){
  if(!gl.isContextLost()){gl.deleteTexture(texture);buffers.forEach(b=>gl.deleteBuffer(b));gl.deleteProgram(p)}
 }
 return {draw,release,triangles:count/3}
}
window.NCRelief=make
})()
