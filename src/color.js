/*
 * color.js
 * OKLCH in, 8-bit sRGB out, and the contrast arithmetic everything else leans on.
 */
const RAD = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function labToLinear(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
const inGamut = (c) => c.every((v) => v >= -0.0001 && v <= 1.0001);
const encode = (v) => {
  v = clamp(v, 0, 1);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
};
const decode = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const hex2 = (n) => n.toString(16).padStart(2, '0');

/* A color that is guaranteed displayable: chroma is reduced until it fits sRGB.
   Y (relative luminance) is measured from the rounded 8-bit value, so contrast
   numbers describe exactly what reaches the screen. */
export function color(L, C, h) {
  L = clamp(L, 0, 1);
  const cos = Math.cos(h * RAD), sin = Math.sin(h * RAD);
  let lin = labToLinear(L, C * cos, C * sin);
  if (!inGamut(lin)) {
    let lo = 0, hi = C;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(labToLinear(L, mid * cos, mid * sin))) lo = mid;
      else hi = mid;
    }
    C = lo;
    lin = labToLinear(L, C * cos, C * sin);
  }
  const rgb = lin.map((v) => Math.round(encode(v) * 255));
  const Y = 0.2126 * decode(rgb[0] / 255) + 0.7152 * decode(rgb[1] / 255) + 0.0722 * decode(rgb[2] / 255);
  return { hex: '#' + rgb.map(hex2).join(''), rgb, Y, L, C, h, a: C * cos, b: C * sin };
}
const fromLab = (L, a, b) => color(L, Math.hypot(a, b), Math.atan2(b, a) / RAD);
export const mix = (c1, c2, t) => fromLab(lerp(c1.L, c2.L, t), lerp(c1.a, c2.a, t), lerp(c1.b, c2.b, t));

/* '#rgb' or '#rrggbb' -> the same color in OKLCH. */
export function fromHex(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) throw new TypeError('ambient: not a hex color: ' + hex);
  const s = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => decode(parseInt(s.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const ss = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return fromLab(
    0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * ss,
    1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * ss,
    0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * ss,
  );
}

/* WCAG 2 contrast ratio from two relative luminances. */
export const contrast = (Ya, Yb) => (Math.max(Ya, Yb) + 0.05) / (Math.min(Ya, Yb) + 0.05);
/* The lowest contrast a luminance reaches against a list of surfaces. */
export const worst = (Y, Ys) => Ys.reduce((m, s) => Math.min(m, contrast(Y, s)), Infinity);

/* Find the color of this hue closest to the surface that still reaches the
   target against every surface in Ys. If nothing can, return pure black or
   white: the most any ink can do. */
export function solve(h, C, target, Ys, darker, Lnear) {
  const ext = darker ? 0 : 1;
  const test = (L) => {
    const c = color(L, C, h);
    return worst(c.Y, Ys) >= target ? c : null;
  };
  let best = test(ext);
  if (!best) return color(ext, 0, 0);
  let a = ext, b = Lnear;
  for (let i = 0; i < 16; i++) {
    const m = (a + b) / 2;
    const c = test(m);
    if (c) { a = m; best = c; } else b = m;
  }
  return best;
}
