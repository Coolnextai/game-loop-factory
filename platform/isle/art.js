import { art } from '../walk/art.js';

const strokes = {
  ship:'M3 14 12 11 21 14 18 20H6ZM12 3V11M5 11V6L12 3 19 6V11M2 21 7 20 12 21 17 20 22 21',
  hammer:'M3 19 13 9 16 12 6 22ZM7 7 11 3 15 3 22 10 17 15 14 12 15 11 10 6Z',
  map:'M3 6 9 3 15 6 21 3V18L15 21 9 18 3 21Z M9 3V18 M15 6V21',
  party:'M5 14Q2 19 7 20L12 19 17 20Q22 19 19 14L15 10Q12 7 9 10ZM5 9C5 6 2 6 2 8S5 12 5 9ZM10 6C10 2 7 2 7 5S10 10 10 6ZM14 6C14 2 17 2 17 5S14 10 14 6ZM19 9C19 6 22 6 22 8S19 12 19 9Z',
  menu:'M4 6H20 M4 12H20 M4 18H20', plus:'M5 12H19 M12 5V19', next:'M9 5 16 12 9 19',
  check:'M3 12 9 18 21 5', pause:'M8 4V20 M16 4V20',
  melody:'M8 17V5L20 3V15 M8 9 20 7M8 17A3 3 0 1 1 2 17A3 3 0 1 1 8 17M20 15A3 3 0 1 1 14 15A3 3 0 1 1 20 15',
  home:'M3 12 12 3 21 12M6 9V20H18V9 M10 20V14H14V20',
  gear:'M5 4 9 3Q12 8 15 3L19 4 22 10 18 12 17 9V21H7V9L6 12 2 10Z',
  attack:'M6 17 17 4 21 3 20 7 8 19M4 13 11 20M3 17 7 21',
  armor:'M4 5 12 2 20 5V11Q20 18 12 22Q4 18 4 11ZM12 6V17',
  weight:'M7 9 3 21H21L17 9ZM15 6A3 3 0 1 1 9 6A3 3 0 1 1 15 6ZM12 13V17',
  camp:'M2 20 12 4 22 20ZM8 20 12 14 16 20M10 2 12 4 14 2',
  roll:'M8 8A7 7 0 1 1 6 17M4 5 4 11 10 11M14 11 10 15',
  jump:'M12 19V4 M5 11 12 4 19 11 M5 21H19',
  run:'M16 5A2 2 0 1 1 12 5A2 2 0 1 1 16 5 M5 10 9 8 14 9 16 13H21 M13 9 10 15 14 17 15 22 M10 15 7 19 2 18',
  sneak:'M18 7A2 2 0 1 1 14 7A2 2 0 1 1 18 7 M4 15 9 10 13 11 16 16H21 M12 11 8 15 14 17 11 21 M8 15 7 19 2 20',
  aim:'M4 12A8 8 0 1 1 20 12A8 8 0 1 1 4 12 M12 1V7 M12 17V23 M1 12H7 M17 12H23',
  pin:'M12 2C22 2 23 12 12 22C1 12 2 2 12 2ZM15 10A3 3 0 1 1 9 10A3 3 0 1 1 15 10',
  walk:'M12 2 21 21 12 17 3 21Z',clock:'M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12M12 7V12L16 14',
  eye:'M2 12Q12 -2 22 12Q12 26 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
  pet:'M6 20 2 12Q1 9 4 10L7 13V6Q8 3 10 6V11 4Q11 1 13 4V11 5Q15 3 16 5V12 8Q19 6 19 9V17L16 21H7Z',
  feed:'M3 13H21Q20 20 12 20Q4 20 3 13M7 10Q9 8 7 6M12 10Q15 7 12 3M17 10Q19 7 17 5',
  call:'M4 8H21V12L14 13Q13 21 7 19Q1 17 4 8ZM10 14H8M14 8V11M6 4 7 2M11 5 14 3',
  target:'M12 2 21 12 12 22 3 12ZM12 9 15 12 12 15 9 12Z',
  news:'M5 3H19V21L15 18 12 21 9 18 5 21ZM9 8H15 M9 12H13',
  full:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
  post:'M5 21V3Q10 1 14 4Q18 6 21 3V14Q18 16 14 14Q10 11 5 14',
  leaf:'M4 20Q4 7 21 3Q20 18 4 20ZM3 22 14 11',
  sun:'M17 12A5 5 0 1 1 7 12A5 5 0 1 1 17 12M12 2V4M12 20V22M2 12H4M20 12H22M5 5 6 6M18 18 19 19M5 19 6 18M18 6 19 5',
  moon:'M18 18Q3 18 7 4A9 9 0 1 0 20 17Z',
  switch:'M2 8H21L17 4 M22 16H3L7 20',
};
const path=(fill,d)=>`<path fill="${fill}" d="${d}"/>`;
const dot=(color,x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const gold='#ffc458', pale='#fff2c4', dark='#192739', orange='#eb6734', steel='#a7d7e4', wood='#9c5230';
const symbols={
  coin:dot('#ac4b24',32,34,28)+dot(gold,32,30,27)+dot('#e68a2e',32,30,20)+path(pale,'M32 13 44 29 32 47 20 29Z'),
  kit:path(wood,'M12 58 23 24 41 24 52 58Z')+path(gold,'M4 20 20 14 32 17 44 14 60 20 56 26 32 22 8 26ZM10 51H54V57H10Z')+
    path(steel,'M28 16 32 2 37 16 35 36H29Z')+path('#55ddd1','M21 34 32 24 43 34 32 45Z')+dot(pale,32,33,4),
  fence:[11,32,53].map(x=>path('#c67539',`M${x-6} 57V19L${x} 8 ${x+6} 19V57Z`)).join('')+path(gold,'M2 23H62V30H2ZM2 43H62V50H2Z'),
  axe:path(wood,'M7 50 44 8 49 14 16 57Z')+path(gold,'M6 50 10 45 20 54 15 59ZM29 25 33 20 39 28 35 33Z')
    +path('#557290','M25 4 48 17Q46 30 61 32L45 51Q32 29 15 16Z')+path(steel,'M21 13 40 28 53 34 45 45 33 29 16 17Z')
    +path(pale,'M55 31 61 32Q59 47 43 53L40 46Q52 41 55 31Z'),
  pick:path(wood,'M8 51 43 11 49 17 15 57Z')+path(gold,'M5 51 10 45 19 53 14 59ZM26 31 32 24 39 30 32 37Z')
    +path('#b35231','M6 6Q51 4 57 56L36 27Z')+path('#ec9755','M8 7Q54 2 57 52L38 19Z')+path(gold,'M30 19 42 8 51 17 39 29Z'),
  berry:path('#45bd6a','M25 27Q5 25 8 6Q27 6 27 21Q31 1 56 5Q50 28 25 27Z')+path('#9fda56','M27 20Q31 0 56 5Z')+
    dot('#ae2833',23,34,16)+dot('#fe5450',20,30,13)+dot('#ffd180',17,25,4)+dot('#b21f36',41,40,18)+dot('#ef3444',39,36,15)+dot('#fff1a6',35,30,5),
  nut:path('#92c052','M30 25Q30 0 60 8L43 28Z')+path('#71301b','M6 29 48 11Q65 48 37 56L33 60Q6 58 6 29Z')+
    path('#c36022','M9 28 38 14Q58 41 31 54Q9 53 9 28Z')+path('#ffbc60','M10 29Q24 20 26 49Q7 50 10 29Z')+
    path(pale,'M4 35Q-5 17 17 10L20 3 25 6 24 10Q41 2 51 15Q40 31 4 35Z'),
  fish:path('#78e6da','M22 43 21 59 4 44 20 41Q17 35 16 25L26 29 37 15 56 10Q59 32 35 43L38 55Z')+
    path('#158ab0','M16 46Q20 9 58 8Z')+path('#e4fff8','M16 46 58 8Q56 48 16 46Z')+dot(dark,45,19,4)+dot('white',46,18,1),
  soup:path(steel,'M4 29H60Q56 60 32 60Q9 60 4 29Z')+path('#28849d','M8 35Q30 47 55 35Q49 57 32 57Q12 57 8 35Z')+
    '<ellipse cx="32" cy="30" rx="28" ry="10" fill="#fff1c4"/><ellipse cx="32" cy="31" rx="24" ry="7" fill="#ea773c"/>'+
    path(pale,'M16 19Q6 12 19 3Q15 10 20 14ZM30 16Q23 9 34 3Q31 8 34 12Z')+dot('#c3dd44',28,29,5)+dot(gold,40,32,4),
  wood:['translate(1 -4)','translate(10 7)','translate(-3 15)'].map(tr=>`<g transform="${tr}">${path(wood,'M9 29 36 10Q54 8 51 24L22 44Z')+path('#eb9240','M10 30 36 10 44 11 18 34Z')+dot('#693622',16,35,10)+dot('#ffd288',16,35,8)+dot('#b06636',16,35,4)}</g>`).join(''),

ore:path('#0f6491','M2 35 7 23 22 30 31 3 44 20 41 35 58 24 61 42 44 57H18Z')+path('#17b7d7','M31 3 34 25 31 56 17 52 22 21Z M42 38 58 24 52 43 34 56ZM7 23 22 33 18 52Z')+
    path('#9beffc','M31 3 44 20 33 27 21 22ZM7 23 14 35 2 35ZM58 24 60 42 51 42Z')+path('#fff','M26 21 34 13 32 25ZM47 12 51 10 53 4 55 10 60 13 55 15 53 21 51 15Z'),
  star:path('#ed8821','M32 2 41 21 60 29 41 39 32 61 24 39 3 29 24 21Z')+path('#ffe569','M32 2 41 21 32 29 60 29 41 39 32 61 32 29 3 29 24 21Z')+dot(pale,32,30,6)+dot(pale,52,10,4),
  wick:path(dark,'M25 19Q14 2 32 2Q48 3 40 19L52 24 48 58H16L12 24Z')+dot(gold,32,12,7)+dot(dark,32,12,4)
    +path(gold,'M9 25 24 13H40L55 25 47 28 51 56 46 61H18L14 56 17 28Z')+path('#ac572b','M19 28H45V53H19Z')+path('#fff8aa','M21 47Q20 39 26 35L27 40Q33 36 33 26Q45 38 42 47L36 52H26Z'),
  seed:path('#1da76b','M32 43Q-1 42 5 9Q39 6 32 43Z')+path('#91e74e','M28 35Q24 3 60 4Q60 34 28 35Z')+path(gold,'M31 30Q52 48 31 60Q10 49 31 30Z')+path(pale,'M31 30 30 55Q16 47 31 30Z'),
  pack:path('#8f4724','M6 10 58 21 54 49 3 38Z')+path(gold,'M11 14 51 22 45 51 7 41Z')+path(wood,'M17 21 42 27 39 42 14 37Z')+path(pale,'M29 29 49 34 47 38 27 34Z'),
  medal:path('#c44334','M10 6 19 37 32 43 46 37 54 6 37 6 31 23 27 6Z')+dot(gold,32,39,20)+dot('#9f3d27',32,39,15)+path(pale,'M32 25 37 35 47 39 37 42 32 53 28 42 17 39 28 35Z'),
  bell:dot(gold,32,12,9)+dot(dark,32,12,4)+dot('#e1a551',32,54,6)+path('#078f87','M6 48Q14 43 14 32Q11 16 31 14Q52 13 51 34Q52 43 59 48Z')+
    path('#85e4c5','M19 39Q14 21 33 18Q27 22 30 39Z')+path(gold,'M6 44H58V51H6ZM32 23 39 34 32 43 25 34Z'),
  mill:path(pale,'M23 23H40L47 61H16Z')+path(orange,'M13 24 32 5 51 24Z')+path(wood,'M28 59V47H37V59Z')+
    [0,90,180,270].map(a=>`<path transform="rotate(${a} 32 29)" d="M32 29 11 13 14 6 28 17Z" fill="#f6af42" stroke="#763c27" stroke-width="2"/>`).join('')+dot(dark,32,29,6)+dot('#89e6cd',32,29,4),
  hero:path(orange,'M7 64Q10 46 32 46Q54 46 58 64Z')+dot('#522e29',32,34,23)+dot('#ffc286',32,35,17)
    +path('#6b3822','M15 39 13 26 44 17 53 40 38 27 35 33 33 28Z')+dot(dark,25,37,2.3)+dot(dark,40,37,2.3)
    +path('#166c71','M5 29Q8 4 30 4Q56 2 60 28Z')+path('#233f52','M6 28Q8 16 49 20L60 29Z')+path(gold,'M28 25 33 15 38 25 33 30ZM14 23 3 14 1 0 12 9Z'),
};

for(const [id,c,b] of [['cape','#e4422d','#a5222a'],['sail','#39afbe','#176c9a'],['coat','#289879','#324e58']])symbols[id]=
  path(b,'M10 18 22 9 42 9 54 18 61 54 40 59 32 55 22 59 3 54Z')+path(c,'M11 18 26 15 20 55 5 51ZM53 18 37 15 43 55 59 51ZM16 11 26 5 40 5 49 11 43 21 32 25 22 21Z')+
  path(gold,'M4 49 20 53 32 49 44 53 60 49 60 53 44 57 32 53 20 57 4 53ZM32 20 38 27 32 35 26 27Z');
for(const [id,fur,edge] of [['fox','#fa7339','#8c2925'],['pup','#39b89c','#195666'],['mole','#879ddf','#272b4d']])symbols[id]=
  (id==='mole'?dot(edge,13,18,10)+dot(edge,51,18,10):path(edge,'M9 29 5 3 28 20H36L59 3 55 29Z')+path('#ffa660','M12 24 10 10 23 22H40L54 10 51 26Z'))+
  path(fur,'M6 33Q22 3 49 21L59 36 51 35 59 47 32 61 4 47 12 35Z')+
  path(pale,'M3 43 24 39 32 42 40 39 61 43 32 59Z M32 17 38 25 32 32 26 25Z')+
  dot(dark,21,35,4)+dot(dark,43,35,4)+dot('white',22,34,1.4)+dot('white',44,34,1.4)+path(dark,'M26 43Q32 40 38 43L32 49Z');

for(const [id,coat,hair,hat] of [
  ['vendor','#35bda8','#634239','#f6b84d'],['pilot','#3c90c4','#363656','#3c90c4'],
  ['cook','#c35870','#612f30',pale],['smith','#a34a28','#432634','#d36537']
]){
  symbols[id]=path(coat,'M4 64Q6 42 32 43Q59 42 60 64Z')+path(pale,'M18 46 32 53 46 46 32 61Z')+
    dot(hair,32,28,21)+dot('#ffbf83',32,31,17)+
    (id==='cook'?dot(hat,22,15,11)+dot(hat,34,11,11)+dot(hat,44,16,10):
      id==='smith'?path(hair,'M10 23 17 8 22 10 29 2 31 6 44 4 52 19 30 20Z'):
      path(hat,'M11 22Q10 6 32 5Q55 3 54 22ZM6 21 56 19 60 25H5Z'))+
    path(id==='cook'?coat:gold,'M13 19H51V24H13Z')+
    dot(dark,25,31,2.3)+dot(dark,39,31,2.3)+
    (id==='smith'?path(hair,'M14 33 26 39H38L50 33 46 46 32 53 18 46Z'):
      id==='vendor'?path(hair,'M18 39 32 34 46 39 39 42 32 39 25 42Z'):path('#ac462b','M27 38Q32 41 37 38Q32 46 27 38Z'));
}
export function icon(name){
  const id=({harbor:'wick',watch:'wick',trail:'deer',hart:'deer',tree:'seed',fort:'armor',buckle:'pack',charm:'bell',forge:'coat'})[name]||name;
  if(strokes[id])return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${strokes[id]}"/></svg>`;
  if(symbols[id])return `<svg viewBox="0 0 64 64" aria-hidden="true" class="art">${symbols[id]}</svg>`;
  return art(id);
}
