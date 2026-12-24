// The same row reflects both the quote and the reason it is unavailable.
const glyphs={
  bed:'M3 5v15M3 16h18v4m0-4v-5H10v5M4 12h5V9H4',
  camp:'M4 21l16-5M4 16l16 5M12 15c-7-1-6-7-3-9v3c3-1 3-4 3-7 7 6 9 12 0 13Z',
  road:'M4 21 10 3h4l6 18M12 6v2m0 3v2m0 4v3',
  heart:'M12 21 3 12C-2 3 8 0 12 7c4-7 14-4 9 5Z M12 9v7m-3-3.5h6',
  drill:'M3 17 12 21 21 17 12 13Z M3 17v-3m18 3v-3M8 15V5l6 2.5L8 10M16 15v-3',
  leaf:'M4 20 16 8M6 18C1 10 11 5 21 3c-1 10-5 18-15 15Z',
  repair:'m4 20 9-10c-2-4 1-8 6-7l-4 4 2 2 4-4c2 6-3 9-7 7l-8 10Z',
  upgrade:'M12 2 21 6v6c0 4-4 8-9 10C7 20 3 16 3 12V6Z M8 12l4-4 4 4m-4-4v9'
};
export function serviceCard(c,esc){
  const draw=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+glyphs[k]+'"/></svg>';
  const rows=c.options.map((o,i)=>{
    const glyph=glyphs[o.symbol||o.id];
    return `<button data-i="${i}" ${o.blocked?'disabled':''}>${glyph?draw(o.symbol||o.id):''}
      <b>${esc(o.name)}</b><strong>${esc(o.price||'')}</strong>
      <span>${esc(o.text)}</span>${o.blocked?'<em>'+esc(o.blocked)+'</em>':''}</button>`;
  }).join('');
  return `<header><div><small>${esc(c.kicker)}</small><h2>${esc(c.title)}</h2></div><strong>${esc(c.balance)}</strong></header>
    ${c.meter?`<label>耐久 <span class="service-life" role="meter" aria-label="营火耐久" aria-valuenow="${c.meter[0]}" aria-valuemin="0" aria-valuemax="${c.meter[1]}" style="--life:${100*c.meter[0]/c.meter[1]}%"></span> ${c.meter.join(' / ')}</label>`:''}
    ${c.about?'<output>'+esc(c.about)+'</output>':''}
    ${rows}<button class="skip" data-skip>${esc(c.skip)}</button>`;
}
