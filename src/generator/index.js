// Generator: (sources + params + recipe) -> candidate build, as a build system.
//   * content-addressed: the cache key is a hash of every input, so the same
//     inputs never build twice and a build can always be traced to its inputs;
//   * self-check covers contract hard constraints only (schema ranges, locks,
//     forbidden APIs, exports, smoke, determinism, rule self-tests). Whether
//     the result is *good* is the evaluator's job, not the generator's.
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { sha256, hashObject, readJson, writeJson, canonicalJson } from '../core/util.js';
import { runSandboxed } from '../evaluator/sandbox.js';

export const GENERATOR_VERSION = '0.1.0';
const require = createRequire(import.meta.url);

// Files of the game folder that end up in a build. params.json is separate.
const SOURCE_FILES = ['logic.js', 'view.js', 'main.js', 'index.html', 'style.css', 'level.json', 'params.schema.json'];
const OVERRIDABLE = new Set(['logic.js', 'view.js', 'level.json']);

const FORBIDDEN_IN_LOGIC = [
  [/\bMath\.random\b/, 'Math.random (use state.rng)'],
  [/\bDate\.now\b|\bnew Date\b/, 'wall-clock time'],
  [/\bperformance\.now\b/, 'performance.now'],
  [/^\s*import\s/m, 'static import'],
  [/\bimport\s*\(/, 'dynamic import'],
  [/\brequire\s*\(/, 'require'],
  [/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b/, 'network access'],
  [/\beval\s*\(|\bnew\s+Function\b/, 'eval / Function'],
  [/\bprocess\.|\bglobalThis\b|\bwindow\.|\bdocument\./, 'host globals'],
  [/\bsetTimeout\b|\bsetInterval\b/, 'timers'],
];

function stripComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function policyViolations(logicSource) {
  const code = stripComments(logicSource);
  return FORBIDDEN_IN_LOGIC.filter(([re]) => re.test(code)).map(([, what]) => `logic.js uses ${what}`);
}

export function validateParams(params, schema) {
  const errors = [];
  for (const [key, spec] of Object.entries(schema.params)) {
    const v = params[key];
    if (v === undefined) { errors.push(`missing param ${key}`); continue; }
    if (spec.type === 'int' && !Number.isInteger(v)) errors.push(`${key} must be an integer (got ${v})`);
    if (typeof v !== 'number' || v < spec.min || v > spec.max) errors.push(`${key}=${v} outside [${spec.min}, ${spec.max}]`);
  }
  for (const key of Object.keys(params)) if (!(key in schema.params)) errors.push(`unknown param ${key}`);
  return errors;
}

export function lockViolations({ params, files }, baseline, locks) {
  const errors = [];
  for (const key of locks.params || []) {
    if (params[key] !== baseline.params[key]) errors.push(`locked param ${key} changed (${baseline.params[key]} -> ${params[key]})`);
  }
  for (const f of locks.files || []) {
    const name = f.replace(/^game\//, '');
    if (files[name] !== undefined && baseline.files[name] !== undefined && sha256(files[name]) !== sha256(baseline.files[name])) {
      errors.push(`locked file ${f} changed`);
    }
  }
  return errors;
}

function levelShapeErrors(level) {
  const errors = [];
  if (!level || !Array.isArray(level.grid) || level.grid.length === 0) return ['level.grid missing'];
  const w = level.grid[0].length;
  if (level.grid.some((r) => typeof r !== 'string' || r.length !== w)) errors.push('level rows must be equal-length strings');
  const all = level.grid.join('');
  if ((all.match(/S/g) || []).length !== 1) errors.push('level needs exactly one S');
  if ((all.match(/E/g) || []).length !== 1) errors.push('level needs exactly one E');
  return errors;
}

export async function readSources(gameDir) {
  const files = {};
  for (const f of SOURCE_FILES) files[f] = await fs.readFile(path.join(gameDir, f), 'utf8');
  return files;
}

function vendorDir() {
  return path.dirname(require.resolve('three'));
}

async function vendorInfo() {
  const pkg = JSON.parse(await fs.readFile(path.join(vendorDir(), '..', 'package.json'), 'utf8'));
  return { name: 'three', version: pkg.version, license: pkg.license };
}

/**
 * @param {object} o
 * @param {object} o.project   loaded project (see project.js)
 * @param {object} o.params    full params object for this candidate
 * @param {object} [o.overrides] { 'logic.js': source, ... } replacing project sources
 * @param {object} [o.baseline] { params, files } used for lock checks
 * @param {string} [o.parentKey] key of the build this one derives from
 * @param {object} [o.origin]  { by: 'improver'|'human'|'codegen', worker, note }
 */
export async function generate({ project, params, overrides = {}, baseline, parentKey = null, origin = {} }) {
  const files = await readSources(project.gameDir);
  for (const [name, content] of Object.entries(overrides)) {
    if (!OVERRIDABLE.has(name)) throw new Error(`generator may not override ${name}`);
    files[name] = content;
  }
  const vendor = await vendorInfo();
  const inputs = {
    files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, sha256(v)])),
    params,
    generator: GENERATOR_VERSION,
    vendor: `${vendor.name}@${vendor.version}`,
  };
  const key = hashObject(inputs);
  const id = key.slice(0, 12);
  const dir = path.join(project.glfDir, 'builds', id);
  const manifestFile = path.join(dir, 'manifest.json');
  let level;
  try { level = JSON.parse(files['level.json']); } catch { level = null; }

  if (existsSync(manifestFile)) {
    const manifest = await readJson(manifestFile);
    return { id, key, dir, params, level, manifest, ok: manifest.selfCheck.ok, selfCheck: manifest.selfCheck, cacheHit: true };
  }

  const t0 = Date.now();
  const violations = [
    ...validateParams(params, JSON.parse(files['params.schema.json'])),
    ...(baseline ? lockViolations({ params, files }, baseline, project.locks) : []),
    ...policyViolations(files['logic.js']),
    ...levelShapeErrors(level),
  ];

  await fs.mkdir(path.join(dir, 'vendor'), { recursive: true });
  for (const [name, content] of Object.entries(files)) await fs.writeFile(path.join(dir, name), content);
  await fs.writeFile(path.join(dir, 'params.json'), `${JSON.stringify(params, null, 2)}\n`);
  const build = { id, key, generator: GENERATOR_VERSION, parent: parentKey };
  await fs.writeFile(
    path.join(dir, 'config.js'),
    `// generated by glf ${GENERATOR_VERSION}; do not edit\nexport default ${canonicalJson({ params, level, build })};\n`,
  );
  // Vendor files are identical across builds: keep one copy per version in a
  // shared store and hard-link it into each build (copy if linking fails).
  const store = path.join(project.glfDir, 'vendor', `${vendor.name}@${vendor.version}`);
  await fs.mkdir(store, { recursive: true });
  for (const f of ['three.module.js', 'three.core.js']) {
    const shared = path.join(store, f);
    if (!existsSync(shared)) await fs.copyFile(path.join(vendorDir(), f), shared);
    const target = path.join(dir, 'vendor', f);
    await fs.rm(target, { force: true });
    try { await fs.link(shared, target); } catch { await fs.copyFile(shared, target); }
  }

  let selfCheck;
  if (violations.length) {
    selfCheck = { ok: false, checks: violations.map((v) => ({ name: 'contract', pass: false, detail: v })), selfTestsFailed: 0 };
  } else {
    const r = await runSandboxed({ kind: 'selfcheck', params, level }, { gameDir: dir, timeoutMs: 15000 });
    selfCheck = r.checks ? r : { ok: false, checks: [{ name: 'sandbox', pass: false, detail: r.error }], selfTestsFailed: 1 };
  }

  const manifest = {
    id,
    key,
    createdAt: new Date().toISOString(),
    generator: GENERATOR_VERSION,
    parent: parentKey,
    origin,
    inputs,
    selfCheck,
    durationMs: Date.now() - t0,
    provenance: [
      { path: 'vendor/three.module.js', source: `npm ${vendor.name}@${vendor.version}`, license: vendor.license },
      { path: 'vendor/three.core.js', source: `npm ${vendor.name}@${vendor.version}`, license: vendor.license },
      ...Object.keys(files).map((f) => ({
        path: f,
        source: overrides[f] ? `generated (${origin.by || 'unknown'})` : 'project source',
        license: 'project',
      })),
    ],
  };
  await writeJson(manifestFile, manifest);
  return { id, key, dir, params, level, manifest, ok: selfCheck.ok, selfCheck, cacheHit: false };
}
