// The engine every generated adventure game imports:
//   import * as E from './engine/index.js';
// It holds the medium (world, gravity, collision, queries, input, randomness,
// hashing), never gameplay. Version it like a contract: games are built
// against ENGINE_VERSION and the build records it.
export const ENGINE_VERSION = '0.4.1';
export * from './core.js';
export * from './world.js';
export * from './physics.js';
export * from './hero.js';
export { fbm, ridged, valueNoise, SHAPES } from './gen.js';
export * from './grid.js';
