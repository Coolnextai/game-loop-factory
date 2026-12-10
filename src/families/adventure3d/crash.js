// Where the rules broke. A crash reported as its message alone ("Cannot read properties of
// undefined (reading '0')") leaves a fix to guess among two thousand lines: the bench saw the same
// crash sent back three times running. So the report adds the line of logic.js it came from: its
// number, the function, and the line itself. With no frame in logic.js, the first frames of the
// stack.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const files = new Map();
function lineOf(url, n) {
  try {
    if (!files.has(url)) files.set(url, fs.readFileSync(url.startsWith('file:') ? fileURLToPath(url) : url, 'utf8').split('\n'));
    return (files.get(url)[n - 1] || '').trim();
  } catch {
    return '';
  }
}

export function crashText(e) {
  const msg = `${e?.name && e.name !== 'Error' ? `${e.name}: ` : ''}${e?.message ?? String(e)}`;
  const frames = String(e?.stack || '').split('\n').slice(1).map((l) => l.trim());
  const k = frames.findIndex((l) => /logic\.js:\d+:\d+/.test(l));
  if (k < 0) return frames.length ? `${msg} (${frames.slice(0, 2).join(' | ')})` : msg;
  const m = frames[k].match(/((?:file:\/\/)?[^\s()]*logic\.js):(\d+):\d+/);
  const fn = frames[k].match(/^at (?:async )?([\w$.<>]+) \(/)?.[1];
  const line = m ? lineOf(m[1], Number(m[2])) : '';
  const shown = line.length > 160 ? `${line.slice(0, 160)}…` : line;
  return `${msg} at logic.js line ${m ? m[2] : '?'}${fn ? ` (in ${fn})` : ''}${shown ? `: ${shown}` : ''}`;
}
