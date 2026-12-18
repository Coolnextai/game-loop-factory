import { art } from './art.js';
import { ITEMS, gain, inReach } from './trip.js';

const kinds = { fruit: '食物', wind: '披肩', sun: '披肩', blade: '武器' };
const pageName = { bag: '行囊', gear: '穿戴', friend: '旅伴' };

function label(title, n, color = '') {
  return `<div class="row"><span>${title}</span><b class="${color}">${n}</b></div>`;
}
const stat = (unit) => `${unit.hp} / ${unit.hpMax}`;
function action(id, title, note = '', prime = true) {
  return `<button class="${prime ? 'continue' : 'secondary'}" data-action="${id}">${title}${note && `<small>${note}</small>`}</button>`;
}

function fruitOptions(trip, friend) {
  const near = inReach(trip.hero, 'deer');
  const { hero, deer } = trip;
  const rows = [];
  const eat = action('eat', '自己吃掉', `生命 +${gain(hero)}`, !friend);
  if (!friend) rows.push(eat);
  rows.push(near
    ? action('feed', '喂给苔角鹿', `生命 +${gain(deer)}`, friend)
    : action('visit', '走到小鹿身边', '靠近后才可喂食', friend));
  if (friend) rows.push(eat);
  return rows.join('');
}
function recovery(trip) {
  const row = (title, who, kind) => `<div><span>${title}</span>
    <span class="preview ${kind}"><i style="width:${100 * who.hp / who.hpMax}%"></i><em style="width:${100 * gain(who) / who.hpMax}%"></em></span>
    <b>${who.hp} → ${who.hp + gain(who)} / ${who.hpMax}</b></div>`;
  return `<div class="recovery">${row('自己', trip.hero, 'self')}${row('苔角鹿', trip.deer, 'pet')}</div>`;
}
function detail(trip, item) {
  const worn = trip.worn(item.id);
  const old = ITEMS.get(trip.state.equip[item.slot]);
  let preview = item.kind === 'consumable' ? recovery(trip) : '';
  if (item.slot === 'body') {
    const stamina = 80 + Number(item.fight?.staminaMax || 0);
    const after = worn ? 80 : stamina;
    const delta = after - trip.hero.staminaMax;
    preview = label('体力上限', delta ? `${trip.hero.staminaMax} → ${after} （${delta > 0 ? '+' : ''}${delta}）` : after,
      delta > 0 ? 'better' : delta < 0 ? 'worse' : '');
  }
  let intent;
  if (item.kind === 'consumable') intent = fruitOptions(trip, false);
  else if (worn) intent = action('wear', '卸下', '放回行囊');
  else intent = action('wear', old ? '换上' : '装备', old ? `${old.name} 放回行囊` : kinds[item.id]);
  return `<div class="detail">
      <div class="summary">${art(item.id)}<div><small>${kinds[item.id]}　/　${worn ? '已穿戴' : '持有 ' + trip.count(item.id)}</small>
      <h2>${item.name}</h2></div></div>
      <p>${item.info}</p>${preview}</div><div class="options">${intent}</div>`;
}

function friend(trip) {
  const d = trip.deer;
  const fed = d.hp === d.hpMax;
  const outcome = trip.outcome();
  const follow = outcome === 'tree' ? action('forage', '去找灯果', '沿小径走近')
    : outcome === 'held' ? fruitOptions(trip, true) : action('resume', '回到溪边');
  const text = {
    tree: '它垂着头，前腿擦伤了。小径旁的灯果能恢复生命。',
    held: '你只带了一枚灯果。要喂给它，还是留给自己？',
    hero: '最后的灯果已经用完。它还需要休息。',
    deer: '它抬起头，伤口已经好转。最后的灯果用完了。',
  };
  return `<div class="detail friend">
    <div class="summary">${art('deer')}<div><small>同行伙伴　/　3 级</small><h2>苔角鹿</h2></div></div>
    ${label('生命', stat(d))}<span class="rail"><i style="width:${d.hp / d.hpMax * 100}%"></i></span>
    ${label('目前状态', fed ? '已恢复' : '受伤', fed ? 'better' : 'worse')}
    ${label('你携带的灯果', trip.count('fruit') + ' 枚')}
    <p>${text[outcome]}</p>${outcome === 'held' ? recovery(trip) : ''}</div><div class="options">${follow}</div>`;
}

// The selected item follows the transaction. A swap leaves the old coat
// visible in the bag. Empty and unavailable states have an actual way out.
export function renderBook(trip, page, selected, feedback) {
  const { hero, state } = trip;
  const onBody = page === 'gear';
  const ids = onBody ? [state.equip.weapon, state.equip.body] : state.bag.map((s) => s.item);
  const current = ids.includes(selected) && selected || ids.find(Boolean);
  const blurb = feedback ? `<div class="receipt" role="status">${feedback}</div>` : '';
  const portrait = `<small>${page === 'friend' ? '同行伙伴' : '旅人'}</small>
    <h2>${page === 'friend' ? '苔角鹿' : '阿岚'}</h2>
    <div class="attributes">${art('heart')}生命 <b>${stat(page === 'friend' ? trip.deer : hero)}</b>
      ${page === 'friend' ? '3 级' : `${art('bolt')}体力 <b>${Math.round(hero.stamina)} / ${hero.staminaMax}</b>`}</div>`;
  let content;
  if (page === 'friend') content = friend(trip);
  else {
    const slots = Array.from({ length: onBody ? 2 : trip.capacity }, (_, i) => {
      const id = ids[i];
      const slot = i === 0 ? '武器' : '披肩';
      if (!id) return `<div class="slot empty">${onBody ? slot + '空位' : '◇'}</div>`;
      const item = ITEMS.get(id);
      return `<button class="slot" data-item="${id}" aria-pressed="${id === current}">${art(id)}<span>${item.name}</span></button>`;
    });
    const head = onBody ? '当前穿戴' : `随身物品　${state.bag.length} / ${trip.capacity}`;
    const empty = onBody ? '身上没有装备，打开随身页可以穿上。'
      : trip.present('fruit') ? '小径旁的灯果可以采下带走。'
        : trip.present('wind') ? '帐篷旁还有一件披肩，拿到后能在这里试穿。'
          : '暂时没有携带物品。可以查看穿在身上的装备。';
    const next = onBody ? action('bag', '查看随身物品')
      : trip.present('fruit') ? action('forage', '去找灯果') : trip.present('wind') ? action('perch', '走向帐篷') : action('gear', '查看穿戴');
    content = `<div class="packline"><b>${head}</b>
      ${!onBody && ids.length > 1 ? `<button data-action="sort">${art('sort')}整理</button>` : ''}</div>
      <div class="slots ${onBody ? 'outfit' : ''}">${slots.join('')}</div>
      ${current ? detail(trip, ITEMS.get(current)) : `<div class="empty-state"><p>${empty}</p>${next}</div>`}`;
  }
  return { current, portrait, title: pageName[page], sheet: blurb + content };
}
