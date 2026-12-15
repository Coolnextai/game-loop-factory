import { api } from '../storage.ts'
import { fromBrief, uid, type Book } from './flow.ts'
import { checkSpec } from '../bell/rules.ts'
import type { Settings } from '../studio.tsx'
export async function interpret(b: Book, q: string, settings: Settings, signal: AbortSignal) {
  if (settings.model === 'astra') {
    const { draft, audience, sourceNote, unmet } = await api(
      'produce',
      'POST',
      {
        request: uid(),
        task: { kind: 'bell', base: b.draft, brief: q, locks: b.locks, goal: b.goal },
        budget: settings.budget,
      },
      signal,
      settings.token ? { 'X-Playfold-Key': settings.token } : undefined,
    )
    checkSpec(draft)
    return {
      draft: draft as Book['draft'],
      audience: String(audience),
      sourceNote: String(sourceNote),
      origin: 'astra' as const,
      unmet: unmet as string[],
      brief: q,
    }
  }
  const intent = fromBrief(q, b.draft)
  for (const key of b.locks) Object.assign(intent.spec, { [key]: b.draft[key] })
  return {
    draft: intent.spec,
    audience: b.audience,
    sourceNote: intent.tags.join(' · '),
    unmet: intent.unmet,
    origin: 'local' as const,
    brief: q,
  }
}
