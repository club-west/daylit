# Daylit

Page color solved from the light, in place of a light/dark switch.

Light mode and dark mode are two fixed palettes and a toggle. Daylit is one function: it takes the time, the place and the sky, estimates the light a reader is sitting in, and returns a palette for exactly that light. The sun's position sets the hue, the sky sets the saturation, the amount of light sets the lightness. Every text color is solved against the surfaces it sits on, so contrast holds at noon, at dusk and at every point between.

No dependencies. Under 7 KB gzipped. The core has no DOM in it and runs anywhere JavaScript does.

> Not on npm yet. The package will be published as `daylit`.

## The film

https://github.com/user-attachments/assets/eb5ff575-3db0-4b3f-b275-ca62608fe52b

One December day in Cookeville, Tennessee, from before sunrise to after dark, in 34 seconds. The same system runs live as the Experimental theme in the footer of [clubwestcreative.com](https://clubwestcreative.com).

## Start

```html
<script src="dist/daylit.global.js"></script>
<script>
  Daylit.watch();
</script>
<style>
  body  { background: var(--daylit-bg); color: var(--daylit-ink); }
  .card { background: var(--daylit-surface); box-shadow: var(--daylit-shadow-sheet); }
  a     { color: var(--daylit-accent); }
</style>
```

Put both scripts in the `<head>`, ahead of your styles, so the first paint is already right. With a bundler:

```js
import { watch } from 'daylit';
const daylit = watch({ lat: 36.2, lon: -85.5 });
```

`watch()` sets the properties on the document element now, again every minute, and when the tab comes back into view. [example.html](example.html) is a complete page; [index.html](index.html) is a simulator where you can drag the day and the weather around.

## What it knows, and what it guesses

A browser cannot measure the room. No browser ships an ambient light sensor that a page can read by default, so the light is an estimate. Be clear with yourself about which inputs are real:

| Input | Default | Make it better |
| --- | --- | --- |
| Time | The device clock. Real. | Nothing to do. |
| Longitude | The middle of the device's time zone. Usually right to within half an hour of sun time. | Pass `lon`. |
| Latitude | 40° north. Wrong day length far from there, and wrong season south of the equator. | Pass `lat`. City-level is plenty. |
| Sky | Clear. | Pass `sky`, from a forecast you already fetch. `skyFromWMO()` converts a weather code. |
| Indoors or out | Indoors: daylight through a window, lamps in the evening. The lamps warm and lift the page; they do not keep it on the light side after dusk. | Pass `place: 'outside'` if you know. |
| The light itself | Estimated from all of the above. | Pass `lux` if you have a real reading, for example from a native shell. |

The library makes no network requests and stores nothing. Coordinates you pass stay in the page. If you fetch weather yourself, that request is yours to disclose.

```js
// Open-Meteo, as one example of a forecast source. This sends the coordinates to them.
const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,cloud_cover`;
const { current } = await (await fetch(url)).json();
daylit.set({ sky: skyFromWMO(current.weather_code, current.cloud_cover) });
```

## The properties

All are prefixed `--daylit-` unless you pass another `prefix` (or `''` for bare names).

| Property | Use |
| --- | --- |
| `bg` | The ground the page sits on. |
| `surface` | Paper: cards, sheets, the main reading surface. |
| `well` | A recessed surface: inputs, code, table stripes. |
| `ink`, `ink-2`, `ink-3` | Primary, secondary (7:1 or better) and quiet (4.5:1 or better) text. |
| `inverse`, `inverse-ink`, `inverse-ink-2`, `inverse-ink-3`, `inverse-line` | An inverse block, such as a footer or a filled button: the fill (the ink), its text (the paper), secondary and quiet text at the same ratios, and a hairline. |
| `accent`, `accent-wash`, `on-accent` | Links and emphasis, a pale fill the accent reads on, and text for a fill of the accent. |
| `line`, `line-strong` | Hairlines, and control borders at 3:1 or better. |
| `mute` | Disabled and decorative marks. Not for text. |
| `plane-1`, `plane-2`, `plane-3` | Three flat planes of color. `ink` reads on each. |
| `shade` | The color shadows are made of. |
| `shadow-sheet`, `shadow-raised`, `shadow-float` | Complete `box-shadow` values. The sun moves them; cloud blurs them. |
| `grade` | A number for a variable font's `GRAD` axis: thinner for light text on dark, heavier in glare. |

`watch()` also sets `color-scheme`, so form controls and scrollbars follow.

Text tokens are checked against `bg`, `surface` and `well`; the `inverse-ink` set is checked against `inverse`. Dim text on an inverse block with these, not with opacity: see-through text is only right over one fixed fill. Do not put CSS transitions on these colors: the one fast change, the crossing, is already animated.

## Your own colors

The accent moves with the sun. Colors that carry meaning should not, so name them as fixed hues:

```js
watch({ fixed: { brand: '#c8553d', success: 152, danger: { h: 27, c: 0.19 } } });
```

Each name adds three properties: `--daylit-brand` (reads as text on every surface), `--daylit-brand-wash` (a pale fill that it reads on) and `--daylit-on-brand` (text for a fill of it). A value is a hex color, a hue in degrees (OKLCH), or `{ h, c, l }`.

The hue never changes. A color given as hex is used exactly as written whenever it already passes on the page; when it does not, only its lightness moves, and only as far as it has to.

Colors that never carry text (a logo, an illustration, cut paper) are shapes. A shape adds one property and is left exactly as written; it moves only if it would disappear into the page.

```js
watch({ shapes: { ochre: '#f0b13a', cobalt: '#1f4bd8' } });   // --daylit-ochre, --daylit-cobalt
```

## How much color

By default the page itself is painted: a violet ground and yellow paper under a noon sun. `tint` turns that down. At `0.2` the paper is barely warm and the ink barely cool; at `0` the page is neutral and follows the light in lightness alone. Accent, planes, fixed hues and shapes keep their color either way.

```js
watch({ tint: 0.2 });
```

Wells take the shade, the complement of the light: lavender under a noon sun, blue under lamps. That suits a page with a ground showing. On a page that is all paper, keep them paper, the surface's own hue a step down:

```js
watch({ tint: 0.35, well: 'surface' });
```

## Letting the reader choose

Some people need a dark page at noon. Give them the choice and remember it yourself:

```js
const daylit = watch({ mode: localStorage.getItem('side') || 'auto' });
daylit.set({ mode: 'dark' });
```

| `mode` | Which side of the crossing |
| --- | --- |
| `'auto'` | Daylight decides. Light above about 60 lux of it, dark below about 25, and it holds in between so it never flickers. Indoors that puts the crossing at dusk and at dawn: lamps do not count, because a lit room at night is still night and a page cannot see whether they are on. A measured `lux` is taken as it is. |
| `'system'` | The operating system's light/dark setting decides. |
| `'light'`, `'dark'` | The reader decides. |

In every mode the hue, saturation and lightness within that side still follow the light.

## Accessibility

- Text never drops under 4.5:1 against any surface, including mid-crossing. `node check.js` sweeps about 45,000 states (every quarter hour, six skies, indoors and out, four seasons, three latitudes, every stage of the crossing), then coarser sweeps of the options, and fails if one does.
- With `prefers-contrast: more`, every text color is held to 7:1 and borders are drawn harder. Force it with `contrast: 'more'`.
- With `prefers-reduced-motion: reduce`, the crossing is a cut instead of a one-second fade.
- Contrast is WCAG 2 relative-luminance contrast, measured on the 8-bit color that reaches the screen.
- In forced-colors mode the browser replaces these colors with the reader's own, as it should.

## Without `watch()`

`read()` is the engine: environment in, tokens out. Use it on a server, in a build step, in a canvas, or to print a static fallback.

```js
import { read, solar, cssText } from 'daylit';

const env = { ...solar(new Date(), lon), lat, place: 'inside', sky: { cloud: 0.4 } };
const { tokens, css, scheme, atm } = read(env);

tokens.ink.hex;        // for example '#100934'
cssText(read(env));    // ':root { --daylit-bg: …; color-scheme: light; }'
```

`hour` is the solar hour (the sun is highest at 12), which is what `solar()` returns. The second argument to `read()` is the crossing, 0 for the dark side to 1 for the light side; leave it out and the light picks.

For a server-rendered first paint, or for readers without JavaScript, put `cssText()` output in a `<style>` tag. A fixed noon and a fixed midnight behind `prefers-color-scheme` make a sound fallback.

## Options

`watch(options)` takes everything `read()` does, plus:

| Option | Default | |
| --- | --- | --- |
| `target` | `document.documentElement` | Element that receives the properties. |
| `mode` | `'auto'` | See above. |
| `lat`, `lon` | 40, time-zone middle | Degrees. East is positive. |
| `sky` | clear | `{ cloud, wet, haze, snow }`, each 0 to 1, or a name from `SKIES`: `'clear'`, `'partly'`, `'overcast'`, `'rain'`, `'fog'`, `'snow'`. |
| `place` | `'inside'` | Or `'outside'`. |
| `lux` | estimated | A measured illuminance. |
| `fixed`, `shapes` | none | Your own colors, as above. |
| `tint` | `1` | How strongly the page takes the color of the light, 0 to 1. |
| `well` | `'shade'` | `'surface'` keeps wells in the paper's hue. |
| `prefix` | `'daylit'` | Property prefix. |
| `contrast` | from the media query | `'more'` to force it. |
| `interval` | `60000` | Milliseconds between readings. |
| `hour`, `day` | from the clock | Pin the sun's clock, for demos and tests. |
| `onChange` | none | Called with the reading after every repaint. |

It returns `{ read(), set(options), stop() }`. `stop()` leaves the properties as last set; `stop(true)` removes them, which is what a single-page app wants when only some routes use this.

## How it decides

- **Hue.** The light sits on the warm side of Itten's twelve-part color wheel: yellow under a high sun, orange late in the day, red at the horizon, amber under lamps. The shade is its complement. Paper takes the light, the ground and the ink take the shade, and the three planes are the triad that starts at the light.
- **Saturation.** Clear air is pure. Cloud, rain and fog dull it.
- **Lightness.** More light, lighter page. But a mid-grey page leaves no ink able to reach much past 4.5:1, so the page never rests in the middle. It holds one side until the daylight clearly changes, then crosses in about a second: color drains to a single grey, the ink changes sides where black and white read equally well, and color returns.
- **Nothing is picked.** Each lightness is found by bisection: the color nearest the surface that still reaches its contrast target on every surface it can sit on.

## Limits

- It is an estimate. A reader in a windowless room at noon gets a daylight page until they say otherwise. That is what `mode` is for.
- sRGB only. Colors are solved in OKLCH and reduced into the sRGB gamut.
- It has opinions. The palette is warm light against cool shade with hard, colored shadows. `tint`, fixed hues and shapes are the ways to bring your own identity; the rest is the system.
- Safari 26 colors its own bars from the page and follows a change by itself, with one exception found on iOS 26.1: a see-through `position: fixed` layer that covers the viewport (ours carried a blend mode). Safari reads the bars' color through it once and keeps it after the page crosses. Give such a layer no size of its own and let its fixed children place themselves, and the bars follow again. A `theme-color` meta tag kept in step does not help.
- It is small on purpose and kept by a small studio. Requests that grow it may be declined.

## Development

```bash
pnpm install
```

```bash
pnpm test
```

`pnpm test` builds `dist/` and runs the sweep. `node check.js show` prints the palette through a day.

`dist/` holds two builds of the same library: `daylit.global.js` for a script tag (`window.Daylit`), and `daylit.js`, one ES module, for copying into a project with `index.d.ts` beside it while the package is unpublished. Both are checked in, so the two demo pages work from any static file server.

## License

MIT. Made by [Club West Creative](https://clubwestcreative.com).
