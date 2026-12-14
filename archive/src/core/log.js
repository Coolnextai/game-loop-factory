// Console output with levels. Quiet by default so loop output stays readable;
// everything detailed goes to JSONL files instead (the "noise" policy).
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
let current = LEVELS[process.env.GLF_LOG || 'info'] ?? LEVELS.info;
let allToStderr = false;

export function setLogLevel(name) {
  if (name in LEVELS) current = LEVELS[name];
}

// For servers whose stdout is a protocol channel (glf mcp).
export function logToStderr() {
  allToStderr = true;
}

function out(level, args) {
  if (LEVELS[level] > current) return;
  const stream = allToStderr || level === 'error' || level === 'warn' ? process.stderr : process.stdout;
  stream.write(`${args.join(' ')}\n`);
}

export const log = {
  error: (...a) => out('error', a),
  warn: (...a) => out('warn', a),
  info: (...a) => out('info', a),
  debug: (...a) => out('debug', a),
};
