import {createHash} from 'node:crypto';

// The work index is fetched fresh, but browsers can still reuse the previous
// viewer. Version the viewer's own static imports before hashing its entry.
export function labAssets({html,app,trace,player,style}){
  const link=(file,source)=>'./'+file+'?v='+createHash('sha256').update(source).digest('hex').slice(0,16);
  const script=app.replace("'./trace.js'","'"+link('trace.js',trace)+"'")
    .replace("'./player.mjs'","'"+link('player.mjs',player)+"'");
  const page=html.replace('./app.js',link('app.js',script))
    .replace('./style.css',link('style.css',style));
  return {page,script};
}
