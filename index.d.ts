/** A displayable color. `Y` is its relative luminance, measured from the 8-bit value that reaches the screen. */
export interface Color {
  hex: string;
  rgb: [number, number, number];
  Y: number;
  /** OKLCH lightness 0..1, chroma, hue in degrees. */
  L: number;
  C: number;
  h: number;
  /** OKLab a and b. */
  a: number;
  b: number;
}

/** How much cloud, rain, haze and snow there is, each 0..1. Missing fields count as 0. */
export interface Sky {
  cloud?: number;
  wet?: number;
  haze?: number;
  snow?: number;
}
/** The skies that ship with the library, as `SKIES`. A name works anywhere a sky does. */
export type SkyName = 'clear' | 'partly' | 'overcast' | 'rain' | 'fog' | 'snow';

export interface Env {
  /** Solar hour, 0..24: the sun is highest at 12. `solar()` gives it. */
  hour: number;
  /** Day of the year, 1..366. `solar()` gives it. */
  day: number;
  /** Latitude in degrees. Default 40. City-level precision is plenty. */
  lat?: number;
  /** Default: clear. */
  sky?: Sky | SkyName;
  /** Default 'inside': daylight through a window, plus lamps in the evening. Lamps warm and lift the page but do not pick its side. */
  place?: 'inside' | 'outside';
  /** A measured illuminance in lux, if you have one. It replaces the estimate. */
  lux?: number | null;
}

/** A hue in degrees (OKLCH), a hue with chroma and optionally its own lightness, or a hex color. */
export type FixedHue = number | string | { h: number; c?: number; l?: number };

export interface ReadOptions {
  /**
   * Colors whose hue must not move with the sun: a brand color, success, danger.
   * Each name `x` adds three tokens: `x` (reads on the page), `xWash` (a pale fill
   * that `x` reads on) and `onX` (text for a fill of `x`).
   */
  fixed?: Record<string, FixedHue>;
  /**
   * Colors that never carry text: a logo, an illustration, cut paper. Each name adds
   * one token. A shape is kept exactly as written and moved only as far as it takes
   * to be seen on the page (1.3:1).
   */
  shapes?: Record<string, FixedHue>;
  /**
   * How strongly the page itself (surfaces, ink, lines, shadows) takes the color of
   * the light, 0..1. Default 1. At 0 the page is neutral paper and ink that still
   * follows the light in lightness. Accent, planes, fixed hues and shapes keep their color.
   */
  tint?: number;
  /**
   * What a well is made of. 'shade' (default): the complement of the light, like the
   * ground. 'surface': the paper's own hue at the well's depth, for a page that is all paper.
   */
  well?: 'shade' | 'surface';
  /** Custom property prefix. Default 'ambient' (`--ambient-bg`). Pass '' for bare names (`--bg`). */
  prefix?: string;
  /** 'more' holds every text color to 7:1 instead of 4.5:1 and draws edges harder. */
  contrast?: 'more';
}

export interface Tokens {
  /** The ground the page sits on. */
  bg: Color;
  /** Paper: cards, sheets, the main reading surface. */
  surface: Color;
  /** A recessed surface: inputs, code, table stripes. */
  well: Color;
  /** Hairline. */
  line: Color;
  /** Control borders, at least 3:1. */
  lineStrong: Color;
  /** Primary text. */
  ink: Color;
  /** Secondary text, at least 7:1. */
  ink2: Color;
  /** Tertiary text, at least 4.5:1. */
  ink3: Color;
  /** Disabled and decorative marks, at least 3:1 once settled. Not for text. */
  mute: Color;
  /** The fill of an inverse block (a footer, a filled button). The same color as `ink`. */
  inverse: Color;
  /** Primary text on `inverse`. The same color as `surface`. */
  inverseInk: Color;
  /** Secondary and tertiary text on `inverse`, at least 7:1 and 4.5:1 against it. */
  inverseInk2: Color;
  inverseInk3: Color;
  /** Hairline on `inverse`. */
  inverseLine: Color;
  /** Links and emphasis: the complement of the page. Reads as text on every surface. */
  accent: Color;
  /** Text on a fill of `accent`. */
  onAccent: Color;
  /** A pale fill that `accent` reads on. */
  accentWash: Color;
  /** Three flat planes of color (a triad on the wheel). `ink` reads on each. */
  plane1: Color;
  plane2: Color;
  plane3: Color;
  /** The color of shadows. */
  shade: Color;
  [fixed: string]: Color;
}

export interface Reading {
  tokens: Tokens;
  /** Custom property name -> value: every token, three shadows and a font grade. */
  css: Record<string, string>;
  /** For the CSS `color-scheme` property. */
  scheme: 'light' | 'dark';
  /** What the engine believes about the light, for display and debugging. */
  atm: {
    lux: number;
    sun: Sun;
    /** Eased crossing, 0 (dark) .. 1 (light). */
    e: number;
    inkIsDark: boolean;
    /** Position of the light on the twelve-part wheel, and names of the hues in play. */
    K: number;
    light: string;
    shadeName: string;
    planes: string[];
    vivid: number;
    clarity: number;
    glare: number;
    targets: { ink: number; ink2: number; ink3: number };
    [more: string]: unknown;
  };
}

export interface Sun {
  /** Elevation in degrees. */
  el: number;
  /** Azimuth in degrees from south, positive toward the west. */
  az: number;
  /** Solar hours of sunrise and sunset. */
  rise: number;
  set: number;
  rising: boolean;
}

/** Environment in, tokens out. Pure: no DOM, no clock, no network. */
export function read(env: Env, cross?: number | null, options?: ReadOptions): Reading;
/** A reading as a block of CSS, for a server-rendered first paint or a no-JavaScript fallback. */
export function cssText(reading: Reading, selector?: string): string;

/** A Date and a longitude -> solar hour and day of the year. Without a longitude, the middle of the device's time zone. */
export function solar(date?: Date, lon?: number): { hour: number; day: number };
export function sun(hour: number, day: number, lat?: number): Sun;
/** The light, estimated from sun, sky and place. */
export function estimate(env: Env): { lux: number; daylight: number; lamp: number; sun: Sun };
/** The latch: goes light above `UP` lux, dark below `DOWN`, and otherwise stays where it was. */
export function regime(prev: 'light' | 'dark' | null | undefined, lux: number): 'light' | 'dark';
/**
 * Which side the light puts the page on: the latch, fed with daylight alone (lamps do not
 * count, so indoors the page crosses at dusk and dawn) or with `env.lux` if it was measured.
 */
export function sideOf(prev: 'light' | 'dark' | null | undefined, env: Env): 'light' | 'dark';
export const UP: number;
export const DOWN: number;
/** A WMO weather code and an optional cloud cover percentage -> a sky. */
export function skyFromWMO(code: number, cloudCover?: number): Required<Sky>;
export const SKIES: Record<SkyName, Required<Sky> & { label: string }>;

export interface WatchOptions extends ReadOptions {
  /** Element that receives the custom properties. Default: the document element. */
  target?: { style: { setProperty(name: string, value: string): void } };
  /**
   * 'auto' (default): daylight picks the side. 'system': the OS setting picks it.
   * 'light' / 'dark': the reader picks it. In every mode hue, saturation and
   * lightness still follow the light.
   */
  mode?: 'auto' | 'system' | 'light' | 'dark';
  lat?: number;
  /** Longitude in degrees, east positive. Default: the middle of the device's time zone. */
  lon?: number;
  sky?: Sky | SkyName;
  place?: 'inside' | 'outside';
  lux?: number | null;
  /** Pin the solar hour or the day instead of reading the clock (demos, tests). */
  hour?: number | null;
  day?: number | null;
  /** Milliseconds between readings. Default 60000. */
  interval?: number;
  /** Called after every repaint. */
  onChange?: (reading: Reading & { side: 'light' | 'dark' }) => void;
}

export interface Watcher {
  /** The latest reading. */
  read(): Reading & { side: 'light' | 'dark' };
  /** Change any option and repaint. */
  set(options: Partial<WatchOptions>): Reading & { side: 'light' | 'dark' };
  /** Stop watching. The properties stay as last set; pass true to remove them instead. */
  stop(clear?: boolean): void;
}

/** Keep an element's custom properties in step with the light. Browser only. */
export function watch(options?: WatchOptions): Watcher;

export function color(L: number, C: number, h: number): Color;
export function fromHex(hex: string): Color;
export function mix(a: Color, b: Color, t: number): Color;
/** WCAG 2 contrast ratio from two relative luminances. */
export function contrast(Ya: number, Yb: number): number;
/** The lowest contrast a luminance reaches against a list of surface luminances. */
export function worst(Y: number, Ys: number[]): number;
/** The pure color at a position on the twelve-part wheel, 0 (yellow) to 12. */
export function pure(pos: number): { pos: number; name: string; h: number; L: number; C: number };
export const WHEEL: [name: string, hue: number, lightness: number, chroma: number][];
