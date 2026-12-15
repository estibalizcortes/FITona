/** Sombreadores GLSL ES 3.00 de la intro. Se trabaja en color lineal y se codifica a sRGB al escribir. */

const COMMON = `
uniform vec3 uCam, uZen, uHor, uLow, uSunD, uGlow;
vec3 enc(vec3 c){ c=max(c,0.); return pow(c*1.2/(1.+.2*c), vec3(.4545)); }
vec3 skyBase(vec3 d){
  vec3 c=mix(uHor,uZen,pow(clamp(d.y,0.,1.),.6));
  c=mix(c,uLow,smoothstep(0.,-.3,d.y));
  float s=max(dot(d,uSunD),0.);
  return c+uGlow*(pow(s,5.)*.16+pow(s,40.)*.3);
}`;

export const SOLID_VS = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aU; layout(location=3) in vec3 aC;
#ifdef INST
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC; layout(location=7) in vec4 iD;
layout(location=8) in vec3 iCa; layout(location=9) in vec3 iCb;
out vec3 vCb;
#else
uniform mat4 uM;
#endif
uniform mat4 uVP, uSVP;
out vec3 vW, vN, vO, vC, vS; out vec2 vU;
void main(){
#ifdef INST
  mat4 M=mat4(iA,iB,iC,iD); vC=iCa; vCb=iCb;
#else
  mat4 M=uM; vC=aC;
#endif
  vec4 w=M*vec4(aP,1.);
  vec3 a=M[0].xyz,b=M[1].xyz,c=M[2].xyz;
  vN=mat3(cross(b,c),cross(c,a),cross(a,b))*aN*sign(dot(a,cross(b,c)));
  vW=w.xyz; vO=aP; vU=aU;
  vec4 s=uSVP*w; vS=s.xyz*.5+.5;
  gl_Position=uVP*w;
}`;

export const DEPTH_FS = `void main(){}`;

export const SOLID_FS = `
in vec3 vW, vN, vO, vC, vS; in vec2 vU;
#ifdef INST
in vec3 vCb;
#endif
${COMMON}
uniform vec3 uKey, uKeyC, uAmb, uGnd, uTint;
uniform float uMat, uFog, uSpec, uEmis, uTime;
uniform vec4 uP, uQ;
uniform sampler2DShadow tShadow;
out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.3); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// Plumas en escama: 0 en la punta de cada pluma, ~1 donde la tapa la de encima.
float scale(vec2 p){
  float row=floor(p.y); vec2 q=vec2(fract(p.x+.5*mod(row,2.))-.5,fract(p.y));
  float a=2.6*q.x*q.x, b=2.6*(abs(q.x)-.5)*(abs(q.x)-.5);
  return q.y>=a ? q.y-a : q.y+1.-b;
}
float shade(){
  if(any(lessThan(vS,vec3(.01)))||any(greaterThan(vS,vec3(.99)))) return 1.;
  float s=0.; vec2 t=vec2(1.5/1024.);
  s+=texture(tShadow,vec3(vS.xy+t*vec2(-1,-.4),vS.z-.004)); s+=texture(tShadow,vec3(vS.xy+t*vec2(.4,-1),vS.z-.004));
  s+=texture(tShadow,vec3(vS.xy+t*vec2(1,.4),vS.z-.004)); s+=texture(tShadow,vec3(vS.xy+t*vec2(-.4,1),vS.z-.004));
  return s*.25;
}
void main(){
  vec3 V=normalize(uCam-vW), n=normalize(vN), alb=vC*uTint; float gloss=uSpec, emis=uEmis, ao=1., soft=.4;
#ifdef INST
  if(dot(n,V)<0.) n=-n;
  float x=abs(vU.x-.5)*2., y=vU.y;
  alb=mix(vC,vCb,smoothstep(.45,.95,y+x*.12));
  float barb=sin((y*70.-x*16.)); float lod=clamp(1.6-fwidth(y*70.)*.9,0.,1.);
  alb*=1.+barb*.10*lod;
  alb*=mix(.62,1.,smoothstep(0.,.5,y));
  alb=mix(alb,alb*1.5+.015,smoothstep(.62,.95,x)*.5);
  alb*=1.-.35*(1.-smoothstep(.02,.07,x))*(1.-y);
  gloss=.25;
#else
  if(uMat>3.5){ // ojo: anillo, párpados, iris y pupila en un solo disco abombado
    vec2 p=vO.xy; float r=length(p);
    float wr=sin(r*46.+vnoise(p*6.)*5.)*.5+.5;
    vec3 ring=mix(vec3(.90,.245,.06),vec3(.96,.36,.11),wr*.4)*(.72+.35*smoothstep(.62,.8,r))*(1.-.55*smoothstep(.9,1.,r));
    float lid=uP.x, seam=mix(-.12+.55*p.x*p.x, .20-.75*p.x*p.x, uQ.x);
    float up=seam+lid*.95, lo=seam-lid*.80;
    vec2 g=p-uP.yz*.17; float gr=length(g), an=atan(g.y,g.x);
    float fib=vnoise(vec2(an*9.,gr*5.))*.6+vnoise(vec2(an*26.,gr*3.))*.4;
    vec3 iris=mix(vec3(.50,.16,.012),vec3(.93,.47,.05),fib)*mix(1.25,.5,smoothstep(.25,.66,gr));
    float aa=fwidth(r)*1.4+.004;
    float pup=1.-smoothstep(uP.w-aa,uP.w+aa,gr);
    vec3 refl=mix(uHor,uZen,clamp(p.y*1.2+.3,0.,1.))*.55+uGlow*exp(-18.*dot(p-vec2(.12,.2),p-vec2(.12,.2)))*.5;
    iris=mix(iris,vec3(.006,.005,.010)+refl*.22*uQ.y,pup);
    iris*=1.-.75*smoothstep(.56,.68,r); iris*=mix(.35,1.,smoothstep(0.,.3,up-p.y));
    float inside=smoothstep(-aa,aa,up-p.y)*smoothstep(-aa,aa,p.y-lo)*(1.-smoothstep(.68-aa,.68+aa,r));
    float lash=(1.-smoothstep(.03,.03+aa*2.,min(abs(p.y-up),abs(p.y-lo))))*(1.-smoothstep(.66,.72,r));
    float rimline=(1.-smoothstep(.02,.02+aa*2.,abs(r-.69)))*smoothstep(0.,.2,lid);
    alb=mix(ring,iris,inside); alb=mix(alb,vec3(.018,.014,.03),max(lash*step(.0,.72-r),rimline*.8));
    float h1=1.-smoothstep(.13-aa,.13+aa,length(p-vec2(-.17,.24)-uP.yz*.05)), h2=1.-smoothstep(.055-aa,.055+aa,length(p-vec2(.2,-.16)-uP.yz*.05));
    emis=mix(emis,0.,0.); alb=mix(alb,vec3(1.),max(h1,h2*.75)*inside); emis+=max(h1,h2*.6)*inside*.9; gloss=mix(.1,1.1,inside); soft=.5;
  } else if(uMat>1.5){ // cuerpo
    vec3 d=normalize(vO); float lon=atan(d.x,d.z)*3.9, lat=acos(d.y)*4.6; float e=scale(vec2(lon,-lat));
    float front=smoothstep(-.25,.45,d.z);
    vec3 chest=mix(vec3(.052,.108,.225),vec3(.16,.27,.45),.35*(1.-smoothstep(.0,.35,e)));
    vec3 belly=vec3(.125,.40,.07), back=vec3(.07,.235,.06);
    alb=mix(back,mix(chest,belly,smoothstep(-.28,-.5,d.y+.06*sin(d.x*9.))),front);
    float lod=clamp(1.5-fwidth(lon)*2.2,0.,1.);
    alb*=mix(1.,mix(1.35,.55,smoothstep(0.,1.05,e)),lod); alb+=vec3(.06,.10,.16)*(1.-smoothstep(.0,.10,e))*lod;
    n=normalize(n+vec3(0,-1,0)*(.5-e)*.45*lod); ao=mix(.45,1.,smoothstep(1.,.62,d.y)); gloss=.12;
  } else if(uMat>.5){ // cabeza
    vec3 d=normalize(vO); float lon=atan(d.x,d.z)*5.2, lat=acos(d.y)*6.2; float e=scale(vec2(lon,-lat));
    alb=mix(vec3(.030,.050,.112),vec3(.055,.10,.20),smoothstep(-.2,-.8,d.z)*.6+.2*(1.-smoothstep(0.,.3,e)));
    float wob=.02*sin(d.y*38.)+.02*sin(d.x*31.);
    float w=mix(.17,.60,smoothstep(.02,.62,d.y))*(1.-smoothstep(.72,.97,d.y));
    float white=smoothstep(.045,-.03,abs(d.x)-w+wob)*smoothstep(.12,.3,d.z)*smoothstep(-.25,-.1,d.y);
    float throat=smoothstep(-.60,-.72,d.y+wob)*smoothstep(.15,.45,d.z);
    alb=mix(alb,vec3(.80,.79,.76),white); alb=mix(alb,vec3(.78,.73,.75),throat*.85);
    float lod=clamp(1.5-fwidth(lon)*2.,0.,1.);
    alb*=mix(1.,mix(1.16,mix(.62,.86,white),smoothstep(0.,1.05,e)),lod);
    n=normalize(n+vec3(0,-1,0)*(.5-e)*.32*lod); gloss=.14;
  }
#endif
  float nl=dot(n,uKey), w=clamp((nl+soft)/(1.+soft),0.,1.); w*=w;
  float sh=mix(1.,shade(),smoothstep(-.05,.2,nl));
  vec3 L=uKeyC*w*mix(.22,1.,sh)+mix(uGnd,uAmb,n.y*.5+.5)*ao;
  float nv=max(dot(n,V),0.), fr=pow(1.-nv,3.);
  vec3 c=alb*L;
  c+=fr*(uGlow*(.25+.75*max(dot(n,uSunD),0.))*.55+uAmb*.25)*(.35+alb);
  c+=uKeyC*pow(max(dot(n,normalize(uKey+V)),0.),mix(18.,90.,clamp(gloss,0.,1.)))*gloss*.45*sh;
  c=mix(c,alb*1.15,clamp(emis,0.,1.))+alb*max(emis-1.,0.);
  float dist=length(uCam-vW);
  c=mix(c,skyBase(-V),1.-exp(-dist*uFog));
  o=vec4(enc(c),1.);
}`;

export const FULL_VS = `
out vec2 vQ;
void main(){ vQ=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(vQ*2.-1.,1.,1.); }`;

export const SKY_FS = `
in vec2 vQ; ${COMMON}
uniform vec3 uR,uU,uF,uMoon; uniform float uNight,uTime,uCirrus; uniform sampler2D tNoise; out vec4 o;
float h3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec2 q=vQ*2.-1.; vec3 d=normalize(uF+uR*q.x+uU*q.y); vec3 c=skyBase(d);
  float sun=max(dot(d,uSunD),0.);
  c+=uGlow*(smoothstep(.99925,.9996,sun)*2.4+pow(sun,420.)*.9);
  if(uCirrus>.01&&d.y>.02){
    vec2 k=d.xz/(d.y+.22); float f=texture(tNoise,k*vec2(.10,.22)+uTime*.0012).b*.65+texture(tNoise,k*vec2(.31,.5)-uTime*.002).b*.35;
    c=mix(c,uHor*1.1+uGlow*.15,smoothstep(.5,.8,f)*smoothstep(.02,.25,d.y)*uCirrus*.6);
  }
  if(uNight>.01){
    vec3 g=d*64.,i=floor(g); vec3 f=fract(g)-.5; float r=h3(i);
    vec3 off=vec3(h3(i+3.1),h3(i+7.7),h3(i+5.3))-.5;
    float s=smoothstep(.16*r,0.,length(f-off*.6))*step(.80,r)*(.6+.4*sin(uTime*(1.+r*3.)+r*90.));
    vec3 g2=d*22.,i2=floor(g2); float r2=h3(i2+1.7); vec3 off2=vec3(h3(i2+2.),h3(i2+4.),h3(i2+6.))-.5;
    s+=1.6*exp(-190.*dot(fract(g2)-.5-off2*.6,fract(g2)-.5-off2*.6))*step(.93,r2);
    float milky=texture(tNoise,d.xy*.9+.2).b*exp(-9.*pow(dot(d,normalize(vec3(.7,.55,.35))),2.));
    c+=(s*vec3(.85,.9,1.1)*smoothstep(-.02,.2,d.y)+milky*vec3(.05,.06,.14))*uNight;
    float m=dot(d,uMoon); vec3 rr=normalize(cross(uMoon,vec3(0,1,0))), uu=cross(rr,uMoon); vec2 p=vec2(dot(d,rr),dot(d,uu))/.12;
    float disc=1.-smoothstep(.97,1.01,length(p)); float cr=texture(tNoise,p*.28+.4).b; cr=smoothstep(.42,.62,cr);
    vec3 mc=mix(vec3(.80,.76,.62),vec3(.40,.42,.52),cr*.8)*(1.-.3*dot(p,p));
    c=mix(c,mc,disc*uNight*step(0.,m)); c+=vec3(.30,.36,.62)*(pow(max(m,0.),70.)*.22+pow(max(m,0.),9.)*.08)*uNight;
  }
  o=vec4(enc(c),1.);
}`;

export const SEA_VS = `
layout(location=0) in vec3 aP; ${COMMON}
uniform mat4 uVP; uniform float uTime,uSeaY; uniform sampler2D tNoise; out vec3 vW;
void main(){
  vec2 p=sign(aP.xz)*pow(abs(aP.xz),vec2(1.9))*230.; vec2 w=p+uCam.xz;
  float h=textureLod(tNoise,w*.0052+uTime*.0006,2.).b*8.+textureLod(tNoise,w*.017-uTime*.0011,2.).b*3.2;
  vW=vec3(w.x,uSeaY+h-5.5,w.y); gl_Position=uVP*vec4(vW,1.);
}`;
export const SEA_FS = `
in vec3 vW; ${COMMON}
uniform vec3 uKey,uCl,uCs; uniform float uTime,uFog; uniform sampler2D tNoise; out vec4 o;
void main(){
  vec2 w=vW.xz; vec3 a=texture(tNoise,w*.0052+uTime*.0006).rgb, b=texture(tNoise,w*.017-uTime*.0011).rgb, e=texture(tNoise,w*.06+uTime*.002).rgb;
  vec2 g=(a.rg-.5)*1.5+(b.rg-.5)*1.5+(e.rg-.5)*.75; vec3 n=normalize(vec3(-g.x,.75,-g.y));
  vec3 V=uCam-vW; float dist=length(V); V/=dist;
  float l=clamp(dot(n,uKey)*.75+.35,0.,1.), hgt=a.b*.6+b.b*.4;
  vec3 c=mix(uCs,uCl,l*smoothstep(.2,.68,hgt));
  c+=uGlow*pow(max(dot(-V,uSunD),0.),6.)*.22*smoothstep(.4,.7,hgt);
  c=mix(c,skyBase(normalize(vec3(-V.x,max(-V.y,-.03),-V.z))),1.-exp(-dist*max(uFog,.009)));
  o=vec4(enc(c),1.);
}`;

/** Copos de nube, luces, plumón, destellos, palabras y anillos: un solo lote ordenado por profundidad. */
export const SPRITE_VS = `
layout(location=0) in vec3 aP; layout(location=4) in vec4 iP; layout(location=5) in vec4 iC; layout(location=6) in vec4 iK;
uniform mat4 uVP; uniform vec3 uR,uU; out vec2 vQ; out vec4 vC; out vec4 vK; out vec3 vW;
void main(){
  vec2 q=aP.xz; vQ=q; vC=iC; vK=iK; if(iK.x>2.5&&iK.x<3.5) q.x*=4.; 
  float c=cos(iK.z),s=sin(iK.z); q=mat2(c,s,-s,c)*q; if(iK.x>3.5&&iK.x<4.5) q.x*=.35+.65*abs(cos(iK.w));
  vW=iP.xyz+(uR*q.x+uU*q.y)*iP.w; gl_Position=uVP*vec4(vW,1.);
}`;
export const SPRITE_FS = `
in vec2 vQ; in vec4 vC,vK; in vec3 vW; ${COMMON}
uniform vec3 uKeyV,uCl,uCs; uniform float uFog; uniform sampler2D tPuff,tWords; out vec4 o;
void main(){
  float r=length(vQ),a=0.; vec3 c=vC.rgb; vec3 D=vW-uCam; float dist=length(D); D/=dist;
  if(vK.x<.5){ // nube iluminada
    vec4 t=texture(tPuff,vQ*.5+.5); vec3 n=vec3(t.rg*2.-1.,0.); n.z=sqrt(max(0.,1.-dot(n.xy,n.xy)));
    a=t.a*vC.a*smoothstep(1.5,7.,dist);
    c*=mix(uCs,uCl,clamp(.48+.62*dot(n,uKeyV),0.,1.)); c+=uGlow*pow(max(dot(D,uSunD),0.),9.)*(1.-t.a*.75)*.4;
    c=mix(c,skyBase(D),1.-exp(-dist*uFog));
  } else if(vK.x<1.5){ a=exp(-r*r*5.)*smoothstep(1.,.6,r)*vC.a; c+=exp(-r*r*40.)*.8; }
  else if(vK.x<2.5){ vec2 q=abs(vQ); a=(smoothstep(.10,0.,q.x*q.y*9.)*smoothstep(1.,.1,r)+exp(-r*r*26.))*vC.a; }
  else if(vK.x<3.5){ a=texture(tWords,vec2(vQ.x*.5+.5,(vK.w+.5-vQ.y*.5)/8.)).a*vC.a; }
  else if(vK.x<4.5){ // plumón
    float y=vQ.y*.5+.5, hw=.34*sqrt(max(0.,sin(3.14159*pow(y,.8)))), x=abs(vQ.x+.12*sin(y*3.)); 
    a=smoothstep(hw,hw-.16,x)*smoothstep(0.,.08,y)*vC.a; c*=.75+.35*smoothstep(.03,.06,x)+.12*sin(y*60.-x*40.);
    c*=.55+.6*uKeyV.y*.5+.4;
  } else if(vK.x<5.5){ a=smoothstep(.13,0.,abs(r-.82))*vC.a; }
  else { // pompa de jabón
    a=(smoothstep(.16,0.,abs(r-.86))*.55+.10*step(r,.86)+smoothstep(.16,.05,length(vQ-vec2(-.35,.4)))*.9)*vC.a;
    c=mix(c,.5+.5*cos(vec3(0.,2.1,4.2)+r*5.+vQ.x*3.),.35);
  }
  if(a<.003) discard;
  o=vec4(enc(c)*a,a*(1.-vK.y));
}`;

export const BLUR_FS = `
in vec2 vQ; uniform sampler2D tSrc; uniform vec2 uD; out vec4 o;
void main(){
  vec3 c=texture(tSrc,vQ).rgb*.1964;
  c+=(texture(tSrc,vQ+uD*1.41).rgb+texture(tSrc,vQ-uD*1.41).rgb)*.2969+(texture(tSrc,vQ+uD*3.29).rgb+texture(tSrc,vQ-uD*3.29).rgb)*.0945+(texture(tSrc,vQ+uD*5.18).rgb+texture(tSrc,vQ-uD*5.18).rgb)*.0104;
  o=vec4(c,1.);
}`;

/** Montaje final: profundidad de campo, resplandor, rayos de luz, desenfoque de velocidad, viñeta, grano y fundido. */
export const POST_FS = `
in vec2 vQ; uniform sampler2D tSrc,tBlur; uniform float uBloom,uDof,uSpeed,uVig,uTime,uFade,uAspect,uFlash; uniform vec2 uFocus; uniform vec3 uSun,uFadeC; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 c0=vQ-uFocus; vec3 c=texture(tSrc,vQ).rgb; float j=h(gl_FragCoord.xy+fract(uTime)*61.);
  if(uSpeed>.004){ c=vec3(0.); for(int i=0;i<8;i++) c+=texture(tSrc,vQ-c0*uSpeed*(float(i)+j)/8.*smoothstep(.08,.6,length(c0))).rgb; c*=.125; }
  vec3 b=texture(tBlur,vQ).rgb; vec2 f=c0*vec2(min(uAspect,1.),1./max(uAspect,1.))*vec2(1.25,1.);
  c=mix(c,b,uDof*smoothstep(.16,.5,length(f)));
  vec3 hi=max(b-.62,0.); c+=hi*uBloom*1.5;
  if(uSun.z>.01){ vec3 s=vec3(0.); vec2 dd=(uSun.xy-vQ)/14.; for(int i=0;i<12;i++) s+=max(texture(tBlur,clamp(vQ+dd*(float(i)+j),0.,1.)).rgb-.78,0.)*(1.-float(i)*.06); c+=s*uSun.z*.16; }
  c+=uFlash*vec3(1.,.97,.88);
  vec2 v=vQ-.5; c*=1.-uVig*smoothstep(.15,1.35,dot(v,v)*2.6);
  c+=(j-.5)*.022;
  o=vec4(mix(c,uFadeC,uFade),1.);
}`;
