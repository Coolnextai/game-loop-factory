// Shared boundary for untrusted designs, whether imported or generated.
export function safeTree(x, depth = 0) {
  if (depth > 64) return false;
  if (typeof x === 'string') return !/[\u0000]|<\s*[!/a-z]|(?:javascript|data|https?):|sk-[a-z0-9_-]{16,}/i.test(x);
  if (typeof x === 'number') return Number.isFinite(x);
  if (!x || typeof x !== 'object') return true;
  return Object.entries(x).every(([k, v]) => !['__proto__', 'constructor', 'prototype', 'apiKey', 'authorization', 'accessToken'].includes(k) && safeTree(v, depth + 1));
}
