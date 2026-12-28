import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--disable-dev-shm-usage','--no-sandbox','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const problems=[];
  page.on('pageerror',err=>problems.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error')problems.push(msg.text().slice(0,250))});
  await page.route('http://work.invalid/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><style>*{margin:0;border:0}</style><iframe sandbox="allow-scripts" width="1280" height="800"></iframe>'}));
  await page.goto('http://work.invalid/');
  await page.locator('iframe').evaluate((f,html)=>{f.srcdoc=html;},readFileSync('/work/play.html','utf8'));
  await page.waitForTimeout(1400);
  const frame=page.frames()[1];
  const state=await frame?.evaluate(()=>({canvas:document.querySelectorAll('canvas').length,
    elements:document.querySelectorAll('body *:not(script):not(style)').length,text:document.body.innerText.slice(0,340)}));
  await page.screenshot({path:'/tmp/preview.png',timeout:7000});
  console.log(JSON.stringify(state),'/tmp/preview.png');
  if(!state||(!state.elements&&!state.text))problems.push('没有显示内容');
  if(problems.length){console.error(problems.slice(0,5).join('\n'));process.exitCode=1;}
}finally{await browser.close()}
