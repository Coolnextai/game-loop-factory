import { useState, useRef, useEffect } from 'react'
import {
  ChevronRight,
  ImagePlus,
  Shuffle,
  Pencil,
  LockKeyhole,
  LockKeyholeOpen,
  Check,
  Undo2,
  GitFork,
  Target,
} from 'lucide-react'
import {
  type Spec,
  type Pin,
  pinLayout,
  sliders,
  missionKinds,
  missionInfo,
  playLoop,
  effectInfo,
  has,
  toggle,
  playableEffects,
  requiredEffects,
  goal,
  lockNames,
  heroes,
  planets,
  suits,
  soundtracks,
  themes,
  mixes,
  type Locked,
  diff,
  verifyChange,
  clamp,
} from '../core/spec.ts'
import { switchMission } from '../core/branches.ts'
import { inactiveReason } from '../core/logic.ts'
import { ringRadius, flightHeight, clearance, cellReadout } from '../core/orbit.ts'
import { start } from '../core/play.ts'
import { idea, rationale, refName } from '../core/project.ts'
import { urlFor, spaceBack } from '../runtime/art.ts'
import { Pitches, type Selection } from './Pitches.tsx'
import { Chapters } from './Chapters.tsx'
import { Rules } from './Rules.tsx'
import { useStudio } from '../studio.tsx'
import { Btn, IconBtn, Switch, Badge, message } from './ui.tsx'

export function Lock({ f }: { f: Locked }) {
  const { lock, p } = useStudio(),
    on = p.locks.includes(f)
  return (
    <button
      className={'lock' + (on ? ' enabled' : '')}
      type="button"
      aria-label={(on ? '解锁' : '锁定') + lockNames[f]}
      title={on ? '解除保护，允许修改' + lockNames[f] : '保护' + lockNames[f] + '，阻止规则改写'}
      aria-pressed={on}
      onClick={() => lock(f)}
    >
      {on ? <LockKeyhole size={14} /> : <LockKeyholeOpen size={14} />}
    </button>
  )
}
function Range({
  label,
  value,
  unit,
  low,
  high,
  set,
  lock,
  disabled,
}: {
  label: string
  value: number
  unit: string
  low: number
  high: number
  set: (x: number) => void
  lock?: Locked
  disabled: boolean
}) {
  return (
    <div className="range-setting">
      <div className="range-label">
        <span>
          {label}
          {lock && <Lock f={lock} />}
        </span>
        <b>
          {value} {unit}
        </b>
      </div>
      <input
        type="range"
        aria-label={label}
        disabled={disabled}
        min={low}
        max={high}
        value={value}
        onChange={e => set(+e.target.value)}
        style={{
          background:
            'linear-gradient(to right,var(--accent) ' +
            ((value - low) / (high - low)) * 100 +
            '%,var(--line) 0)',
        }}
      />
    </div>
  )
}
function MapEditor({ s, update }: { s: Spec; update: (d: Spec) => void }) {
  const { p, island, showMap } = useStudio()
  const [selected, pick] = useState(Math.max(1, island || 1))
  const select = (i: number) => {
    pick(i)
    showMap(i)
  }
  useEffect(() => {
    if (island) pick(island)
  }, [island])
  const g = start(s),
    disabled = p.locks.includes('seed'),
    i = Math.min(selected, s.length - 1),
    off = s.offsets[i] || { x: 0, y: 0 }
  const [idx, setIndex] = useState(0)
  const j = Math.min(idx, s.length * (s.kind === 'rally' ? 3 : 1) - 1),
    sector = g.road[j],
    day = g.days[j],
    orbit = g.region?.areas[j]
  const pin = (d?: Pin) => update(pinLayout(s, j + 1, d))
  const fixed = s.layout?.[j + 1]
  const set = (d: Partial<typeof off>) => {
    const coords = { ...off, ...d }
    const offsets: Spec['offsets'] = { ...s.offsets, [i]: coords }
    if (!coords.x && !coords.y) delete offsets[i]
    update({ ...s, offsets })
  }
  return (
    <section className="design-section">
      <h3>
        {s.kind === 'space'
          ? '断桥与补给'
          : s.kind === 'jump'
            ? '岛屿布局'
            : s.kind === 'rally'
              ? '路线和近路'
              : '天气日历'}{' '}
        <Lock f="seed" />
      </h3>
      <div className="seed-controls">
        <label>
          地图种子
          <input
            aria-label="地图种子"
            type="number"
            min={1}
            max={999999}
            value={s.seed}
            disabled={disabled}
            onChange={e => update({ ...s, seed: clamp(Math.floor(Number(e.target.value)), 1, 999999) })}
          />
        </label>
        <Btn
          kind="ghost"
          className="slim"
          icon={<Shuffle />}
          disabled={disabled}
          onClick={() => update({ ...s, seed: Math.floor(Math.random() * 999998 + 1) })}
        >
          换一张
        </Btn>
      </div>
      {s.kind === 'jump' && (
        <>
          <div className="mini-map">
            <div style={{ width: Math.max(300, s.length * 33) }}>
              {g.islands.map((v, n) => (
                <button
                  disabled={!n}
                  title={'第 ' + (n + 1) + ' 座岛'}
                  key={n}
                  aria-pressed={i === n}
                  onClick={() => select(n)}
                  style={{
                    top: (v.y - 215) * 0.33 + 'px',
                    left: ((v.x + v.w / 2 + 15) / (g.islands.at(-1)!.x + 380)) * 94 + '%',
                  }}
                >
                  <span>{n + 1}</span>
                </button>
              ))}
            </div>
          </div>
          <p className="help">选中浮岛后，可以拖动画面中的手柄。正值向下，起点固定。</p>
          <div className="setting-title">
            <b>第 {i + 1} 座岛</b>
            <Btn
              kind="ghost"
              className="slim"
              disabled={disabled || !s.offsets[i]}
              onClick={() => set({ x: 0, y: 0 })}
            >
              还原位置
            </Btn>
          </div>
          <Range
            label="横向位移"
            value={off.x}
            unit="px"
            low={-45}
            high={45}
            disabled={disabled}
            set={x => set({ x })}
          />
          <Range
            label="纵向位移"
            value={off.y}
            unit="px"
            low={-55}
            high={55}
            disabled={disabled}
            set={y => set({ y })}
          />
        </>
      )}
      {orbit && (
        <>
          <p className="help layout-tip">
            {s.mission === 'flight'
              ? '选择航段，调节引力环收束程度和蓝环补给。'
              : s.mission === 'escape'
                ? '选择安全门，设置断桥和减缓冰裂的补给。'
                : '选择中继区，设置断口与侧翼补给。'}
            带点的设置会固定在所有测试地图上。
          </p>
          <div className="day-grid">
            {g.region!.areas.map((f, n) => (
              <button
                key={n}
                aria-label={'第 ' + (n + 1) + ' 区'}
                aria-pressed={n === j}
                onClick={() => setIndex(n)}
              >
                <span>
                  {n + 1} 区 · {f.side > f.main ? '右' : '左'}翼 {!!s.layout?.[n + 1] && <i />}
                </span>
                <b>
                  {s.mission === 'flight' ? '半径 ' + ringRadius(s, f).toFixed(1) : f.gap.toFixed(1)} m
                  {has(s, 'oxygen') ? ' · ' + f.supply + ' s' : ''}
                </b>
              </button>
            ))}
          </div>
          <div className="setting-title">
            <b>第 {j + 1} 区</b>
            <Btn
              kind="ghost"
              className="slim"
              disabled={disabled}
              onClick={() =>
                fixed
                  ? pin()
                  : pin({
                      side: orbit.side > orbit.main ? 1 : -1,
                      span: Math.round(orbit.gap * 10),
                      supply: orbit.supply,
                    })
              }
            >
              {fixed ? '取消固定' : '固定本区'}
            </Btn>
          </div>
          <div className="segment">
            {([-1, 1] as const).map(side => (
              <button
                key={side}
                disabled={disabled}
                aria-pressed={Math.sign(orbit.side - orbit.main) === side}
                onClick={() => pin({ side })}
              >
                {side === -1 ? '左侧绕行' : '右侧绕行'}
              </button>
            ))}
          </div>
          <Range
            label={s.mission === 'flight' ? '环道收束' : '断口宽度'}
            value={Math.round(orbit.gap * 10)}
            unit="分米"
            low={12}
            high={44}
            disabled={disabled}
            set={x => pin({ span: x })}
          />
          {has(s, 'oxygen') ? (
            <Range
              label={s.mission === 'flight' ? '对接前储量' : '补充氧气'}
              unit="秒"
              value={orbit.supply}
              low={2}
              high={16}
              disabled={disabled}
              set={supply => pin({ supply })}
            />
          ) : (
            <p className="help">在玩法里开启补给舱后可调节氧气。</p>
          )}
          <p className="help">
            {s.mission === 'flight'
              ? '环心高度 ' +
                flightHeight(orbit).toFixed(1) +
                ' 米，半径 ' +
                ringRadius(s, orbit).toFixed(1) +
                ' 米。' +
                (has(s, 'oxygen') ? '扣除 4 秒对接成本后，' + cellReadout(orbit) + '。' : '')
              : '当前首段断口 ' +
                orbit.gap.toFixed(1) +
                ' 米，第二处 ' +
                (orbit.gap * 0.82).toFixed(1) +
                ' 米。' +
                (s.mission === 'escape'
                  ? '补给可让冰裂退后 ' + clearance(orbit).toFixed(1) + ' 米。'
                  : '侧翼不需要跳跃。')}
          </p>
        </>
      )}
      {s.kind !== 'space' && s.kind !== 'jump' && (
        <>
          <p className="help layout-tip">
            选择{s.kind === 'rally' ? '任一路段' : '某一天'}微调。带点的设置在不同测试种子中保持固定。
          </p>
          <div className="day-grid">
            {(s.kind === 'rally'
              ? g.road.map(r => [
                  (r.curve > 0 ? '右' : '左') + '弯',
                  has(s, 'gates') ? (r.gate > 0 ? '右' : '左') + ' · ' + r.skip + ' m' : '无近路',
                ])
              : g.days.slice(0, s.length).map(d => [d.rain ? '雨' : '晴', d.price + ' 金'])
            ).map(([a, b], n) => (
              <button
                key={n}
                aria-label={'第 ' + (n + 1) + (s.kind === 'rally' ? ' 段' : ' 天')}
                aria-pressed={n === j}
                onClick={() => setIndex(n)}
              >
                <span>
                  {n + 1}
                  {s.kind === 'rally' ? ' 段' : ' 日'} · {a}
                  {!!s.layout?.[n + 1] && <i />}
                </span>
                <b>{b}</b>
              </button>
            ))}
          </div>
          <div className="setting-title">
            <b>
              第 {j + 1} {sector ? '段' : '天'}
            </b>
            <Btn
              kind="ghost"
              className="slim"
              disabled={disabled || (!sector && !has(s, 'prices') && !has(s, 'climate'))}
              onClick={() => {
                if (fixed) pin()
                else if (sector)
                  pin({
                    turn: sector.curve > 0 ? 1 : -1,
                    ...(has(s, 'gates')
                      ? { gate: sector.gate > 0 ? (1 as const) : (-1 as const), skip: sector.skip }
                      : {}),
                  })
                else
                  pin({
                    ...(has(s, 'prices') ? { price: day.price } : {}),
                    ...(has(s, 'climate') ? { rain: day.rain } : {}),
                  })
              }}
            >
              {fixed ? '恢复自动' : '固定当前设置'}
            </Btn>
          </div>
          {sector ? (
            <div className="map-tuning">
              <div className="segment">
                {([-1, 1] as const).map(a => (
                  <button
                    key={a}
                    disabled={disabled}
                    aria-pressed={Math.sign(sector.curve) === a}
                    onClick={() => pin({ turn: a })}
                  >
                    {a > 0 ? '右弯' : '左弯'}
                  </button>
                ))}
              </div>
              {has(s, 'gates') ? (
                <>
                  <div className="segment">
                    {([-1, 1] as const).map(a => (
                      <button
                        key={a}
                        disabled={disabled}
                        aria-pressed={Math.sign(sector.gate) === a}
                        onClick={() => pin({ gate: a })}
                      >
                        {a > 0 ? '右侧近路' : '左侧近路'}
                      </button>
                    ))}
                  </div>
                  <Range
                    label="近路节省"
                    value={sector.skip}
                    low={40}
                    high={220}
                    unit="m"
                    disabled={disabled}
                    set={v => pin({ skip: v })}
                  />
                </>
              ) : (
                <p className="help">请先在玩法中开启近路。</p>
              )}
            </div>
          ) : (
            day && (
              <div className="map-tuning">
                {has(s, 'climate') ? (
                  <div className="segment">
                    {[false, true].map(a => (
                      <button
                        key={+a}
                        disabled={disabled}
                        aria-pressed={day.rain === a}
                        onClick={() => pin({ rain: a })}
                      >
                        {a ? '雨天' : '晴天'}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="help">请先在玩法中开启晴雨变化。</p>
                )}
                {has(s, 'prices') ? (
                  <Range
                    label="当天市价"
                    value={day.price}
                    low={3}
                    high={7}
                    unit="金"
                    disabled={disabled}
                    set={value => pin({ price: value })}
                  />
                ) : (
                  <p className="help">请先在玩法中开启浮动市价。</p>
                )}
              </div>
            )
          )}
        </>
      )}
    </section>
  )
}
function Mechanics({ s, update }: { s: Spec; update: (d: Spec) => void }) {
  const { p, v, open, draft, toast } = useStudio()
  const locked = p.locks.includes('effects')
  const [test, risk] = draft ? rationale(s) : [v.hypothesis, v.risk]
  const k = s.kind
  return (
    <>
      <section className="design-section first">
        <h3>
          制作人简报
          <IconBtn label="编辑简报" onClick={() => open('info')}>
            <Pencil />
          </IconBtn>
        </h3>
        <p className="body-copy">{p.intent}</p>
        <p className="help">目标玩家 · {p.audience}</p>
        <div className="design-goal">
          <Target size={16} />
          <span>{goal(s)}</span>
        </div>
      </section>
      <section className="design-section">
        <h3>核心玩法</h3>
        <div className="segment mission-pick" role="group" aria-label="切换核心玩法">
          {[undefined, ...missionKinds[k]].map(m => {
            const option = switchMission(s, m)
            const name = missionInfo(option)[0]
            return (
              <button
                key={name}
                disabled={locked || p.locks.includes('goal') || p.locks.includes('seed')}
                title={goal(option)}
                aria-pressed={m === s.mission}
                onClick={() => {
                  if (s.mission === m) return
                  const rules = option.rules.filter(r => !inactiveReason(option, r) || !!inactiveReason(s, r))
                  if (rules.length !== option.rules.length && p.locks.includes('rules'))
                    return toast('有锁定的联动无法在此玩法下触发')
                  update({ ...option, rules })
                }}
              >
                {name}
              </button>
            )
          })}
        </div>
        <p className="help">
          {locked || p.locks.includes('goal') || p.locks.includes('seed')
            ? '更换玩法前，需解除机制、目标或地图的锁定。'
            : '切换会预览配套机制，移除不再适用的联动。保存后生成新分支。'}
        </p>
        <h3 className="loop-title">核心循环</h3>
        <div className="loop-chain">
          {playLoop(s).map((x, i) => (
            <span key={x}>
              {i > 0 && <ChevronRight size={13} />}
              {x}
            </span>
          ))}
        </div>
        <p className="body-copy">{test}</p>
        <p className="help">需要验证 · {risk}</p>
        {k === 'space' && (
          <div className="pool-graph">
            <span>
              初始氧气 {s.goal} 秒 · {s.lives} 格装甲
            </span>
            <div>
              <b>
                {s.mission === 'flight' ? '直飞穿环' : s.mission === 'escape' ? '直冲安全门' : '直穿断桥'}
              </b>
              <em>或</em>
              <b>
                {s.mission === 'flight'
                  ? '回收蓝环'
                  : s.mission === 'escape'
                    ? '延缓冰裂'
                    : has(s, 'oxygen')
                      ? '绕行补氧'
                      : '侧翼通道'}
              </b>
            </div>
            <p>
              {has(s, 'siphon') ? '推进消耗氧气。' : ''}
              {has(s, 'archive') ? '带回全部日志会解锁完整结局。' : '抵达星门就能返回轨道。'}
            </p>
          </div>
        )}
        {k === 'rally' && (
          <div className="pool-graph">
            <span>{has(s, 'shared') ? '每段共享能量' : '每段独立能量'}</span>
            <div>
              <b>直道提速</b>
              <em>{has(s, 'shared') ? '或' : '与'}</em>
              <b>{has(s, 'gates') ? '开启近路' : '近路关闭'}</b>
            </div>
            <p>{has(s, 'turbo') ? '完美过弯额外补一格。' : '进入下一路段时补充一格。'}</p>
          </div>
        )}
      </section>
      <section className="design-section">
        <h3>
          玩法机制
          <Lock f="effects" />
        </h3>
        {playableEffects(s).map(f => (
          <div key={f} className="mechanic">
            <div>
              <b>{effectInfo(s, f)[0]}</b>
              <p>{effectInfo(s, f)[1]}</p>
            </div>
            <Switch
              label={effectInfo(s, f)[0]}
              on={has(s, f)}
              disabled={locked || !!(s.mission && requiredEffects[s.mission]?.includes(f))}
              toggle={on => {
                let next = toggle(s, f, on)
                if (f === 'shared' && on) next = toggle(next, 'gates', true)
                if (f === 'gates' && !on) next = toggle(next, 'shared', false)
                update(next)
              }}
            />
          </div>
        ))}
      </section>
      {v.unmet.length > 0 && (
        <section className="design-section">
          <h3>待设计</h3>
          {v.unmet.map((x, i) => (
            <p key={i} className="help">
              {x}
            </p>
          ))}
        </section>
      )}
    </>
  )
}
function Media({ s, update }: { s: Spec; update: (d: Spec) => void }) {
  const { p, w, open } = useStudio()
  return (
    <>
      <section className="design-section first">
        <h3>
          场景背景
          <Lock f="theme" />
        </h3>
        <div className="media-grid">
          {Object.entries(s.kind === 'space' ? planets : themes).map(([theme, name]) => (
            <button
              key={theme}
              disabled={p.locks.includes('theme')}
              aria-pressed={!s.art && s.theme === theme}
              onClick={() => update({ ...s, theme: theme as Spec['theme'], art: '' })}
            >
              <img
                src={urlFor(
                  s.kind === 'space' ? spaceBack({ ...s, art: '', theme: theme as Spec['theme'] }) : theme,
                )}
                alt={name}
              />
              <b>{name}</b>
            </button>
          ))}
          {s.art && (
            <button aria-pressed="true" onClick={() => open('art')}>
              <img src={urlFor(s.art, w.library)} alt="自定义" />
              <b>自定义</b>
            </button>
          )}
          <button className="upload-image" disabled={p.locks.includes('theme')} onClick={() => open('art')}>
            <ImagePlus size={20} />
            上传背景
          </button>
        </div>
      </section>
      {s.kind !== 'rally' && (
        <section className="design-section">
          <h3>
            {s.kind === 'space' ? '宇航服' : '主角'}
            <Lock f="hero" />
          </h3>
          <div className="segment">
            {Object.entries(s.kind === 'space' ? suits : heroes).map(([id, name]) => (
              <button
                key={id}
                disabled={p.locks.includes('hero')}
                aria-pressed={id === s.hero}
                onClick={() => update({ ...s, hero: id as Spec['hero'] })}
              >
                {name}
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="design-section">
        <h3>
          背景音乐
          <Lock f="music" />
        </h3>
        <div className="mix-list">
          {Object.entries(s.kind === 'space' ? soundtracks : mixes).map(([id, name]) => (
            <button
              key={id}
              aria-pressed={id === s.music}
              disabled={p.locks.includes('music')}
              onClick={() => update({ ...s, music: id as Spec['music'] })}
            >
              {name}
              {id === s.music && <Check size={16} />}
            </button>
          ))}
        </div>
        <p className="help">点击预览上方的声音按钮，开始试玩后即可听到背景音乐与音效。</p>
      </section>
    </>
  )
}
export function Design() {
  const ui = useStudio()
  const { p, s: base, draft, setDraft, branch, v, island } = ui
  const [tab, setTab] = useState(
    ui.editNode === 'loop'
      ? '玩法'
      : ui.editNode === 'art' || ui.editNode === 'actor'
        ? '视听'
        : ui.editNode === 'map' || island
          ? '数值与地图'
          : base.kind === 'space' && ui.showChapters
            ? '章节'
            : '提案',
  )
  const [selection, choose] = useState<Selection>()
  useEffect(() => choose(undefined), [v.id])
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (island) setTab('数值与地图')
  }, [island])
  const s = draft || base,
    delta = diff(base, s)
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0
  }, [tab])
  const update = (d: Spec) => {
    try {
      verifyChange(base, d, p.locks)
      setDraft(diff(base, d).length ? d : undefined)
    } catch (e) {
      ui.toast(message(e))
    }
  }
  const commit = () => {
    const title =
      base.mission !== s.mission ? missionInfo(s)[0] : delta[0]?.split(' ')[0]?.slice(0, 9) || '设计调整'
    if (selection) {
      const { pitch, reason } = selection,
        adjusted = diff(pitch.spec, s)
      branch(
        {
          ...idea(
            s,
            pitch.title,
            pitch.note + (adjusted.length ? ' 微调了' + adjusted.join('、') + '。' : ''),
          ),
          hypothesis: pitch.hypothesis,
          risk: pitch.risk,
          unmet: pitch.unmet,
        },
        'AI 游戏设计师',
        {
          request: reason,
          reply: pitch.from + ' · ' + pitch.title + '。' + pitch.note + ' ' + pitch.hypothesis,
        },
      )
    } else branch(idea(s, title, delta.join('，')), '设计稿')
  }
  return (
    <>
      <div className={'design-nav segment' + (s.kind === 'space' ? ' space-navigation' : '')}>
        {['提案', '玩法', '联动', '数值与地图', '视听', ...(s.kind === 'space' ? ['章节'] : [])].map(x => (
          <button
            key={x}
            aria-label={x}
            title={x === '章节' && draft ? '请先保存或放弃当前规则修改' : x}
            disabled={!!ui.busy || (x === '章节' && !!draft)}
            onClick={() => {
              setTab(x)
              if (s.kind === 'jump') ui.showMap(x === '数值与地图' ? island || 1 : undefined)
            }}
            aria-pressed={x === tab}
          >
            {s.kind === 'space' && x === '数值与地图' ? '数值' : x}
          </button>
        ))}
      </div>
      {tab === '章节' && <Chapters />}
      <div className="design-body" ref={body} hidden={tab === '章节'}>
        <div hidden={tab !== '提案'}>
          <Pitches
            key={v.id}
            selection={selection}
            apply={x => {
              choose(x)
              update(x.pitch.spec)
            }}
            details={x => {
              setTab(x)
              if (s.kind === 'jump' && x === '数值与地图') ui.showMap(1)
            }}
          />
        </div>
        {tab === '提案' || tab === '章节' ? null : tab === '玩法' ? (
          <Mechanics s={s} update={update} />
        ) : tab === '联动' ? (
          <Rules key={v.id} lock={<Lock f="rules" />} s={s} update={update} />
        ) : tab === '视听' ? (
          <Media s={s} update={update} />
        ) : (
          <>
            <section className="design-section first">
              <h3>
                数值调节<Badge>{refName(v)}</Badge>
              </h3>
              {sliders(s).map(([field, low, high, name, unit]) => (
                <Range
                  key={field}
                  lock={field}
                  label={name}
                  value={s[field] as number}
                  unit={unit}
                  low={low}
                  high={high}
                  disabled={p.locks.includes(field)}
                  set={n => update({ ...s, [field]: n })}
                />
              ))}
            </section>
            <MapEditor s={s} update={update} />
          </>
        )}
      </div>
      <div className="design-foot" hidden={tab === '章节'}>
        {delta.length > 0 ? (
          <>
            <p>{delta.join('、')}</p>
            <div>
              <Btn
                disabled={!!ui.busy}
                icon={<Undo2 />}
                onClick={() => {
                  setDraft()
                  choose(undefined)
                }}
              >
                放弃
              </Btn>
              <Btn disabled={!!ui.busy} kind="primary" icon={<GitFork />} onClick={commit}>
                保存为新分支
              </Btn>
            </div>
          </>
        ) : (
          <div>
            <span className="help">
              {p.locks.length
                ? '已保护 ' + p.locks.map(x => lockNames[x]).join('、')
                : '锁定后可防止规则被改写'}
            </span>
            <Btn kind="ghost" className="slim" onClick={() => ui.open('export')}>
              导出设计稿
            </Btn>
          </div>
        )}
      </div>
    </>
  )
}
