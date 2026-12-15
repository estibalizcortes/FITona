export const route = [0, 1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6, 0, 7];
export const cues = [0, 7, 16, 24, 33, 38, 47, 51, 60, 64, 73, 77, 86, 92];
export const titles = [
  'Hola, soy Fiona',
  'Comida',
  'Trabajo',
  'Deporte',
  'Salud',
  'Economía',
  'Cuidado personal',
  'FITona',
];
export const lines = [
  '¿Volamos juntas?',
  'Algo rico para empezar el día',
  'Tus ideas y tareas, en un solo lugar',
  'Cada paso cuenta',
  '¿Cómo te sientes hoy?',
  'Tus gastos y tus metas',
  'Un ratito para ti',
  'Tu vida, más equilibrada',
];
const { sin, cos, PI } = Math;
const smooth = (x: number) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};
const poses = [0, 1, 2, 3, 4, 5, 6, 8, 7, 2, 1];
const eyes = [
  [330, 265],
  [750, 265],
  [1180, 265],
  [332, 578],
  [751, 578],
  [1180, 577],
  [332, 998],
  [752, 998],
  [1180, 998],
];
export async function film(canvas: HTMLCanvasElement) {
  const [city, bird, props] = await Promise.all(
    ['sevilla', 'fiona', 'decorado'].map(async (name) => {
      const img = new Image();
      img.src = 'vuelo/' + name + '.webp';
      await img.decode();
      return img;
    }),
  );
  const c = canvas.getContext('2d', { alpha: false })!;
  return (t: number, lift: number) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = Math.min(devicePixelRatio, 1600 / Math.max(w, h));
    if (!w || !h) return -1;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
      c.imageSmoothingQuality = 'high';
    }
    c.setTransform(d, 0, 0, d, 0, 0);
    const index = cues.reduce((k, v, i) => (t >= v ? i : k), 0),
      scene = route[index];
    const end = cues[index + 1] ?? Infinity,
      duration = end - cues[index];
    const p = (t - cues[index]) / duration;
    const sky = smooth((t - 89) / 6);
    const bank = 0.031 * sin(t * 1.14) + 0.042 * sin(t * 0.51) - 0.09 * sin(PI * sky);
    const margin = Math.max(0.31 * w, 0.31 * h);
    const edge = w + margin - (w + 2 * margin) * smooth((t - end + 1.65) / 1.65);
    const prop = (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      x: number,
      y: number,
      a: number,
      b: number,
    ) => c.drawImage(props, sx, sy, sw, sh, x, y, a, b);
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(bank);
    c.translate(-w / 2, -h / 2);
    function place(id: number, u: number) {
      const a = Math.max(w * 1.36, h * 2.35) * (1 + 0.045 * cos(t * 0.83)),
        b = a / 2;
      const pan = id === 7 ? 0.5 + 0.33 * sin((t - 94) * 0.14) : 0.12 + 0.76 * u;
      const left = -(a - w) * pan,
        top = (h - b) * (0.5 + 0.18 * sin(t * 0.84));
      c.drawImage(
        city,
        (id % 2) * 627 + 3,
        Math.floor(id / 2) * 313.5 + 3,
        621,
        307,
        left,
        top,
        a,
        b,
      );
      if (id === 0) {
        for (let j = 0; j < 3; j++) {
          const x = w * 1.2 - (((t * 0.21 + j) * w) % (3 * w));
          prop(0, 667, 569, 580, x, h * (0.66 + 0.115 * sin(t * 0.92 + j)), w * 1.08, w * 1.1);
        }
      }
      if (id === 7) {
        for (let j = 0; j < 4; j++) {
          const size = Math.max(w, h) * (0.55 + 0.16 * j);
          prop(
            580,
            679,
            672,
            430,
            1.3 * w - (((t * 0.08 + j) * w) % (4 * w)),
            h * (0.53 + 0.12 * sin(j + t * 0.45)),
            size,
            size * 0.65,
          );
        }
      }
    }
    place(scene, p);
    if (t > end - 1.65) {
      c.save();
      c.beginPath();
      c.rect(edge, -h, 3 * w + margin, 3 * h);
      c.clip();
      place(route[index + 1], 0);
      c.restore();
    }
    c.restore();
    const wave = t * 2.18 + 0.16 * sin(t * 3.4);
    const beat = wave % 10;
    // Congelamos la fase en extensión durante el planeo.
    const phase = (Math.min(beat, 6.23) + Math.max(beat - 9.23, 0)) % 1;
    const frame = poses[Math.floor(phase * poses.length)];
    const [ex, ey] = eyes[frame],
      col = (frame % 3) * 418,
      row = Math.floor(frame / 3) * 418;
    const size =
      Math.min(w * 0.54, h * 0.39) *
      (0.79 +
        0.16 * cos(0.78 * t) +
        0.09 * sin(1.63 * t) +
        0.38 * (1 - smooth(t / 5)) -
        0.31 * sky);
    const x = Math.max(
      size * 0.56,
      Math.min(w - size * 0.51, w * (0.44 + 0.115 * sin(0.66 * t) + 0.048 * sin(1.36 * t))),
    );
    const track =
      h * (0.47 + 0.086 * sin(t * 1.35) + 0.052 * cos(t * 0.47) - 0.13 * lift - 0.055 * sky) +
      size * 0.032 * cos(phase * PI * 2);
    c.save();
    c.translate(x, Math.max(size * 0.76, Math.min(track, h * 0.67 - size * 0.54)));
    c.rotate(0.17 * cos(t * 1.35) - lift * 0.24 - 0.32 * sin(PI * sky));
    c.scale(size / 350, size / 350);
    c.drawImage(
      bird,
      col,
      row,
      418,
      frame === 5 ? 438 : 418,
      col - ex + 125,
      row - ey - 27,
      418,
      frame === 5 ? 438 : 418,
    );
    c.restore();
    if (t > end - 1.65 && end !== 92) {
      c.save();
      c.translate(w / 2, h / 2);
      c.rotate(bank);
      c.translate(-w / 2, -h / 2);
      const span = Math.max(h * 0.42, w * 0.24);
      c.fillStyle = '#624437';
      c.fillRect(edge - span * 0.18, -h, span * 0.36, 3 * h);
      prop(109, 85, 333, 454, edge - span / 2, -h * 0.23, span, h * 1.46);
      c.restore();
    }
    if (scene === 7) {
      const span = Math.max(w, h) * 1.24;
      for (let j = 0; j < 2; j++) {
        const u = ((t - 92) * 0.135 + j) % 2;
        prop(
          580,
          679,
          672,
          430,
          w - u * (w + span),
          h * (0.56 + 0.12 * cos(t * 0.62 + j)),
          span,
          span * 0.64,
        );
      }
    } else {
      const s = Math.max(w, h) * 0.69;
      prop(
        526,
        32,
        718,
        490,
        w - ((t * 0.39) % 2) * (w + s),
        -s * 0.46 + 0.04 * h * sin(t * 2),
        s,
        s * 0.69,
      );
    }
    const bloom = Math.exp(-((t - 92) ** 2) * 0.88);
    if (bloom > 0.001) {
      c.globalAlpha = bloom;
      prop(580, 679, 672, 430, -w * 0.75, -h * 0.55, 2.7 * w, 2.3 * h);
      c.fillStyle = '#fff5dccc';
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    for (let i = 1; i <= 63; i++) {
      const a = (i * 17.27 + t * (0.12 + (i % 7) * 0.04)) % 1;
      c.fillStyle = i % 4 ? '#fff5b4aa' : '#ffd1cfdb';
      c.beginPath();
      c.ellipse(
        w * (1 - a),
        h * ((i * 0.618 + t * 0.035) % 1) + sin(i + t) * 16,
        1 + (i % 4),
        0.6 + (i % 2),
        t + i,
        0,
        PI * 2,
      );
      c.fill();
    }
    return t < 5 ? 0 : scene === 0 || end - t < 1.3 || t - cues[index] < 0.5 ? -1 : scene;
  };
}
