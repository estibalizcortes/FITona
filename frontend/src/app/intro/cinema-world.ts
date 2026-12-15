import { Geo, Mesh, Program, S, T, V3, chain, hex, ball, lookAt, perspective, mul, rnd, ramp, lerp } from '../fiona-film/gl';
import { Fiona3D, REST } from '../fiona-film/fiona-3d';
import { SOLID_VS } from '../fiona-film/shaders';

export const CHAPTERS = ['Comida', 'Trabajo', 'Deporte', 'Salud', 'Economía', 'Cuidado personal', 'FITona'];
const FS = `in vec3 vW,vN,vC; in vec2 vU;
#ifdef INST
in vec3 vCb;
#endif
uniform vec3 uEye,uTint; uniform float uTime,uMat; out vec4 o;
void main(){vec3 n=normalize(vN); if(!gl_FrontFacing)n=-n; vec3 c=vC*uTint;
#ifdef INST
c=mix(vC,vCb,vU.y);
#endif
if(uMat>0.5&&uMat<1.5)c=vec3(.07,.17,.22); if(uMat>1.5&&uMat<2.5)c=vec3(.09,.27,.12); if(uMat>3.5)c=vec3(.009);
vec3 l=normalize(vec3(-.6,.8,.35)); float d=max(0.,dot(n,l)); vec3 col=c*(vec3(.42,.52,.65)+d*vec3(1.3,1.05,.72)); float fog=1.-exp(-length(vW-uEye)*.012); col=mix(col,vec3(.48,.57,.65),fog); o=vec4(pow(max(col,0.),vec3(.4545)),1.);}`;
const SKYVS=`out vec2 uv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const SKYFS=`in vec2 uv;out vec4 o;uniform float uTime;void main(){vec3 c=mix(vec3(.94,.69,.43),vec3(.19,.37,.57),smoothstep(0.,1.,uv.y));float sun=exp(-length((uv-vec2(.72,.65))*vec2(1.,.65))*15.);c+=sun*vec3(.9,.6,.25);o=vec4(c,1.);}`;
const face=(axis:number,side:number)=>(u:number,v:number):V3=>{const p:V3=[0,0,0];p[axis]=side;p[(axis+1)%3]=u*2-1;p[(axis+2)%3]=v*2-1;return p;};
function box(g:Geo,x:number,y:number,z:number,w:number,h:number,d:number,c:string){for(let a=0;a<3;a++)for(const s of [-1,1])g.add(face(a,s),chain(T(x,y,z),S(w/2,h/2,d/2)),hex(c),1,1);}
function sphere(g:Geo,x:number,y:number,z:number,w:number,h:number,d:number,c:string){g.add(ball(),chain(T(x,y,z),S(w,h,d)),hex(c),12,8);}
function tree(g:Geo,x:number,z:number){box(g,x,1,z,.23,2,.23,'#785642');sphere(g,x,2.7,z,1.1,1.4,1.1,'#57764a');}
function room(g:Geo,i:number,z:number){
 const b=(x:number,y:number,dz:number,w:number,h:number,d:number,c:string)=>box(g,x,y,z+dz,w,h,d,c);
 b(0,.1,0,14,.2,18,'#b8aa96');b(-7,2.6,0,.25,5.2,18,'#d7c9b5');b(7,2.6,0,.25,5.2,18,'#b3b8b7');
 for(let k=-8;k<=8;k+=4){b(6.8,2.8,k,.18,2.5,2.9,'#537d92');b(6.6,1.4,k,.4,.12,3,'#e3d8c6');}
 for(let k=-6;k<=6;k+=6){b(0,5,k,13,.22,.35,'#655b50');b(0,4.8,k,5,.12,.35,'#fff0cc');}
 if(i===0){for(let k=-5;k<=5;k+=5){b(-3,1.05,k,2.8,.18,2,'#78563d');for(const x of [-4,-2])b(x,.5,k,.12,1,.12,'#423d35');for(let j=0;j<3;j++)sphere(g,-3+j*.45,1.25,z+k,.24,.1,.24,['#d48d42','#a84e37','#708346'][j]);b(-3,.5,k+1.6,1,.15,.8,'#465d59');}b(4,1,0,2,2,10,'#ded1ba');b(4,2.1,0,2.3,.15,10,'#5c5550');}
 if(i===1){for(let k=-6;k<=6;k+=4){for(const x of [-3.8,3.8]){b(x,1,k,2.5,.14,1.5,'#a78865');b(x,1.6,k+.35,1.3,.8,.12,'#233e4a');b(x,.5,k-1.3,.8,.2,.8,'#34434a');b(x,.95,k-1.65,.8,.8,.15,'#34434a');}}}
 if(i===2){for(let k=-6;k<=6;k+=4){b(-3,.3,k,2,.35,3,'#353d42');b(-3,1.1,k+1.2,.15,1.8,.15,'#707a80');b(-3,2,k+1.2,1.4,.4,.2,'#202e35');b(3,.8,k,2,.25,.7,'#363e42');b(3,.4,k,.2,.8,.2,'#888e8e');for(const x of [2,4])sphere(g,x,1.4,z+k,.35,.35,.35,'#333b40');}}
 if(i===3){b(0,.2,0,4,.2,14,'#5f9a9f');for(let k=-6;k<=6;k+=4){tree(g,-4,z+k);tree(g,4,z+k);b(-2,.55,k,1.5,.15,.65,'#987454');}}
 if(i===4){for(let k=-5;k<=5;k+=5){b(-3,1,k,3,2,1.5,'#777e83');b(-3,2.1,k,3.2,.15,1.7,'#c7c1af');b(-3,2.5,k,.9,.6,.1,'#253f4b');}b(4,2,0,3,4,8,'#b9b6aa');}
 if(i===5){b(-4,1,0,2,2,8,'#a58a70');b(-4,2.1,0,2.3,.15,8,'#e9dfcc');b(-6.7,3,0,.1,1.7,5,'#7699a5');for(let k=-3;k<=3;k++)b(-4,2.4,k,.24,.5,.25,['#ded1b2','#8a9e85','#a27b61'][Math.abs(k)%3]);b(4,.6,3,3,1.2,5,'#e8e2d6');}
}
export class CinemaWorld {
 private gl:WebGL2RenderingContext; private solid:Program;private inst:Program;private sky:Program;private mesh:Mesh;private bird:Fiona3D;private vao:WebGLVertexArrayObject;
 constructor(private canvas:HTMLCanvasElement){const gl=canvas.getContext('webgl2',{antialias:true,alpha:false});if(!gl)throw Error('WebGL2');this.gl=gl;this.solid=new Program(gl,SOLID_VS,FS);this.inst=new Program(gl,SOLID_VS,FS,'#define INST');this.sky=new Program(gl,SKYVS,SKYFS);this.vao=gl.createVertexArray()!;const g=new Geo();box(g,0,-.6,145,160,1,360,'#a5a08c');
 for(let i=0;i<6;i++)room(g,i,i*52);
 for(let j=-1;j<24;j++){const z=j*14;for(const side of [-1,1]){const x=side*(15+rnd(j+side)*5),h=5+rnd(j*7+side)*15;box(g,x,h/2,z,8,h,10,['#b6a08b','#d3c3a9','#89999b'][Math.abs(j)%3]);box(g,x,h+.25,z,8.5,.5,10.5,'#765d4f');for(let y=2;y<h-1;y+=2.6)for(let k=-3;k<=3;k+=3){box(g,x-side*4.05,y,z+k,.12,1.4,1.5,'#466475');}tree(g,side*10,z+5);}}
 for(let j=0;j<42;j++){box(g,10,.02,j*8-12,.12,.04,3,'#e5d9bb');box(g,-10,.02,j*8-12,.12,.04,3,'#e5d9bb');}this.mesh=g.build(gl);this.bird=new Fiona3D(gl);}
 render(seconds:number){const gl=this.gl,c=this.canvas;const ratio=Math.min(devicePixelRatio||1,1.5);const w=Math.max(1,Math.round(c.clientWidth*ratio)),h=Math.max(1,Math.round(c.clientHeight*ratio));if(c.width!==w||c.height!==h){c.width=w;c.height=h;}gl.viewport(0,0,w,h);gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(this.vao);this.sky.use({uTime:seconds});gl.drawArrays(gl.TRIANGLES,0,3);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
 const chapter=Math.min(6,Math.floor(seconds/12)),t=Math.min(1,(seconds-chapter*12)/12);const flight=ramp(t,.28,.52)*(1-ramp(t,.78,1));const z=chapter<6?chapter*52+lerp(-5,47,ramp(t,.18,1)):307+Math.min(t,1)*30;const y=chapter===6?8+65*ramp(t,0,.85):2+flight*19;const x=flight*Math.sin(t*Math.PI*2)*4;const eye:V3=[x+Math.sin(seconds*.22)*1.6,y+1.6,z-6.5];const target:V3=[x,y+.6,z+5];const vp=mul(perspective(.62,w/h,.1,350),lookAt(eye,target).view);const common={uVP:vp,uEye:eye,uTime:seconds,uTint:[1,1,1],uMat:0};this.solid.use({...common,uM:S(1)});gl.bindVertexArray(this.mesh.vao);gl.drawElements(gl.TRIANGLES,this.mesh.count,gl.UNSIGNED_INT,0);
 this.bird.update({...REST,x,y,z,size:.48,pitch:1.05,open:.92,flap:Math.sin(seconds*17)*.65,raise:.2,tuck:1,tail:.45,roll:Math.sin(seconds*.8)*.16},.5);for(const p of this.bird.parts){this.solid.set({uM:p.m,uMat:p.u['uMat']??0});gl.bindVertexArray(p.mesh.vao);gl.drawElements(gl.TRIANGLES,p.mesh.count,gl.UNSIGNED_INT,0);}this.inst.use(common);gl.bindVertexArray(this.bird.feather.vao);gl.drawElementsInstanced(gl.TRIANGLES,this.bird.feather.count,gl.UNSIGNED_INT,0,this.bird.count);
 }
 destroy(){this.gl.getExtension('WEBGL_lose_context')?.loseContext();}
}
