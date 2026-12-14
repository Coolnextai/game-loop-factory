import { useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Search } from 'lucide-react'
import type { Sigil } from '../tide/sigil.ts'
import type { Wind } from '../tide/wind.ts'
import { useWorkshop } from './context.tsx'
import { type Aim, type Trait, allTraits, aimLabel, traits, measure, suggest } from './experience.ts'
export type Explorer = {
  draft?: { submit: () => void; write: () => void; label: string; tab?: 'rule' | 'proof' | 'aim' }
  aim?: Aim
  run: (k: Trait) => void
  busy: boolean
}
export function AimHint({ aim, open }: { aim?: Aim; open: () => void }) {
  if (!aim?.length) return null
  return (
    <button type="button" className="iv-text iv-aim-open" onClick={open}>
      目标　{aimLabel(aim)}
      <ArrowUpRight />
    </button>
  )
}
export function AimPanel({ current, explore }: { current: Sigil | Wind; explore: Explorer }) {
  const { p, go } = useWorkshop()
  const { aim, run, busy } = explore
  const [target, select] = useState<Trait>(() => aim?.[0] || suggest(current))
  const initial = measure(current, target),
    next = measure(current, target, true)
  const sky = 'law' in current
  const sampling = sky
    ? target === 'craft'
      ? '复验更换随机序列、起跳距离和发力时机。'
      : target === 'rescue'
        ? '初筛偏移 3、6、9 帧，复验换成 4、7、10 帧。'
        : '初筛尝试前后移动 6、9 帧。复验前后移动 7、10 帧。'
    : target === 'craft'
      ? '复验更换了策略决策用的随机序列。'
      : '初筛看起点和中段，复验每关另外抽取至多两个中途决策点。'
  return (
    <div className="iv-aim">
      <span>{aim?.length ? '本轮优先 · ' + aimLabel(aim) : '选择希望玩家获得的体验'}</span>
      <div className="iv-traits">
        {allTraits.map(k => (
          <button className="iv-trait" key={k} aria-pressed={target === k} onClick={() => select(k)}>
            <span>{traits[k]}</span>
            {measure(current, k, true).ok ? (
              <small>
                <Check />
                复验达标
              </small>
            ) : (
              <small>待改善</small>
            )}
          </button>
        ))}
      </div>
      <div className="iv-aim-readings" aria-live="polite">
        <b>当前方案 · {traits[target]}</b>
        <p>
          初筛　{initial.result}
          <br />
          复验　{next.result}
        </p>
        <details>
          <summary>
            判定条件
            <ChevronDown />
          </summary>
          <p>
            {next.how}
            {sampling}
          </p>
        </details>
        <p>{next.ok ? next.worry : '换一组测试后未达标。可让设计师针对这一项重新搜索。'}</p>
      </div>
      <button
        className="iv-text"
        title="保留已有操作要求，在本机继续搜索"
        disabled={busy || (!explore.draft && !!p.job)}
        onClick={() => run(target)}
      >
        <Search />
        {busy ? '正在推演' : '按这项目标再发明'}
      </button>
      {!explore.draft && (
        <button className="iv-text" onClick={() => go('fun')}>
          看玩家的选择 <ArrowUpRight />
        </button>
      )}
    </div>
  )
}
