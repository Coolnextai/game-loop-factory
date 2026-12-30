// npm run desktop: serve an isolated build and a narrow data-only transport.
// A published studio tab may also pair by explicit consent in a local popup.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { desktopReply, desktopSession } from './codex-desktop.mjs';
import { labJobs } from './lab-task.mjs';
import { sampleRef, stepRef } from './lab-live.mjs';
import { DESKTOP } from '../src/act/desktop.js';

const web='https://coolnextai.github.io';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css',
  '.woff2':'font/woff2','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.wasm':'application/wasm'};
const max=1024*1024;

function pairPage(res,token){
  const nonce=randomBytes(16).toString('hex');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; frame-ancestors 'none'; base-uri 'none'");
  res.writeHead(200,{'content-type':types['.html']}).end(`<!doctype html><html lang="zh"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>连接桌面版 · 玩法工坊</title>
    <style>body{font:16px/1.7 system-ui;color:#28263a;background:#f7f6ff;padding:24px;max-width:420px;margin:auto}small{color:#5344af}h1{font-size:24px}button{border:0;border-radius:12px;padding:14px;background:#5b47c9;color:white;font:inherit;cursor:pointer;width:100%}a{color:#5143aa}</style>
    <small>玩法工坊　·　本机连接</small><h1>让创作台使用 Codex 桌面版</h1>
    <p>允许 coolnextai.github.io 的发起标签页把游戏愿望和作品数据交给桌面版处理。使用当前账号的额度，创作内容会保留在桌面会话里。工坊收不到你的登录凭据。</p>
    <button>允许连接</button><p><a href="/?start=first" target="_blank" rel="noopener">直接打开本机创作台</a></p>
    <script nonce="` + nonce + `">document.querySelector('button').onclick=()=>{
      if(!opener){location.replace('/?start=first');return}
      opener.postMessage({type:'glf-connect',token:'` + token + `'},'` + web + `');
    }</script></html>`);
}

export function desktopServer(site,{reply=desktopReply,createSession=desktopSession,lab=labJobs({site})}={}){
  const access=randomBytes(32).toString('hex');
  const jobs=new Set(),waiting=new Map();
  // Only accept single-use continuations issued here, tied to this origin.
  // A stalled tab or a closed worker cannot hold a server process indefinitely.
  function release(token){
    const saved=waiting.get(token);
    if(!saved)return;
    waiting.delete(token);clearTimeout(saved.timer);
    return saved.session;
  }
  function park(session,origin){
    const token=randomBytes(32).toString('hex');
    const timer=setTimeout(()=>release(token)?.close(),45000);
    timer.unref();
    waiting.set(token,{session,origin,timer});
    return token;
  }
  const server=http.createServer(async(req,res)=>{
    const send=(status,body)=>res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(body));
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Cache-Control','no-store');
    if(req.headers.host!==new URL(DESKTOP).host)return send(403,{});
    const origin=req.headers.origin;
    // Local-only controller. No web pairing, caller-supplied commands, paths,
    // executable names, model overrides or auto-start on page load.
    if(req.url.startsWith('/lab/api/')){
      if((origin && origin!==DESKTOP)||!['same-origin','none',undefined].includes(req.headers['sec-fetch-site']))return send(403,{});
      res.setHeader('Cross-Origin-Resource-Policy','same-origin');
      const url=new URL(req.url,DESKTOP),route=url.pathname.slice('/lab/api/'.length);
      const m=route.match(/^([a-f0-9-]{36})(?:\/(game|draft|stop|review|stop-review|feedback))?$/);
      try{
        if(req.method==='GET'){
          if(route==='list')return send(200,lab.list());
          if(route==='live')return send(200,lab.liveList());
          const stage=route.match(/^([a-f0-9-]{36})\/step\/([1-9][0-9]?)$/);
          if(stage){
            const version=lab.stage(stage[1],stage[2]);
            return version?send(200,{pack:version.pack}):send(404,{});
          }
          if(m?.[2]==='feedback')return send(405,{});
          const screen=route.match(/^([a-f0-9-]{36})\/screen\/([a-f0-9]{64}\.(png|jpeg))$/);
          if(screen){
            const image=lab.screen(screen[1],screen[2]);
            if(!image)return send(404,{});
            res.writeHead(200,{'content-type':'image/'+screen[3]});
            return res.end(image);
          }
          if(!m||m[2]==='stop'||m[2]==='stop-review')return send(404,{});
          if(m[2]==='review'||m[2]==='draft'){
            const result=lab[m[2]](m[1]);
            return send(result?200:404,result||{});
          }
          const state=lab.get(m[1],Math.max(0,Number(url.searchParams.get('since'))||0),m[2]==='game');
          return send(state?200:404,state||{});
        }
        if(req.method!=='POST'||origin!==DESKTOP||req.headers['x-glf-desktop']!=='local'||
          req.headers['content-type']!=='application/json')return send(403,{});
        if(m?.[2]==='stop'){lab.cancel(m[1]);return send(200,{});}
        if(m?.[2]==='stop-review'){lab.stopReview(m[1]);return send(200,{});}
        if(route!=='start'&&m?.[2]!=='feedback')return send(404,{});
        const buf=[];let n=0;
        for await(const chunk of req){n+=chunk.length;if(n>8192)return send(413,{});buf.push(chunk);}
        const body=JSON.parse(Buffer.concat(buf).toString('utf8'));
        if(m?.[2]==='feedback'){
          if(typeof body?.key!=='string'||Object.keys(body).some(k=>!['key','text','watching'].includes(k)))return send(400,{});
          lab.feedback(m[1],body.key,body.text,body.watching);
          return send(202,{key:body.key});
        }
        if(typeof body?.wish!=='string'||body.wish.length>1500||
           Object.keys(body).some(k=>!['wish','from','review','screen','ranked','live'].includes(k))||
           (body.live!==undefined&&(body.live!==true||!body.from||body.review!==undefined))||
           (body.ranked!==undefined&&(typeof body.ranked!=='boolean'||body.review!==true))||
           (body.screen!==undefined&&(typeof body.screen!=='boolean'||body.review!==true))||
           (body.review!==undefined&&(typeof body.review!=='boolean'||body.from!==undefined)))return send(400,{});
        if(body.from!==undefined&&(typeof body.from!=='string'||!body.wish.trim()||
           !/^((?:project|work):[a-z0-9-]{1,48}|run:[0-9a-f-]{36})$/.test(body.from)&&
           !(body.live&&(stepRef.test(body.from)||sampleRef.test(body.from)))))return send(400,{});
        return send(202,{id:lab.create(body.wish,body.from,body.review,body.screen,body.ranked,body.live)});
      }catch(e){return send(400,{why:e.message});}
    }
    if(req.url==='/answer'){
      if(origin!==DESKTOP && origin!==web)return send(403,{});
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      if(req.method==='OPTIONS'){
        res.setHeader('Access-Control-Allow-Methods','POST');
        res.setHeader('Access-Control-Allow-Headers','content-type, x-glf-desktop');
        res.setHeader('Access-Control-Allow-Private-Network','true');
        res.writeHead(204).end();return;
      }
      if(req.method!=='POST'||req.headers['x-glf-desktop']!==(origin===web?access:'local')||
        req.headers['content-type']!=='application/json')return send(403,{});
      let data;
      try{
        const buffer=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>max)return send(413,{why:'作品上下文过大。'});buffer.push(chunk);}
        data=JSON.parse(Buffer.concat(buffer).toString('utf8'));
      }catch{return send(400,{});}
      const messages=data?.messages;
      if(!Array.isArray(messages)||!messages.length||messages.length>32||messages.some(m=>
        !['system','user','assistant'].includes(m?.role)||typeof m.content!=='string')||
        !messages.some(m=>m.role==='user'))return send(400,{});
      if(data.continuation!=null && waiting.get(data.continuation)?.origin!==origin)
        return send(409,{why:'本次创作会话已失效，请重新开始。'});
      if(jobs.size>=3 || (!data.continuation && waiting.size+jobs.size>=6))
        return send(429,{why:'桌面版正在处理其他愿望，请稍后重试。'});
      const job=new AbortController();
      jobs.add(job);
      res.once('close',()=>job.abort());
      const stream=req.headers.accept==='application/x-ndjson';
      const line=data=>JSON.stringify(data)+'\n';
      if(stream)res.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8'});
      const onTrace=stream?event=>{if(!res.destroyed)res.write(line({event}));}:undefined;
      const finish=(status,data)=>{
        if(!res.destroyed)stream?res.end(line(data)):send(status,data);
      };
      let session;
      try{
        if(data.continuation)session=release(data.continuation);
        else if(data.begin===true)session=createSession();
        const answer=await (session?.ask??reply)(messages,{signal:job.signal,onTrace});
        if(session && !res.destroyed){
          const continuation=park(session,origin);
          session=null;
          finish(200,{answer,continuation});
        }else finish(200,{answer});
      }catch(e){finish(502,{why:e.message});}
      finally{session?.close();jobs.delete(job);}
      return;
    }
    if(req.method!=='GET')return send(405,{});
    if(req.url==='/connect')return pairPage(res,access);
    try {
      const route=decodeURIComponent(new URL(req.url,DESKTOP).pathname);
      const file=path.resolve(site,'.'+route+(route.endsWith('/')?'index.html':''));
      if(!file.startsWith(site+path.sep))return send(403,{});
      const st=await fs.stat(file);
      if(!st.isFile())return send(404,{});
      res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream','content-length':st.size});
      createReadStream(file).on('error',()=>res.destroy()).pipe(res);
    }catch{send(404,{});}
  });
  server.cancelAll=()=>{
    lab.close();
    for(const job of jobs)job.abort();
    for(const token of waiting.keys())release(token).close();
  };
  server.on('close',server.cancelAll);
  return server;
}

async function main(){
  await desktopReply([],{probe:true});
  const site=await fs.mkdtemp(path.join(os.tmpdir(),'glf-studio-'));
  const server=desktopServer(site);
  const close=async()=>{
    server.cancelAll();server.closeAllConnections();server.close();
    await fs.rm(site,{recursive:true,force:true});
  };
  try{
    console.log('已连接 Codex 桌面版，正在准备玩法工坊…');
    execFileSync(process.execPath,[fileURLToPath(new URL('platform-build.mjs',import.meta.url)),site],{stdio:['ignore','ignore','inherit']});
    await new Promise((resolve,reject)=>server.once('error',reject).listen(4781,'127.0.0.1',resolve));
    console.log('本机工坊 '+DESKTOP+'/lab/live/　按 Ctrl+C 断开');
    process.once('SIGINT',close);process.once('SIGTERM',close);
  }catch(e){await close();throw e;}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(e=>{console.error(e.code==='EADDRINUSE'?'连接端口已被占用，请检查是否已在运行。':e.message);process.exitCode=1;});
}
