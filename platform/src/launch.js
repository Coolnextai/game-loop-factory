// A stable entry for static hosts which cache the HTML and scripts separately.
// Check only the small build stamp, once at open. Never reload a running game.
(() => {
  const script = document.currentScript;
  const { entry, style } = script.dataset;
  async function start() {
    const r = await fetch(new URL('build.json', script.src), { cache: 'no-store' });
    if (!r.ok) throw new Error('读不到版本信息');
    const b = await r.json();
    if (!b.commit || !b.built) throw new Error('版本信息不完整');
    const file = (name) => new URL(name + '?v=' + encodeURIComponent(b.commit + '-' + b.built), document.baseURI).href;
    if (entry === 'boot.js' && b.runtime?.integrity) {
      const hint = document.createElement('link');
      hint.rel = 'preload'; hint.as = 'fetch'; hint.crossOrigin = 'anonymous';
      hint.href = file(b.runtime.file); hint.integrity = b.runtime.integrity;
      hint.fetchPriority = 'high';
      document.head.append(hint);
    }
    for (const sheet of style ? style.split(' ') : []) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = file(sheet);
      document.head.append(css);
    }
    await import(file(entry));
  }
  start().catch((e) => {
    const message = document.querySelector('#boot, #root, #say') || document.body.appendChild(document.createElement('p'));
    message.textContent = '页面加载失败，请刷新再试。' + e.message;
    message.className = 'err';
  });
})();
