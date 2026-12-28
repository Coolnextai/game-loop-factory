// Browser checks for reuse-audit. No changes to src/act or the real player.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {build} from 'esbuild';
import {limits} from './lab-box.mjs';
import {playDocument} from './lab-image/player.mjs';

const read = file => fs.readFileSync(file,'utf8');

const bagImport="import {createBag} from './src/act/bag.js';";
const trade=`
  import {createShop} from './src/act/shop.js';
  const state={bag:[],wallet:{gold:20}};
  const items=new Map([['ore',{value:4,stack:2,kind:'material'}]]);
  const bag=createBag({state,items,size:1});
  const shop=createShop({person:{id:'p',shop:{stock:[{item:'ore',n:4}]}},
    world:{state,items,bag,emit(){}}});
  const snapshot=()=>[state.wallet.gold,bag.count('ore'),shop.stock()[0].n];
  const before=snapshot(),buy=shop.buy('ore',2),after=snapshot();
  const rejected=shop.buy('ore'),final=snapshot();
  report({before,buy,after,rejected,final});`;

export async function checkBrowser(options,image){
  if(!/^sha256:[0-9a-f]{64}$/.test(image))throw Error('需要原始工具镜像');
  const history=JSON.parse(read('docs/data/acceptance/discovery/desktop5.json'));
  const physics=JSON.parse(history.raw.at(-1)).camp.physics;
  const tests=[
    ['input','iife',`
      import {createPress} from './src/act/actions.js';
      import {mapPointer} from './src/act/physics-view.js';
      const p=createPress(.2),r={left:10,top:20,width:200,height:100};
      report({press:[p.step(true,0),p.step(true,.21),p.step(false,.01)],
        center:mapPointer(r,[20,10],110,70),outside:mapPointer(r,[20,10],3,4)});`],
    ['trade','esm',"import {createBag} from './src/act/items.js';"+trade],
    ['standaloneTradeESM','esm',bagImport+trade],
    ['standaloneTrade','iife',bagImport+trade],
    ['save','esm',`
      import {readSave,writeSave} from './src/act/save.js';
      const raw={fleet:[{name:'A'}],bag:{coin:170},story:[1,0],docked:true};
      const roundTrip=(key,obj)=>{
        if(!writeSave(localStorage,key,obj)) throw Error('write failed');
        return readSave(localStorage,key).meta;
      };
      const direct=roundTrip('a',raw),wrapped=roundTrip('b',{world:raw});
      report({direct:{fleet:'fleet' in direct,story:'story' in direct,bag:direct.bag},kept:wrapped.world});`],
    ['physics','iife','const physics='+JSON.stringify(physics)+';\n'+`
      import R from '@dimforge/rapier3d-compat';
      import {createDynamics} from './src/act/dynamics.js';
      R.init().then(()=>{
        const s=createDynamics(R,physics,0);
        try{
          for(const on of ['down','up','tap'])s.input({on,point:[7,17.75]});
          s.advance(9);
          report({result:s.outcome?.result,lights:s.vars.lit,spent:s.vars.spent});
        }finally{s.dispose()}
      }).catch(e=>report({error:e.message}));`],
  ];
  const cases=[];
  for(const [id,format,source] of tests){
    const contents="function report(value){document.body.dataset.result=JSON.stringify(value)}\n"+source;
    const b=await build({...options,format,stdin:{contents,resolveDir:process.cwd()}});
    const buf=b.outputFiles[0].contents;
    const js=Buffer.from(buf).toString('base64');
    cases.push({id,format,bytes:buf.length,html:playDocument({js,css:'',format})});
  }
  const output=execFileSync('docker',['run','--pull=never','--rm','-i',...limits,'--entrypoint=node',image,
    '--input-type=module','-e','await ('+containerProbe.toString()+')()'],{
    input:JSON.stringify(cases),encoding:'utf8',timeout:65000});
  return JSON.parse(output);
}

// Hold the old image and browser constant. Use the shipping player for both formats.
async function containerProbe(){
  const {chromium}=await import('playwright-core');
  const {readFileSync}=await import('node:fs');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--no-sandbox','--disable-dev-shm-usage']});
  const results=[];
  try{
    for(const {id,format,bytes,html} of JSON.parse(readFileSync(0,'utf8'))){
      const page=await browser.newPage();
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message.slice(0,180)));
      await page.route('http://work.invalid/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><iframe sandbox="allow-scripts"></iframe>'}));
      await page.goto('http://work.invalid/');
      await page.locator('iframe').evaluate((f,doc)=>{f.srcdoc=doc},html);
      const body=page.frameLocator('iframe').locator('body[data-result]');
      const result=await body.getAttribute('data-result',{timeout:6000}).catch(()=>null);
      results.push({id,format,bytes,result:JSON.parse(result),errors});
      await page.close();
    }
  }finally{await browser.close()}
  console.log(JSON.stringify(results));
}
