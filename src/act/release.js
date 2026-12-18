// The site loads each entry module with the release chosen at page open. A worker
// and its JSON get the same revision. Unbundled development and Node use plain URLs.
const revision = new URL(import.meta.url).searchParams.get('v');
export function published(path, version = revision) {
  if (!version || !path || /^(?:[a-z]+:|\/\/|#)/i.test(path)) return path;
  const [base, ...hash] = path.split('#');
  return base + (base.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(version) + (hash.length ? '#' + hash.join('#') : '');
}
