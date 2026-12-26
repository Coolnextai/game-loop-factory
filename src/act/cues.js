// SU.40. Facts belong to the simulation. Reactions are optional and never write back.
// "key" is a role in a scene, not an actor name, a map or a particular game.
export const SCENES = {
  motion: { name: '跑转跳打', sequence: ['run', 'turn', 'jump', 'land', 'swing', 'impact'] },
  companion: { name: '初遇伙伴', sequence: ['discover', 'daze', 'join', 'wait', 'recall'] },
  defense: { name: '守到最后', sequence: ['build', 'fire', 'strike', 'hold'] },
};

// Visual fallback is independent of sound. Notes here are accents, not replacements
// for locomotion, weapon, or pet signals already played by audio.js / artactors.js.
export const CUES = {
  run:      { fx: 'dust' },
  turn:     { fx: 'skid' },
  jump:     { fx: 'lift', notes: [310, 490] },
  land:     { fx: 'pulse', notes: [135, 85] },
  swing:    { fx: 'arc' },
  impact:   { fx: 'sparks' },
  burn:     { fx: 'burn' },
  crack:    { fx: 'crack' },
  clash:    { fx: 'burn', notes: [988, 1480] },
  discover: { fx: 'glint', notes: [880, 1175] },
  daze:     { fx: 'stars' },
  escape:   { fx: 'scatter', notes: [587, 392] },
  join:     { fx: 'blossom', notes: [523, 659, 784, 1047] },
  wait:     { fx: 'anchor' },
  recall:   { fx: 'ripple' },
  build:    { fx: 'raise', notes: [262, 392, 523] },
  fire:     { fx: 'tracer', notes: [660, 330] },
  strike:   { fx: 'flare' },
  deflect:  { fx: 'shield', notes: [784, 196] },
  track:    { fx: 'footprint' },
  gnaw:     { fx: 'gnaw' },
  breach:   { fx: 'breach' },
  supply:   { fx: 'supply' },
  react:    { fx: 'reaction' },
  bind:     { fx: 'bind' },
  stop:     { fx: 'chip' },
  cast:     { fx: 'cast' },
  hold:     { fx: 'sunrise', notes: [392, 523, 659, 784, 1047] },
};

// Each shot here comes from the tower module. A shot can miss, bounce or get blocked.
// A real damage event must belong to this attacker and target in the same simulation step.
export function shotResult(shot, blows) {
  if (shot.type === 'bounced' || shot.res === 'block' || shot.res === 'parry') return 'deflect';
  return (shot.res === 'hit' || shot.res === 'down') && blows.some(e =>
    e.type === 'hit' && e.by === shot.by && e.to === shot.to && e.dmg > 0) ? 'strike' : null;
}
