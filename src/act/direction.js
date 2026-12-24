import { FINISHES, finishOf } from './finishes.js';
// Shared by the first-map schema, parts picker, change instructions and runtime.
// Explicit selections live with game data. Temporary comparisons never write them.
const choice = (id, name, group, about, values) => ({
  id, name, group, about, stage: null, components: [],
  pick: { default: values[0][0], one: values.map(([id, name]) => ({ id, name, ready: true })) },
});
export const FLOWERS = [
  { id: 'classic', name: '原版手绘', packs: [] },
  { id: 'kenney', name: '积木彩花', packs: ['kenney'] },
  { id: 'gazania', name: '勋章菊原版', packs: ['gazania'] },
  { id: 'light', name: '轻量勋章菊', packs: ['light'] },
  { id: 'ursinia', name: '小雏菊', packs: ['ursinia'] },
  { id: 'mixed', name: '混植花甸', packs: ['ursinia', 'light'] },
];

// Themes supply objects and palettes. Drawings control their representation.
export const DRAWINGS = [
  { id: 'original', name: '原版低多边形' },
  { id: 'cel', name: '动画赛璐璐', form: 'ponytail', trees: 'round', light: 'cel' },
  { id: 'ink', name: '墨线漫画', form: 'pauldrons', trees: 'slab', light: 'print' },
  { id: 'pixel', name: '像素 2.5D', form: 'traveller', trees: 'stepped', light: 'miniature' },
  { id: 'retro', name: '16 位像素', form: 'winged', trees: 'tiered', light: 'indexed' },
  { id: 'badlands', name: '废土彩漫', form: 'ranger', trees: 'yucca', light: 'canyon' },
];
// A finish (finishes.js) borrows a drawing's models, HUD and sounds, so it answers with that drawing.
export const drawingOf = id => DRAWINGS.find(d => d.id === (finishOf(id)?.kit || id)) || DRAWINGS[0];
export const ART_STYLES = [...DRAWINGS, ...FINISHES];

export const DIRECTION = [
  choice('facing', '近战方向', 'fight', '第三人称每次出刀的方向，主动锁定优先', [
    ['camera', '跟随镜头中心'], ['movement', '跟随移动方向']]),
  choice('artStyle', '画风', 'screen', '人物、装备、伙伴、光影、界面、打击效果与声音一起换。保留主题和玩法，白模暂不显示',
    ART_STYLES.map(d => [d.id, d.name])),
  choice('worldStyle', '场景主题', 'screen', '地点、装扮和音色。保留画风，不改变碰撞和关卡内容', [
    ['original', '沿用作品'], ['valley', '风铃山谷'], ['coast', '晴风海湾'], ['lunar', '月萤秘境'], ['plain', '白模']]),
  choice('flowers', '林间花草', 'screen', '山谷系列白天地形的近景花丛，沿用地形和道路分布',
    FLOWERS.map(({ id, name }) => [id, name])),
  choice('feedback', '动作演出', 'fight', '默认有武器轨迹与命中反馈。完整演出另含跑跳、入队和守夜提示，白模也能用', [
    ['original', '沿用作品'], ['combat', '仅打击反馈'], ['on', '完整演出'], ['off', '关闭演出']]),
  choice('journal', '伙伴管理', 'screen', '选择伙伴时展示模型、技能、培养和现有指令', [
    ['gallery', '立体图鉴'], ['list', '简洁列表']]),
  choice('petLook', '伙伴外观', 'screen', '切换主题时保留伙伴的装扮', [
    ['original', '沿用作品'], ['follow', '跟随主题'], ['valley', '固定风铃山谷'], ['coast', '固定晴风海湾'], ['lunar', '固定月萤秘境']]),
];

export function directionOf(spec, preview) {
  const p = spec.parts || {}, original = spec.presentation || {};
  const chosen = v => v && v !== 'original';
  // A missing presentation never meant that the author turned combat feedback off.
  // The view, drawing and art pack have no say in this choice.
  const legacy = original.cues === true ? 'on' : original.cues === false ? 'off' : 'combat';
  const feedback = ['on', 'combat', 'off'].includes(preview) ? preview : chosen(p.feedback) ? p.feedback : legacy;
  return {
    style: chosen(p.worldStyle) ? p.worldStyle : original.style,
    companion: chosen(p.petLook) ? (p.petLook === 'follow' ? null : p.petLook) : original.companion,
    cues: feedback === 'on', combat: feedback !== 'off',
    gallery: p.journal !== 'list',
    camera: p.facing !== 'movement' && p.view !== 'first',
  };
}

export const directionWords = DIRECTION.map(p =>
  p.id + ' ' + p.name + ' ' + p.pick.one.map(x => x.id + '=' + x.name).join(' / ')).join('\n');
