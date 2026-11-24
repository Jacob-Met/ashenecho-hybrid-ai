export const vert = `#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 a;
layout(location=3) in vec4 b;
layout(location=4) in vec4 c;
layout(location=5) in vec4 tint;
uniform mat4 vp;
uniform mat4 light;
out vec3 world;
out vec3 norm;
out vec4 pigment;
out vec4 shadow;
void main(){
 mat3 basis=mat3(a.xyz,b.xyz,c.xyz);
 world=basis*pos+vec3(a.w,b.w,c.w);
 norm=normalize(a.xyz*normal.x/dot(a.xyz,a.xyz)+b.xyz*normal.y/dot(b.xyz,b.xyz)+c.xyz*normal.z/dot(c.xyz,c.xyz));
 pigment=tint; shadow=light*vec4(world,1.); gl_Position=vp*vec4(world,1.);
}`;
export const frag = `#version 300 es
precision highp float;
in vec3 world;in vec3 norm;in vec4 pigment;in vec4 shadow;
uniform sampler2D depthMap;
uniform vec3 eye;
uniform float clock;
uniform vec4 bell;
out vec4 outColor;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
 vec3 n=normalize(norm),l=normalize(vec3(-.55,.83,-.38)),v=normalize(eye-world);
 float dist=length(eye-world),m=pigment.a;
 float detail=noise(world.xz*1.25+world.y*.69);
 vec3 albedo=pigment.rgb*(.91+detail*.16);
 vec3 sc=shadow.xyz/shadow.w*.5+.5;float shade=1.;
 if(sc.x>0.&&sc.x<1.&&sc.y>0.&&sc.y<1.&&sc.z<1.){
 float bias=.0017+.0018*(1.-abs(dot(n,l)));shade=0.;
 for(int i=0;i<4;i++){vec2 off=vec2(i%2,i/2)-.5;
 shade+=.25*step(sc.z-bias,texture(depthMap,sc.xy+off/768.).r);}
 }
 float rough=m>1.5&&m<2.5?.27:.6;
 float metal=pow(max(dot(n,normalize(v+l)),0.),mix(12.,88.,1.-rough));
 vec3 col=albedo*(.65+max(dot(n,l),0.)*.63*(.48+.52*shade))+
 vec3(.98,.81,.58)*metal*shade*(m>1.5?.44:.12);
 if(m>.5&&m<1.5&&world.y<.1){
 vec2 grid=world.xz*vec2(2.7,9.);float wet=noise(grid*.15)+noise(grid)*.23;
 float facing=pow(1.-max(dot(v,n),0.),2.);
 col=mix(col,vec3(.61,.68,.68),(.08+.38*smoothstep(.47,.77,wet))*facing);
 float streak=noise(vec2(world.x*5.,world.z*.85)+vec2(0.,clock*.13));
 float pool=exp(-abs(abs(world.x)-6.6)*2.6)*max(0.,.48+streak*.52);
 col+=vec3(.48,.21,.045)*pool;
 vec2 rainCell=floor(world.xz*1.4);vec2 droplet=fract(world.xz*1.4)-vec2(.5)+(hash(rainCell)-.5)*.32;
 float life=fract(clock*.85+hash(rainCell+1.));float ring=abs(length(droplet)-life*.5);
 col+=vec3(.075,.09,.10)*(1.-smoothstep(.006,.035,ring))*(1.-life)*smoothstep(.42,.75,wet);
 float engraving=abs(length(world.xz)-4.25);
 col=mix(col,vec3(.47,.42,.33),.55*(1.-smoothstep(.012,.036,engraving))*(.3+.7*detail));
 float bd=length(world.xz-bell.xy);
 if(bell.w>0.){
 float edge=abs(bd-bell.z);
 col+=vec3(1.65,.65,.19)*(1.-smoothstep(.02,.16,edge))*bell.w;
 col+=vec3(.36,.09,.025)*exp(-abs(bd-bell.z+.23)*5.)*bell.w;
 }
 }
 if(m>3.5&&m<4.5)col*=.85+.15*smoothstep(-.7,.65,cos(world.x*29.));
 if(m>2.5&&m<3.5)col=pigment.rgb*1.48+vec3(.1,.045,.01);
 float fog=1.-exp(-.017*max(0.,dist-7.));
 col=mix(col,vec3(.64,.69,.68),fog);
 outColor=vec4(clamp(col*(2.51*col+.03)/(col*(2.43*col+.59)+.14),0.,1.),1.);
}`;
export const skyVert=`#version 300 es
out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,1.,1.);}`;
export const skyFrag=`#version 300 es
precision highp float;in vec2 uv;uniform float aspect;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(41.23,127.1)))*998.43);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec3 c=mix(vec3(.82,.84,.80),vec3(.53,.62,.64),uv.y);
float d=length((uv-vec2(.73,.76))*vec2(aspect,1.));float cloud=n(uv*vec2(5.,13.))*.7+n(uv*vec2(14.,42.))*.3;
c+=vec3(.08,.071,.055)*cloud;c=mix(c,vec3(.98,.85,.67),smoothstep(.066,.063,d)*(.76-.4*cloud));o=vec4(c,1);}`;
