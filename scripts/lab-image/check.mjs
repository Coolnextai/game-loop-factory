import {chromium} from 'playwright-core';
import {rmSync} from 'node:fs';
import {SourceMap} from 'node:module';
import {pathToFileURL} from 'node:url';
import {playDocument,receiveSave} from './player.mjs';
import {buildPage,bundle} from './build.mjs';

// Only report named functions actually entered in this browser window.
// Do not count module initializers, imports or zero-count ranges as calls.
function observed(entries,{map,source}){
  const script=entries.find(e=>e.url.endsWith('glf-game.mjs'));
  if(!script||!map)return null;
  const lines=[0],lookup=new SourceMap(map),calls=new Map();
  for(let i=0;i<source.length;i++)if(source[i]==='\n')lines.push(i+1);
  let line=0;
  for(const fn of script.functions.slice().sort((a,b)=>a.ranges[0].startOffset-b.ranges[0].startOffset)){
    const {count,startOffset}=fn.ranges[0];
    if(!fn.functionName||!count||!startOffset)continue;
    while(lines[line+1]<=startOffset)line++;
    const entry=lookup.findEntry(line,startOffset-lines[line]);
    if(entry.generatedLine!==line||!entry.originalSource?.startsWith('src/act/'))continue;
    const call={file:entry.originalSource,line:entry.originalLine+1,name:fn.functionName};
    calls.set(JSON.stringify(call),call);
  }
  return [...calls.values()];
}

export async function inspect(html,{trace,expectResult=false}={}){
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--disable-dev-shm-usage','--no-sandbox','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const problems=[];
    page.on('pageerror',err=>problems.push(err.message));
    page.on('console',msg=>{if(msg.type()==='error')problems.push(msg.text().slice(0,250))});
    await page.route('http://work.invalid/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><style>*{margin:0;border:0}</style><iframe sandbox="allow-scripts" width="1280" height="800"></iframe>'}));
    await page.goto('http://work.invalid/');
    await page.evaluate("addEventListener('message',e=>("+receiveSave+")(e,document.querySelector('iframe'),localStorage,'check'))");
    await page.locator('iframe').evaluate((f,doc)=>new Promise(resolve=>{
      f.onload=()=>resolve();f.srcdoc=doc;
    }),html);
    const frame=page.frames()[1];
    let cdp;
    if(trace){
      // A sandboxed origin may live in its own renderer. Attach after the
      // frame exists but before evaluating the exact bundle being exported.
      try{
        cdp=await page.context().newCDPSession(frame).catch(()=>page.context().newCDPSession(page));
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.startPreciseCoverage',{callCount:true,detailed:false});
      }catch{cdp=null;}
      await frame.evaluate(()=>dispatchEvent(new Event('glf-check')));
    }
    await frame.waitForFunction(()=>globalThis.__glfLoaded===true,null,{timeout:8000,polling:60})
      .catch(e=>problems.push('入口未完成初始化，请检查异步加载 '+e.message));
    if(!expectResult)await page.waitForTimeout(1400);
    const state=await frame.evaluate(()=>({canvas:document.querySelectorAll('canvas').length,
      elements:document.querySelectorAll('body *:not(script):not(style)').length,text:document.body.innerText.slice(0,340)}));
    if(!expectResult)await page.screenshot({path:'/tmp/preview.png',timeout:7000});
    if(!state.elements&&!state.text)problems.push('没有显示内容');
    if(problems.length)throw Error(problems.slice(0,5).join('\n'));
    let calls=null;
    if(cdp){
      try{
        const {result}=await cdp.send('Profiler.takePreciseCoverage');
        await cdp.send('Profiler.stopPreciseCoverage');
        calls=observed(result,trace);
      }catch{ /* Missing diagnostics must not reject a playable build. */ }
    }
    return {state,calls};
  }finally{await browser.close()}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.includes('--export')){
    const {pack,modules,map}=await bundle(undefined,{trace:true});
    const {state,calls}=await inspect(playDocument(pack,{},true),{trace:{map,source:Buffer.from(pack.js,'base64').toString('utf8')}});
    process.stdout.write(JSON.stringify({pack,modules,calls,state}));
  }else{
    rmSync('/tmp/preview.png',{force:true});
    const {html}=await buildPage();
    const {state}=await inspect(html);
    console.log(JSON.stringify(state),'/tmp/preview.png');
  }
}
