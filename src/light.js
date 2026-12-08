/*
 * light.js
 * How much light there is, and where it comes from: the sun, the sky, the lamps.
 * A web page cannot measure the room (no browser ships a light sensor by default),
 * so everything here is an estimate from the clock, the place and the weather.
 */
import { clamp, lerp, sstep } from './color.js';

const RAD = Math.PI / 180;

/* ---------- the clock ----------
   The sun keeps its own time. Given a Date and a longitude this returns the solar
   hour (the sun is highest at 12) and the day of the year. With no longitude it
   uses the middle of the device's time zone, taken from its standard-time offset,
   which is right to within about half an hour in most places and asks no permission. */
export function solar(date, lon) {
  date = date || new Date();
  if (lon == null) {
    const y = date.getFullYear();
    const std = Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset());
    lon = -std / 4; // minutes west of Greenwich -> degrees east
  }
  const mean = new Date(date.getTime() + lon * 4 * 60000); // read its UTC fields as local mean time
  const day = Math.floor((mean.getTime() - Date.UTC(mean.getUTCFullYear(), 0, 0)) / 864e5);
  const clock = mean.getUTCHours() + mean.getUTCMinutes() / 60 + mean.getUTCSeconds() / 3600;
  // Equation of time, in minutes (Spencer's series, as NOAA uses it).
  const g = (2 * Math.PI / 365) * (day - 1 + (clock - 12) / 24);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  return { hour: (((clock + eot / 60) % 24) + 24) % 24, day };
}

/* ---------- the sun ---------- */

export function sun(hour, day, lat) {
  const phi = (lat == null ? 40 : lat) * RAD;
  const decl = 23.44 * Math.sin((2 * Math.PI * (284 + day)) / 365) * RAD;
  const H = (hour - 12) * 15 * RAD;
  const sinEl = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const el = Math.asin(clamp(sinEl, -1, 1)) / RAD;
  // Azimuth measured from south, positive toward the west.
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) / RAD;
  const half = Math.acos(clamp(-Math.tan(phi) * Math.tan(decl), -1, 1)) / RAD / 15;
  return { el, az, rise: 12 - half, set: 12 + half, rising: hour < 12 };
}

/* Linear interpolation through a table of [x, y...] rows. */
export function table(t, x) {
  if (x <= t[0][0]) return t[0].slice(1);
  for (let i = 1; i < t.length; i++) {
    if (x <= t[i][0]) {
      const k = (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
      return t[i].slice(1).map((v, j) => lerp(t[i - 1][j + 1], v, k));
    }
  }
  return t[t.length - 1].slice(1);
}

/* Clear-sky illuminance on open ground, log10(lux) by sun elevation. */
const CLEAR = [[-18, -3.2], [-12, -2.1], [-6, 0.5], [-3, 1.5], [0, 2.6], [3, 3.3], [6, 3.75],
  [10, 4.1], [20, 4.5], [30, 4.7], [45, 4.86], [60, 4.95], [90, 5.05]];

/* ---------- the sky ----------
   Four numbers, each 0 to 1: how much cloud, rain, haze and snow there is. */
export const SKIES = {
  clear: { label: 'Clear', cloud: 0, wet: 0, haze: 0, snow: 0 },
  partly: { label: 'Some cloud', cloud: 0.4, wet: 0, haze: 0, snow: 0 },
  overcast: { label: 'Overcast', cloud: 1, wet: 0, haze: 0, snow: 0 },
  rain: { label: 'Rain', cloud: 1, wet: 1, haze: 0, snow: 0 },
  fog: { label: 'Fog', cloud: 0.8, wet: 0, haze: 1, snow: 0 },
  snow: { label: 'Snow', cloud: 0.9, wet: 0, haze: 0, snow: 1 },
};

/* A WMO weather code (the `weather_code` most forecast services return) and,
   if there is one, a cloud cover percentage -> a sky. This does no fetching. */
export function skyFromWMO(code, cloudCover) {
  const c = Number(code);
  const sky = { cloud: 0, wet: 0, haze: 0, snow: 0 };
  if (c === 1) sky.cloud = 0.15;
  else if (c === 2) sky.cloud = 0.45;
  else if (c === 3) sky.cloud = 1;
  else if (c === 45 || c === 48) { sky.cloud = 0.8; sky.haze = 1; }
  else if (c >= 51 && c <= 57) { sky.cloud = 1; sky.wet = 0.5; }                         // drizzle
  else if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) {                               // rain, showers
    sky.cloud = c >= 80 ? 0.8 : 1; sky.wet = c === 61 || c === 80 ? 0.7 : 1;
  } else if ((c >= 71 && c <= 77) || c === 85 || c === 86) {                             // snow
    sky.cloud = 0.9; sky.snow = c === 71 ? 0.6 : 1;
  } else if (c >= 95) { sky.cloud = 1; sky.wet = 1; }                                    // thunderstorm
  if (cloudCover != null && sky.haze === 0) sky.cloud = Math.max(sky.wet || sky.snow ? 0.7 : 0, clamp(cloudCover / 100, 0, 1));
  return sky;
}

const skyDim = (s) =>
  lerp(1, 0.16, Math.pow(s.cloud, 1.3)) * lerp(1, 0.45, s.wet) * lerp(1, 0.55, s.haze) * lerp(1, 1.25, s.snow);

/* Lamps: on from about six, dimming after nine, out by half past eleven. */
const lamps = (h) => Math.min(sstep(h, 5.75, 6.75), 1 - sstep(h, 21, 23.5));

/* ---------- the environment ----------
   env = { hour, day, lat?, sky?, place?, lux? }
   hour is the solar hour and day the day of the year: solar() gives both.
   sky is { cloud, wet, haze, snow } or the name of one in SKIES. */
export function settle(env) {
  if (!env || !Number.isFinite(env.hour) || !Number.isFinite(env.day))
    throw new TypeError('ambient: env.hour (solar hour, 0 to 24) and env.day (day of the year) are required; solar() gives both');
  const s = typeof env.sky === 'string' ? SKIES[env.sky] : env.sky || {};
  if (!s) throw new TypeError('ambient: no sky called "' + env.sky + '"; the names are ' + Object.keys(SKIES).join(', '));
  return {
    hour: env.hour, day: env.day, lat: env.lat == null ? 40 : env.lat,
    sky: { cloud: s.cloud || 0, wet: s.wet || 0, haze: s.haze || 0, snow: s.snow || 0 },
    place: env.place === 'outside' ? 'outside' : 'inside',
    lux: env.lux == null ? null : env.lux,
  };
}

/* With no sensor, estimate the light from the sun, the sky and the place. */
export function estimate(env) {
  env = settle(env);
  const s = sun(env.hour, env.day, env.lat);
  const open = Math.max(Math.pow(10, table(CLEAR, s.el)[0]) * skyDim(env.sky), 0.3);
  if (env.place === 'outside') return { lux: open, daylight: open, lamp: 0, sun: s };
  const daylight = open * 0.02; // what a window lets in
  const lamp = 170 * lamps(env.hour) * (1 - sstep(daylight, 60, 220));
  return { lux: Math.max(daylight + lamp, 2.5), daylight, lamp, sun: s };
}

/* ---------- the regime latch ----------
   Mid-grey surfaces leave no ink able to reach much past 4.5:1, so the system
   never rests there. It holds one side until the light clearly says otherwise,
   then crosses in about a second. */
export const UP = 60, DOWN = 25;
export function regime(prev, lux) {
  if (!prev) return lux > 40 ? 'light' : 'dark';
  if (prev === 'dark' && lux > UP) return 'light';
  if (prev === 'light' && lux < DOWN) return 'dark';
  return prev;
}

/* Which side the light puts the page on. Daylight decides, not the lamps: a lit
   room at night is still night, and a page cannot see whether the lamps are on.
   So indoors the page crosses at dusk and at dawn, when the window does, and
   the lamps only warm and lift the dark side. A measured lux is taken as it is. */
export function sideOf(prev, env) {
  return regime(prev, env.lux != null ? env.lux : estimate(env).daylight);
}
