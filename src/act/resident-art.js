// Local to each clothing joint. Reuse the active drawing's lighting,
// common boots and hand poses. No second coat layered over a hero costume.
import * as T from 'three';
import {craft} from './finery.js';
import {artSet} from './art-set.js';

const jobs={
  driver:['#b73522','#f99f37','#e3a274','#4a2420'],
  ranger:['#136255','#82c768','#b96c45','#2c2b41'],
  keeper:['#ae375d','#ffb5ad','#ffd2a5','#652943'],
  smith:['#343b53','#ca6236','#b06240','#452326'],
  trader:['#633378','#13acaf','#d89369','#262036'],
  // the neighbours at the camp, in the cut of those above
  tamer:['#7a4a24','#f0c25a','#c98a5c','#3a241c'],
  hawker:['#1f3f7a','#ffb03a','#dda074','#1d1a30'],
  herbal:['#4b6b3a','#d9b8f2','#f0c6a0','#5a3b63']
};
const library=new Map();
export function tailorFor(job){
  if(!Object.hasOwn(jobs,job))return null;
  return (name,drawing)=>{
    const key=[job,name,drawing].join(':');
    if(!library.has(key))library.set(key,garment(name,drawing,job));
    return library.get(key);
  };
}

const cut={tamer:'ranger',hawker:'trader',herbal:'keeper'};
function garment(name,drawing,who) {
  const job=cut[who]||who;
  const {part,petal,gem,box,finish}=craft();
  const {dark,light,metal:gold,gem:jewel}=artSet(drawing)||artSet('cel');
  const keeper=job==='keeper',smith=job==='smith',driver=job==='driver',ranger=job==='ranger',trader=job==='trader';
  const [coat,trim,skin,hair]=jobs[who],sides=[-1,1];
  const pixel=drawing==='pixel'||drawing==='retro', hard=drawing==='ink';
  const round=pixel?box:petal;
  const band=(color,x,y,z,a,b,h,d=1,roll=0)=>
    part(new T.CylinderGeometry(a,b,h,pixel?6:hard?8:14),color,x,y,z,1,1,d,roll);
  const strap='#622f25';
  if(name==='Head'){
    const width=smith?.443:driver?.401:.372;
    round(skin,0,.117,.029,width,.379,.354);
    round(hair,0,.191,-.04,width+.065,pixel?.289:.38,.389);
    for(const s of sides){
      round(skin,s*width*.5,.09,.01,.068,.102,.071);
      // Brows, pupils and reflected light in the eyes vary with age and trade.
      round(dark,s*.076,.103,.196,smith?.047:.039,keeper?.075:smith?.035:.055,.021);
      round(light,s*.076-.006,.116,.209,.014,.019,.009);
      box(hair,s*.078,.156,.19,.075,smith?.024:.013,.022,s*(smith?.24:keeper?-.13:.09));
      if(keeper||driver)round('#db7958',s*.122,.061,.159,.058,.027,.027);
      if(trader||keeper)gem(gold,s*.213,.022,.05,.046,.114,.043);
      if(!smith)round(hair,s*.178,.165,.064,.066,.224,.132,-.17*s);
    }
    for(const s of sides)box('#87382c',s*.016,.018,.181,.034,.012,.016,(keeper||driver?.32:smith?-.19:0)*s);
    for(let i=-2;i<=2;i++)round(hair,i*.071,.247+(pixel?.002:.026)*Math.abs(i),.118,.115,pixel?.123:.19,.146,.24);
    if(driver){
      // A short peaked cap, fur-lined flaps and a pair of road goggles.
      band(coat,0,.306,0,.171,.244,.147);
      band(strap,0,.249,.008,.244,.25,.046);
      round(strap,0,.219,.204,.41,.037,.237);
      for(const s of sides){
        round(light,s*.205,.093,-.018,.113,.265,.184);
        round(gold,s*.099,.296,.222,.174,.133,.064);
        round(dark,s*.099,.296,.243,.144,.105,.063);
        box(jewel,s*.099,.321,.278,.069,.015,.012,.17);
      }
    }else if(ranger){
      band(coat,0,.277,-.05,.146,.282,.194,.99,-.2);
      band(coat,0,.238,.041,.27,.342,.047,.88,-.154);
      band(trim,0,.284,0,.219,.252,.054,.99,-.154);
      gem(light,.263,.424,-.005,.099,.396,.087,-.62);
      gem(gold,.161,.262,.203,.083,.125,.054);
      for(let i=0;i<5;i++)round(hair,-.197+i*.015,.102-i*.084,-.125,.137-i*.011,.144,.123);
    }else if(keeper){
      for(const s of sides){
        round(hair,s*.199,.28,-.086,.25,.235,.236);
        round(trim,s*.19,.303,.011,.162,.109,.075,s*.49);
        round(light,s*.21,.276,.052,.077,.088,.055);
        gem(trim,s*.235,.098,-.135,.091,.41,.046,s*.19);
      }
      band(coat,0,.321,-.022,.179,.209,.039);
    }else if(smith){
      for(const s of sides){
        round(hair,s*.109,.021,.104,.181,.194,.165,-s*.53);
        round('#7d4230',s*.059,.04,.189,.141,.067,.068,-s*.32);
      }
      gem(hair,0,-.038,.13,.332,.29,.156);
      band(dark,0,.255,-.023,.241,.241,.087);
      box(gold,0,.261,.209,.351,.127,.042);
      box('#3d4962',0,.261,.24,.319,.099,.032);
      for(const s of sides)box(light,s*.084,.261,.26,.014,.087,.01,-.51);
    }else{
      band(trim,0,.275,0,.186,.273,.162);
      band('#eaae46',0,.34,0,.059,.411,.228,1,.085);
      band(strap,0,.228,0,.413,.43,.037,1,.085);
      for(const s of sides){
        gem(gold,s*.31,.126,.023,.048,.233,.054);
        round(trim,s*.31,.036,.022,.066,.109,.06);
      }
      gem(jewel,0,.27,.307,.102,.15,.091);
    }
  }else if(name==='neck_01'){
    band(skin,0,0,0,.108,.11,.163);
    band(trim,0,-.055,0,.188,.251,.086,.856);
    if(!smith)gem(gold,0,-.093,.215,.102,.142,.05);
  }else if(name==='spine_03'){
    const w=smith?.268:trader?.236:.207;
    band(coat,0,-.017,0,w,.185,.385,.82);
    if(smith||keeper){
      box(keeper?light:strap,0,-.085,.159,.257,.281,.068);
      for(const s of sides)box(trim,.109*s,.071,.162,.048,.231,.042,-s*.32);
      if(keeper){
        petal(coat,0,-.096,.202,.081,.069,.021);
        for(let i=-1;i<=1;i++)petal(coat,.043*i,-.039-Math.abs(i)*.017,.2,.03,.037,.02);
      }else{
        box(strap,-.164,0,-.212,.053,.78,.053,-.275);
        box('#717888',-.267,.31,-.219,.38,.192,.18,-.275);
        box(gold,-.267,.31,-.219,.098,.205,.19,-.275);
      }
    }else{
      box(strap,0,-.017,.158,.076,.494,.049,-.808);
      box(gold,.076,.046,.19,.068,.073,.022,-.808);
      if(ranger) {
        band(strap,-.185,.029,-.176,.109,.074,.462,1,.32);
        for(let i=-1;i<=1;i++){
          box('#dd9243',-.295+i*.057,.316,-.176,.019,.326,.026,.32);
          gem(light,-.334+i*.057,.463,-.176,.072,.173,.055,.32);
        }
      }else{
        box(strap,0,-.05,-.215,.392,.397,.189);
        band(driver?light:trim,0,.158,-.242,.1,.1,.562,1,1.57);
        for(const s of sides)band(strap,s*.159,.158,-.242,.109,.109,.04,1,1.57);
        if(trader)for(const s of sides)petal(jewel,s*.213,-.09,-.213,.11,.225,.128);
      }
    }
  }else if(name==='spine_01'){
    const skirt=keeper||trader, hem=skirt?.328:.237,h=skirt?.475:.362;
    band(coat,0,.109-h/2,.015,.18,hem,h,.85);
    band(trim,0,.116-h,.015,hem,hem+.008,.034,.85);
    band(strap,0,.016,.014,.212,.226,.087,.866);
    box(gold,0,.014,.21,.114,.079,.032);
    box(keeper?light:strap,-.211,-.078,.069,.1,.153,.182);
  }else if(name.startsWith('upperarm_')||name.startsWith('lowerarm_')){
    const s=name.endsWith('_l')?1:-1;
    if(name.startsWith('upper')){
      round(smith?skin:coat,s*.127,0,0,.381,smith?.259:.209,.212);
      band(smith?dark:trim,s*.196,0,0,.109,.108,.059,1,1.57);
    }else{
      band(smith?skin:keeper?light:coat,s*.121,0,0,.078,.082,.278,1,1.57);
      band(strap,s*.205,0,0,.092,.086,.109,1,1.57);
      band(gold,s*.244,0,0,.094,.094,.023,1,1.57);
    }
  }else return null;
  return finish();
}
