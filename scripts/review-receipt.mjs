// This id pins observations to a work, its exact data and the implementation
// tested. It is a revision identifier, not a signature or a player verdict.
import { createHash } from 'node:crypto';
import fs from 'node:fs';

export const digest = (value) => createHash('sha256').update(JSON.stringify(value, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)).digest('hex');

// Include local, uncommitted changes. Avoid line-ending churn on Windows.
export function runtimeId() {
  const hash = createHash('sha256');
  for (const file of ['scripts/experience-audit.mjs', 'package-lock.json']) {
    hash.update(file).update(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
  }
  for (const name of ['src/act', 'platform/src']) {
    const dir = new URL('../' + name + '/', import.meta.url);
    const files = fs.readdirSync(dir, { recursive: true }).map((f) => f.replaceAll('\\', '/')).sort();
    for (const file of files.filter((f) => /\.(jsx?|json|css|html)$/.test(f))) {
      hash.update(name + '/' + file).update(fs.readFileSync(new URL(file, dir), 'utf8').replaceAll('\r\n', '\n'));
    }
  }
  return hash.digest('hex');
}

export function receipt(runtime, result) {
  const data = { runtime, ...result };
  return { ...data, revision: digest(data) };
}

// Required moments come from the plan, never the returned subset of checks.
// Explicitly unresolved risks require the player's recorded disposition.
export function verifyReceipt(results, record) {
  const row = results?.find((r) => r.title === record.work && r.revision === record.version);
  if (!row) return { error: '缺少对应作品的实测版本' };
  const { revision, ...data } = row;
  if (![row.runtime, row.fingerprint].every((s) => /^[a-f0-9]{64}$/.test(s))
    || revision !== digest(data) || !Array.isArray(row.review?.items) || !Array.isArray(row.expected)) return { error: '实测内容与版本不符' };
  return { row };
}

export function inspectReceipt(results, record) {
  const { row, error } = verifyReceipt(results, record);
  if (error) return [error];
  const gaps = [];
  if (row.limits?.length) gaps.push('试跑有未覆盖项');
  const last = record.feedback?.at(-1);
  for (const id of record.checks) {
    const item = row.review.items.find((e) => e.id === id);
    if (!item || !row.expected.includes(id) || !item.expected || !item.fact || !item.ask
      || !['observed', 'risk'].includes(item.status)) gaps.push((item?.name || id) + '缺失或未验证');
    else if (item.status === 'risk' && !last?.addressed?.[id]?.trim()) gaps.push(item.name + '风险待回应');
  }
  return gaps;
}
