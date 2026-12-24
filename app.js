import {plan, build, packsFor, onDisk, unzip, sortFiles, toBmp} from './build.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const mb = n => n < 0.95e6 ? Math.ceil(n / 1000) + ' KB' : (n / 1e6).toFixed(n < 9.95e6 ? 1 : 0) + ' MB';
const KINDS = ['maps', 'worlds', 'tours', 'skins', 'music', 'sfx', 'voices'];
const GROUPS = [
  ['maps', 'Maps and scenery', 'maps'], ['worlds', 'Worlds and tours', 'worlds'],
  ['tours', '', 'worlds'], ['skins', 'Skins', 'skins'], ['music', 'Music', 'music'],
  ['sfx', 'Sounds and voices', 'sounds'], ['voices', '', 'sounds'],
  ['own', 'Your files', 'own'], ['base', 'The game itself', 'base'],
];
const TABS = [
  ['maps', 'Maps'], ['worlds', 'Worlds and tours'], ['skins', 'Skins'],
  ['music', 'Music'], ['sounds', 'Sounds'], ['own', 'Your files'],
];
const catalog = await (await fetch('catalog.json', {cache: 'no-cache'})).json().catch(() => {
  $('panel').textContent = 'The list of content did not load. Reload the page to try again.';
});

// ---- What is chosen, for each game -----------------------------------------
const states = {};
const cache = new Map();
let current = 'smw', tab = 'maps', files, busy = false;
const filter = {maps: {q: '', a: ''}, skins: {q: '', a: ''}};

const set = (g, kind, test = () => true) => new Set(g[kind].filter(test).map(i => i.id));
const PRESETS = {
  small: ['Small', g => ({
    maps: set(g, 'maps'), worlds: new Set(), tours: set(g, 'tours'),
    skins: set(g, 'skins'), music: set(g, 'music', i => i === g.music[0] || i.id === 'music/world' && hasSmall(g)),
    sfx: set(g, 'sfx', i => i === g.sfx[0]), voices: new Set(), small: hasSmall(g)})],
  release: ['Same as the release', g => ({
    ...Object.fromEntries(KINDS.map(k => [k, set(g, k, i => i.r !== false)])), small: false})],
  all: ['Everything', g => ({
    ...Object.fromEntries(KINDS.map(k => [k, set(g, k)])), small: false})],
};
const hasSmall = g => Object.keys(g.packs).some(p => p.endsWith('@small'));

function load(id) {
  const g = catalog[id], s = {...PRESETS.release[1](g), own: new Map(), skipped: []};
  try {
    const old = JSON.parse(localStorage.getItem('clvg-' + id));
    if (old) {
      for (const k of KINDS) s[k] = set(g, k, i => old[k].includes(i.id));
      s.small = old.small && hasSmall(g);
    }
  } catch { /* no saved choice */ }
  return s;
}
function save() {
  const s = states[current];
  try {
    localStorage.setItem('clvg-' + current, JSON.stringify(
      {...Object.fromEntries(KINDS.map(k => [k, [...s[k]]])), small: s.small}));
    localStorage.setItem('clvg-game', current);
  } catch { /* private window */ }
}
const total = f => [...f.values()].reduce((a, x) => a + onDisk(x.size), 0);
const sizeOf = (g, item, small) => {
  const files = plan.sizes ??= new Map(), key = g.code + item.id + small;
  if (!files.has(key)) {
    const {normal, small: s} = g.index;
    files.set(key, item.f.reduce((a, p) => a + onDisk(((small && s.get(p)) || normal.get(p)).size), 0));
  }
  return files.get(key);
};

// ---- The package panel -----------------------------------------------------
function refresh() {
  const g = catalog[current], s = states[current];
  files = plan(g, s);
  const sums = {};
  for (const f of files.values()) {
    const c = GROUPS.find(x => x[0] === f.group)[2];
    sums[c] = (sums[c] || 0) + onDisk(f.size);
  }
  const sum = Object.values(sums).reduce((a, b) => a + b, 0);
  $('size').textContent = mb(sum);
  const shown = GROUPS.filter(x => x[1] && sums[x[2]]);
  $('bar').replaceChildren(...shown.map(([, , c]) => {
    const i = el('i');
    i.style.cssText = `flex:${sums[c]} 0 0;background:var(--c-${c})`;
    return i;
  }));
  $('key').replaceChildren(...shown.map(([, name, c]) => {
    const i = el('i');
    i.style.background = `var(--c-${c})`;
    return el('li', {}, i, el('span', {textContent: name}), el('output', {textContent: mb(sums[c])}));
  }));
  for (const b of $('presets').children) {
    const p = PRESETS[b.dataset.id][1](g);
    b.setAttribute('aria-pressed', p.small === s.small && KINDS.every(k =>
      p[k].size === s[k].size && [...p[k]].every(x => s[k].has(x))));
  }
  for (const b of $('tabs').children) {
    const n = {maps: s.maps.size, worlds: s.worlds.size + s.tours.size, skins: s.skins.size,
      music: s.music.size, sounds: s.sfx.size + s.voices.size, own: s.own.size}[b.dataset.id];
    b.lastChild.textContent = n;
  }
  check();
  save();
}

function check() {
  if (busy) return;
  const has = re => [...files.keys()].some(p => re.test(p));
  const problem = !has(/^maps\/[^/]+\.map$/) ? 'Choose at least one map.'
    : !has(/^gfx\/skins\/[^/]+\.bmp$/) ? 'Choose at least one skin.'
    : !has(/^sfx\/packs\//) ? 'Choose at least one sound pack.' : '';
  $('get').disabled = !!problem;
  say(problem, !!problem);
}
function say(message, bad = false) {
  $('status').textContent = message;
  $('status').className = 'status' + (bad ? ' bad' : busy ? ' busy' : '');
}

$('get').onclick = async () => {
  const g = catalog[current], list = files;
  const need = packsFor(g, list).filter(p => !cache.has(g.packs[p].u));
  const size = need.reduce((a, p) => a + g.packs[p].z, 0);
  let got = 0, shown = 0;
  busy = true;
  $('get').disabled = true;
  try {
    const blob = await build(g, list, {
      cache,
      onDownload(n) {
        got += n;
        if (Date.now() - shown > 100) { shown = Date.now(); say(`Fetching ${mb(got)} of ${mb(size)}`); }
      },
      onPack(x) {
        if (Date.now() - shown > 100) { shown = Date.now(); say(`Packing, ${Math.round(x * 100)}% done`); }
      },
    });
    const a = el('a', {href: URL.createObjectURL(blob), download: g.code + '.clvg'});
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    busy = false;
    check();
    say(`${g.code}.clvg is ready (${mb(blob.size)}). Delete the old version from hakchi2 CE, then drag this in.`);
  } catch (e) {
    console.error(e);
    busy = false;
    check();
    say(`The package was not made. ${e.message}. Check your connection and try again.`, true);
  }
};

// ---- The lists -------------------------------------------------------------
function toggle(kind, id, on) {
  on ? states[current][kind].add(id) : states[current][kind].delete(id);
  refresh();
}
const fold = s => s.toLowerCase();

function wall(kind, what) {
  const g = catalog[current], s = states[current], f = filter[kind];
  const skins = kind === 'skins', rows = Math.ceil((skins ? g.skins.length : g.previews) / 20);
  const tally = new Map();
  for (const i of g[kind]) tally.set(i.a, (tally.get(i.a) || 0) + 1);
  const grid = el('div', {className: 'wall ' + kind});
  const shown = () => g[kind].filter(i => (!f.a || i.a === (f.a === '?' ? '' : f.a)) &&
    fold(i.n + ' ' + i.a).includes(fold(f.q)));
  const draw = () => {
    const list = shown();
    grid.replaceChildren(...list.map(i => {
      const pic = el('span', {className: 'pic'});
      if (i.i >= 0) {
        pic.style.backgroundImage = `url(${current}-${kind}.${skins ? 'png' : 'webp'})`;
        pic.style.backgroundPosition = `${i.i % 20 / 19 * 100}% ${rows > 1 ? Math.floor(i.i / 20) / (rows - 1) * 100 : 0}%`;
      }
      const box = el('input', {type: 'checkbox', checked: s[kind].has(i.id)});
      box.onchange = () => toggle(kind, i.id, box.checked);
      return el('label', {className: 'tile'}, box, pic, el('span', {className: 'tick', textContent: '✓'}),
        el('span', {textContent: i.n}), el('small', {textContent: i.a}));
    }));
    if (!list.length) grid.append(el('p', {className: 'note', textContent: `No ${what} match your search.`}));
  };
  const search = el('input', {type: 'search', placeholder: `Search ${what}`, value: f.q, ariaLabel: `Search ${what}`});
  search.oninput = () => { f.q = search.value; draw(); };
  const by = el('select', {ariaLabel: 'Author'}, el('option', {value: '', textContent: 'All authors'}),
    ...[...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([a, n]) => el('option', {value: a || '?', textContent: `${a || 'Not named'} (${n})`})));
  by.value = tally.has(f.a) || f.a === '?' ? f.a : (f.a = '');
  by.onchange = () => { f.a = by.value; draw(); };
  const mark = on => {
    for (const i of shown()) on ? s[kind].add(i.id) : s[kind].delete(i.id);
    draw();
    refresh();
  };
  draw();
  return [el('div', {className: 'tools'}, search, by,
    el('button', {className: 'plain', textContent: 'Select shown', onclick: () => mark(true)}),
    el('button', {className: 'plain', textContent: 'Clear shown', onclick: () => mark(false)})), grid];
}

function rows(kind, describe) {
  const g = catalog[current], s = states[current];
  return el('ul', {className: 'rows'}, ...g[kind].map(i => {
    const box = el('input', {type: 'checkbox', checked: s[kind].has(i.id)});
    box.onchange = () => toggle(kind, i.id, box.checked);
    return el('li', {}, el('label', {}, box, el('span', {}, el('b', {textContent: i.n}),
      el('small', {textContent: describe(i)})), el('output', {textContent: mb(sizeOf(g, i, s.small))})));
  }));
}
const note = textContent => el('p', {className: 'note', textContent});
const h2 = textContent => el('h2', {textContent});
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

const PANELS = {
  maps: () => wall('maps', 'maps'),
  skins: () => wall('skins', 'skins'),
  worlds: () => [
    h2('Worlds'), note('Boards to travel across, with a battle at every stop. The maps they use come along. If you choose none, a small one is included because the game needs it.'),
    rows('worlds', i => [i.a && `By ${i.a}`, count(i.c, 'stage')].filter(Boolean).join(', ')),
    h2('Tours'), note('Ready-made series of matches. They bring their maps too.'),
    rows('tours', i => count(i.c, 'match').replace('matchs', 'matches')),
  ],
  music: () => {
    const g = catalog[current], s = states[current], out = [];
    if (hasSmall(g)) {
      const seg = el('div', {className: 'seg', role: 'radiogroup', ariaLabel: 'Music quality'},
        ...[[false, 'Original quality'], [true, 'Smaller files']].map(([v, t]) => {
          const r = el('input', {type: 'radio', name: 'q', checked: s.small === v});
          r.onchange = () => { s.small = v; refresh(); show(); document.querySelector('.seg :checked').focus(); };
          return el('label', {}, r, t);
        }));
      out.push(seg);
    }
    out.push(note('You can switch between albums in the game’s sound options. With none chosen, the game plays without music.'),
      rows('music', i => i.id === 'music/world' ? `${count(i.c, 'song')} for the world boards`
        : i.o ? `${count(i.c, 'song')} that belong to certain maps` : count(i.c, 'song')));
    return out;
  },
  sounds: () => {
    const g = catalog[current], out = [h2('Sound effects'), rows('sfx', i => count(i.c, 'sound'))];
    if (g.voices.length) out.push(h2('Announcers'), note('Voices that call out the start and end of a match.'), rows('voices', i => count(i.c, 'clip')));
    return out;
  },
  own: () => {
    const s = states[current];
    const pick = (dir) => {
      const i = el('input', {type: 'file', multiple: true, webkitdirectory: dir});
      i.onchange = () => take([...i.files].map(f => [f.webkitRelativePath || f.name, f]));
      i.click();
    };
    const drop = el('div', {className: 'drop'},
      el('p', {}, 'Drop add-ons here: maps, skins, music, sound packs, tilesets, backgrounds or a .zip with any of them.'),
      el('button', {className: 'plain', textContent: 'Choose files', onclick: () => pick(false)}),
      el('button', {className: 'plain', textContent: 'Choose a folder', onclick: () => pick(true)}));
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = async e => {
      e.preventDefault();
      drop.classList.remove('over');
      take(await dropped(e.dataTransfer));
    };
    const link = el('p', {className: 'note'}, 'Players have shared add-ons at ',
      el('a', {href: 'https://smwstuff.net/', textContent: 'smwstuff.net'}),
      ' for years. Skins in PNG format are converted for you. Added files last until you close or reload this page.');
    const out = [link, drop];
    if (s.own.size) {
      const kinds = new Map();
      for (const [p, b] of s.own) {
        const k = b.kind;
        kinds.set(k, [...(kinds.get(k) || []), p]);
      }
      out.push(h2('Added'), el('ul', {className: 'found'}, ...[...kinds].flatMap(([k, ps]) =>
        (ps.length > 12 ? [`${ps.length} files`] : ps.map(p => p.split('/').slice(-2).join('/')))
          .map(p => el('li', {}, el('span', {textContent: p}), el('span', {textContent: k}))))),
      el('button', {className: 'plain', textContent: 'Remove all added files', onclick: () => {
        s.own.clear(); s.skipped = []; refresh(); show();
      }}));
    }
    if (s.skipped.length) {
      const list = s.skipped.slice(0, 40);
      out.push(el('h2', {textContent: 'Left out', style: 'margin-top:1.5rem'}), el('ul', {className: 'found'},
        ...list.map(([p, why]) => el('li', {}, el('span', {textContent: p}), el('span', {textContent: why}))),
        ...(s.skipped.length > 40 ? [el('li', {textContent: `and ${s.skipped.length - 40} more`})] : [])));
    }
    return out;
  },
};

// ---- Adding files ----------------------------------------------------------
async function dropped(data) {
  const out = [];
  const walk = async (entry, path) => {
    if (entry.isFile) out.push([path + entry.name, await new Promise((y, n) => entry.file(y, n))]);
    else {
      const reader = entry.createReader();
      for (;;) {
        const part = await new Promise((y, n) => reader.readEntries(y, n));
        if (!part.length) break;
        for (const e of part) await walk(e, path + entry.name + '/');
      }
    }
  };
  const entries = [...data.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...data.files].map(f => [f.name, f]);
  for (const e of entries) await walk(e, '');
  return out;
}

async function pngSkin(bytes) {
  const pic = await createImageBitmap(new Blob([bytes], {type: 'image/png'}),
    {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
  const c = el('canvas', {width: pic.width, height: pic.height}), x = c.getContext('2d');
  x.drawImage(pic, 0, 0);
  return toBmp(c.width, c.height, x.getImageData(0, 0, c.width, c.height).data);
}

async function take(list) {
  const g = catalog[current], s = states[current], flat = [], skipped = [];
  for (const [path, file] of list) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.zip$/i.test(path)) {
        const pack = path.split('/').pop().slice(0, -4);
        for (const [p, b] of await unzip(bytes)) flat.push([pack + '/' + p, b]);
      } else flat.push([path, bytes]);
    } catch (e) { skipped.push([path, e.message]); }
  }
  const sorted = await sortFiles(flat, pngSkin);
  for (const [p, b, kind] of sorted.files) { b.kind = kind; s.own.set(p, b); }
  s.skipped = [...skipped, ...sorted.skipped];
  if (sorted.files.length) refresh();
  show();
}
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => e.preventDefault());

// ---- Start -----------------------------------------------------------------
function show() {
  for (const b of $('tabs').children) {
    b.setAttribute('aria-selected', b.dataset.id === tab);
    b.tabIndex = b.dataset.id === tab ? 0 : -1;
  }
  $('panel').setAttribute('aria-labelledby', 'tab-' + tab);
  $('panel').replaceChildren(...PANELS[tab]());
}
function open(id) {
  current = id;
  states[id] ??= load(id);
  const g = catalog[id];
  $('presets').replaceChildren(...Object.entries(PRESETS).map(([k, [name, make]]) => {
    const b = el('button', {}, name, el('span', {textContent: mb(total(plan(g, {...make(g), own: new Map()})))}));
    b.dataset.id = k;
    b.onclick = () => { Object.assign(states[current], make(g)); refresh(); show(); };
    return b;
  }));
  refresh();
  show();
}
$('tabs').append(...TABS.map(([id, name]) => {
  const b = el('button', {id: 'tab-' + id, onclick: () => { tab = id; show(); }}, name, el('small'));
  b.setAttribute('role', 'tab');
  b.setAttribute('aria-controls', 'panel');
  b.dataset.id = id;
  b.onkeydown = e => {
    const next = {ArrowRight: b.nextSibling, ArrowLeft: b.previousSibling}[e.key];
    if (next) { next.click(); next.focus(); }
  };
  return b;
}));
try { current = catalog[localStorage.getItem('clvg-game')] ? localStorage.getItem('clvg-game') : 'smw'; } catch { /* private window */ }
$('games').append(...Object.entries(catalog).map(([id, g]) => {
  const r = el('input', {type: 'radio', name: 'game', checked: id === current});
  r.onchange = () => { filter.maps = {q: '', a: ''}; filter.skins = {q: '', a: ''}; open(id); };
  return el('label', {}, r, el('img', {src: `${id}-box.png`, alt: ''}), el('span', {textContent: g.name}));
}));
open(current);
