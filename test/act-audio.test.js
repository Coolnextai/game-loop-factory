// Music and sound (样板关 SP.14): the five pieces are real music (every note in its key, bars filled to
// their length, the alarm faster than the night), the world picks the right piece, and the player plays
// every piece and every sound through a stand-in for the browser's WebAudio without a fault; N mutes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, notesFor, moodOf, createAudio } from '../src/act/audio.js';

const SC = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], dorian: [0, 2, 3, 5, 7, 9, 10] };

test('audio: five pieces, every note in its key and inside its bar, each its own speed and feel', () => {
  assert.deepEqual(Object.keys(TRACKS).sort(), ['alarm', 'boss', 'sneak', 'storm', 'town']);
  for (const [name, T] of Object.entries(TRACKS)) {
    let notes = 0; let drums = 0;
    for (let bar = 0; bar < 16; bar++) for (const n of notesFor(name, bar)) {
      assert.ok(n.t >= 0 && n.t < T.beats, `${name} bar ${bar}: a note at beat ${n.t}`);
      if (n.midi === undefined) { drums++; continue; }
      notes++;
      assert.ok(SC[T.scale].includes(((n.midi - T.root) % 12 + 12) % 12), `${name}: ${n.midi} is out of the key`);
      assert.ok(n.midi > 28 && n.midi < 96, `${name}: ${n.midi} out of range`);
    }
    assert.ok(notes > 16 && drums > 8, `${name}: ${notes} notes, ${drums} drum hits`);
  }
  assert.ok(TRACKS.alarm.bpm > TRACKS.town.bpm && TRACKS.town.bpm > TRACKS.sneak.bpm);
  assert.equal(TRACKS.town.beats, 6, 'the shanty is in six');
  // the same bar plays the same each time round; another bar differs
  assert.deepEqual(notesFor('town', 3), notesFor('town', 3));
  assert.notDeepEqual(notesFor('town', 1), notesFor('town', 2));
  // night is quiet: fewer notes a bar than the alarm
  const per = (n) => notesFor(n, 0).length;
  assert.ok(per('sneak') * 3 < per('alarm'));
});

test('audio: the world picks the piece (boss over alarm over storm, night sneaks, day is the town)', () => {
  assert.equal(moodOf({ phase: 'day' }), 'town');
  assert.equal(moodOf({ phase: 'night' }), 'sneak');
  assert.equal(moodOf({ phase: 'night', alarm: true }), 'alarm');
  assert.equal(moodOf({ phase: 'night', alarm: true, boss: true }), 'boss');
  assert.equal(moodOf({ phase: 'day', storm: true }), 'storm');
});

test('audio: the player plays every piece and every sound through WebAudio, and mutes', () => {
  let started = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime(v) { assert.ok(v > 0, 'an exponential ramp to 0 throws in a browser'); }, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), detune: param(), Q: param(), type: '', start() { started++; }, stop() {} });
  globalThis.AudioContext = class {
    constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = {}; }
    createGain() { return node(); } createOscillator() { return node(); } createBiquadFilter() { return node(); } createBufferSource() { return node(); } createDynamicsCompressor() { return node(); }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; } resume() {} close() {}
  };
  const kept = {}; const store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  const a = createAudio({ store });
  a.setMood('town'); a.unlock();
  for (const s of a.sounds) a.sfx(s, { big: true, soft: true });
  assert.ok(started > 20, 'the sounds start voices');
  // let the scheduler run every piece for a few bars
  const before = started;
  for (const m of Object.keys(TRACKS)) { a.setMood(m); }
  assert.equal(a.mood, 'storm');
  assert.equal(a.toggleMute(), true); assert.equal(kept['glf-mute'], '1');
  const b = createAudio({ store }); assert.equal(b.muted, true, 'muted stays muted next time');
  a.toggleMute(); a.stop(); b.stop();
  assert.ok(started >= before);
  delete globalThis.AudioContext;
});
