// Turns a choice of game content into an installable .clvg package.
// Runs in the browser, and in Node for the tests.

const text = new TextDecoder();
const utf8 = new TextEncoder();

/** Where every file lives: path -> {pack, at, size}, plus the small versions */
export function indexGame(game) {
  if (game.index) return game.index;
  const normal = new Map(), small = new Map();
  for (const [id, pack] of Object.entries(game.packs)) {
    let at = 0;
    for (const [path, size] of pack.f) {
      (id.endsWith('@small') ? small : normal).set(path, {pack: id, at, size});
      at += size;
    }
  }
  return game.index = {normal, small};
}

const KINDS = ['maps', 'worlds', 'tours', 'skins', 'music', 'sfx', 'voices'];

/**
 * choice: {maps: Set(ids), …one Set per kind, small: bool, own: Map(path -> bytes)}
 * Returns Map(path -> {group, size, from}) for the game's data folder.
 */
export function plan(game, choice) {
  const {normal, small} = indexGame(game);
  const out = new Map(), art = new Set(game.fixed);
  const add = (path, group) => {
    if (out.has(path)) return;
    const from = (choice.small && small.get(path)) || normal.get(path);
    out.set(path, {group, size: from.size, from});
  };
  for (const [path] of game.packs.base.f) add(path, 'base');
  const maps = new Set(choice.maps);
  for (const kind of ['worlds', 'tours'])
    for (const item of game[kind])
      if (choice[kind].has(item.id)) item.m.forEach(m => maps.add(m));
  for (const kind of KINDS) {
    const wanted = kind === 'maps' ? maps : choice[kind];
    for (const item of game[kind]) {
      if (!wanted.has(item.id)) continue;
      item.f.forEach(f => add(f, kind));
      item.d?.forEach(d => art.add(d));
    }
  }
  for (const [path, bytes] of choice.own)
    if (path.endsWith('.map')) artIn(game, bytes).forEach(d => art.add(d));
  for (const [path, bytes] of choice.own)
    out.set(path, {group: 'own', size: bytes.length, bytes});

  // The game will not start without at least one complete album
  if (![...out.keys()].some(p => /^music\/game\/[^/]+\/Music\.txt$/i.test(p)))
    for (const [path] of game.packs.silence.f) add(path, 'base');
  // Nor without a world and a tour, so the smallest of each fills the gap
  for (const kind of ['worlds', 'tours']) {
    if ([...out.keys()].some(p => p.startsWith(kind + '/') && /^[^/]+\/[^/]+\.txt$/.test(p))) continue;
    const least = game[kind].reduce((a, b) =>
      b.f.length + b.m.length < a.f.length + a.m.length ? b : a);
    [...least.f, ...least.m].forEach(f => add(f, 'base'));
    for (const id of least.m) game.maps.find(m => m.id === id).d.forEach(d => art.add(d));
    least.d.forEach(d => art.add(d));
  }
  for (const d of art) game.art[d]?.forEach(f => add(f, 'maps'));

  // Saved details of the maps, so that the game starts faster
  const names = new Set([...out.keys()]
    .filter(p => /^maps\/[^/]+\.map$/.test(p) && !choice.own.has(p)).map(shortName));
  const rows = game.summary.split('\n').filter(l => names.has(l.split(',')[0]));
  if (rows.length) {
    const bytes = Uint8Array.from(rows.join('\n') + '\n', c => c.charCodeAt(0));
    out.set('maps/cache/mapsummary.txt', {group: 'base', size: bytes.length, bytes});
  }
  return out;
}

export function shortName(path) {
  let n = path.split('/').pop().slice(0, -4);
  n = n.slice(n.indexOf('_') + 1);
  return n.replace(/^[a-z]/, c => c.toUpperCase());
}

/** Tilesets and backgrounds that a map file names */
export function artIn(game, bytes) {
  const s = Array.from(bytes, c => String.fromCharCode(c)).join('');
  return Object.keys(game.art).filter(d => s.includes(d.slice(2) + '\0'));
}

/** Space used on the console, where files take up whole 4 KB blocks */
export const onDisk = size => Math.ceil(size / 4096) * 4096;

/** Which packs a plan needs, and how much there is to download */
export function packsFor(game, files) {
  const ids = new Set(['root']);
  for (const f of files.values()) if (f.from) ids.add(f.from.pack);
  return [...ids];
}

async function fetchPack(url, cache, progress) {
  if (cache.has(url)) return cache.get(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not download ${url} (${res.status})`);
  const counted = res.body.pipeThrough(new TransformStream({
    transform(chunk, c) { progress(chunk.length); c.enqueue(chunk); }
  }));
  const bytes = new Uint8Array(await new Response(
    counted.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  cache.set(url, bytes);
  return bytes;
}

function tarHeader(name, size, dir, time) {
  const h = new Uint8Array(512);
  const put = (at, v) => h.set(typeof v === 'string' ? utf8.encode(v) : v, at);
  const oct = (at, len, n) => put(at, n.toString(8).padStart(len - 1, '0') + '\0');
  put(0, name.subarray(0, 100));
  oct(100, 8, 0o777); oct(108, 8, 0); oct(116, 8, 0);
  oct(124, 12, size); oct(136, 12, time);
  put(148, '        ');
  put(156, dir);
  put(257, 'ustar  \0'); put(265, 'root'); put(297, 'root');
  put(148, h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ');
  return h;
}

function* tarEntry(path, bytes, type, time) {
  const name = utf8.encode(path);
  if (name.length > 100) {   // GNU long name record
    const long = new Uint8Array(name.length + 1);
    long.set(name);
    yield tarHeader(utf8.encode('././@LongLink'), long.length, 'L', 0);
    yield long;
    if (long.length % 512) yield new Uint8Array(512 - long.length % 512);
  }
  yield tarHeader(name, bytes.length, type, time);
  if (bytes.length) yield bytes;
  if (bytes.length % 512) yield new Uint8Array(512 - bytes.length % 512);
}

/** Makes the package. Returns a Blob. */
export async function build(game, files, {base = '', cache = new Map(), onDownload = () => {}, onPack = () => {}} = {}) {
  const data = {};
  for (const id of packsFor(game, files)) {
    const pack = game.packs[id];
    data[id] = await fetchPack(base + pack.u, cache, onDownload);
    const want = pack.f.reduce((a, [, n]) => a + n, 0);
    if (data[id].length !== want) {
      cache.delete(base + pack.u);
      throw new Error(`${pack.u} is incomplete`);
    }
  }
  const all = new Map();
  let at = 0;
  for (const [path, size] of game.packs.root.f) {
    all.set(path, data.root.subarray(at, at + size));
    at += size;
  }
  for (const [path, f] of files)
    all.set(`${game.dir}/${path}`, f.bytes ||
      data[f.from.pack].subarray(f.from.at, f.from.at + f.size));

  const dirs = new Set();
  for (const path of all.keys())
    for (let i = path.indexOf('/'); i > 0; i = path.indexOf('/', i + 1))
      dirs.add(path.slice(0, i));
  const inside = n => n.includes('/') || dirs.has(n);
  const order = [...dirs, ...all.keys()].sort((a, b) =>
    inside(a) - inside(b) || (a < b ? -1 : a > b ? 1 : 0));

  function* tar() {
    let done = 0;
    for (const path of order) {
      if (dirs.has(path)) yield* tarEntry(path + '/', new Uint8Array(0), '5', game.stamp);
      else yield* tarEntry(path, all.get(path), '0', game.stamp);
      onPack(++done / order.length);
    }
    yield new Uint8Array(10240);
  }
  const parts = tar();
  const stream = new ReadableStream({
    pull(c) {
      const {value, done} = parts.next();
      done ? c.close() : c.enqueue(value);
    }
  });
  const blob = await new Response(stream.pipeThrough(new CompressionStream('gzip'))).blob();
  return new Blob([blob], {type: 'application/octet-stream'});
}

// ---------------------------------------------------------------------------
// The user's own files

/** Reads a zip file: [[path, bytes]] */
export async function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  const out = [];
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('damaged zip file');
    const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true);
    const packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
    const nl = v.getUint16(at + 28, true), xl = v.getUint16(at + 30, true);
    const cl = v.getUint16(at + 32, true), start = v.getUint32(at + 42, true);
    const raw = bytes.subarray(at + 46, at + 46 + nl);
    const name = (flags & 0x800 ? text : new TextDecoder('latin1')).decode(raw).replace(/\\/g, '/');
    at += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    if (flags & 1) throw new Error('the zip file has a password');
    if (method !== 0 && method !== 8) throw new Error('unsupported kind of zip file');
    if (size > 200e6) throw new Error(`${name} is too large`);
    const from = start + 30 + v.getUint16(start + 26, true) + v.getUint16(start + 28, true);
    const body = bytes.subarray(from, from + packed);
    out.push([name, method === 0 ? body.slice() : new Uint8Array(await new Response(
      new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())]);
  }
  return out;
}

export function imageSize(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  if (b.length > 24 && v.getUint32(0) === 0x89504e47) return [v.getUint32(16), v.getUint32(20)];
  if (b.length > 26 && b[0] === 0x42 && b[1] === 0x4d)
    return [v.getInt32(18, true), Math.abs(v.getInt32(22, true))];
  return null;
}

/** 24-bit BMP from RGBA pixels, with transparent parts in the game's magenta */
export function toBmp(w, h, rgba) {
  const row = Math.ceil(w * 3 / 4) * 4;
  const b = new Uint8Array(54 + row * h), v = new DataView(b.buffer);
  b[0] = 0x42; b[1] = 0x4d;
  v.setUint32(2, b.length, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true);
  v.setInt32(18, w, true); v.setInt32(22, h, true);
  v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4, d = 54 + (h - 1 - y) * row + x * 3;
      const [r, g, bl] = rgba[s + 3] < 128 ? [255, 0, 255] : rgba.subarray(s, s + 3);
      b[d] = bl; b[d + 1] = g; b[d + 2] = r;
    }
  return b;
}

const TOP = /^(maps|worlds|tours|music|sfx|gfx|filters)$/i;
const TYPES = /\.(map|png|bmp|ogg|wav|txt|tls)$/i;

/**
 * Works out where add-on files belong in the game's folder.
 * list: [[path, bytes]]. png2bmp converts a PNG skin.
 * Returns {files: [[path, bytes, kind]], skipped: [[path, reason]]}
 */
export async function sortFiles(list, png2bmp) {
  const files = [], skipped = [];
  list = list.filter(([p]) => !/(^|\/)(__MACOSX|\.|Thumbs\.db|desktop\.ini)/i.test(p) && !p.includes('..'));
  const parent = p => p.split('/').slice(0, -1).join('/');
  const last = p => p.split('/').pop();
  const by = new Map();
  for (const [p, b] of list) by.set(parent(p), [...(by.get(parent(p)) || []), [last(p).toLowerCase(), b]]);
  const has = (dir, name) => by.get(dir)?.find(([n]) => n === name)?.[1];
  // What each folder is, judged by what it holds
  const role = dir => {
    const name = last(dir) || 'My pack';
    if (has(dir, 'tileset.tls')) return ['gfx/packs/Classic/tilesets/' + name, 'tileset'];
    const track = has(dir, 'music.txt');
    if (track) return /\[(grass|sleep|bonus house)\]/i.test(text.decode(track))
      ? ['music/world/' + name, 'world music'] : ['music/game/' + name, 'music'];
    if (has(dir, 'jump.wav') || has(dir, 'coin.wav')) return ['sfx/packs/' + name, 'sounds'];
    return null;
  };
  for (const [path, bytes] of list) {
    const parts = path.split('/'), name = parts.at(-1), dir = parent(path);
    if (name === 'smw_input_custom.cfg') { files.push([name, bytes, 'controller layout']); continue; }
    if (!TYPES.test(name)) {
      const e = name.split('.').pop().toLowerCase();
      skipped.push([path, /^(spc|xm|it|mod|mp3|pttune)$/.test(e) ? 'the game only plays .ogg music'
        : /^(7z|rar)$/.test(e) ? 'unpack it first, or use a .zip' : 'not used by the game']);
      continue;
    }
    // Packs laid out like the game's own folder keep that layout
    const top = parts.findIndex((p, i) => i < parts.length - 1 && TOP.test(p));
    let to = null, kind = '';
    const size = /\.(png|bmp)$/i.test(name) ? imageSize(bytes) : null;
    const skin = size && size[0] === 192 && size[1] === 32;
    let up = dir, r = role(dir);
    while (!r && up) { up = parent(up); r = role(up); }
    if (skin && !/modeskins/i.test(path)) { to = 'gfx/skins/' + name; kind = 'skin'; }
    else if (top >= 0) {
      to = [parts[top].toLowerCase(), ...parts.slice(top + 1)].join('/');
      kind = {maps: 'map', worlds: 'world', tours: 'tour', music: 'music', sfx: 'sounds'}[parts[top].toLowerCase()] || 'graphics';
    }
    else if (r) { to = r[0] + path.slice(up.length ? up.length : -1).replace(/^\/?/, '/'); kind = r[1]; }
    else if (/\.map$/i.test(name)) { to = 'maps/' + name; kind = 'map'; }
    else if (size && size[0] === 640 && size[1] === 480 && /\.png$/i.test(name)) {
      to = 'gfx/packs/Classic/backgrounds/' + name; kind = 'background';
    }
    if (!to) {
      skipped.push([path, size ? 'not the size of a skin (192 × 32) or background (640 × 480)'
        : /\.ogg$/i.test(name) ? 'music needs a Music.txt track list next to it' : 'could not tell where it goes']);
      continue;
    }
    to = to.replace(/\.(map|bmp|png|ogg|wav|txt|tls)$/i, e => e.toLowerCase());
    if (/^gfx\/skins\/.*\.png$/.test(to)) {
      if (!png2bmp) { skipped.push([path, 'could not be converted']); continue; }
      try { files.push([to.slice(0, -3) + 'bmp', await png2bmp(bytes), 'skin']); }
      catch { skipped.push([path, 'the picture could not be read']); }
      continue;
    }
    files.push([to, bytes, kind]);
  }
  return {files, skipped};
}
