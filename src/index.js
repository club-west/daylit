/*
 * Ambient: page color solved from the light, in place of a light/dark switch.
 *
 *   watch()        keep an element's custom properties in step with the light
 *   read()         environment in, tokens out; pure, runs anywhere
 *   solar()        a Date (and a longitude) -> the sun's own clock
 *   skyFromWMO()   a forecast's weather code -> a sky
 */
export { watch } from './watch.js';
export { read, cssText, pure, WHEEL } from './read.js';
export { solar, sun, estimate, regime, sideOf, skyFromWMO, SKIES, UP, DOWN } from './light.js';
export { color, fromHex, mix, contrast, worst } from './color.js';
