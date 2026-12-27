// Targeted WebGL check for 16-bit drawing. Serve the play/ directory from
// scene-study locally. Exercise the shipped modules without booting a level.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = new URL(process.argv[2] || 'http://127.0.0.1:4600/play/');
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if (m.type()==='error') errors.push(m.text());});
  await page.route('**/boot.js',route=>route.fulfill({contentType:'text/javascript',body:''}));
  url.searchParams.set('keep', ''); // the canvas is read after the frame
  await page.goto(url.href);
  const report=await page.evaluate(async()=>{
    const T=await import('three'), {drawingPass}=await import('./drawing.js');
    const renderer=new T.WebGLRenderer(), gl=renderer.getContext(), scene=new T.Scene();
    const camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
    camera.position.z=2;
    const width=384,height=216, data=new Uint8Array(width*height*4);
    for(let y=0;y<height;y++) for(let x=0;x<width;x++){
      data.set([x*3+y,y*5+x,x*7-y,255],(y*width+x)*4);
    }
    const map=new T.DataTexture(data,width,height);
    map.wrapS=T.RepeatWrapping; map.needsUpdate=true;
    scene.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map})));
    const label=new T.Mesh(new T.PlaneGeometry(.25,.25),new T.MeshBasicMaterial({color:0xff0000}));
    const pass=drawingPass(renderer,scene,false,[],label), hero={root:new T.Group()};
    const read=(w,h,z)=>{
      renderer.setSize(w,h);
      label.visible=z!=null;
      label.position.z=z||0;
      pass.draw('retro',camera,hero);
      const raw=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,raw);
      return new Uint32Array(raw.buffer);
    };
    const original=read(width,height), rows=[];
    for (const [w,h,offset] of [[960,540,0],[1366,768,0],[960,540,1]]) {
      map.offset.x=offset/width;
      const picture=read(w,h);
      let different=0;
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        const sx=(Math.floor((x+.5)*width/w)+offset)%width;
        const sy=Math.floor((y+.5)*height/h);
        if(original[sy*width+sx]!==picture[y*w+x]) different++;
      }
      const centre=Math.floor(h/2)*w+Math.floor(w/2);
      rows.push({w,h,offset,different,hidden:read(w,h,-.5)[centre]===picture[centre],
        visible:read(w,h,.5)[centre]!==picture[centre]});
    }
    pass.release(); renderer.dispose();
    return {colours:new Set(original).size,rows};
  });
  console.log(report);
  assert.deepEqual(errors,[]);
  assert.ok(report.colours>30 && report.colours<=64);
  for(const row of report.rows) {
    assert.equal(row.different,0);
    assert.ok(row.hidden && row.visible);
  }
} finally { await browser.close(); }
