// Synthesized music and effects (样板关 SP.14; P18). Two optional CC0 accents are
// documented in assets/editions.json. Five pieces, one for each state of the island:
//   town   by day in the town: a sea shanty in 6/8, accordion over a plucked bass
//   sneak  at night: a low drone, a few plucked notes in the dark, a soft tick
//   alarm  the alarm is up: fast and minor, drums driving
//   boss   a boss is on the hero: heavy drums, a brass-like line in harmonic minor
//   storm  the storm (act 3): wind, low drum rolls, a slow minor line
// and the sounds: footsteps, a chest, coins, the hook, a blow landing, a swing, a shot, a dog's bark, the
// bell, a splash, thunder, a wave, the hourglass. The music follows the world (moodOf), crossfading in two seconds; M is the map, N mutes.
//
// The notes are data worked out without a browser (notesFor: tested); createAudio plays them.

const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], dorian: [0, 2, 3, 5, 7, 9, 10] };
export const TRACKS = {
  //        bpm: beats a minute; beats: a bar's beats; root: the key's MIDI note; chords: scale degrees, a bar each
  town: { bpm: 104, beats: 6, root: 62, scale: 'major', chords: [0, 3, 4, 0, 5, 3, 4, 0], lead: 'shanty', drums: 'shaker', bass: 'pluck' },
  sneak: { bpm: 66, beats: 4, root: 50, scale: 'dorian', chords: [0, 0, 6, 0, 3, 3, 4, 4], lead: 'sparse', drums: 'tick', bass: 'drone' },
  alarm: { bpm: 148, beats: 4, root: 52, scale: 'minor', chords: [0, 0, 5, 6, 0, 0, 3, 4], lead: 'ostinato', drums: 'drive', bass: 'eighths' },
  boss: { bpm: 122, beats: 4, root: 45, scale: 'harmonic', chords: [0, 5, 3, 4, 0, 5, 1, 4], lead: 'brass', drums: 'heavy', bass: 'eighths' },
  storm: { bpm: 88, beats: 4, root: 47, scale: 'minor', chords: [0, 5, 6, 4, 0, 3, 6, 4], lead: 'slow', drums: 'rolls', bass: 'drone' },
};

// a small seeded random (a piece sounds the same every time round)
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const hashOf = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** The notes of one bar of a piece: [{ t (beats from the bar's start), dur (beats), midi, voice, vel }]; drums have no midi. */
export function notesFor(name, bar) {
  const T = TRACKS[name]; if (!T) throw new Error(`no piece ${name}`);
  const sc = SCALES[T.scale]; const deg = T.chords[bar % T.chords.length]; const r = rng(hashOf(name) + bar * 7919);
  const note = (d, oct = 0) => T.root + sc[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);
  const out = []; const B = T.beats;
  // the chord: root, third, fifth of the bar's degree
  const chord = [deg, deg + 2, deg + 4];
  // bass
  if (T.bass === 'pluck') for (const t of [0, 3]) out.push({ t, dur: 1.2, midi: note(t ? deg + 4 : deg, -1), voice: 'bass', vel: 0.7 });
  if (T.bass === 'drone') out.push({ t: 0, dur: B, midi: note(deg, -1), voice: 'pad', vel: 0.45 }, { t: 0, dur: B, midi: note(deg + 4, -1), voice: 'pad', vel: 0.3 });
  if (T.bass === 'eighths') for (let t = 0; t < B; t += 0.5) out.push({ t, dur: 0.4, midi: note(t % 2 === 1.5 ? deg + 4 : deg, -1), voice: 'bass', vel: t % 1 ? 0.5 : 0.75 });
  // harmony: a pad under the town and the boss
  if (T.lead === 'shanty' || T.lead === 'brass') for (const d of chord) out.push({ t: 0, dur: B, midi: note(d), voice: 'pad', vel: 0.18 });
  // the line on top
  if (T.lead === 'shanty') {
    // 6/8: long-short, long-short; steps round the chord, a cadence every fourth bar
    const rhythm = bar % 4 === 3 ? [[0, 2], [2, 1], [3, 3]] : [[0, 1.5], [1.5, 0.5], [2, 1], [3, 1.5], [4.5, 0.5], [5, 1]];
    let d = chord[Math.floor(r() * 3)] + 7;
    for (const [t, dur] of rhythm) { out.push({ t, dur: dur * 0.95, midi: note(d), voice: 'lead', vel: 0.55 }); d += [-1, 1, 2, -2][Math.floor(r() * 4)]; d = Math.max(5, Math.min(12, d)); }  // a singable range
  } else if (T.lead === 'sparse') {
    for (let t = 0; t < B; t += 1) if (r() < 0.38) out.push({ t: t + (r() < 0.5 ? 0 : 0.5), dur: 0.6, midi: note(chord[Math.floor(r() * 3)] + 7), voice: 'pluck', vel: 0.35 });
  } else if (T.lead === 'ostinato') {
    const cell = [0, 2, 4, 2]; for (let t = 0; t < B; t += 0.25) out.push({ t, dur: 0.2, midi: note(deg + cell[(t * 4) % 4] + 7), voice: 'pluck', vel: 0.4 });
  } else if (T.lead === 'brass') {
    const rhythm = [[0, 1.5], [1.5, 0.5], [2, 2]]; let d = deg + 7;
    for (const [t, dur] of rhythm) { out.push({ t, dur, midi: note(d), voice: 'brass', vel: 0.5 }); d += r() < 0.5 ? 1 : -1; }
  } else if (T.lead === 'slow') {
    out.push({ t: 0, dur: 3, midi: note(chord[Math.floor(r() * 3)] + 7), voice: 'lead', vel: 0.35 });
  }
  // drums
  const hit = (t, voice, vel) => out.push({ t, dur: 0.1, voice, vel });
  if (T.drums === 'shaker') { for (let t = 0; t < B; t += 0.5) hit(t, 'hat', t % 3 === 0 ? 0.35 : 0.18); hit(0, 'kick', 0.5); hit(3, 'kick', 0.4); }
  if (T.drums === 'tick') { hit(0, 'hat', 0.12); hit(2, 'hat', 0.08); if (bar % 2) hit(3.5, 'kick', 0.18); }
  if (T.drums === 'drive') { for (let t = 0; t < B; t += 0.5) hit(t, 'hat', 0.25); for (const t of [0, 1.5, 2, 3.5]) hit(t, 'kick', 0.7); for (const t of [1, 3]) hit(t, 'snare', 0.55); }
  if (T.drums === 'heavy') { for (const t of [0, 0.75, 2, 2.5]) hit(t, 'kick', 0.9); for (const t of [1, 3]) hit(t, 'snare', 0.7); hit(3.75, 'snare', 0.4); }
  if (T.drums === 'rolls') { hit(0, 'kick', 0.6); for (let t = 2; t < B; t += 0.125) hit(t, 'tom', 0.15 + (t - 2) * 0.12); }
  return out;
}

/** Which piece the world calls for now. */
export function moodOf({ phase = 'day', alarm = false, boss = false, storm = false } = {}) {
  if (boss) return 'boss';
  if (alarm) return 'alarm';
  if (storm) return 'storm';
  return phase === 'night' ? 'sneak' : 'town';
}

const freq = (m) => 440 * 2 ** ((m - 69) / 12);

/** The player (a browser's): unlock() on the first press, setMood(name) each frame, sfx(name), toggleMute(). */
import { artSet } from './art-set.js';
import { published } from './release.js';

export function createAudio({ store = null, drawing = () => null } = {}) {
  let edition;
  const voices = new Map();
  function loadVoice() {
    if (!edition || !ctx || muted || voices.has(edition)) return;
    const key = edition;
    voices.set(key, null);
    fetch(published('assets/' + key + '.bin')).then(r => {
      if (!r.ok) throw Error('clip');
      return r.arrayBuffer();
    }).then(data => {
      const pcm = new Int16Array(data);
      if (!pcm.length || pcm.length > 24000) throw Error('clip');
      const buffer = ctx.createBuffer(1, pcm.length, 24000);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i] / 32768;
      voices.set(key, buffer);
    }).catch(() => voices.delete(key)); // Keep the synthesized gesture.
  }
  function chime(t, pitch = 1) {
    const clip = voices.get(edition);
    if (!ctx || muted || !clip) return;
    const node = ctx.createBufferSource();
    node.buffer = clip;
    node.playbackRate.value = pitch;
    const gain = ctx.createGain(); gain.gain.value = .28;
    node.connect(gain); gain.connect(fx); node.start(t);
  }
  let ctx = null; let master = null; let music = null; let fx = null; let noise = null;
  let muted = (() => { try { return store?.getItem('glf-mute') === '1'; } catch { return false; } })();
  let mood = null; const lanes = new Map(); // piece → { gain, nextBar, nextT }
  let timer = null;

  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    // a little room for everything
    const comp = ctx.createDynamicsCompressor(); comp.connect(master);
    music = ctx.createGain(); music.gain.value = 0.42; music.connect(comp);
    fx = ctx.createGain(); fx.gain.value = 0.7; fx.connect(comp);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    loadVoice();
    timer = setInterval(schedule, 100);
    if (mood) setMood(mood, true);
  }
  // one voice of the music, at time t, for dur seconds
  function voice(dest, n, t, dur) {
    const g = ctx.createGain(); g.connect(dest); const v = n.vel;
    if (n.voice === 'kick' || n.voice === 'tom') {
      const o = ctx.createOscillator(); o.type = 'sine'; const f0 = n.voice === 'kick' ? 120 : 160;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(n.voice === 'kick' ? 42 : 70, t + 0.18);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(g); o.start(t); o.stop(t + 0.32); return;
    }
    if (n.voice === 'snare' || n.voice === 'hat') {
      const s = ctx.createBufferSource(); s.buffer = noise; const f = ctx.createBiquadFilter();
      f.type = n.voice === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = n.voice === 'hat' ? 7000 : 1800;
      const len = n.voice === 'hat' ? 0.05 : 0.16;
      g.gain.setValueAtTime(v * 0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(f); f.connect(g); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02); return;
    }
    const hz = freq(n.midi);
    const timbre = edition === 'coast' ? { lead: ['triangle','sine'], pluck: ['sine','triangle'] }
      : edition === 'lunar' ? { lead: ['sine','sine'], pad: ['triangle','sine'], brass: ['triangle','square'] } : {};
    const shapes = timbre[n.voice] || { lead: ['square', 'triangle'], pluck: ['triangle'], bass: ['triangle'], pad: ['sawtooth', 'sawtooth'], brass: ['sawtooth', 'square'] }[n.voice] || ['sine'];
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.value = { lead: 2400, pluck: 3000, bass: 900, pad: 900, brass: 1600 }[n.voice] || 2000; f.connect(g);
    shapes.forEach((type, i) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.detune.value = i ? 7 : -4;
      if (n.voice === 'lead') { const lfo = ctx.createOscillator(); const lg = ctx.createGain(); lfo.frequency.value = 5.5; lg.gain.value = hz * 0.006; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.3); }
      o.connect(f); o.start(t); o.stop(t + dur + 0.4);
    });
    const atk = n.voice === 'pad' ? 0.6 : n.voice === 'brass' ? 0.05 : 0.01;
    const peak = v * (n.voice === 'pad' ? 0.25 : n.voice === 'lead' ? 0.22 : 0.35);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + atk);
    if (n.voice === 'pluck' || n.voice === 'bass') g.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.15, dur));
    else { g.gain.setValueAtTime(peak, t + Math.max(atk, dur - 0.05)); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.35); }
  }
  // the bars of every piece that is sounding, a second ahead
  function schedule() {
    if (!ctx || muted) return;
    for (const [name, L] of lanes) {
      if (L.gain.gain.value < 0.002 && name !== mood) { L.gain.disconnect(); lanes.delete(name); continue; }
      const T = TRACKS[name]; const barLen = T.beats * 60 / T.bpm;
      while (L.nextT < ctx.currentTime + 1.2) {
        const spb = 60 / T.bpm;
        for (const n of notesFor(name, L.nextBar)) voice(L.gain, n, L.nextT + n.t * spb, n.dur * spb);
        L.nextBar++; L.nextT += barLen;
      }
    }
  }
  function setMood(name, force = false) {
    if (name === mood && !force) return;
    mood = name; if (!ctx) return;
    const now = ctx.currentTime;
    for (const [n, L] of lanes) { L.gain.gain.cancelScheduledValues(now); L.gain.gain.setValueAtTime(L.gain.gain.value, now); L.gain.gain.linearRampToValueAtTime(n === name ? 1 : 0, now + 2); }
    if (!lanes.has(name)) {
      const g = ctx.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + 2); g.connect(music);
      lanes.set(name, { gain: g, nextBar: 0, nextT: now + 0.1 });
    }
  }
  // the sounds
  function burst(t, { len, type = 'bandpass', f = 1000, q = 1, vel = 0.5, sweep = null }) {
    const s = ctx.createBufferSource(); s.buffer = noise; const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f, t); flt.Q.value = q;
    if (sweep) flt.frequency.exponentialRampToValueAtTime(sweep, t + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(flt); flt.connect(g); g.connect(fx); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02);
  }
  function tone(t, { f, f1 = f, len, type = 'sine', vel = 0.3 }) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g); g.connect(fx); o.start(t); o.stop(t + len + 0.02);
  }
  // Timbres share the existing effects bus. The pitch sequence still identifies
  // each action. Percussion and pitched cues are mutually exclusive with stock SFX.
  const instruments={
    twang:    ['sawtooth',.19,.053,1.51,.033],
    glass:    ['sine', .44,.085, 2.01, .047],
    reed:     ['sawtooth',.118,.054, .5, .06],
    musicbox: ['triangle',.33,.089, 3, .082],
    pulse:    ['square',.128,.054, 2, .05],
  };
  const color=()=>artSet(drawing())?.voice;
  function melody(t,notes,voice,pitch=1) {
    const [type,len,vel,partial,step]=instruments[voice];
    notes.forEach((freq,i)=>{
      const f=freq*pitch, start=t+step*i;
      tone(start,{f,type,len,vel});
      tone(start+(voice==='pulse'?.027:.004),{f:f*partial,len:len*.53,vel:vel*.55,
        type:voice==='pulse'?'square':'sine'});
    });
  }
  function flourish(voice,name,t,o) {
    if(name==='companion'){melody(t,o.notes || [],voice,o.pitch);return true;}
    if(name==='block'){melody(t,[1175,1760],voice);return true;}
    if(!['hit','swing','shot'].includes(name))return false;
    const hit=name!=='swing', harsh=voice==='reed', chip=voice==='pulse';
    const len=chip?.087:harsh?.14:.198;
    if(!chip || hit)burst(t,{len,f:hit?2100:harsh?1700:550,sweep:hit?230:3800,vel:hit?.46:.2,q:hit?1:2});
    tone(t,{f:hit?(o.big?137:240):chip?960:380,f1:hit?48:chip?170:1150,
      type:hit&&!chip?'triangle':instruments[voice][0],len,vel:hit?(chip?.15:.4):harsh?.035:.074});
    if(!chip && !harsh && hit)melody(t+.021,[voice==='glass'?1568:1047],voice);
    return true;
  }
  const SFX = {
    companion: (t, { notes = [], pitch = 1 }) => notes.forEach((n, i) => {
      tone(t + i * 0.09, { f: n * pitch, len: 0.29, vel: 0.14 });
      tone(t + i * 0.09, { f: n * pitch * 2, len: 0.14, vel: 0.035 });
    }),
    step: (t, o) => burst(t, { len: 0.07, type: 'lowpass', f: o.soft ? 380 : 700 + Math.random() * 300, vel: o.soft ? 0.12 : 0.28 }),
    chest: (t) => { tone(t, { f: 180, f1: 320, len: 0.35, type: 'sawtooth', vel: 0.08 }); burst(t + 0.32, { len: 0.12, type: 'lowpass', f: 300, vel: 0.5 }); },
    coin: (t) => { tone(t, { f: 1975, len: 0.12, type: 'square', vel: 0.08 }); tone(t + 0.07, { f: 2637, len: 0.25, type: 'square', vel: 0.08 }); },
    hook: (t) => { burst(t, { len: 0.28, type: 'bandpass', f: 600, sweep: 3200, q: 2, vel: 0.35 }); tone(t + 0.26, { f: 900, f1: 500, len: 0.06, type: 'square', vel: 0.12 }); },
    hit: (t, o) => { burst(t, { len: 0.12, type: 'bandpass', f: 1400, vel: 0.55 }); tone(t, { f: o.big ? 90 : 140, f1: 50, len: 0.18, vel: 0.5 }); },
    block: (t) => { tone(t, { f: 1250, len: 0.18, type: 'triangle', vel: 0.25 }); tone(t, { f: 1870, len: 0.14, type: 'triangle', vel: 0.15 }); },
    blaze: (t, { n = 1 }) => { burst(t, { len: 0.2 + n * 0.06, type: 'lowpass', f: 700 + n * 300, sweep: 220, vel: 0.14 + n * 0.08 }); tone(t, { f: 150, f1: 60, len: 0.16 + n * 0.04, type: 'triangle', vel: 0.08 + n * 0.05 }); }, // a turn, with so many embers
    beat: (t) => tone(t, { f: 1760, len: 0.07, type: 'triangle', vel: 0.09 }), // the moment to go on with a chain
    levelup: (t) => [523, 659, 988].forEach((f, i) => tone(t + i * 0.08, { f, len: 0.3, type: 'triangle', vel: 0.12 })),
    // A staff's cast: a breath and a rising note; and what a small element does where it lands.
    cast: (t) => { burst(t, { len: 0.22, type: 'bandpass', f: 700, sweep: 2600, q: 2, vel: 0.2 }); tone(t, { f: 420, f1: 880, len: 0.2, type: 'triangle', vel: 0.13 }); },
    spell: (t, o) => {
      if (o.kind === 'thunder') { burst(t, { len: 0.09, type: 'highpass', f: 3000, vel: 0.35 }); tone(t, { f: 1500, f1: 300, len: 0.12, type: 'square', vel: 0.05 }); }
      else if (o.kind === 'fire' || o.kind === 'blaze') burst(t, { len: 0.38, type: 'lowpass', f: 900, sweep: 260, vel: 0.35 });
      else if (o.kind === 'water' || o.kind === 'steam') burst(t, { len: 0.28, type: 'lowpass', f: 1700, sweep: 500, vel: 0.26 });
      else { tone(t, { f: 1760, len: 0.16, type: 'triangle', vel: 0.08 }); tone(t + 0.05, { f: 2349, len: 0.2, type: 'triangle', vel: 0.06 }); }
    },
    // An engine's arm let go; a stone or a great blow coming down on the ground.
    fling: (t, o) => { tone(t, { f: 210, f1: 90, len: 0.16, type: 'triangle', vel: o.near ? 0.3 : 0.12 }); burst(t + 0.05, { len: 0.4, type: 'bandpass', f: 500, sweep: 1500, q: 1.4, vel: o.near ? 0.3 : 0.12 }); },
    crash: (t, o) => { burst(t, { len: 0.42, type: 'lowpass', f: 900, sweep: 120, vel: o.near ? 0.9 : 0.4 }); tone(t, { f: 96, f1: 34, len: 0.42, vel: o.near ? 0.7 : 0.3 }); },
    drum: (t) => { for (const [d, v] of [[0, 0.8], [0.3, 0.55], [0.45, 0.6], [0.75, 0.9]]) { tone(t + d, { f: 118, f1: 52, len: 0.34, vel: v }); burst(t + d, { len: 0.06, type: 'lowpass', f: 700, vel: v * 0.5 }); } },
    // the smith's hammer on hot metal, a step higher for every good blow in a row; on cold; and the quench
    anvil: (t, o) => { const f = 880 * 2 ** (Math.min(9, o.n || 0) * 2 / 12); burst(t, { len: 0.05, type: 'highpass', f: 2600, vel: 0.5 }); tone(t, { f: 150, f1: 60, len: 0.12, vel: 0.55 }); for (const [k, v, l] of [[1, 0.24, 0.55], [2.76, 0.12, 0.4], [5.4, 0.06, 0.24]]) tone(t, { f: f * k, len: l * (o.fine ? 1.5 : 1), type: 'triangle', vel: v }); if (o.fine) tone(t + 0.07, { f: f * 1.5, len: 0.6, type: 'triangle', vel: 0.16 }); },
    clank: (t) => { burst(t, { len: 0.08, type: 'bandpass', f: 900, q: 2, vel: 0.5 }); tone(t, { f: 210, f1: 120, len: 0.14, type: 'square', vel: 0.12 }); tone(t + 0.01, { f: 333, len: 0.09, type: 'square', vel: 0.07 }); },
    quench: (t) => { burst(t, { len: 1.1, type: 'highpass', f: 5200, sweep: 1400, vel: 0.4 }); burst(t, { len: 0.3, type: 'lowpass', f: 500, vel: 0.4 }); },
    // a piece of gear put on: a buckle, then two notes, up when it is the better one
    dress: (t, o) => { burst(t, { len: 0.07, type: 'bandpass', f: 1900, q: 2, vel: 0.35 }); burst(t + 0.06, { len: 0.12, type: 'lowpass', f: 700, vel: 0.35 }); const [a, b] = o.up === false ? [494, 392] : [587, 880]; tone(t + 0.1, { f: a, len: 0.16, type: 'triangle', vel: 0.2 }); tone(t + 0.2, { f: b, len: 0.42, type: 'triangle', vel: 0.24 }); },
    // a mallet on wood
    mend: (t) => { tone(t, { f: 330 + Math.random() * 40, f1: 190, len: 0.07, type: 'triangle', vel: 0.16 }); burst(t, { len: 0.05, type: 'bandpass', f: 1500, q: 2, vel: 0.16 }); },
    swing: (t) => burst(t, { len: 0.16, type: 'bandpass', f: 900, sweep: 2200, q: 3, vel: 0.22 }),
    shot: (t) => { burst(t, { len: 0.35, type: 'lowpass', f: 2600, sweep: 300, vel: 0.9 }); tone(t, { f: 110, f1: 40, len: 0.35, vel: 0.7 }); },
    bark: (t) => { for (const dt of [0, 0.22]) { tone(t + dt, { f: 520, f1: 260, len: 0.12, type: 'sawtooth', vel: 0.22 }); burst(t + dt, { len: 0.1, f: 900, q: 4, vel: 0.2 }); } },
    bell: (t) => { for (const [m, v] of [[1, 0.3], [2.76, 0.15], [5.4, 0.08], [0.5, 0.12]]) tone(t, { f: 392 * m, len: 2.6, vel: v }); tone(t + 1.2, { f: 392, len: 2.2, vel: 0.2 }); },
    splash: (t) => burst(t, { len: 0.5, type: 'lowpass', f: 1800, sweep: 400, vel: 0.4 }),
    down: (t) => { tone(t, { f: 220, f1: 70, len: 0.5, type: 'triangle', vel: 0.3 }); burst(t, { len: 0.25, type: 'lowpass', f: 500, vel: 0.4 }); },
    // the storm (样板关 SP.17): a crack and a long roll of thunder; a wave breaking; the hourglass turned
    thunder: (t, o) => { burst(t, { len: 0.18, type: 'highpass', f: 2400, vel: o.near ? 0.9 : 0.3 }); burst(t + 0.05, { len: 2.4, type: 'lowpass', f: 260, sweep: 60, vel: o.near ? 0.8 : 0.45 }); tone(t, { f: 70, f1: 30, len: 1.6, vel: 0.4 }); },
    wave: (t) => { burst(t, { len: 1.4, type: 'lowpass', f: 900, sweep: 200, vel: 0.6 }); burst(t + 0.2, { len: 1.0, type: 'bandpass', f: 2200, sweep: 600, q: 0.7, vel: 0.3 }); },
    // a guard's "?" (rising, soft) and its "!" (two sharp notes): sense.js
    hmm: (t) => tone(t, { f: 520, f1: 760, len: 0.24, type: 'triangle', vel: 0.12 }),
    spot: (t) => { tone(t, { f: 880, len: 0.08, type: 'square', vel: 0.1 }); tone(t + 0.09, { f: 1320, len: 0.2, type: 'square', vel: 0.12 }); },
    slow: (t) => { tone(t, { f: 880, f1: 220, len: 0.9, type: 'triangle', vel: 0.2 }); tone(t + 0.1, { f: 660, f1: 165, len: 0.9, type: 'sine', vel: 0.15 }); },
  };
  return {
    unlock, setMood,
    setEdition(id) {
      edition = ['coast', 'lunar'].includes(id) ? id : null;
      loadVoice();
    },
    get instrument() { return color() || 'original'; },
    get mood() { return mood; },
    get muted() { return muted; },
    // Short pitched gestures share the same effects bus and mute as existing sounds.
    accent(notes) {
      if (!ctx || muted || ctx.state !== 'running') return false;
      const start = ctx.currentTime + 0.01;
      const chord = notes.length > 2;
      if (chord) chime(start, edition === 'lunar' ? .84 : 1.15);
      const voice=color();
      if (voice) { melody(start,notes,voice); return true; }
      notes.forEach((f, i) => {
        const t = start + i * (chord ? 0.092 : 0.038);
        tone(t, { f, f1: f * 0.985, len: chord ? 0.61 : 0.16, vel: chord ? 0.18 : 0.085, type: 'triangle' });
        if (chord) tone(t, { f: 2.01 * f, len: 0.21, vel: 0.043 });
      });
      return true;
    },
    sfx(name, o = {}) {
      if (!ctx || muted || !SFX[name]) return;
      const t = ctx.currentTime + .01;
      if (name === 'companion' || name === 'block' || name === 'coin') chime(t, o.pitch);
      const voice=color();
      if (!voice || !flourish(voice,name,t,o)) SFX[name](t, o);
    },
    toggleMute() {
      muted = !muted; try { store?.setItem('glf-mute', muted ? '1' : '0'); } catch { /* */ }
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
      if (!muted) loadVoice();
      if (!muted && ctx) { for (const L of lanes.values()) L.nextT = Math.max(L.nextT, ctx.currentTime + 0.1); }
      return muted;
    },
    stop() { clearInterval(timer); ctx?.close(); },
    sounds: Object.keys(SFX),
  };
}
