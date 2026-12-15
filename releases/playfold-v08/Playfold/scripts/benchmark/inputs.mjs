import assert from 'node:assert/strict'
const LEFT = 1,
  RIGHT = 2,
  J = 8
const reward = ['dust', 'shield']
// Only the third helm at tick 75 changes. After the first mark, wait without moving.
// Move the same fixed distance to the second mark. Stop after the first attempt.
export function keys(route, hold) {
  assert(reward.includes(route))
  assert(Number.isSafeInteger(hold) && hold >= 0 && hold <= 600)
  const x = Array(249).fill(0)
  x[24] = RIGHT
  x[49] = J
  x[74] = route === 'dust' ? LEFT : J
  x.fill(RIGHT, 121)
  x[132] |= J
  x[248] |= J
  x.splice(134, 0, ...Array(hold).fill(0))
  return x
}
