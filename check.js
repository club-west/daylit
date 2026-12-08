/* node check.js       sweeps the whole environment space, reports the worst contrast
                       every text token reaches on every surface it can sit on, and
                       fails if any drops under its floor.
   node check.js show  also prints the palette at a run of times and skies. */
import * as A from './src/index.js';

const day = 342;
// Fixed hues the sweep carries: three given as hue and chroma, one as a hex color.
// Shapes carry no text: one mid, one very light, one very dark, so each has a page it would vanish into.
const OPTS = {
  fixed: { gain: { h: 152, c: 0.15 }, loss: { h: 27, c: 0.19 }, warn: { h: 68, c: 0.15 }, brand: '#c8553d' },
  shapes: { ochre: '#f0b13a', chalk: '#fbf7ee', coal: '#1d1a22' },
};
const FIXED = Object.keys(OPTS.fixed), SHAPES = Object.keys(OPTS.shapes);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const failures = [];
const expect = (ok, what) => { if (!ok) failures.push(what); };

function sweep(title, opts, floors) {
  const worst = {};
  const note = (k, v, where) => { if (!(k in worst) || v < worst[k].v) worst[k] = { v, where }; };
  let n = 0;
  const run = (env, cross, where) => {
    const { tokens: t } = A.read(env, cross, opts);
    const S = [t.bg.Y, t.surface.Y, t.well.Y];
    const settled = cross === 0 || cross === 1;
    for (const k of ['ink', 'ink2', 'ink3', 'accent', ...FIXED]) note(k, A.worst(t[k].Y, S), where);
    for (const k of ['accent', ...FIXED]) {
      note(k + ' on its wash', A.contrast(t[k].Y, t[k + 'Wash'].Y), where);
      note('text on ' + k + ' fill', A.contrast(t['on' + cap(k)].Y, t[k].Y), where);
    }
    const P = [t.plane1.Y, t.plane2.Y, t.plane3.Y];
    note('ink on the planes', A.worst(t.ink.Y, P), where);
    for (const k of SHAPES) note('shape ' + k + ' against the page', A.worst(t[k].Y, S), where);
    for (const k of ['inverseInk', 'inverseInk2', 'inverseInk3']) note(k + ' on an inverse block', A.contrast(t[k].Y, t.inverse.Y), where);
    if (settled) {
      note('ink on the planes (settled)', A.worst(t.ink.Y, P), where);
      note('control border (settled)', A.worst(t.lineStrong.Y, S), where);
      note('muted mark (settled)', A.worst(t.mute.Y, S), where);
      note('hairline (settled)', A.worst(t.line.Y, S), where);
      note('hairline on an inverse block (settled)', A.contrast(t.inverseLine.Y, t.inverse.Y), where);
      note('ink hierarchy 1 vs 2 (settled)', A.worst(t.ink.Y, S) - A.worst(t.ink2.Y, S), where);
      note('paper against ground (settled)', A.contrast(t.surface.Y, t.bg.Y), where);
      note('planes against paper (settled)', A.worst(t.surface.Y, P), where);
    }
    for (const k in t) if (!/^#[0-9a-f]{6}$/.test(t[k].hex)) throw new Error('bad hex ' + k + ' ' + where);
    n++;
  };
  const crossings = floors.settledOnly ? [0, 1] : [0, 0.2, 0.35, 0.45, 0.5, 0.55, 0.65, 0.8, 1];
  const step = floors.coarse ? 0.5 : 0.25;
  for (const [name, sky] of Object.entries(A.SKIES))
    for (const place of ['inside', 'outside'])
      for (let hour = 0; hour < 24; hour += step) {
        const env = { hour, day, lat: 40, sky, place };
        const where = `${name} ${place} ${hour}`;
        for (const cross of crossings) run(env, cross, where + ' cross ' + cross);
        for (const lg of [-0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5])
          for (const cross of [0, 1]) run({ ...env, lux: 10 ** lg }, cross, where + ` lux 1e${lg} cross ${cross}`);
      }
  // fine sweep through the crossing itself
  if (!floors.settledOnly && !floors.coarse)
    for (let c = 0; c <= 1.0001; c += 0.002)
      for (const hour of [7.4, 12, 16.4, 22.9])
        for (const lux of [undefined, 3, 30, 3000])
          run({ hour, day, lat: 40, sky: A.SKIES.clear, place: 'inside', lux }, c, `crossing ${c.toFixed(3)} @${hour} lux ${lux}`);
  // other seasons and latitudes, for the hues a December sun at 40 north never reaches
  for (const d of [80, 172, 266])
    for (const lat of [40, -34, 64])
      for (const place of ['inside', 'outside'])
        for (let hour = 0; hour < 24; hour += step)
          for (const cross of [0, 1]) run({ hour, day: d, lat, sky: A.SKIES.clear, place }, cross, `day ${d} lat ${lat} ${place} ${hour} cross ${cross}`);

  console.log(`${title}: ${n} states\n`);
  for (const k in worst) {
    const floor = floors.pick(k);
    const ok = floor == null || worst[k].v >= floor - 0.005;
    expect(ok, `${title}: ${k} reached ${worst[k].v.toFixed(2)}, floor ${floor}, at ${worst[k].where}`);
    console.log(k.padEnd(32), worst[k].v.toFixed(2).padStart(6), floor == null ? '      ' : (ok ? '  >= ' : '  !! ') + floor, '  worst at', worst[k].where);
  }
  console.log();
}

/* Every state, crossings included: text never under 4.5 to 1. */
const floor = (k) => (/^shape/.test(k) ? 1.3 : /settled/.test(k) ? (/border|muted/.test(k) ? 3 : null) : 4.5);
sweep('all states', OPTS, { pick: floor });
/* The same promises with the page's own color turned down, and turned off. */
sweep('tint 0.3', { ...OPTS, tint: 0.3 }, { coarse: true, pick: floor });
sweep('tint 0', { ...OPTS, tint: 0 }, { coarse: true, pick: floor });
/* And with the wells kept in the paper's hue. */
sweep('paper wells', { ...OPTS, well: 'surface' }, { coarse: true, pick: floor });
sweep('paper wells, tint 0.3', { ...OPTS, well: 'surface', tint: 0.3 }, { coarse: true, pick: floor });
/* Asked for more contrast, settled on either side: text never under 7 to 1, edges at least 3. */
sweep('more contrast, settled', { ...OPTS, contrast: 'more' }, {
  settledOnly: true,
  pick: (k) => (/^shape/.test(k) ? 1.3 : /border|muted/.test(k) ? 4.5 : /hairline/.test(k) ? 3 : /settled/.test(k) && !/ink on the planes/.test(k) ? null : 7),
});

/* ---------- the pieces around the solver ---------- */

// The sun's clock: Cookeville, Tennessee, 8 December 2026. NOAA puts solar noon at 11:34 CST.
const noon = A.solar(new Date('2026-12-08T17:34:00Z'), -85.5016);
expect(Math.abs(noon.hour - 12) < 0.02 && noon.day === 342, 'solar(): Cookeville solar noon came out at ' + noon.hour.toFixed(3) + ' on day ' + noon.day);
const guess = A.solar(new Date());
expect(guess.hour >= 0 && guess.hour < 24 && guess.day >= 1 && guess.day <= 366, 'solar(): no-longitude guess out of range');

// A brand color given as hex comes back as itself when it already reads on the page.
const brand = A.fromHex('#c8553d');
expect(brand.hex === '#c8553d', 'fromHex(): round trip gave ' + brand.hex);
const deep = A.read({ hour: 12, day: 172, place: 'outside' }, 1, { fixed: { brand: '#7a2e1f' } }).tokens.brand.hex;
expect(deep === '#7a2e1f', 'a brand color that already reads on the page was changed to ' + deep);

// A shape that can already be seen is left exactly as written; with no tint the page is neutral.
const midday = { hour: 12, day: 172, place: 'inside' };
const shaped = A.read(midday, 1, { shapes: { cobalt: '#1f4bd8', ochre: '#f0b13a' } }).tokens;
expect(shaped.cobalt.hex === '#1f4bd8' && shaped.ochre.hex === '#f0b13a', 'shapes on a clear noon page came back as ' + shaped.cobalt.hex + ' ' + shaped.ochre.hex);
expect(!('cobaltWash' in shaped), 'a shape should add one token');
const plain = A.read(midday, 1, { tint: 0 }).tokens;
expect(['bg', 'surface', 'well', 'ink', 'ink2', 'line'].every((k) => plain[k].C < 0.002), 'tint 0 left color in the page');
let clash = false; try { A.read(midday, 1, { fixed: { brand: 30 }, shapes: { brand: '#123456' } }); } catch (e) { clash = true; }
expect(clash, 'the same name as a fixed hue and a shape should be refused');

// Property names.
const names = Object.keys(A.read({ hour: 12, day: 172 }, 1, { fixed: { brand: 30 } }).css);
expect(names.includes('--ambient-ink-2') && names.includes('--ambient-on-brand') && names.includes('--ambient-brand-wash'), 'default prefix: ' + names.join(' '));
expect(Object.keys(A.read({ hour: 12, day: 172 }, 1, { prefix: '' }).css).includes('--ink-2'), 'empty prefix');
expect(Object.keys(A.read({ hour: 12, day: 172 }, 1, { prefix: 'x' }).css).includes('--x-line-strong'), 'custom prefix');
expect(/^:root \{\n {2}--ambient-bg: #[0-9a-f]{6};[\s\S]*color-scheme: (light|dark);\n\}\n$/.test(A.cssText(A.read({ hour: 12, day: 172 }))), 'cssText()');

// A sky can be given by name, and a name that is not a sky is refused.
const hexes = (sky) => JSON.stringify(A.read({ hour: 12, day: 172, sky }, 1).css);
expect(hexes('rain') === hexes(A.SKIES.rain) && hexes('rain') !== hexes('clear'), 'sky by name');
try { A.read({ hour: 12, day: 172, sky: 'drizzle' }, 1); expect(false, 'unknown sky name accepted'); }
catch (e) { expect(/no sky called/.test(e.message), 'unknown sky name: ' + e.message); }

// An inverse block: filled with the ink, written in the paper's color.
const inv = A.read(midday, 1).tokens;
expect(inv.inverse.hex === inv.ink.hex && inv.inverseInk.hex === inv.surface.hex, 'an inverse block should be ink filled and paper written');
expect(A.contrast(inv.inverseInk2.Y, inv.inverse.Y) > A.contrast(inv.inverseInk3.Y, inv.inverse.Y), 'inverse text should get quieter from 2 to 3');

// A well takes the shade unless asked to stay paper; then it has the surface's hue.
const hueGap = (a, b) => Math.abs(((a.h - b.h + 540) % 360) - 180);
const shadeWell = A.read(midday, 1).tokens, paperWell = A.read(midday, 1, { well: 'surface' }).tokens;
expect(hueGap(shadeWell.well, shadeWell.surface) > 90, 'by default the well should take the shade');
expect(hueGap(paperWell.well, paperWell.surface) < 1 && paperWell.well.L < paperWell.surface.L, 'well: "surface" should be the paper, a step down');
try { A.read(midday, 1, { well: 'paper' }); expect(false, 'unknown well accepted'); }
catch (e) { expect(/well is/.test(e.message), 'unknown well: ' + e.message); }

// Daylight picks the side, not the lamps: indoors the page is dark from dusk, lamps on or not.
const evening = { hour: 19, day: 342, lat: 36.16, place: 'inside' };
expect(A.estimate(evening).lamp > 100 && A.sideOf(null, evening) === 'dark', 'a lamp-lit evening indoors should be the dark side');
expect(A.sideOf(null, { ...evening, hour: 12 }) === 'light', 'noon indoors should be the light side');
expect(A.sideOf(null, { ...evening, lux: 300 }) === 'light', 'a measured lux should be taken as it is');
const dusk = A.sun(12, 342, 36.16).set;
let crossed = null;
for (let h = 12, side = 'light'; h < 24 && crossed == null; h += 1 / 60) if ((side = A.sideOf(side, { ...evening, hour: h })) === 'dark') crossed = h;
expect(crossed != null && Math.abs(crossed - dusk) < 0.5, 'indoors the page should cross within half an hour of sunset, not at ' + crossed);

// Skies from forecast codes stay in range.
for (let code = 0; code < 100; code++)
  for (const cover of [undefined, 0, 50, 100])
    for (const v of Object.values(A.skyFromWMO(code, cover))) expect(v >= 0 && v <= 1, 'skyFromWMO(' + code + ', ' + cover + ') out of range');

// watch(), against a stand-in for an element (no browser here, so crossings jump).
const props = {};
const target = { style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } } };
let calls = 0;
const w = A.watch({ target, hour: 12, day: 172, place: 'outside', fixed: { brand: '#c8553d' }, onChange: () => calls++ });
expect(Object.keys(props).length === 29 && props['color-scheme'] === 'light' && w.read().side === 'light', 'watch(): first paint set ' + Object.keys(props).length + ' properties, scheme ' + props['color-scheme']);
const noonBg = props['--ambient-bg'];
w.set({ hour: 0.5 });
expect(w.read().side === 'dark' && props['color-scheme'] === 'dark', 'watch(): midnight outside should be the dark side');
w.set({ mode: 'light' });
expect(w.read().side === 'light' && props['color-scheme'] === 'light', 'watch(): mode "light" should hold the light side at midnight');
w.set({ mode: 'auto', hour: 12, sky: A.SKIES.overcast });
expect(w.read().side === 'light' && props['--ambient-bg'] !== noonBg, 'watch(): an overcast noon should differ from a clear one');
w.set({ mode: 'dark' });
expect(w.read().side === 'dark', 'watch(): mode "dark" should hold the dark side at noon');
expect(calls === 5, 'watch(): onChange ran ' + calls + ' times, expected 5');
const strong = props['--ambient-surface'];
w.set({ tint: 0 });
expect(props['--ambient-surface'] !== strong, 'watch(): tint should reach the reading');
w.stop();
expect(Object.keys(props).length === 29, 'watch(): stop() should leave the properties in place');
w.stop(true);
expect(Object.keys(props).length === 0, 'watch(): stop(true) left ' + Object.keys(props).join(' '));

if (process.argv[2] === 'show') {
  const show = (label, env) => {
    const lux = A.estimate(env).lux, r = A.read(env, undefined, { prefix: '' }), t = r.tokens, a = r.atm;
    console.log(label.padEnd(22), ('' + Math.round(lux)).padStart(6) + ' lx', 'el', a.sun.el.toFixed(0).padStart(4), 'K', a.K.toFixed(2),
      'viv', a.vivid.toFixed(2), '| ground', t.bg.hex, 'paper', t.surface.hex, 'well', t.well.hex, '| ink', t.ink.hex, t.ink2.hex, t.ink3.hex,
      '| acc', t.accent.hex, '| planes', t.plane1.hex, t.plane2.hex, t.plane3.hex, '| shade', t.shade.hex, 'line', t.line.hex, t.lineStrong.hex,
      '| ink', A.worst(t.ink.Y, a.Ys).toFixed(1), 'sh', r.css['--shadow-sheet']);
  };
  for (const h of [0, 5, 6.25, 7, 7.5, 8, 9, 10.5, 12, 14, 15.5, 16.25, 16.75, 17.25, 18, 20, 22, 23, 23.75])
    show('clear inside ' + h, { hour: h, day, lat: 40, sky: A.SKIES.clear, place: 'inside' });
  for (const h of [7, 7.5, 12, 16.25, 16.75, 17.25, 18, 22])
    show('clear outside ' + h, { hour: h, day, lat: 40, sky: A.SKIES.clear, place: 'outside' });
  for (const k of ['partly', 'overcast', 'rain', 'fog', 'snow'])
    show(k + ' inside 12', { hour: 12, day, lat: 40, sky: A.SKIES[k], place: 'inside' });
  const s = A.sun(12, day, 40); console.log('sunrise', s.rise.toFixed(2), 'sunset', s.set.toFixed(2), 'noon el', s.el.toFixed(1));
  console.log();
}

if (failures.length) {
  console.error(failures.length + ' FAILED\n' + failures.map((f) => '  ' + f).join('\n'));
  process.exit(1);
}
console.log('all checks passed');
