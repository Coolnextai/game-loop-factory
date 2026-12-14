// Thin git wrapper. Every accepted candidate becomes a commit + tag, so any
// version can be inspected, diffed or restored with plain git.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

function identityArgs(cwd) {
  // Only fall back to a tool identity when the user has none configured.
  try {
    execFileSync('git', ['config', 'user.email'], { cwd, stdio: 'pipe' });
    return [];
  } catch {
    return ['-c', 'user.name=glf', '-c', 'user.email=glf@localhost'];
  }
}

export function git(cwd, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', [...identityArgs(cwd), ...args], { cwd, stdio: 'pipe', encoding: 'utf8' }).trim();
  } catch (e) {
    if (allowFail) return null;
    const msg = (e.stderr || e.message || '').toString().trim();
    throw new Error(`git ${args.join(' ')} failed: ${msg}`);
  }
}

export function isRepo(cwd) {
  return existsSync(path.join(cwd, '.git'));
}

export function initRepo(cwd) {
  if (!isRepo(cwd)) git(cwd, ['init', '-q']);
}

export function dirtyFiles(cwd) {
  const outp = git(cwd, ['status', '--porcelain']);
  // lines look like " M file" / "?? file"; the helper trims the first line, so
  // strip the status column by pattern instead of by fixed width
  return outp ? outp.split('\n').map((l) => l.replace(/^\s*\S+\s+/, '')) : [];
}

export function commitAll(cwd, message, paths = ['-A']) {
  git(cwd, ['add', ...paths]);
  const staged = git(cwd, ['diff', '--cached', '--name-only']);
  if (!staged) return null;
  git(cwd, ['commit', '-q', '-m', message]);
  return git(cwd, ['rev-parse', 'HEAD']);
}

export function tag(cwd, name, message) {
  git(cwd, ['tag', '-a', '-f', name, '-m', message]);
}

export function headCommit(cwd) {
  return git(cwd, ['rev-parse', 'HEAD'], { allowFail: true });
}

export function listTags(cwd, pattern = 'glf/*') {
  const outp = git(cwd, ['tag', '-l', pattern, '--sort=creatordate'], { allowFail: true });
  return outp ? outp.split('\n').filter(Boolean) : [];
}
