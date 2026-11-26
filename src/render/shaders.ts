import {paving} from "./paving";
import {rainPlacement} from "./rain";
export const vert = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 a;
layout(location=3) in vec4 b;
layout(location=4) in vec4 c;
layout(location=5) in vec4 tint;
uniform mat4 vp;
uniform mat4 light;
uniform float clock;
uniform float weather;
out vec3 world;
out vec3 norm;
out vec4 pigment;
out vec4 shadow;
out vec2 slabLocal;
void main(){
 slabLocal=pos.xz;
 mat3 basis=mat3(a.xyz,b.xyz,c.xyz);
 norm=normalize(a.xyz*normal.x/dot(a.xyz,a.xyz)+b.xyz*normal.y/dot(b.xyz,b.xyz)+c.xyz*normal.z/dot(c.xyz,c.xyz));
 vec3 local=basis*pos;
 vec3 origin=vec3(a.w,b.w,c.w);
 pigment=tint;
 if(tint.a<0.){
   if(tint.a < -2.){origin.x=sin(a.w+clock*.21)*7.;origin.y=mod(b.w+clock*.29,3.7);pigment.a=3.;}
   else{
${rainPlacement}
   }
 }
 world=local+origin;
 shadow=light*vec4(world,1.); gl_Position=vp*vec4(world,1.);
}`;
export const frag = `#version 300 es
precision highp float;
in vec3 world;in vec3 norm;in vec4 pigment;in vec4 shadow;in vec2 slabLocal;
uniform sampler2D depthMap;
uniform float shadowTexel;
uniform vec3 eye;
uniform float clock;
uniform vec4 bell;
uniform vec4 fighters;
out vec4 outColor;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
 vec3 n=normalize(norm),l=normalize(vec3(-.55,.83,-.38)),v=normalize(eye-world);
 float dist=length(eye-world),m=pigment.a;
 float detail=noise(world.xz*1.25+world.y*.69);
 vec3 albedo=pow(pigment.rgb,vec3(1.24))*(.86+detail*.22);
 float grit=noise(world.xz*11.+world.y*7.6);
 float chip=noise(world.xz*31.+world.y*17.);
 if(m>1.5&&m<2.5){n=normalize(n+vec3(chip-.5,0.,grit-.5)*.11);albedo*=.84+.25*chip;}
 if(m==6.){float grain=sin(world.x*94.+world.z*67.+4.*noise(vec2(world.x*8.+world.z*9.,world.y*.8)));albedo*=.72+.28*smoothstep(-.7,.7,grain);}
 if(m==7.){float warp=cos(world.y*88.+sin(world.x*26.));albedo*=.86+.13*warp;}
 if(m>.5&&m<1.5)albedo*=.42+grit*.13+detail*.14;
 vec3 sc=shadow.xyz/shadow.w*.5+.5;float shade=1.;
 if(sc.x>0.&&sc.x<1.&&sc.y>0.&&sc.y<1.&&sc.z<1.){
 float bias=.0017+.0018*(1.-abs(dot(n,l)));shade=0.;
 for(int i=0;i<4;i++){vec2 off=vec2(i%2,i/2)-.5;
 shade+=.25*step(sc.z-bias,texture(depthMap,sc.xy+off*shadowTexel).r);}
 }
 float rough=m>1.5&&m<2.5?.16+.18*chip:.6;
 float metal=pow(max(dot(n,normalize(v+l)),0.),mix(12.,88.,1.-rough));
 float rim=pow(max(0.,1.-abs(dot(n,v))),2.6);
 vec3 col=albedo*(vec3(.33,.41,.46)+vec3(1.,.82,.66)*max(dot(n,l),0.)*.88*(.18+.82*shade))+
 vec3(.93,.78,.61)*metal*shade*(m>1.5&&m<2.5?.62:.045)+vec3(.12,.15,.16)*rim*(m>1.5?.65:.24);
 // Warm bounce from lantern rows and the two paper lamps on the gate.
 vec3 toLamp=vec3(sign(world.x)*6.6,1.72,-1.4+5.4*clamp(round((world.z+1.4)/5.4),-1.,1.))-world;
 float warm=max(0.,dot(n,normalize(toLamp))+.12)/(1.+dot(toLamp,toLamp)*.40);
 col+=albedo*vec3(1.6,.59,.14)*warm;
 if(m==5.){
 float foliage=noise(world.xz*3.6+world.y*5.5)+.43*noise(world.xz*12.+world.y*16.);
 col*=.51+foliage*.58;
 col+=vec3(.16,.057,.016)*smoothstep(.77,1.15,foliage);
 }
 if(m>.5&&m<1.5&&world.y<.1){
 vec2 grid=world.xz*vec2(2.7,9.);float wet=noise(grid*.15)+noise(grid)*.23;
 float facing=pow(1.-max(dot(v,n),0.),2.);
 col=mix(col,vec3(.25,.32,.35),(.03+.38*smoothstep(.47,.77,wet))*facing);
 float streak=noise(vec2(world.x*5.,world.z*.85)+vec2(0.,clock*.13));
 float pool=exp(-abs(abs(world.x)-6.6)*2.9)*(streak*streak)*(.8+.2*cos(world.z));
 pool+=.56*exp(-abs(abs(world.x)-2.23)*3.)*streak*streak*smoothstep(-6.5,-4.,world.z);
 col+=vec3(.86,.34,.069)*pool;
 vec2 rainCell=floor(world.xz*1.4);vec2 droplet=fract(world.xz*1.4)-vec2(.5)+(hash(rainCell)-.5)*.32;
 float life=fract(clock*.85+hash(rainCell+1.));float ring=abs(length(droplet)-life*.5);
 col+=vec3(.075,.09,.10)*(1.-smoothstep(.006,.035,ring))*(1.-life)*smoothstep(.42,.75,wet);
 if(m==${paving.material} && n.y>.99){
   // Integrate the actual mortar strip over this pixel footprint. As the
   // joint recedes it contributes its fractional area instead of blinking.
   vec2 edge=(1.-abs(slabLocal))*vec2(${paving.width/2},${paving.depth/2});
   vec2 footprint=max(fwidth(world.xz),vec2(.00001));
   vec2 halfJoint=vec2(${paving.jointX/2},${paving.jointZ/2});
   vec2 lo=max(edge-.5*footprint,-halfJoint),hi=min(edge+.5*footprint,halfJoint);
   vec2 joint=clamp((hi-lo)/footprint,0.,1.);
   float cover=joint.x+joint.y-joint.x*joint.y;
   col=mix(col,col*.41+vec3(.004,.006,.008),cover);
 }
 float engraving=abs(length(world.xz)-4.25);
 col=mix(col,vec3(.47,.42,.33),.55*(1.-smoothstep(.012,.036,engraving))*(.3+.7*detail));
 float feet=min(length((world.xz-fighters.xy)*vec2(1.,1.35)),length((world.xz-fighters.zw)*vec2(.76,1.)));
 col*=.36+.64*smoothstep(.08,.83,feet);
 float bd=length(world.xz-bell.xy);
 if(bell.w>0.){
 float edge=abs(bd-bell.z);
 col+=vec3(1.65,.65,.19)*(1.-smoothstep(.02,.16,edge))*bell.w;
 col+=vec3(.36,.09,.025)*exp(-abs(bd-bell.z+.23)*5.)*bell.w;
 }
 }
 if(m>3.5&&m<4.5)col*=.85+.15*smoothstep(-.7,.65,cos(world.x*29.));
 if(m>2.5&&m<3.5)col=pigment.rgb*1.48+vec3(.1,.045,.01);
 float fog=1.-exp(-.034*max(0.,dist-6.));
 float thunder=exp(-8.*mod(clock+3.,19.));
 col=mix(col,vec3(.22,.31,.34),fog)+vec3(.19,.25,.32)*thunder*(fog+.25*max(n.y,0.));
 outColor=vec4(clamp(col*(2.51*col+.03)/(col*(2.43*col+.59)+.14),0.,1.),1.);
}`;
export const skyVert=`#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,1.,1.);}`;
export const skyFrag=`#version 300 es
precision highp float;in vec2 uv;uniform float aspect;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(41.23,127.1)))*998.43);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec3 c=mix(vec3(.68,.68,.62),vec3(.25,.34,.37),uv.y);
float d=length((uv-vec2(.23,.88))*vec2(aspect,1.));float cloud=n(uv*vec2(5.,13.))*.7+n(uv*vec2(14.,42.))*.3;
c+=vec3(.08,.071,.055)*cloud;c=mix(c,vec3(.98,.85,.67),smoothstep(.066,.063,d)*(.90-.25*cloud));o=vec4(c,1);}`;
export const glowFrag=`#version 300 es
precision highp float;in vec2 uv;uniform sampler2D sceneTex;out vec4 o;
void main(){
 vec3 acc=vec3(0.);vec2 stepUV=3.5/vec2(textureSize(sceneTex,0));
 for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
 vec3 c=texture(sceneTex,uv+vec2(x,y)*stepUV).rgb;
 acc+=c*smoothstep(.67,.86,c.r)*smoothstep(.07,.24,c.r-c.b);}
 o=vec4(acc/25.,1.);
}`;
export const compositeFrag=`#version 300 es
precision highp float;in vec2 uv;uniform sampler2D sceneTex;uniform sampler2D glowTex;uniform float strike;out vec4 o;
void main(){
 vec3 c=texture(sceneTex,uv).rgb;vec2 pixel=2./vec2(textureSize(glowTex,0));
 vec3 glow=texture(glowTex,uv).rgb*.32;
 glow+=.17*(texture(glowTex,uv+pixel).rgb+texture(glowTex,uv-pixel).rgb+
 texture(glowTex,uv+vec2(pixel.x,-pixel.y)).rgb+texture(glowTex,uv+vec2(-pixel.x,pixel.y)).rgb);
 float vignette=1.-.15*pow(length((uv-.5)*1.35),2.);
 c=(c+glow*vec3(.89,.59,.27))*vignette;
 o=vec4(c+vec3(.26,.21,.14)*strike,1.);
}`;
