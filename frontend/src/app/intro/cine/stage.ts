import { Geo, M4, Program, RY, S, T, Uniform, V3, add, apply, chain, clamp, cloudTextures, dot, instanced, keep, lookAt, mul, ortho, perspective, sub } from '../../fiona-film/gl';
import { BLUR_FS, DEPTH_FS, FULL_VS, POST_FS, SKY_FS, SOLID_VS, SPRITE_FS, SPRITE_VS } from '../../fiona-film/shaders';
import { Fiona3D } from '../../fiona-film/fiona-3d';
import { CITY_FS, FIONA_FS } from './shaders';
import { Frame } from './frame';
import { PITCH, World, buildWorld } from './world';

const SPRITE = 12, MAX_SPRITES = 700, SHADOW = 1024;
/** Crema de la app (--bg): el fundido final acaba en el mismo color que la pantalla de entrar. */
const CREAM = [1, 247 / 255, 232 / 255];
interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }

/** Pinta un fotograma de la película con WebGL2: sombras, ciudad, Fiona, nubes y montaje final (desenfoque, resplandor, viñeta, fundido). */
export class Stage {
  private readonly gl: WebGL2RenderingContext;
  private readonly city: Program; private readonly fiona3: Program; private readonly fionaI: Program; private readonly depth: Program; private readonly depthI: Program;
  private readonly sky: Program; private readonly sprite: Program; private readonly blur: Program; private readonly post: Program;
  private readonly fiona: Fiona3D; private readonly world: World;
  private readonly quad; private readonly spriteBuf: WebGLBuffer; private readonly empty: WebGLVertexArrayObject;
  private readonly spriteData = new Float32Array(MAX_SPRITES * SPRITE);
  private readonly shadowTex: WebGLTexture; private readonly shadowFbo: WebGLFramebuffer;
  private msaa: WebGLFramebuffer | null = null; private main: Target | null = null; private small: Target[] = [];
  private trash: (() => void)[] = [];
  private w = 0; private h = 0; private ratio: number; private readonly maxRatio: number;
  private avg = 16; private frames = -60; private tried = 0; private before = 0;
  private vp: M4 = new Float32Array(16);
  private readonly ident = keep(S(1));

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.maxRatio = this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.city = new Program(gl, SOLID_VS, CITY_FS);
    this.fiona3 = new Program(gl, SOLID_VS, FIONA_FS); this.fionaI = new Program(gl, SOLID_VS, FIONA_FS, '#define INST');
    this.depth = new Program(gl, SOLID_VS, DEPTH_FS); this.depthI = new Program(gl, SOLID_VS, DEPTH_FS, '#define INST');
    this.sky = new Program(gl, FULL_VS, SKY_FS); this.sprite = new Program(gl, SPRITE_VS, SPRITE_FS);
    this.blur = new Program(gl, FULL_VS, BLUR_FS); this.post = new Program(gl, FULL_VS, POST_FS);
    this.fiona = new Fiona3D(gl); this.world = buildWorld(gl);
    this.quad = new Geo().add((u, v) => [u * 2 - 1, 0, v * 2 - 1], S(1), [1, 1, 1], 1, 1).build(gl);
    this.spriteBuf = instanced(gl, this.quad, [4, 4, 4], MAX_SPRITES); this.empty = gl.createVertexArray()!;
    const { noise, puff } = cloudTextures(gl);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, puff);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, noise); // tWords no se usa
    gl.activeTexture(gl.TEXTURE4);
    this.shadowTex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [p, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    this.shadowFbo = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.depthFunc(gl.LEQUAL);
  }

  get aspect(): number { return (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1); }

  private resize(): void {
    const w = Math.max(2, Math.round(this.canvas.clientWidth * this.ratio)), h = Math.max(2, Math.round(this.canvas.clientHeight * this.ratio));
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    this.w = this.canvas.width = w; this.h = this.canvas.height = h;
    this.trash.forEach((f) => f()); this.trash = [];
    gl.activeTexture(gl.TEXTURE0);
    this.msaa = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaa);
    for (const [fmt, att] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, att, gl.RENDERBUFFER, rb);
      this.trash.push(() => gl.deleteRenderbuffer(rb));
    }
    const fbo = this.msaa; this.trash.push(() => gl.deleteFramebuffer(fbo));
    this.main = this.target(w, h);
    const sw = Math.max(2, w >> 2), sh = Math.max(2, h >> 2);
    this.small = [this.target(sw, sh), this.target(sw, sh), this.target(sw >> 1, sh >> 1), this.target(sw >> 1, sh >> 1)];
  }

  private target(w: number, h: number): Target {
    const gl = this.gl, tex = gl.createTexture()!, fbo = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    this.trash.push(() => { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); });
    return { tex, fbo, w, h };
  }

  /** Baja la resolución si el equipo no sostiene ~60 fps; si no mejora, deja de intentarlo (p. ej. iPhone en bajo consumo a 30 fps). */
  pace(ms: number): void {
    this.avg += (Math.min(ms, 40) - this.avg) * 0.08;
    if (++this.frames < 50 || this.avg < 19.5 || this.tried >= 4 || this.ratio <= 0.75) return;
    if (this.tried && this.avg > this.before * 0.93) { this.tried = 9; this.ratio = Math.min(this.maxRatio, this.ratio / 0.8); return; }
    this.before = this.avg; this.ratio = Math.max(0.75, this.ratio * 0.8); this.tried++; this.frames = 0;
  }

  project(p: V3): { x: number; y: number } {
    const m = this.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15], q = apply(m, p);
    return { x: (q[0] / w * 0.5 + 0.5) * this.canvas.clientWidth, y: (0.5 - q[1] / w * 0.5) * this.canvas.clientHeight };
  }

  private carMats(time: number, near: V3 | null, rad: number): { m: M4; tint: V3 }[] {
    const out: { m: M4; tint: V3 }[] = [];
    for (const c of this.world.cars) {
      const dir = c.lane > 0 ? 1 : -1, s = ((c.phase + time * c.speed) % 520) - 260, a = c.line * PITCH + c.lane * 2.6 + (c.axis === 'x' ? 0 : 0);
      const x = c.axis === 'x' ? s * dir : a, z = c.axis === 'x' ? a : s * dir, yaw = c.axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
      if (near && Math.hypot(x - near[0], z - near[2]) > rad) continue;
      out.push({ m: chain(T(x, 0, z), RY(yaw)), tint: c.tint });
    }
    return out;
  }

  render(f: Frame): void {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.resize();
    const { look, cam } = f, aspect = this.w / this.h, tanY = Math.max(0.344, Math.min(0.75, 0.2773 / aspect)) * cam.lens;
    const { view, r, u, f: fwd } = lookAt(cam.p, cam.t, cam.roll), proj = perspective(tanY, aspect, 0.05, 900);
    this.vp = keep(mul(proj, view));
    const R: V3 = [r[0] * tanY * aspect, r[1] * tanY * aspect, r[2] * tanY * aspect], U: V3 = [u[0] * tanY, u[1] * tanY, u[2] * tanY];

    this.fiona.update(f.pose, 0);
    const c = f.focus, size = f.shadow;
    const light = lookAt(add(c, [look.key[0] * 40, look.key[1] * 40, look.key[2] * 40]), c);
    const svp = mul(ortho(size, 8, 90), light.view);

    // 1) Sombras: caja alrededor del punto de interés (Fiona y su entorno)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo); gl.viewport(0, 0, SHADOW, SHADOW);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    const shadowU = { uVP: svp, uSVP: svp };
    this.depth.use({ ...shadowU, uM: this.ident });
    gl.bindVertexArray(this.world.city.vao); gl.drawElements(gl.TRIANGLES, this.world.city.count, gl.UNSIGNED_INT, 0);
    for (const c2 of this.carMats(f.time, c, size * 1.5)) { this.depth.set({ uM: c2.m }); gl.bindVertexArray(this.world.car.vao); gl.drawElements(gl.TRIANGLES, this.world.car.count, gl.UNSIGNED_INT, 0); }
    this.drawFiona(this.depth, this.depthI, shadowU);

    // 2) Escena
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaa); gl.viewport(0, 0, this.w, this.h); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.activeTexture(gl.TEXTURE0);
    const sky = { uCam: cam.p, uZen: look.zen, uHor: look.hor, uLow: look.low, uSunD: look.key, uGlow: look.glow };
    const lg: Record<string, Uniform> = {};
    for (let i = 0; i < 3; i++) { const l = f.lights[i]; lg['uL' + i] = l ? [l.p[0], l.p[1], l.p[2], l.r] : [0, 0, 0, 0]; lg['uK' + i] = l ? l.c : [0, 0, 0]; }
    const common = { ...sky, ...lg, uVP: this.vp, uSVP: svp, uKey: look.key, uKeyC: look.keyC, uAmb: look.amb, uGnd: look.gnd, uFog: look.fog, uTime: f.time, uTint: [1, 1, 1], uEmis: 0, uSpec: 0.1, uP: [0, 0, 0, 0], uQ: [0, 0, 0, 0], tShadow: 4, uDusk: look.dusk, uPark: this.world.park, uMat: -1, uM: this.ident };
    this.city.use(common);
    gl.bindVertexArray(this.world.city.vao); gl.drawElements(gl.TRIANGLES, this.world.city.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(this.world.car.vao);
    for (const c2 of this.carMats(f.time, null, 0)) { this.city.set({ uM: c2.m, uTint: c2.tint }); gl.drawElements(gl.TRIANGLES, this.world.car.count, gl.UNSIGNED_INT, 0); }
    this.drawFiona(this.fiona3, this.fionaI, common);
    this.sky.use({ ...sky, uR: R, uU: U, uF: fwd, uMoon: [-0.1262, 0.2136, -0.9687], uNight: look.night, uCirrus: look.cirrus, uTime: f.time, tNoise: 1 });
    gl.depthMask(false); this.full();

    // 3) Transparencias, de lejos a cerca
    const n = this.sort(f.sprites, cam.p, fwd);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.sprite.use({ ...sky, uVP: this.vp, uR: r, uU: u, uKeyV: [dot(look.key, r), dot(look.key, u), -dot(look.key, fwd)], uCl: look.cl, uCs: look.cs, uFog: look.fog, tPuff: 2, tWords: 3 });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteData, 0, n * SPRITE);
    gl.bindVertexArray(this.quad.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.quad.count, gl.UNSIGNED_INT, 0, n);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    // 4) Montaje
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.main!.fbo);
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    const [a, b, d, e] = this.small;
    for (const [from, to, dx, dy] of [[this.main!, a, 1.5, 0], [a, b, 0, 1], [b, d, 1.2, 0], [d, e, 0, 1.2]] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo); gl.viewport(0, 0, to.w, to.h); gl.bindTexture(gl.TEXTURE_2D, from.tex);
      this.blur.use({ tSrc: 0, uD: [dx / from.w, dy / from.h] }); this.full();
    }
    const body = this.project(this.fiona.head), sp = this.project(add(cam.p, look.key.map((v) => v * 500) as V3)), vis = clamp(dot(look.key, fwd) * 2.5 - 0.9);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); gl.bindTexture(gl.TEXTURE_2D, this.main!.tex);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, e.tex); gl.activeTexture(gl.TEXTURE0);
    this.post.use({
      tSrc: 0, tBlur: 5, uBloom: look.bloom, uDof: look.dof, uSpeed: f.speed, uVig: look.vig, uTime: f.time % 10, uFade: f.fade, uFlash: f.flash, uAspect: aspect,
      uFocus: [clamp(body.x / W), clamp(1 - body.y / H - 0.04)], uSun: [sp.x / W, 1 - sp.y / H, vis * look.shafts], uFadeC: CREAM,
    });
    this.full();
  }

  private full(): void { this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  private drawFiona(one: Program, many: Program, u: Record<string, Uniform>): void {
    const gl = this.gl;
    one.use(u);
    for (const p of this.fiona.parts) { one.set({ uM: p.m, ...p.u }); gl.bindVertexArray(p.mesh.vao); gl.drawElements(gl.TRIANGLES, p.mesh.count, gl.UNSIGNED_INT, 0); }
    many.use(u);
    gl.bindVertexArray(this.fiona.feather.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.fiona.feather.count, gl.UNSIGNED_INT, 0, this.fiona.count);
  }

  private sort(s: number[], eye: V3, fwd: V3): number {
    const order: [number, number][] = [];
    for (let i = 0; i < s.length; i += SPRITE) { const d = dot(sub([s[i], s[i + 1], s[i + 2]], eye), fwd); if (d > 0.3 || (s[i + 8] === 0 && d > -2)) order.push([d, i]); }
    order.sort((a, b) => b[0] - a[0]);
    const n = Math.min(order.length, MAX_SPRITES);
    for (let j = 0; j < n; j++) for (let q = 0, i = order[j + order.length - n][1]; q < SPRITE; q++) this.spriteData[j * SPRITE + q] = s[i + q];
    return n;
  }

  dispose(): void { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
