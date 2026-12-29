// Optional author tests. The exporter uses the same browser and save bridge,
// but keeps its own checks and coverage independent of the author's tests.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {bundle} from './build.mjs';
import {withBrowserSlot} from './browser-slot.mjs';
import {playDocument,receiveSave} from './player.mjs';

export function withPlayer(run,options){
  return withBrowserSlot(()=>openPlayer(run,options));
}

async function openPlayer(run,{viewport={width:1280,height:800},touch=false}={}){
  // Some Alpine Chromium builds ship ANGLE and Mesa without SwiftShader.
  // Use the image's software driver in those headless containers only.
  const mesa=existsSync('/usr/lib/dri/swrast_dri.so')&&!existsSync('/usr/lib/chromium/libvk_swiftshader.so');
  const browser=await chromium.launch({
    executablePath:process.env.CHROME_BIN,
    args:['--disable-dev-shm-usage','--no-sandbox',...(mesa?
      ['--use-gl=angle','--use-angle=gl-egl','--ignore-gpu-blocklist','--disable-gpu-compositing']:['--enable-unsafe-swiftshader'])],
    ...(mesa?{env:{...process.env,EGL_PLATFORM:'surfaceless',LIBGL_ALWAYS_SOFTWARE:'1'}}:{}),
  });
  try{
    const page=await browser.newPage({viewport,hasTouch:touch});
    const problems=[];
    page.on('pageerror',err=>problems.push(err.message));
    page.on('console',msg=>{if(msg.type()==='error')problems.push(msg.text().slice(0,250))});
    const host='http://work.invalid/';
    await page.route(host,route=>route.fulfill({contentType:'text/html',
      body:'<!doctype html><style>*{margin:0;border:0}iframe{display:block;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts allow-pointer-lock"></iframe>'}));
    const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('check')??'{}'));
    const mount=async (doc,initial)=>{
      // A fresh host discards messages from the old frame. Only the outer
      // store survives reload. No implicit flush or in-game state copying.
      await page.goto(host);
      await page.evaluate("addEventListener('message',e=>("+receiveSave+")(e,document.querySelector('iframe'),localStorage,'check'))");
      if(initial!==undefined)await page.evaluate(s=>localStorage.setItem('check',s),initial);
      const html=typeof doc==='function'?doc(await save()):doc;
      await page.locator('iframe').evaluate((f,text)=>new Promise(resolve=>{
        f.onload=()=>resolve();f.srcdoc=text;
      }),html);
      return page.mainFrame().childFrames()[0];
    };
    return await run({page,problems,mount,save});
  }finally{await browser.close()}
}

export async function playtest(run,options){
  return testPack((await bundle()).pack,run,options);
}

export async function testPack(pack,run,{initial={},viewport,touch,timeout=5000}={}){
  if(!initial||typeof initial!=='object'||Array.isArray(initial)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(initial))||
    !Object.values(initial).every(v=>typeof v==='string'))throw Error('initial 需要存档键和字符串值');
  const seed=JSON.stringify(initial);
  if(seed.length>524288)throw Error('超过存档容量');
  return withPlayer(async ({page,problems,mount,save})=>{
    page.setDefaultTimeout(timeout);
    const check=()=>{if(problems.length)throw Error(problems.slice(0,5).join('\n'))};
    let current;
    async function open(snapshot){
      current=await mount(data=>playDocument(pack,data),snapshot);
      try{await current.waitForFunction(()=>globalThis.__glfLoaded===true)}
      finally{check()}
    }
    async function waitSave(predicate,ms=timeout){
      const end=Date.now()+ms;
      do{
        const data=await save();
        check();
        if(await predicate(data))return data;
        await page.waitForTimeout(40);
      }while(Date.now()<end);
      throw Error('等待外层收到指定存档超时');
    }
    await open(seed);
    try{
      return await run({page,ui:page.frameLocator('iframe'),frame:()=>current,assert,
        save,waitSave,reload:()=>open()});
    }finally{check();}
  },{viewport,touch});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(`
可选的浏览器测试。每次从 game.js 重新打包，用交付页相同的隔离方式运行。写在单独的 .mjs 文件，用 node 执行。
同一个隔离区的浏览器测试和交付检查依次运行。前一次结束后再开下一次，等待超过 12 秒会说明原因。

import {playtest} from '/kit/playtest.mjs'
await playtest(async ({page,ui,frame,assert,save,waitSave,reload})=>{
  // ui 是 Playwright FrameLocator，刷新前后通用。选择器、断言和操作按作品自己写。
  const act=async()=>ui.locator('button').first().click()
  await act()
  const data=await waitSave(s=>Object.keys(s).length>0)
  await reload()
  assert.deepEqual(await save(),data)
  await page.screenshot({path:'/tmp/after.png'})
  // 可再次 await act()，可用 page.keyboard、page.mouse 或 frame() 取当前 Frame。
},{initial:{},viewport:{width:1280,height:800},touch:false,timeout:5000})

initial 是外层存档对象，每个值都是字符串。save() 读取外层已收到的快照，waitSave(判断,毫秒) 等到满足条件。
reload() 重开本次打包的页面，只恢复已收到的存档，不代为保存。每次 playtest 相互独立。`);
