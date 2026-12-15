import { active, departed, NAMES, remaining, routeError, storageSlots } from './rules.ts'

export const assigned = a =>
  !a ? '调度' : a === 'store' ? '已储备' : a === 'replenish' ? '已补令' : +a[4] + 1 + ' ↔ ' + (+a[5] + 1)
export function meet(a) {
  const f = a.f
  if (a.modal || !f?.spec.logistics || a.screen !== 'command' || a.saga.window || f.finished) return
  if (!active(f)) {
    a.notice('信号亮起后按 E 调度')
    return
  }
  a.paused = true
  a.audio.pause(true)
  a.paired = [...new Set([...remaining(f), 0, 1, 2, 3, 4])]
    .filter(i => f.units[i] && i !== departed(f))
    .slice(0, 2)
  a.dialog('dispatch')
}
export function roster(a) {
  const f = a.f,
    [x, y] = a.paired,
    end = Math.floor(f.round / 4) * 4 + 4
  const row = (key, name, note) => {
    const reason = routeError(f, key)
    return `<button data-action="assign:${key}" ${reason ? 'disabled' : ''}><b>${name}</b><small>${note}</small><span>${reason && reason !== '需要两格回响' && !f.assignment ? reason : '−2 回响'}</span></button>`
  }
  return `<div class="dispatch">
  <div class="missionNo">指挥暂停　 /　第 ${f.round + 1} 波　 ·　回响 ${f.power} / 4</div>
  <h2 id="dialogTitle">舰桥调度</h2>
  <p>${
    f.assignment
      ? '已执行「' +
        assigned(f.assignment) +
        '」。' +
        (end === 12 ? '本次为最后一轮调度。' : '第 ' + (end + 1) + ' 波重新开放。')
      : '每四波可调度一次。留满四格回响，可按空格护住当前整波。' +
        (f.power < 2 ? '再避开 ' + (2 - f.power) + ' 次即可调度。' : '')
  }</p>
  <div class="d-pairs">${NAMES.map(
    (m, i) => `<button data-action="pair:${i}" aria-pressed="${a.paired.includes(i)}"
    ${f.assignment || !f.units[i] || i === departed(f) ? 'disabled' : ''}><b>${i + 1}　${m}</b><small>${i === departed(f) ? '已撤离' : f.units[i] + ' 艘'}</small></button>`,
  ).join('')}</div>
  <div class="d-assign">
  ${row('bond' + x + y, '编队结对', y == null ? '请选择两个在场编队。' : '至第 ' + end + ' 波，给 ' + (x + 1) + ' 或 ' + (y + 1) + ' 下令，另一队也会在 0.22 秒后散开。')}
  ${row('replenish', '补充指令', '本波立即补充 1 条散阵指令。')}
  ${f.plan && f.spec.deep && f.spec.pursuit ? row('store', '储备幻影', '为撤离准备 1 枚幻影。与反制共用两个舱位，已装 ' + (2 - storageSlots(f)) + ' 枚。') : ''}
  </div>
  <button class="ghost d-resume" data-action="dismiss">${f.assignment ? '返回指挥' : '保留回响，继续指挥'}　 E</button>
  </div>`
}
export function markDispatch(a) {
  const button = a.$('dispatch'),
    f = a.f
  button.hidden = !f.spec.logistics || f.evacuating
  if (button.hidden) return
  const name = assigned(f.assignment)
  if (button.firstChild.textContent !== name) button.firstChild.textContent = name
  button.classList.toggle('ready', active(f) && !f.assignment && f.power >= 2)
  button.setAttribute('aria-label', '舰桥调度 · ' + name)
}
