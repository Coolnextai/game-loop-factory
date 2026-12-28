import { poacher } from '../src/act/kits/outdoors.js';
// Three optional detours along existing roads. The far side of the same
// area keeps its wild population and supply box. Nothing gates the night.
export function shortTrips(s) {
  const watch = s.waves.watch;
  watch.outings = [
    { id:'nectar', name:'河谷草坡', kind:'bloom', trigger:'jump', secret:'花泉窝', item:'berry', count:4,
      action:'在亮花上起跳或落地', more:'花粉飞向了下一朵', use:'养伙伴',
      days:[
        { clue:'双生花', steps:[[-14,-14],[-17.5,-17.5]], hide:[-19,-21] },
        { clue:'西侧花坡', steps:[[-14,-14],[-18,-15],[-21,-18]], hide:[-23,-19] },
        { clue:'弯月花丛', steps:[[-14,-14],[-14,-18],[-17,-21]], hide:[-21,-22] },
      ] },
    { id:'vein', name:'晶矿', kind:'ore', trigger:'shoot', secret:'矿工暗龛', item:'amber', count:3,
      action:'用远程武器射金芯', more:'晶壳碎裂 · 再射另一处金芯', target:'金芯', use:'升级弩塔',
      days:[
        { clue:'右壁单晶', steps:[[3,-23]], hide:[3.8,-26] },
        { clue:'左壁双晶', steps:[[-3.1,-21],[-3.3,-25]], hide:[-4,-28] },
        { clue:'交错双晶', steps:[[3,-20],[-3.3,-24]], hide:[-4,-27] },
      ] },
    { id:'snare', name:'林地', kind:'tracks', trigger:'reach', secret:'松枝暗哨', item:'ranger', count:1,
      action:'循足迹击退盗猎者', more:'足迹通向林间暗哨', enemy:'wood-hunter',
      days:[
        { clue:'林边脚印', steps:[[-14,14],[-17,17]], guard:[-23,20], hide:[-24,21] },
        { clue:'树后伏击', steps:[[-14,14],[-16,18]], guard:[-20,24], hide:[-21,25] },
        { clue:'溪边足迹', steps:[[-14,14],[-18,15]], guard:[-25,17], hide:[-26,18] },
      ] },
  ];
  poacher(s);
  s.pieces.push({kind:'foe',id:'wood-hunter',type:'poacher',at:[-23,0,20],ground:true,
    yaw:123,watch:false,wake:'snare'});
}
