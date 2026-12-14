import { combine, directory } from './designer.ts'
import { diff, type Locked, type Spec } from './spec.ts'

export type Match = { names: string[]; title: string; note: string; search: string }
export function* choices(options: string[], selected: string[] = [], start = 0): Generator<string[]> {
  if (selected.length) yield selected
  if (selected.length >= 3) return
  for (let i = start; i < options.length; i++) yield* choices(options, [...selected, options[i]], i + 1)
}

// The catalogue depends on the chosen version and its protection rules. No
// hard-coded counts or results from the sample projects are shown to authors.
export function* searchSpace(s: Spec, locks: Locked[]): Generator<Match | null> {
  const list = directory(s)
  const fields = new Map(list.map(x => [x.title, x.field]))
  for (const names of choices(list.map(x => x.title))) {
    try {
      const p = combine(s, locks, names)
      const edits = diff(s, p.spec)
      const search = [p.title, p.note, ...names.map(n => fields.get(n)), ...edits].join(' ').toLowerCase()
      yield { names, title: p.title, note: p.note, search }
    } catch (e) {
      if (e instanceof TypeError || e instanceof RangeError) throw e
      yield null
    }
  }
}
export function filterMatches(items: Match[], query: string, count: number) {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/[\s,，、×+]+/)
    .filter(Boolean)
  return items.filter(x => (!count || x.names.length === count) && tokens.every(t => x.search.includes(t)))
}
