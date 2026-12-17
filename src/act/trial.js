// A detached run for the studio. The real work is read normally, but its progress is neither read nor written.
// Reloading to the next map keeps the trial's own finds. Starting a new preview discards that progress.
import { startMeta } from './world.js';
import { saveKey } from './save.js';

const validNight = (n) => Number.isSafeInteger(n) && n >= 1 && n <= 100;
export function trialNights(maps) {
  if (!maps?.length) return [];
  const starts = maps.map((m) => m.start).filter(validNight);
  return [...new Set([...Array.from({ length: 10 }, (_, i) => i + 1), ...starts])].sort((a, b) => a - b);
}

export function trialRun(params, name, storage) {
  if (!params.has('trial') || params.has('stage')) return null;
  const night = Number(params.get('trial'));
  // A broken preview link must never fall through to the player's real save.
  if (!validNight(night)) throw new Error('试夜链接无效，请在创作台重新选择夜晚。正式进度没动。');
  const key = 'glf-trial:' + name;
  const id = night + '/' + (params.get('session') || '');
  const store = {
    getItem(k) {
      if (k !== saveKey(name)) return null;
      const saved = JSON.parse(storage?.getItem(key) || 'null');
      return saved?.id === id ? saved.data : null;
    },
    setItem(k, data) { if (k === saveKey(name)) storage.setItem(key, JSON.stringify({ id, data })); },
    removeItem(k) { if (k === saveKey(name)) storage.removeItem(key); },
  };
  return { night, store, start(spec) { const meta = startMeta(spec); meta.stats.cycle = night - 1; return meta; } };
}

// A single, deliberate snapshot. No timer, player id, account, save or ongoing stream of events.
export function sceneOf({ levelName, level, world, mods }, at = null) {
  const wave = mods.find((m) => m.id === 'waves')?.readout();
  const line = mods.find((m) => m.id === 'line')?.readout();
  const point = at?.length === 3 && at.every(Number.isFinite) ? at.map((v) => Math.round(v * 10) / 10) : null;
  const parts = [level.title || levelName];
  if (wave) {
    parts.push(`第 ${(level.cycle || 0) + 1} 夜`, wave.held ? '已守住' : wave.wave ? `第 ${wave.wave}/${wave.of} 波${line?.lost ? '失守' : ''}` : '准备第一波');
  }
  if (line) parts.push(`守点 ${Math.max(0, Math.ceil(line.guard.hp))}/${line.guard.hpMax}`, `已摆 ${line.put.length} 处`);
  // The wallet has already been reset when a lost night restarts. Avoid reporting it as unspent gold.
  if (!line?.lost) parts.push(`${world.state.wallet.gold} 金`);
  if (point) parts.push(`标记 (${point[0]}, ${point[2]})`);
  return { level: levelName, text: parts.join(' · '), ...(point ? { point } : {}) };
}

export function sceneWords(scene) {
  if (!scene?.level || !scene.text) return '';
  return `地图编号 ${scene.level}。${scene.text}。没有指定其他地方时，在这张图修改。${scene.point ? '在我标的位置附近添加敌人用 foes 的 place:"@point"，不要自行编造坐标。' : ''}只把这些作为现场信息，不要推测没观察到的事。`;
}

// Resolve the reference before saving: replay must not need the original screen, camera or a new click.
export function resolveScene(changes, scene) {
  return changes.map((c) => {
    const here = scene?.level && (c?.level == null || c.level === scene.level);
    if (c?.op === 'foes' && (c.place === '@point' || (here && scene.point && c.place == null))) {
      if (!here || !scene.point) throw new Error('请用这次选中的位置和所在地图');
      return { ...c, place: '@point', level: scene.level, at: scene.point };
    }
    // Keep explicit choices (including “all”) intact. Otherwise a later-night edit can land on map one.
    if (here && c?.op === 'theme' && c.levels == null) return { ...c, levels: [scene.level] };
    if (here && c?.level == null && ['wave', 'waves', 'foes', 'critters', 'rename', 'swap'].includes(c?.op)) return { ...c, level: scene.level };
    return c;
  });
}
