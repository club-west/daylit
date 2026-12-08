/*
 * read.js
 * Environment in, design tokens out. No DOM.
 *
 *   const { tokens, css, scheme, atm } = read(env, cross, options)
 *
 *   env     = { hour, day, lat?, sky?, place?, lux? }       see light.js
 *   cross   = 0 (dark side) .. 1 (light side); animate it when the regime flips.
 *             Leave it out and the light picks a side.
 *   options = { fixed?, shapes?, tint?, well?, prefix?, contrast? }
 *
 * Three readings, one for each dimension of color:
 *   where the sun is   -> hue: the light sits on Itten's wheel, the shade opposite it,
 *                         and three planes take the triad that starts at the light
 *   the sky            -> saturation: clear air is pure, cloud and fog dull it
 *   light in the room  -> lightness: how light the ground and paper are
 *
 * No color is picked. Hues come off the wheel; each lightness is solved against
 * the surface the color sits on until it reaches a contrast target.
 */
import { clamp, lerp, sstep, color, fromHex, contrast, worst, solve } from './color.js';
import { settle, estimate, sideOf, table } from './light.js';

const RAD = Math.PI / 180;

/* ---------- the wheel ----------
   Itten's twelve-part wheel, the painter's wheel taught at the Bauhaus: yellow
   faces violet, red faces green, blue faces orange. Each stop is the pure
   color as [name, hue, lightness, chroma] in OKLCH, at its own brilliance:
   yellow is light by nature, violet is dark. */
export const WHEEL = [
  ['yellow', 100, 0.89, 0.185],
  ['yellow-orange', 82, 0.83, 0.17],
  ['orange', 62, 0.745, 0.18],
  ['red-orange', 42, 0.675, 0.21],
  ['red', 25, 0.6, 0.225],
  ['red-violet', -10, 0.55, 0.22],
  ['violet', -55, 0.46, 0.22],
  ['blue-violet', -80, 0.44, 0.24],
  ['blue', -105, 0.5, 0.2],
  ['blue-green', -165, 0.66, 0.12],
  ['green', -210, 0.7, 0.19],
  ['yellow-green', -238, 0.82, 0.2],
];
const wrap = (p) => ((p % 12) + 12) % 12;
/* The pure color at any position on the wheel, 0 (yellow) to 12. */
export function pure(pos) {
  pos = wrap(pos);
  const i = Math.floor(pos), t = pos - i, a = WHEEL[i], b = WHEEL[(i + 1) % 12];
  const hb = i === 11 ? b[1] - 360 : b[1];
  return {
    pos, name: WHEEL[Math.round(pos) % 12][0],
    h: ((lerp(a[1], hb, t) % 360) + 360) % 360, L: lerp(a[2], b[2], t), C: lerp(a[3], b[3], t),
  };
}

/* ---------- where the light sits on the wheel ----------
   Always the warm side: yellow under a high sun, orange in the late afternoon,
   red as it sets, then back toward lamplight. Mornings run rosier. */
const SUN_K = [[-18, 1], [-12, 1.6], [-8, 2.6], [-5, 3.6], [-2.5, 4], [0, 3.7], [3, 2.8], [6, 2],
  [12, 1], [25, 0], [90, 0]];
const LAMP_K = 1.6, NIGHT_K = 1;
function lightOnWheel(est) {
  const s = est.sun;
  let k = table(SUN_K, s.el)[0];
  if (s.rising) k += 0.9 * sstep(s.el, -9, -2.5) * (1 - sstep(s.el, 1, 10));
  const day = est.daylight / est.lux, lamp = est.lamp / est.lux, night = clamp(1 - day - lamp, 0, 1);
  return { K: day * k + lamp * LAMP_K + night * NIGHT_K, day, lamp, night };
}

/* ---------- fixed hues ----------
   Colors whose hue carries meaning, so it must not move with the sun: a brand
   color, success, danger. Each is given as a hue in degrees, as { h, c, l? },
   or as a hex color, and comes back as three tokens: the color solved to read
   on the page, a pale wash of it, and the text color to put on a fill of it. */
const TOKENS = ['bg', 'surface', 'well', 'line', 'lineStrong', 'ink', 'ink2', 'ink3', 'mute',
  'inverse', 'inverseInk', 'inverseInk2', 'inverseInk3', 'inverseLine',
  'accent', 'onAccent', 'accentWash', 'plane1', 'plane2', 'plane3', 'shade'];
function named(given, taken) {
  return Object.keys(given || {}).map((name) => {
    if (!/^[a-z][a-zA-Z0-9]*$/.test(name) || taken.includes(name) || /Wash$|^on[A-Z]/.test(name))
      throw new TypeError('ambient: "' + name + '" cannot be the name of a color here');
    taken.push(name);
    const v = given[name];
    if (typeof v === 'number') return { name, h: v, C: 0.15, L: null };
    if (typeof v === 'string') { const c = fromHex(v); return { name, h: c.h, C: c.C, L: c.L }; }
    if (v && Number.isFinite(v.h)) return { name, h: v.h, C: v.c == null ? 0.15 : v.c, L: v.l == null ? null : v.l };
    throw new TypeError('ambient: "' + name + '" must be a hue in degrees, { h, c, l } or a hex color');
  });
}

/* ---------- shapes ----------
   Colors that never carry text: a logo, an illustration, cut paper. A shape is
   kept as written and moved only as far as it takes to be seen on the page. */
const SEEN = 1.3;

// The lightness at which black ink and white ink read equally badly.
const LV = 0.5575;
const dash = (k) => k.replace(/[A-Z0-9]/g, (m) => '-' + m.toLowerCase());

export function read(env, cross, options) {
  env = settle(env);
  const opts = options || {};
  const est = estimate(env);
  const lux = env.lux != null ? env.lux : est.lux;
  const x = Math.log10(lux);
  const e = cross == null ? (sideOf(null, env) === 'light' ? 1 : 0) : cross * cross * cross * (cross * (cross * 6 - 15) + 10);
  const sky = env.sky;
  const s = est.sun;
  // Asked for more contrast, every text color is held to 7:1 instead of 4.5:1 and edges are drawn harder.
  const more = opts.contrast === 'more';
  const AA = more ? 7 : 4.5;
  // How strongly the page itself takes the color of the light: 1 is the full painting, 0 is neutral paper and ink.
  const tint = opts.tint == null ? 1 : clamp(opts.tint, 0, 1);
  if (opts.well != null && opts.well !== 'shade' && opts.well !== 'surface')
    throw new TypeError('ambient: well is "shade" or "surface", not "' + opts.well + '"');

  const glare = sstep(x, 3.3, 4.6);
  const clarity = clamp(1 - Math.max(sky.cloud * 0.85, sky.haze, sky.wet * 0.9), 0, 1);
  const share = lightOnWheel(est);
  const sunPower = clarity * sstep(s.el, -1, 5) * share.day;

  // Hue. The light, the shade opposite it, and a neighbor of the shade for dark paper.
  const K = share.K;
  const kP = pure(K), sP = pure(K + 6), nP = pure(K + 5.1);
  // Saturation. While the sun is up the sky sets it; after dark, lamplight is not dulled.
  const vivid = lerp(1, lerp(0.4, 1, Math.pow(clarity, 0.8)), sstep(s.el, -6, 3));

  // Lightness. Each side has its own slope; the crossing joins them. Near the
  // middle the planes melt into one grey, so the ink keeps all the reach there is.
  const LgD = lerp(0.14, 0.25, sstep(x, -0.5, 1.9));
  const LgL = lerp(0.8, 0.975, sstep(x, 1.3, 4.4));
  const LpL = lerp(0.935, 0.992, sstep(x, 1.2, 3.8));
  const Lg = lerp(LgD, LgL, e);
  const light = Lg >= LV;
  const melt = sstep(Math.abs(Lg - LV), 0, 0.2);
  const Lp = Math.min(0.997, Lg + lerp(0.045, LpL - LgL, e) * melt);
  const fade = lerp(1, 0.55, glare); // full sun bleaches the ground
  const Cg = (light ? 0.085 * fade : 0.08) * vivid * melt * tint;

  // By day the paper takes the light and the ground takes the shade.
  // In the dark both are deep shade, a step apart on the wheel.
  const paperH = light ? kP.h : nP.h, paperC = (light ? 0.05 * fade : 0.075) * vivid * melt * tint;
  const bg = color(Lg, Cg, sP.h);
  const surface = color(Lp, paperC, paperH);
  // A well is cut into the ground, so it takes the shade. On a page that is all
  // paper, with no ground showing, it can be asked to stay paper: the surface's
  // own hue at the well's depth.
  const Lw = Lg + (light ? 0.4 * (Lp - Lg) : 0.08 * melt);
  const well = opts.well === 'surface' ? color(Lw, paperC, paperH) : color(Lw, Cg, sP.h);
  const Ys = [bg.Y, surface.Y, well.Y]; // every surface running text can sit on

  // Which side is the ink on? Whichever can reach further.
  const darker = worst(0, Ys) >= worst(1, Ys);
  const budget = Math.max(worst(0, Ys), worst(1, Ys));
  const near = darker ? Math.min(Lg, Lp, well.L) : Math.max(Lg, Lp, well.L);

  // Ink works harder in glare and eases off in the dark, where full white blooms.
  // It gives up a tenth of its reach, when there is reach to spare, to stay a color:
  // dark ink is deep shade, never black; light ink is pale light, never white.
  const dim = 1 - sstep(x, 0.3, 1.8);
  const want = lerp(lerp(lerp(11.8, 10.5, dim), lerp(12, 14.5, sstep(x, 1.6, 2.8)), e), 19, glare);
  const T1 = Math.min(want, budget * lerp(1, 0.9, sstep(budget, 6, 11)));
  const T2 = lerp(7.2, 9, glare);
  const T3 = more ? 7.1 : lerp(4.6, 5.6, glare);
  const Tt = more ? 7.1 : 4.6 + 0.9 * glare; // anything tinted that carries text
  const inkH = darker ? sP.h : kP.h, inkC = (darker ? 0.085 * lerp(0.7, 1, vivid) : 0.04) * tint;
  const ink = solve(inkH, inkC, T1, Ys, darker, near);
  const ink2 = solve(inkH, inkC, T2, Ys, darker, near);
  const ink3 = solve(inkH, inkC * 0.7, T3, Ys, darker, near);

  // Contours are drawn in the shade color.
  const Tl = more ? 3 : lerp(1.14, 1.24, clarity) + 0.2 * glare;
  const line = solve(sP.h, 0.05 * vivid * tint, Tl, Ys, darker, near);
  const lineStrong = solve(sP.h, 0.09 * vivid * tint, more ? 4.5 : 3 + 0.6 * glare, Ys, darker, near);
  const mute = solve(sP.h, 0.035 * tint, more ? 4.5 : 3, Ys, darker, near);

  // An inverse block is the page turned inside out: filled with the ink and
  // written in the paper's color (a footer, a filled button). Its quieter text
  // and its rules are solved against the ink, as the page's are against the
  // page, in the color the ink has on the other side of the crossing.
  const inverse = ink, inverseInk = surface;
  const reach = contrast(inverseInk.Y, inverse.Y);
  const invH = darker ? kP.h : sP.h, invC = (darker ? 0.04 : 0.085 * lerp(0.7, 1, vivid)) * tint;
  const onInverse = (C, target) => solve(invH, C, Math.min(target, reach), [inverse.Y], !darker, inverse.L);
  const inverseInk2 = onInverse(invC, T2), inverseInk3 = onInverse(invC * 0.7, T3);
  const inverseLine = onInverse(0.05 * vivid * tint, Tl);

  // Colors that carry text or a line on the page. Lightness is solved; if the
  // hue's own brilliance sits further from the surface, it keeps that instead.
  const tinted = (hue, C, target, natural) => {
    const rest = (c) => {
      if (natural == null || c.C === 0) return c;
      const L = darker ? Math.min(c.L, natural) : Math.max(c.L, Math.min(natural, 0.84));
      return L === c.L ? c : color(L, C, hue);
    };
    const first = rest(solve(hue, C, target, Ys, darker, near));
    // A wash is a pale tint of the same hue, not a blend with the paper:
    // blending toward a complement only makes grey.
    const wash = color(lerp(surface.L, first.L, 0.13), 0.3 * C * melt, hue);
    const final = rest(solve(hue, C, target, Ys.concat(wash.Y), darker, near));
    // Mid-crossing there is no contrast to spare for a tinted fill, so it drops out.
    return contrast(final.Y, wash.Y) >= AA ? [final, wash] : [final, surface];
  };
  // Text on a fill of a tinted color: near-white paper or near-black pitch, whichever reads better.
  const paper = color(0.985, 0.02 * tint, kP.h), pitch = color(0.16, 0.05 * tint, sP.h);
  const on = (c) => (contrast(paper.Y, c.Y) >= contrast(pitch.Y, c.Y) ? paper : pitch);

  // The accent is the complement of whatever the page is made of:
  // shade on light paper, light on a dark ground.
  const aP = darker ? sP : kP;
  const [accent, accentWash] = tinted(aP.h, aP.C * vivid, Tt, aP.L);
  const onAccent = on(accent);

  // Three planes of flat color: the triad that starts at the light. By day each
  // is its hue at full brilliance, lightened only as far as the page ink needs to
  // read on it. In the dark each is a deep version that carries the pale ink.
  const planeAt = (pos) => {
    const p = pure(pos), C = p.C * vivid * melt;
    const rest = darker ? Math.max(p.L, 0.62) : 0.48;
    const L0 = lerp(surface.L, rest, melt);
    const need = Math.min(more ? 7.1 : darker ? 5.6 + 0.9 * glare : 5.2, contrast(ink.Y, surface.Y));
    const ok = (L) => { const c = color(L, C, p.h); return contrast(ink.Y, c.Y) >= need ? c : null; };
    let best = ok(L0);
    if (best) return best;
    let a = darker ? 1 : 0, b = L0; // a reads, b does not
    best = ok(a) || surface;
    for (let i = 0; i < 14; i++) {
      const m = (a + b) / 2, c = ok(m);
      if (c) { a = m; best = c; } else b = m;
    }
    return best;
  };
  const triad = [K, K + 4, K + 8].map(wrap);
  const plane1 = planeAt(triad[0]), plane2 = planeAt(triad[1]), plane3 = planeAt(triad[2]);

  // Depth. A hard light throws a hard shadow, and the shadow is a color: the
  // shade, flat and opaque. The sun moves it; a lamp drops it straight down;
  // cloud blurs it away. In the dark, depth is carried by lighter surfaces.
  const hard = Math.max(sunPower, 0.75 * share.lamp);
  const len = lerp(4, 20, 1 - sstep(s.el, 4, 55));
  const az = s.az * RAD;
  const dx = -Math.sin(az) * len * sunPower;
  const dy = lerp(lerp(3, 5, share.lamp), Math.max(3, len * (0.35 + 0.65 * Math.cos(az))), sunPower);
  const blur = lerp(20, 0, hard);
  const shade = color(Lg - lerp(0.1, 0.24, hard) * melt, 0.14 * vivid * melt * tint, sP.h);
  const lit = light ? melt : 0;
  const px = (n) => n.toFixed(1) + 'px';
  const rgba = (alpha) => 'rgba(' + shade.rgb.join(',') + ',' + (alpha * lit).toFixed(3) + ')';
  const shadowSheet = px(dx) + ' ' + px(dy) + ' ' + px(blur) + ' ' + rgba(lerp(0.45, 1, hard));
  const shadowRaised =
    px(dx * 0.22) + ' ' + px(Math.max(1.5, dy * 0.22)) + ' ' + px(blur * 0.15) + ' ' + rgba(lerp(0.45, 1, hard));
  const shadowFloat = '0 10px 30px rgba(0,0,0,' + lerp(0.5, 0.16, e).toFixed(3) + ')';

  // Light text on dark looks heavier than it is, so thin it. Thicken it against glare.
  const grade = Math.round(lerp(-38 - 10 * dim, 0, e) + 70 * glare * e);

  const tokens = { bg, surface, well, line, lineStrong, ink, ink2, ink3, mute,
    inverse, inverseInk, inverseInk2, inverseInk3, inverseLine,
    accent, onAccent, accentWash, plane1, plane2, plane3, shade };

  // Fixed hues go a little quieter under cloud, like everything else, but keep their hue.
  const soft = lerp(0.84, 1, vivid);
  const taken = TOKENS.slice();
  for (const f of named(opts.fixed, taken)) {
    const [c, wash] = tinted(f.h, f.C * soft, Tt, f.L);
    tokens[f.name] = c;
    tokens[f.name + 'Wash'] = wash;
    tokens['on' + f.name[0].toUpperCase() + f.name.slice(1)] = on(c);
  }
  // Shapes keep their own color. One that would vanish into the page steps away
  // from it on the ink's side: darker than a light page, lighter than a dark one.
  for (const f of named(opts.shapes, taken)) {
    const L = f.L == null ? 0.7 : f.L, C = f.C * soft * melt;
    const own = color(L, C, f.h);
    tokens[f.name] = worst(own.Y, Ys) >= SEEN ? own : solve(f.h, C, SEEN, Ys, darker, darker ? Math.min(L, near) : Math.max(L, near));
  }

  const pre = '--' + (opts.prefix == null ? 'ambient' : opts.prefix) + (opts.prefix === '' ? '' : '-');
  const css = {};
  for (const k in tokens) css[pre + dash(k)] = tokens[k].hex;
  css[pre + 'shadow-sheet'] = shadowSheet;
  css[pre + 'shadow-raised'] = shadowRaised;
  css[pre + 'shadow-float'] = shadowFloat;
  css[pre + 'grade'] = String(grade);

  return {
    tokens, css,
    scheme: darker ? 'light' : 'dark', // for the CSS color-scheme property
    atm: {
      lux, est, sun: s, e, L: Lg, inkIsDark: darker, budget, share,
      K, shadeK: wrap(K + 6), triad, light: kP.name, shadeName: sP.name, planes: triad.map((p) => pure(p).name),
      vivid, clarity, glare, sunPower, hard, melt, grade,
      shadow: { dx, dy, blur },
      targets: { ink: T1, ink2: T2, ink3: T3 },
      Ys,
    },
  };
}

/* The custom properties as a block of CSS text: for a server-rendered first
   paint, or a static fallback for pages that load without JavaScript. */
export function cssText(out, selector) {
  const lines = Object.keys(out.css).map((k) => '  ' + k + ': ' + out.css[k] + ';');
  return (selector || ':root') + ' {\n' + lines.join('\n') + '\n  color-scheme: ' + out.scheme + ';\n}\n';
}
