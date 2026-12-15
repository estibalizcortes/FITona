import { SOLID_FS } from '../../fiona-film/shaders';

/** Luces puntuales de interior (3 como máximo): se añaden a la iluminación del motor, también a Fiona. */
const PL = `
uniform vec4 uL0,uL1,uL2; uniform vec3 uK0,uK1,uK2;
vec3 plights(vec3 w,vec3 n){
  vec4 L[3]=vec4[3](uL0,uL1,uL2); vec3 C[3]=vec3[3](uK0,uK1,uK2); vec3 r=vec3(0.);
  for(int i=0;i<3;i++){ vec3 d=L[i].xyz-w; float a=clamp(1.-dot(d,d)/max(L[i].w*L[i].w,.001),0.,1.); a*=a; r+=C[i]*a*(max(dot(n,normalize(d)),0.)*.85+.2); }
  return r;
}`;

/** Fiona usa su sombreador original; solo se le suma la luz de interior. */
export const FIONA_FS = (() => {
  const s = SOLID_FS.replace('void main(){', `${PL}\nvoid main(){`).replace('vec3 c=alb*L;', 'L+=plights(vW,n); vec3 c=alb*L;');
  if (s === SOLID_FS) throw new Error('FIONA_FS');
  return s;
})();

/**
 * Mundo: ciudad, interiores y suelo. Material por uv (ver soup.ts):
 * 0 liso, 1 parqué, 2 baldosa, 3 moqueta, 4 emisivo, 5 metal, 6 espejo/cristal, 7 fachada con ventanas, 8 follaje, 10 suelo de ciudad, 11 agua, 12 mármol.
 * En fachadas el signo del color marca el estilo: r<0 ladrillo, g<0 muro cortina de cristal.
 */
export const CITY_FS = `
in vec3 vW, vN, vO, vC, vS; in vec2 vU;
uniform vec3 uCam,uZen,uHor,uLow,uSunD,uGlow;
vec3 enc(vec3 c){ c=max(c,0.); return pow(c*1.2/(1.+.2*c), vec3(.4545)); }
vec3 skyBase(vec3 d){
  vec3 c=mix(uHor,uZen,pow(clamp(d.y,0.,1.),.6)); c=mix(c,uLow,smoothstep(0.,-.3,d.y));
  float s=max(dot(d,uSunD),0.); return c+uGlow*(pow(s,5.)*.16+pow(s,40.)*.3);
}
uniform vec3 uKey,uKeyC,uAmb,uGnd,uTint;
uniform float uMat,uFog,uTime,uDusk; uniform vec4 uPark;
uniform sampler2DShadow tShadow;
${PL}
out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.3); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float shade(){
  if(any(lessThan(vS,vec3(.01)))||any(greaterThan(vS,vec3(.99)))) return 1.;
  float s=0.; vec2 t=vec2(1.5/1024.);
  s+=texture(tShadow,vec3(vS.xy+t*vec2(-1,-.4),vS.z-.003)); s+=texture(tShadow,vec3(vS.xy+t*vec2(.4,-1),vS.z-.003));
  s+=texture(tShadow,vec3(vS.xy+t*vec2(1,.4),vS.z-.003)); s+=texture(tShadow,vec3(vS.xy+t*vec2(-.4,1),vS.z-.003));
  return s*.25;
}
vec3 ground(vec2 p, out float wet){
  wet=.05; const float P=56., RW=12., SW=2.6;
  vec2 q=mod(p+P*.5,P)-P*.5; float dx=abs(q.x), dz=abs(q.y), m=min(dx,dz);
  float n=vnoise(p*.8)*.5+vnoise(p*3.)*.5;
  if(m<RW*.5){
    vec3 a=vec3(.055,.058,.064)*(.85+.3*n);
    bool cross=dx<RW*.5&&dz<RW*.5;
    if(!cross){
      float along=dx<dz?p.y:p.x, across=dx<dz?dx:dz, ortho=dx<dz?p.x:p.y;
      a=mix(a,vec3(.75,.72,.5),step(across,.12)*step(.5,fract(along/6.)));
      a=mix(a,vec3(.55),step(RW*.5-.3,across)*step(across,RW*.5-.15));
      float zb=dx<dz?dz:dx; a=mix(a,vec3(.6),step(RW*.5+.7,zb)*step(zb,RW*.5+3.4)*step(.5,fract(ortho*.75)));
    }
    return a;
  }
  if(m<RW*.5+SW){ float g=smoothstep(.0,.04,abs(fract(p.x/1.6)-.5)*abs(fract(p.y/1.6)-.5)); return vec3(.36,.35,.33)*(.9+.2*n)*mix(.8,1.,g); }
  vec2 c=p-uPark.xy; bool park=abs(c.x)<uPark.z&&abs(c.y)<uPark.w;
  if(park){
    vec2 e=c/uPark.zw;
    float path=smoothstep(.045,.02,abs(e.y-.1*sin(e.x*5.)))+smoothstep(.04,.015,abs(e.x+.35*sin(e.y*4.+1.)));
    float pond=smoothstep(.34,.3,length((c-vec2(9.,-6.))*vec2(1.,1.4))/12.);
    vec3 g=mix(vec3(.075,.2,.05),vec3(.16,.30,.08),vnoise(p*.35))*(.8+.4*n);
    g=mix(g,vec3(.5,.42,.3),clamp(path,0.,1.)*.9);
    wet=pond*.9; return mix(g,vec3(.04,.16,.2),pond);
  }
  return vec3(.28,.28,.26)*(.8+.4*n);
}
void main(){
  vec3 V=normalize(uCam-vW), n=normalize(vN); vec3 alb=abs(vC)*uTint; float gloss=.12, emis=0., ao=1., m=uMat;
  if(m<-.5) m=vU.x<-500.?vU.y:7.;
  bool facade=m>6.5&&m<7.5; vec3 glow=vec3(0.);
  float g0=hash(floor(vW.xz*.5)+floor(vW.y));
  if(facade){
    bool brick=vC.r<0., curtain=vC.g<0.;
    if(abs(n.y)<.5){
      vec2 cell=curtain?vec2(1.8,3.6):vec2(3.1,3.5), g=vU/cell, id=floor(g), f=fract(g); float r=hash(id+alb.rg*91.);
      float win=smoothstep(curtain?.02:.16,curtain?.05:.2,f.x)*smoothstep(curtain?.98:.84,curtain?.95:.8,f.x)*smoothstep(.2,.24,f.y)*smoothstep(.86,.82,f.y);
      if(vU.y<.4) win=0.;
      vec3 refl=skyBase(reflect(-V,n))*(curtain?.8:.55)+vec3(.01,.02,.03);
      vec3 pane=mix(vec3(.03,.05,.07),refl,.65);
      float lit=step(.62,r)*uDusk; pane=mix(pane,vec3(1.,.72,.4)*(.8+.7*hash(id.yx)),lit); glow=pane*lit*.9;
      if(brick){ float row=floor(vU.y/.22); float bx=fract((vU.x/.52)+.5*mod(row,2.)); float mortar=step(bx,.04)+step(fract(vU.y/.22),.08); alb*=mix(.9+.25*hash(vec2(floor(vU.x/.52+.5*mod(row,2.)),row)),.55,clamp(mortar,0.,1.)); }
      if(curtain){ alb=mix(alb*.45,pane,win); } else alb=mix(alb*(.92+.14*g0),pane,win);
      gloss=mix(.2,1.,win); emis=lit*win*.6;
    } else alb*=.8;
  } else if(m<.5){ alb*=.93+.14*vnoise(vW.xz*1.3+vW.y*.7); }
  else if(m<1.5){ vec2 p=vW.xz; float row=floor(p.y/.16), col=floor((p.x+hash(vec2(row,3.))*1.4)/1.4); float tone=hash(vec2(row,col));
    alb*=.78+.4*tone; alb*=.9+.2*vnoise(vec2(p.x*2.,p.y*40.)); alb*=1.-.35*smoothstep(.08,0.,abs(fract(p.y/.16)-.5)-.42); gloss=.35; }
  else if(m<2.5){ vec2 p=vW.xz/.3; vec2 f=abs(fract(p)-.5); float grout=smoothstep(.46,.49,max(f.x,f.y)); alb=mix(alb*(.93+.1*hash(floor(p))),alb*.55,grout); gloss=.55; }
  else if(m<3.5){ alb*=.85+.3*vnoise(vW.xz*40.+vW.y*30.); gloss=.02; }
  else if(m<4.5){ emis=1.; alb*=1.+.1*sin(uTime*30.+vW.x*3.)*step(2.5,alb.b+alb.g); }
  else if(m<5.5){ alb*=.86+.2*vnoise(vec2((vW.x+vW.z)*2.,vW.y*70.)); gloss=.9; }
  else if(m<6.5){ vec3 r=reflect(-V,n); alb=skyBase(r)*.55+vec3(.35,.33,.3)*.25*pow(1.-max(dot(n,V),0.),2.); emis=1.; gloss=1.; }
  else if(m>7.5&&m<8.5){ float k=vnoise(vW.xz*2.4+vW.y*1.7)*.6+vnoise(vW.xz*7.+vW.y*5.)*.4; alb*=.62+.7*k; ao=mix(.55,1.,clamp(n.y*.5+.5,0.,1.)); gloss=.05; }
  else if(m>9.5&&m<10.5){ float w; alb=ground(vW.xz,w); gloss=w; }
  else if(m>10.5&&m<11.5){ vec2 p=vW.xz; vec2 g=vec2(vnoise(p*3.+uTime*.7),vnoise(p*3.7-uTime*.6))-.5; n=normalize(n+vec3(g.x,0.,g.y)*.35); alb=mix(vec3(.05,.3,.34),vec3(.1,.5,.52),vnoise(p*1.5+uTime*.2)); gloss=1.; emis=.12; }
  else if(m>11.5&&m<12.5){ float v=abs(sin((vW.x+vW.z)*1.3+vnoise(vW.xz*1.6)*5.)); alb*=.9+.1*vnoise(vW.xz*8.); alb=mix(alb,alb*.62,smoothstep(.06,.0,v)*.7); gloss=.8; }
  float nl=dot(n,uKey), w=clamp((nl+.4)/1.4,0.,1.); w*=w;
  float sh=mix(1.,shade(),smoothstep(-.05,.2,nl));
  vec3 L=uKeyC*w*mix(.22,1.,sh)+mix(uGnd,uAmb,n.y*.5+.5)*ao+plights(vW,n);
  vec3 c=alb*L;
  float fr=pow(1.-max(dot(n,V),0.),3.);
  c+=fr*uAmb*.25*(.3+gloss)+uKeyC*pow(max(dot(n,normalize(uKey+V)),0.),mix(14.,110.,clamp(gloss,0.,1.)))*gloss*.5*sh;
  if(m>5.5&&m<6.5) c=alb; if(m>10.5&&m<11.5) c+=skyBase(reflect(-V,n))*.45*(1.-fr)+uGlow*pow(max(dot(reflect(-V,n),uSunD),0.),60.)*2.;
  c=mix(c,alb*1.15,clamp(emis,0.,1.))+glow;
  if(m>9.5&&m<10.5&&gloss>.3) c=mix(c,skyBase(reflect(-V,vec3(0,1,0)))*.8+uGlow*pow(max(dot(reflect(-V,vec3(0,1,0)),uSunD),0.),80.)*2.,gloss*.5);
  float dist=length(uCam-vW);
  c=mix(c,skyBase(-V),1.-exp(-dist*uFog));
  o=vec4(enc(c),1.);
}`;
