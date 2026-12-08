/*
 * watch.js
 * Keeps an element's custom properties in step with the light: once now, once a
 * minute, and whenever the tab comes back. This is the only file that touches the DOM.
 *
 *   const ambient = watch({ lat, lon, fixed: { brand: '#c8553d' } })
 *   ambient.set({ sky: skyFromWMO(code, cloudCover) })
 *   ambient.set({ mode: 'dark' })
 *   ambient.stop()          // or stop(true) to also remove the properties
 */
import { sideOf, solar } from './light.js';
import { read } from './read.js';

const CROSSING = 1100; // ms the page takes to cross from one side to the other

export function watch(options) {
  const o = Object.assign({ mode: 'auto', interval: 60000 }, options);
  const doc = typeof document === 'undefined' ? null : document;
  const target = o.target || doc.documentElement;
  const media = (q) => (typeof matchMedia === 'function' ? matchMedia(q) : null);
  const dark = media('(prefers-color-scheme: dark)');
  const more = media('(prefers-contrast: more)');
  const still = media('(prefers-reduced-motion: reduce)');
  const canAnimate = typeof requestAnimationFrame === 'function';
  const written = new Set(['color-scheme']); // every property this watcher has set
  let side = null, cross = null, out = null, frame = 0, last = 0;

  function update(now) {
    frame = 0;
    const t = solar(new Date(), o.lon);
    const env = { hour: o.hour == null ? t.hour : o.hour, day: o.day == null ? t.day : o.day,
      lat: o.lat, sky: o.sky, place: o.place, lux: o.lux };

    // Which side of the crossing: the light decides, unless the reader has.
    if (o.mode === 'light' || o.mode === 'dark') side = o.mode;
    else if (o.mode === 'system') side = dark && dark.matches ? 'dark' : 'light';
    else side = sideOf(side, env);
    const goal = side === 'light' ? 1 : 0;

    if (cross == null || !canAnimate || (still && still.matches) || (doc && doc.hidden)) cross = goal;
    else if (cross !== goal) {
      const step = (last && now ? Math.min(now - last, 100) : 16) / CROSSING;
      cross = goal > cross ? Math.min(goal, cross + step) : Math.max(goal, cross - step);
    }

    out = read(env, cross, { fixed: o.fixed, shapes: o.shapes, tint: o.tint, well: o.well, prefix: o.prefix,
      contrast: o.contrast || (more && more.matches ? 'more' : undefined) });
    for (const k in out.css) { written.add(k); target.style.setProperty(k, out.css[k]); }
    target.style.setProperty('color-scheme', out.scheme);
    out.side = side;
    if (o.onChange) o.onChange(out);

    if (cross !== goal) { last = now || performance.now(); frame = requestAnimationFrame(update); }
    else last = 0;
  }
  // A crossing in flight repaints on its own next frame, and picks up whatever changed.
  const kick = () => { if (!frame) update(); };
  const onVisible = () => { if (!doc.hidden) kick(); };

  const timer = setInterval(kick, o.interval);
  if (doc) doc.addEventListener('visibilitychange', onVisible);
  for (const m of [dark, more, still]) if (m) m.addEventListener('change', kick);
  update();

  return {
    /* The latest reading: { tokens, css, scheme, side, atm }. */
    read: () => out,
    /* Change any option (sky, lux, place, lat, lon, mode, tint, well, fixed, shapes, hour, day...) and repaint. */
    set(next) { Object.assign(o, next); kick(); return out; },
    /* Stop watching. The properties stay as they were last set, unless you pass
       true: then they are removed, for a page that is leaving the element behind. */
    stop(clear) {
      if (clear) for (const k of written) target.style.removeProperty(k);
      clearInterval(timer);
      if (frame) cancelAnimationFrame(frame);
      if (doc) doc.removeEventListener('visibilitychange', onVisible);
      for (const m of [dark, more, still]) if (m) m.removeEventListener('change', kick);
    },
  };
}
