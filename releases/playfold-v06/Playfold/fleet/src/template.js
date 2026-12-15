// Project files can change rules, never scripts or markup.
export function html(assets, app, spec) {
  const code =
    (spec ? 'window.__PF_BLUEPRINT__=' + JSON.stringify(spec).replaceAll('<', '\\u003c') + ';' : '') + app
  return assets.template
    .replace('/* STYLE */', () => assets.style)
    .replace('/* APP */', () => code.replace(/<\/script/gi, '<\\/script'))
    .replace('{{$jupiter}}', () => assets.gas)
    .replace('{{$milkyway}}', () => assets.sky)
    .replace('<!-- THIRD_PARTY -->', () => '<!--\n' + assets.rights + '\n-->')
}
export function embed(assets, root) {
  const template = assets.template.split('<body>')[1].split('<script>')[0]
  const style = assets.style
    .replaceAll(':root', '#bridge')
    .replace('body,html{', '#bridge{')
    .replace(
      /@media(\((?:min|max)-[^{}]+)\{/g,
      (_, q) => '@container fleet ' + q.replaceAll('),(', ') or (') + '{',
    )
    .replace(/([\d.]+)vw/g, '$1cqw')
    .replace(/([\d.]+)vh/g, '$1cqh')
  root.innerHTML =
    '<style>' +
    style +
    ':host{display:block;container:fleet / size;isolation:isolate;overflow:hidden}#bridge{position:relative}#loading{position:absolute}</style>' +
    template.replace('{{$jupiter}}', () => assets.gas).replace('{{$milkyway}}', () => assets.sky)
}
