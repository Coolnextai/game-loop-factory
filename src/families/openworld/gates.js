// The gates a built open-world game passes before a player sees it: the
// sandboxed open-world worker (worker.js: contract, self-tests, determinism,
// size, density, horizon, reach, a world that runs by itself, wanderers, no
// death loop, moments, perf), then the same browser check as adventure3d.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPlayChecks as runWorker, browserCheck, parityActions } from '../adventure3d/gates.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FAMILIES = path.dirname(HERE);

export function runPlayChecks({ buildDir, design, world, params, timeoutMs = 240000 }) {
  return runWorker({ buildDir, design, world, params, timeoutMs, worker: path.join(HERE, 'worker.js'), readDirs: [FAMILIES] });
}
export { browserCheck, parityActions };
