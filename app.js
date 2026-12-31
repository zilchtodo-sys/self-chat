(() => {
const module = {};
const require = () => window.obsidian;
const { Plugin, TextFileView, Modal, Setting, Menu, Notice, setIcon, normalizePath, requestUrl, ItemView, loadPdfJs, Platform } = require('obsidian');

const VIEW = 'self-chat-view';
const HOME = 'self-chat-home';
const EXT = 'selfchat';
const palettes = () => ({
  light: { bg: '#ffffff', me: '#1f8fff', meText: '#ffffff', them: '#e9e9eb', themText: '#000000' },
  dark: { bg: '#000000', me: '#1f8fff', meText: '#ffffff', them: '#26252a', themText: '#ffffff' }
});
const defaults = () => ({
  version: 3,
  avatar: '',
  myAvatar: '',
  status: '',
  pinned: false,
  style: { preset: 'classic', shape: 'imessage', song: 'card', side: 14, size: 16, receipts: true, avatars: false, tail: true, radius: 18, outline: false, outlineColor: '#8e8e93', outlineWidth: 1, font: 'system', customFont: '', fontFile: '' },
  sounds: { send: '', receive: '' },
  names: { them: 'Antonio', me: 'Me' },
  side: 'me',
  theme: { mode: 'plugin', bgImage: '', palettes: palettes() },
  messages: []
});
// Also upgrades version 1 chats, whose colours sat directly on theme.
const readTheme = (old = {}) => {
  const p = palettes();
  for (const k of Object.keys(p.light)) if (old[k] && old[k] !== p.light[k]) p.light[k] = old[k];
  for (const mode of ['light', 'dark']) Object.assign(p[mode], old.palettes && old.palettes[mode]);
  const mode = old.mode || (old.follow === false ? (old.dark ? 'dark' : 'light') : 'plugin');
  return { mode, bgImage: old.bgImage || '', palettes: p };
};
let PLUGIN = null;
const isDark = (t) => {
  const mode = !t.mode || t.mode === 'plugin' ? (PLUGIN && PLUGIN.settings.mode) || 'obsidian' : t.mode;
  return mode === 'obsidian' ? document.body.classList.contains('theme-dark') : mode === 'dark';
};
const TAIL = 'M14 0C14 9 15.5 14.5 20 17.3Q20.3 18 19 18C14 18.6 9.5 17.3 6 15L0 8Z';
const addTail = (el) => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 20 18');
  svg.setAttribute('class', 'sc-tail-shape');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', TAIL);
  svg.appendChild(path);
  el.appendChild(svg);
};

const kindOf = (ext) => {
  ext = ext.toLowerCase();
  if (['png','jpg','jpeg','gif','webp','bmp','svg','heic','avif'].includes(ext)) return 'image';
  if (['mp4','mov','mkv','ogv','webm'].includes(ext)) return 'video';
  if (['mp3','m4a','wav','ogg','flac','aac','3gp'].includes(ext)) return 'audio';
  return 'file';
};
const emojiOnly = (t) => {
  const s = t.replace(/\s/g, '');
  return s.length > 0 && s.length <= 24 && /^(\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f)+$/u.test(s);
};


const FONTS = {
  system: '-apple-system, "SF Pro Text", Roboto, sans-serif',
  obsidian: 'var(--font-text)',
  serif: 'Georgia, "Noto Serif", serif',
  rounded: '"SF Pro Rounded", "Nunito", "Varela Round", sans-serif',
  mono: 'var(--font-monospace)',
  casual: 'casual, "Comic Sans MS", "Comic Neue", cursive',
  handwriting: 'cursive'
};
const URL_RE = /https?:\/\/[^\s<>"]+/i;
const findUrl = (text) => { const m = (text || '').match(URL_RE); return m ? m[0].replace(/[),.!?;:\]]+$/, '') : null; };
const isYouTube = (url) => { try { return /(^|\.)(youtube\.com|youtu\.be)$/.test(new URL(url).hostname); } catch (e) { return false; } };
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; } };

const getJson = async (url) => {
  const r = await requestUrl({ url, throw: false });
  if (r.status >= 400) throw new Error('HTTP ' + r.status);
  return JSON.parse(r.text);
};

// Picks a lively colour from an image; falls back to the average.
async function pickColour(buffer) {
  try {
    const bmp = await createImageBitmap(new Blob([buffer]));
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const g = cv.getContext('2d');
    g.drawImage(bmp, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data;
    const buckets = new Map(), avg = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      const [r, gr, b] = [d[i], d[i + 1], d[i + 2]];
      avg[0] += r; avg[1] += gr; avg[2] += b;
      const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
      const sat = max ? (max - min) / max : 0;
      if (sat < 0.3 || max < 80) continue;
      const key = [r >> 5, gr >> 5, b >> 5].join();
      const q = buckets.get(key) || { w: 0, n: 0, c: [0, 0, 0] };
      q.w += sat * (max / 255); q.n++; q.c[0] += r; q.c[1] += gr; q.c[2] += b;
      buckets.set(key, q);
    }
    let best = null;
    for (const q of buckets.values()) if (!best || q.w > best.w) best = q;
    const c = best ? best.c.map(v => v / best.n) : avg.map(v => v / (d.length / 4));
    return '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  } catch (e) { return '#6e6e73'; }
}
const textOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111111' : '#ffffff';
};

// ---------- song tags (MP3 ID3v2 and M4A) ----------
function readTags(buffer) {
  const b = new Uint8Array(buffer), out = {};
  const str = (from, to) => String.fromCharCode(...b.subarray(from, to));
  const u32 = (i) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const sync = (i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
  const decode = (bytes, enc) => new TextDecoder(['iso-8859-1', 'utf-16', 'utf-16be', 'utf-8'][enc] || 'utf-8')
    .decode(bytes).replace(/\0+$/, '').split('\0')[0];
  try {
    if (str(0, 3) === 'ID3' && b[3] >= 3) {
      const end = Math.min(10 + sync(6), b.length);
      let i = 10;
      if (b[5] & 0x40) i += b[3] === 4 ? sync(10) : u32(10) + 4;
      while (i + 10 < end) {
        const id = str(i, i + 4), size = b[3] === 4 ? sync(i + 4) : u32(i + 4);
        if (!size || !/^[A-Z0-9]{4}$/.test(id)) break;
        const f = b.subarray(i + 10, i + 10 + size);
        if (id === 'TIT2') out.title = decode(f.subarray(1), f[0]);
        if (id === 'TPE1') out.artist = decode(f.subarray(1), f[0]);
        if (id === 'APIC') {
          let p = f.indexOf(0, 1) + 2; // skip mime type and picture type
          if (f[0] === 1 || f[0] === 2) { while (p + 1 < f.length && (f[p] || f[p + 1])) p += 2; p += 2; }
          else { p = f.indexOf(0, p) + 1; }
          out.art = f.slice(p).buffer;
        }
        i += 10 + size;
      }
    } else if (str(4, 8) === 'ftyp') {
      const walk = (from, to) => {
        for (let i = from; i + 8 <= to;) {
          const size = u32(i), type = str(i + 4, i + 8);
          if (size < 8) break;
          if (['moov', 'udta', 'ilst'].includes(type)) walk(i + 8, i + size);
          else if (type === 'meta') walk(i + 12, i + size);
          else if (type === '\xa9nam' || type === '\xa9ART') out[type === '\xa9nam' ? 'title' : 'artist'] = decode(b.subarray(i + 24, i + size), 3);
          else if (type === 'covr') out.art = b.slice(i + 24, i + size).buffer;
          i += size;
        }
      };
      walk(0, b.length);
    }
  } catch (e) { /* damaged tags: use the file name */ }
  return out;
}

async function songInfo(name, buffer, online) {
  const tags = readTags(buffer);
  const base = name.replace(/\.[^.]+$/, '');
  const parts = base.split(' - ');
  const info = {
    title: tags.title || (parts.length > 1 ? parts.slice(1).join(' - ') : base),
    artist: tags.artist || (parts.length > 1 ? parts[0] : ''),
    art: tags.art || null
  };
  if (!info.art && online && info.artist) {
    try {
      const j = await getJson('https://itunes.apple.com/search?entity=song&limit=1&term=' + encodeURIComponent(`${info.artist} ${info.title}`));
      const url = j.results[0] && j.results[0].artworkUrl100;
      if (url) info.art = (await requestUrl({ url: url.replace('100x100', '600x600') })).arrayBuffer;
    } catch (e) { /* offline or not found */ }
  }
  return info;
}

async function findLyrics(title, artist) {
  const q = new URLSearchParams({ track_name: title });
  if (artist) q.set('artist_name', artist);
  const list = await getJson('https://lrclib.net/api/search?' + q);
  const hit = list.find(x => x.syncedLyrics) || list.find(x => x.plainLyrics);
  if (!hit) return { lines: [] };
  if (!hit.syncedLyrics) return { lines: hit.plainLyrics.split('\n').filter(Boolean).map(text => ({ text })) };
  const lines = [];
  for (const row of hit.syncedLyrics.split('\n')) {
    const m = row.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (m && m[3]) lines.push({ t: +m[1] * 60 + +m[2], text: m[3] });
  }
  return { lines };
}

async function linkPreview(url) {
  let title = '', image = '', site = hostOf(url);
  if (isYouTube(url)) {
    const id = (url.match(/(?:youtu\.be\/|[?&]v=|shorts\/|live\/|embed\/)([\w-]{11})/) || [])[1];
    const j = await getJson('https://noembed.com/embed?url=' + encodeURIComponent(url));
    if (j.error) throw new Error(j.error);
    title = j.title; site = j.author_name || site;
    image = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : j.thumbnail_url || '';
  } else {
    const j = await getJson('https://api.microlink.io/?url=' + encodeURIComponent(url));
    if (j.status !== 'success') throw new Error('No preview');
    title = j.data.title || site; image = (j.data.image && j.data.image.url) || ''; site = j.data.publisher || site;
  }
  if (!/^https?:/i.test(image)) image = '';
  let color = '#6e6e73';
  if (image) try { color = await pickColour((await requestUrl({ url: image })).arrayBuffer); } catch (e) { /* keep grey */ }
  return { url, title: title.trim().slice(0, 200), site, image, color };
}

async function waveform(buffer) {
  try {
    const ctx = new AudioContext();
    const audio = await ctx.decodeAudioData(buffer.slice(0));
    ctx.close();
    const data = audio.getChannelData(0), n = 36, step = Math.floor(data.length / n) || 1;
    const peaks = Array.from({ length: n }, (_, i) => {
      let max = 0;
      for (let j = i * step; j < (i + 1) * step && j < data.length; j += 16) max = Math.max(max, Math.abs(data[j]));
      return max;
    });
    const top = Math.max(...peaks) || 1;
    return peaks.map(p => Math.round(p / top * 100));
  } catch (e) { return Array.from({ length: 36 }, (_, i) => 20 + (i * 37) % 60); }
}


// ---------- themes (all artwork is drawn here) ----------
const svgUrl = (body, w, h, extra = '') =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" ${extra}>${body}</svg>`)}")`;
const berry = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 -9C10 -15 17 -5 12 4C8 12 3 16 0 17C-3 16 -8 12 -12 4C-17 -5 -10 -15 0 -9Z" fill="#f8a9bd"/><path d="M-8 -10L-2 -8L0 -15L2 -8L8 -10L3 -5L-3 -5Z" fill="#b9d6ae"/><g fill="#fff"><circle cx="-5" cy="0" r="1.3"/><circle cx="4" cy="-1" r="1.3"/><circle cx="0" cy="7" r="1.3"/></g></g>`;
const bow = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff" stroke="#efa9bd" stroke-width="1.6"><path d="M0 0C-7 -10 -18 -9 -16 0C-18 9 -7 10 0 0ZM0 0C7 -10 18 -9 16 0C18 9 7 10 0 0Z"/><circle r="4"/></g>`;
const paw = (x, y, k, fill, line = 'none') => `<g transform="translate(${x} ${y}) scale(${k})" fill="${fill}" stroke="${line}" stroke-width="1.5"><ellipse cy="5" rx="10" ry="8"/><circle cx="-11" cy="-5" r="4"/><circle cx="-4" cy="-11" r="4"/><circle cx="4" cy="-11" r="4"/><circle cx="11" cy="-5" r="4"/></g>`;
const pond = () => {
  let dots = '';
  const colours = ['#fff', '#ffd66b', '#f49ab5', '#fff3b0'];
  for (let i = 0; i < 90; i++) dots += `<circle cx="${(i * 83) % 390}" cy="${330 + (i * 47) % 160}" r="${1.5 + i % 3}" fill="${colours[i % 4]}"/>`;
  let stones = '';
  for (let i = 0; i < 9; i++) stones += `<ellipse cx="${i * 48 + 8}" cy="${520 + (i % 2) * 6}" rx="29" ry="17" fill="${i % 2 ? '#e9e0cc' : '#d8ceb8'}"/>`;
  return svgUrl(`<rect width="390" height="760" fill="#d9d4ea"/>
  <path d="M0 250Q30 190 80 225Q120 170 170 235Q230 200 270 250Q330 180 390 215V420H0Z" fill="#6fa8dc"/>
  <path d="M0 300Q70 250 150 305Q240 260 390 300V520H0Z" fill="#a9c98a"/>
  <path d="M0 250Q35 235 50 290Q75 330 0 360ZM390 250Q340 250 350 300Q320 340 390 360Z" fill="#4f7f63"/>
  <path d="M170 320L230 320L215 345L245 345L225 380L262 380L240 420H150L175 380L140 380L175 345L150 345Z" fill="#e9dcc0"/>${dots}
  <rect y="520" width="390" height="240" fill="#5fa8d3"/><path d="M0 590H130M230 620H390M60 690H220" stroke="#bfe3f2" stroke-width="5" stroke-linecap="round"/>${stones}
  <g fill="#1d1b22"><path d="M262 452C215 438 170 448 142 478C112 470 92 484 94 507C96 528 122 535 143 524L152 512L158 536H172L170 506C195 505 215 500 232 492L236 517H250L250 490L268 488L282 514H296L286 476C294 462 284 450 262 452Z"/>
  <path d="M97 490L92 462L113 478ZM121 476L139 458L140 486Z"/><path d="M278 462C330 440 300 400 334 376" fill="none" stroke="#1d1b22" stroke-width="13" stroke-linecap="round"/></g>
  <circle cx="108" cy="499" r="3" fill="#f6d860"/><circle cx="127" cy="498" r="3" fill="#f6d860"/>
  <path d="M95 575q18-16 36 0q-18 16-36 0ZM131 575l13-10v20Z" fill="#f5a623"/>`, 390, 760, 'preserveAspectRatio="xMidYMid slice"');
};
const THEMES = {
  classic: { name: 'Classic' },
  strawberry: {
    name: 'Strawberry milk', bg: '#fdeef2', me: '#fbd5df', meText: '#7a5560', them: '#ffffff', themText: '#7a5560',
    style: { radius: 18, outline: true, outlineColor: '#f3bccb', outlineWidth: 1, font: 'rounded', avatars: true, tail: true },
    wall: () => svgUrl(berry(34, 40, 1) + bow(120, 112, 1) + berry(150, 24, .6) + bow(62, 160, .6), 180, 190), size: '180px 190px'
  },
  retro: {
    name: 'Retro window', bg: '#fbf4f8', me: '#f6dfee', meText: '#6b5f6a', them: '#fdf1f8', themText: '#6b5f6a',
    style: { radius: 3, outline: false, font: 'mono', avatars: true, tail: false },
    wall: () => 'repeating-linear-gradient(#fbf4f8 0 6px, #efe3ec 6px 9px)', size: 'auto'
  },
  paws: {
    name: 'Paw cream', bg: '#fdf4f5', me: '#ffffff', meText: '#4a3b38', them: '#ffffff', themText: '#4a3b38',
    style: { radius: 14, outline: false, font: 'rounded', avatars: true, tail: false },
    wall: () => svgUrl(`<circle cx="12" cy="12" r="5" fill="#f6dfe3"/><circle cx="48" cy="48" r="5" fill="#f6dfe3"/>`, 72, 72), size: '72px 72px'
  },
  pond: {
    name: 'Cat by the pond', bg: '#d9d4ea', me: '#9fb6e8', meText: '#17213d', them: '#e6e2ea', themText: '#222222',
    style: { radius: 6, outline: false, font: 'system', avatars: true, tail: true },
    wall: pond, size: 'cover'
  },
  aquarium: {
    name: 'Aquarium', bg: '#dce3ee', me: '#86bdfa', meText: '#10233f', them: '#e4e4e6', themText: '#222222',
    style: { radius: 18, outline: true, outlineColor: '#6d7689', outlineWidth: 1, font: 'system', avatars: false, tail: true },
    wall: () => 'none', size: 'auto'
  }
};
function applyPreset(chat, key) {
  const theme = THEMES[key], base = defaults();
  chat.style = Object.assign(base.style, theme.style, { preset: key });
  for (const mode of ['light', 'dark']) {
    const p = palettes()[mode];
    if (theme.bg) for (const k of Object.keys(p)) p[k] = theme[k];
    chat.theme.palettes[mode] = p;
  }
  chat.theme.bgImage = '';
}
const graphemes = (t) => Array.from(new Intl.Segmenter().segment(t.replace(/\s/g, '')), x => x.segment);

// ---------- books ----------
// Just enough of a zip reader to look inside an EPUB.
function unzip(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), files = new Map();
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a zip file');
  let p = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true);
    const len = view.getUint16(p + 28, true), local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + len));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    files.set(name, { method, data: bytes.subarray(start, start + size) });
    p += 46 + len + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    if (f.method === 0) return f.data.slice().buffer;
    return new Response(new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  };
}

async function readEpub(buffer) {
  const file = unzip(buffer);
  const xml = async (name) => {
    const data = await file(name);
    return data ? new DOMParser().parseFromString(new TextDecoder().decode(data), 'application/xml') : null;
  };
  const all = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));
  const resolve = (base, href) => decodeURIComponent(new URL(href, 'http://x/' + base).pathname.slice(1));
  const opfPath = all(await xml('META-INF/container.xml'), 'rootfile')[0].getAttribute('full-path');
  const opf = await xml(opfPath);
  const items = all(opf, 'item'), path = (item) => resolve(opfPath, item.getAttribute('href'));
  const has = (item, word) => (item.getAttribute('properties') || '').split(' ').includes(word);
  const text = (tag) => (all(opf, tag)[0] || {}).textContent || '';
  let chapters = 0;
  const nav = items.find(i => has(i, 'nav')), ncx = items.find(i => i.getAttribute('media-type') === 'application/x-dtbncx+xml');
  if (nav) {
    const doc = await xml(path(nav));
    const toc = doc && (all(doc, 'nav').find(n => (n.getAttribute('epub:type') || '') === 'toc') || all(doc, 'nav')[0]);
    const ol = toc && all(toc, 'ol')[0];
    if (ol) chapters = Array.from(ol.children).filter(c => c.localName === 'li').length;
  }
  if (!chapters && ncx) {
    const map = all(await xml(path(ncx)), 'navMap')[0];
    if (map) chapters = Array.from(map.children).filter(c => c.localName === 'navPoint').length;
  }
  if (!chapters) chapters = all(opf, 'itemref').length;
  const coverId = (all(opf, 'meta').find(m => m.getAttribute('name') === 'cover') || { getAttribute() {} }).getAttribute('content');
  const cover = items.find(i => has(i, 'cover-image')) || items.find(i => i.getAttribute('id') === coverId && /^image/.test(i.getAttribute('media-type')));
  return { title: text('title').trim(), author: text('creator').trim(), count: chapters, unit: 'CHAPTER', art: cover ? await file(path(cover)) : null };
}

async function readPdf(buffer) {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
  try {
    const info = (await doc.getMetadata()).info || {}, outline = await doc.getOutline();
    const page = await doc.getPage(1), view = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 520 / view.width });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.85));
    return {
      title: (info.Title || '').trim(), author: (info.Author || '').trim(),
      count: outline && outline.length ? outline.length : doc.numPages, unit: outline && outline.length ? 'CHAPTER' : 'PAGE',
      art: blob && await blob.arrayBuffer()
    };
  } finally { doc.destroy(); }
}
const createSpanEl = (text) => { const e = document.createElement('span'); e.textContent = text; return e; };
const isBook = (path) => /\.(pdf|epub)$/i.test(path);

// ---------- shared bits ----------
function drawAvatar(parent, app, path, name, cls = '') {
  const el = parent.createDiv('sc-avatar ' + cls);
  const f = path && app.vault.getAbstractFileByPath(path);
  if (f) el.createEl('img', { attr: { src: app.vault.getResourcePath(f) } });
  else el.setText((name.trim()[0] || '?').toUpperCase());
  return el;
}

// Full screen moves the view onto the page itself, so Obsidian's layout can't offset it.
function setScreen(view, on) {
  const root = view.contentEl;
  if (on && !view.marker) {
    view.marker = document.createComment('self-chat');
    root.before(view.marker);
    document.body.appendChild(root);
    root.addClass('sc-full');
  } else if (!on && view.marker) {
    if (view.marker.parentNode) view.marker.replaceWith(root); else root.remove();
    view.marker = null;
    root.removeClass('sc-full');
    for (const key of ['top', 'height', 'paddingTop', 'paddingBottom']) root.style[key] = '';
  }
}
// Sizes a full-screen view to the part of the screen that is actually visible.
function fitFull(view) {
  const root = view.contentEl, vv = window.visualViewport, app = document.querySelector('.app-container');
  const top = vv ? vv.offsetTop : 0;
  const bottom = Math.min(window.innerHeight, vv ? vv.offsetTop + vv.height : Infinity,
    (app && app.getBoundingClientRect().bottom) || Infinity);
  const inset = (side) => parseFloat(getComputedStyle(document.body).getPropertyValue('--safe-area-inset-' + side)) || 0;
  const android = Platform && Platform.isAndroidApp;
  const typing = root.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
  const pad = typing ? 0 : inset('bottom') || (android ? 44 : 0);
  root.style.top = top + 'px';
  root.style.height = (bottom - top) + 'px';
  root.style.paddingTop = (inset('top') || (android ? 32 : 0)) + 'px';
  root.style.paddingBottom = Math.max(0, pad + view.plugin.settings.lift) + 'px';
}

const copy = (value) => JSON.parse(JSON.stringify(value));
const lookOf = (chat) => copy({ style: chat.style, theme: chat.theme });
function setLook(chat, look) {
  chat.style = Object.assign(defaults().style, chat.style, look.style);
  chat.theme = Object.assign(readTheme(chat.theme), look.theme);
}
const FONT_NAMES = { system: 'Phone default', obsidian: 'Obsidian text font', serif: 'Serif', rounded: 'Rounded', mono: 'Monospace', casual: 'Casual', handwriting: 'Handwriting' };

// ---------- one colour in, a whole palette out ----------
const hsl = (h, s, l) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + f(0) + f(8) + f(4);
};
const toHsl = (hex) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
};
const VARIANTS = { soft: 'Soft', vivid: 'Vivid', muted: 'Muted' };
function makePalette(seed, variant, dark) {
  const [h, sat] = toHsl(seed);
  const k = variant === 'vivid' ? 1 : variant === 'muted' ? 0.35 : 0.65;
  const s = sat < 0.08 ? sat : Math.max(0.45, sat) * k;
  const me = hsl(h, Math.min(0.9, s * 1.15), dark ? (variant === 'soft' ? 0.72 : 0.6) : (variant === 'soft' ? 0.76 : 0.46));
  const p = dark
    ? { bg: hsl(h, s * 0.35, 0.07), them: hsl(h, s * 0.3, 0.17), themText: hsl(h, s * 0.4, 0.93), chrome: hsl(h, s * 0.35, 0.11), field: hsl(h, s * 0.3, 0.16), line: hsl(h, s * 0.25, 0.25), accent: hsl(h, s, 0.72) }
    : { bg: hsl(h, s * 0.7, 0.975), them: hsl(h, s * 0.6, 0.915), themText: hsl(h, s * 0.45, 0.16), chrome: hsl(h, s * 0.7, 0.945), field: '#ffffff', line: hsl(h, s * 0.45, 0.85), accent: hsl(h, s, 0.42) };
  return { ...p, me, meText: textOn(me), accentText: textOn(p.accent), chromeText: p.themText };
}
const paletteOf = (dark) => {
  const p = PLUGIN && PLUGIN.settings.palette;
  return p && p.on ? makePalette(p.seed, p.variant, dark) : null;
};
function paintChrome(root, p) {
  root.toggleClass('sc-palette', !!p);
  if (!p) return;
  for (const [name, key] of [['chrome', 'chrome'], ['chrome-text', 'chromeText'], ['field', 'field'], ['line-soft', 'line'], ['accent', 'accent'], ['accent-text', 'accentText'], ['page', 'bg']])
    root.style.setProperty('--sc-' + name, p[key]);
}

// ---------- emoji, kaomoji, GIFs, stickers ----------
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)).filter(c => /\p{Emoji_Presentation}/u.test(c));
const words = (t) => t.split(' ');
let emojiCache = null;
function emojiGroups() {
  if (emojiCache) return emojiCache;
  const flags = 'AE AR AT AU BD BE BR CA CH CL CN CO CU CZ DE DK DZ EG ES ET FI FR GB GH GR HK ID IE IL IN IQ IR IS IT JM JO JP KE KH KR KW LB LK MA MM MV MX MY NG NL NO NP NZ OM PE PH PK PL PS PT QA RO RU SA SE SG TH TN TR TW TZ UA US VE VN ZA'
    .split(' ').map(c => String.fromCodePoint(...[...c].map(x => 127397 + x.charCodeAt(0))));
  const groups = {
    '😀': [...range(0x1F600, 0x1F64F), ...range(0x1F910, 0x1F92F), ...words('🥰 🥱 🥲 🥳 🥴 🥵 🥶 🥸 🥹 🥺 🧐 🫠 🫡 🫢 🫣 🫤 🫥 🫨 💀 👻 👽 🤖 💩 😺 😸 😹 😻 😼 😽 🙀 😿 😾')],
    '👋': [...words('👋 🤚 🖐️ ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦵 🦶 👂 👃 🧠 🫀 👀 👁️ 👅 👄 🫦'), ...range(0x1F466, 0x1F487), ...range(0x1F9D0, 0x1F9DF)],
    '❤️': words('❤️ 🩷 🧡 💛 💚 💙 🩵 💜 🤎 🖤 🩶 🤍 💔 ❤️‍🔥 ❤️‍🩹 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💌 💋 💯 💢 💥 💫 💦 💨 💬 💭 💤 ✨ ⭐ 🌟 ⚡ 🔥 🎀 ‼️ ❓ ❗ ✅ ❌ ♾️'),
    '🐻': [...range(0x1F400, 0x1F43F), ...range(0x1F980, 0x1F9AE), ...range(0x1F330, 0x1F344), ...words('🌸 🌷 🌹 🌺 🌻 🌼 🌿 🍀 🍁 🍂 🍃 🌙 ☀️ 🌈 ☁️ ❄️ 🌊')],
    '🍓': [...range(0x1F345, 0x1F37F), ...range(0x1F950, 0x1F96F), ...range(0x1F9C0, 0x1F9CB), ...range(0x1FAD0, 0x1FADB)],
    '🎉': [...range(0x1F380, 0x1F393), ...range(0x1F3A0, 0x1F3CF), ...words('⚽ ⚾ 🏀 🏐 🏈 🎾 🎯 🎮 🎲 🧩 🧸 🎨 🧵 🧶 🏆 🥇 🥈 🥉')],
    '🚗': [...range(0x1F680, 0x1F6C5), ...range(0x1F3E0, 0x1F3F0), ...words('🗼 🗽 🗻 🌋 ⛺ 🌃 🌆 🌇 🌉 🎡 🎢 ⛲ 🏝️ 🏖️')],
    '💡': [...range(0x1F4A1, 0x1F4FF), ...range(0x1F50A, 0x1F529), ...words('⌚ 📱 💻 ⌨️ 🖥️ 📷 📸 🎥 ☎️ 🔑 🔒 🕯️ 🪞 🛏️ 🛁 🧴 💄 💍 💎 👑 👒 🎓 👓 🕶️ 👗 👕 👖 👠 👟 🧣 🧤 🧦 👜 🎒')],
    '🏁': ['🏁', '🚩', '🎌', '🏴', '🏳️', '🏳️‍🌈', ...flags]
  };
  for (const k of Object.keys(groups)) groups[k] = [...new Set(groups[k])];
  return (emojiCache = groups);
}
const KAOMOJI = {
  Happy: ['(◕‿◕)', '(｡◕‿◕｡)', '(＾▽＾)', '(≧◡≦)', '٩(◕‿◕｡)۶', '(*^▽^*)', 'ヽ(・∀・)ﾉ', '(っ˘ω˘ς )', '(๑˃ᴗ˂)ﻭ', '✧*。ヾ(｡>﹏<｡)ﾉﾞ✧*。'],
  Love: ['(♡˙︶˙♡)', '(づ￣ ³￣)づ', '(ﾉ´ з `)ノ', '♡(˃͈ દ ˂͈ ༶ )', '(˘³˘)♥', '(っ´▽`)っ♡', '( ˘ ³˘)ノ°ﾟº❍｡', '♡⸜(˶˃ ᵕ ˂˶)⸝♡'],
  Sad: ['(╥﹏╥)', '(ಥ﹏ಥ)', '( ; ω ; )', '(｡•́︿•̀｡)', '(っ˘̩╭╮˘̩)っ', '｡ﾟ(ﾟ´Д｀ﾟ)ﾟ｡', '(´；ω；`)'],
  Angry: ['(╬ Ò﹏Ó)', '(ノಠ益ಠ)ノ彡┻━┻', '(¬_¬)', '(｀皿´＃)', '( ｀ε´ )', 'ಠ_ಠ', '(눈_눈)'],
  Shy: ['(⁄ ⁄>⁄ ▽ ⁄<⁄ ⁄)', '(〃▽〃)', '(*/ω＼)', '(,,>﹏<,,)', '(⸝⸝⸝> ᵥ <⸝⸝⸝)', '(๑•́ ₃ •̀๑)'],
  Animals: ['ʕ•ᴥ•ʔ', '(=^･ω･^=)', 'ฅ^•ﻌ•^ฅ', '(ᵔᴥᵔ)', '/ᐠ｡ꞈ｡ᐟ\\', '(・(ｪ)・)', '૮₍ ˶• ༝ •˶ ₎ა', '૮ ˶ᵔ ᵕ ᵔ˶ ა'],
  Other: ['¯\\_(ツ)_/¯', '( •_•)>⌐■-■', '(⌐■_■)', '(☞ﾟヮﾟ)☞', 'ᕕ( ᐛ )ᕗ', '┬─┬ノ( º _ ºノ)', '(￣o￣) zzZ', '(◎_◎;)']
};

// Builds the keyboard-like panel. `send` handles GIFs and stickers.
function buildPicker(box, view, { onText, send, onDelete }) {
  const plugin = view.plugin, st = plugin.settings;
  let tab = 'Emoji', group = st.recent.length ? '🕘' : '😀', run = 0, timer = 0;
  box.empty();
  const body = box.createDiv('sc-pick-body');
  const tabs = box.createDiv('sc-pick-tabs');
  const hold = (el) => { el.onmousedown = (e) => e.preventDefault(); return el; };
  const choose = (value, remember) => {
    if (remember) { st.recent = [value, ...st.recent.filter(x => x !== value)].slice(0, 32); plugin.save(); }
    onText(value);
  };
  // Reactions: every emoji in one long list, no tapping through categories.
  const everything = () => {
    const list = body.createDiv('sc-pick-scroll');
    for (const items of Object.values(emojiGroups())) {
      const grid = list.createDiv('sc-pick-all');
      for (const e of items) hold(grid.createEl('button', { text: e })).onclick = () => choose(e, true);
    }
  };
  const emoji = () => {
    if (!send) return everything();
    const strip = body.createDiv('sc-pick-strip'), grid = body.createDiv('sc-pick-grid');
    const groups = { ...(st.recent.length ? { '🕘': st.recent } : {}), ...emojiGroups() };
    const fill = () => {
      grid.empty(); grid.scrollTop = 0;
      for (const e of groups[group] || groups['😀']) hold(grid.createEl('button', { text: e })).onclick = () => choose(e, true);
      strip.querySelectorAll('button').forEach(b => b.toggleClass('sc-on', b.textContent === group));
    };
    for (const name of Object.keys(groups)) hold(strip.createEl('button', { text: name })).onclick = () => { group = name; fill(); };
    fill();
  };
  const kaomoji = () => {
    const list = body.createDiv('sc-pick-scroll');
    for (const [name, faces] of Object.entries(KAOMOJI)) {
      list.createDiv({ cls: 'sc-pick-label', text: name });
      const grid = list.createDiv('sc-kao');
      for (const face of faces) hold(grid.createEl('button', { text: face })).onclick = () => choose(face, false);
    }
  };
  const remote = (kind) => {
    if (!st.online) return body.createDiv({ cls: 'sc-empty', text: 'Online lookups are off. Turn them on in Settings.' });
    if (!st.giphyKey) {
      const help = body.createDiv('sc-pick-help');
      help.createDiv({ text: 'GIF search needs a free GIPHY API key. Create one, then paste it here.' });
      help.createEl('button', { text: 'Get a free key' }).onclick = () => window.open('https://developers.giphy.com/dashboard/');
      const key = help.createEl('input', { type: 'text', attr: { placeholder: 'Paste your API key' } });
      help.createEl('button', { text: 'Save key', cls: 'mod-cta' }).onclick = async () => { st.giphyKey = key.value.trim(); await plugin.save(); draw(); };
      return;
    }
    const search = body.createEl('input', { cls: 'sc-pick-search', type: 'search', attr: { placeholder: `Search GIPHY ${kind}` } });
    const grid = body.createDiv('sc-gifs');
    const load = async () => {
      const mine = ++run, q = search.value.trim();
      try {
        const j = await getJson(`https://api.giphy.com/v1/${kind}/${q ? 'search' : 'trending'}?` + new URLSearchParams({ api_key: st.giphyKey, limit: '24', rating: 'pg-13', ...(q ? { q } : {}) }));
        if (mine !== run || !grid.isConnected) return;
        grid.empty();
        for (const g of j.data) {
          const img = hold(grid.createEl('img', { attr: { src: g.images.fixed_width_small.url, loading: 'lazy' } }));
          img.onclick = () => send({ url: (g.images.downsized || g.images.original).url, sticker: kind === 'stickers' });
        }
        if (!j.data.length) grid.createDiv({ cls: 'sc-empty', text: 'Nothing found' });
      } catch (e) {
        if (mine !== run || !grid.isConnected) return;
        grid.empty();
        grid.createDiv({ cls: 'sc-empty', text: "Couldn't reach GIPHY. Check your internet and key." });
        grid.createEl('button', { text: 'Change key' }).onclick = async () => { st.giphyKey = ''; await plugin.save(); draw(); };
      }
    };
    search.oninput = () => { clearTimeout(timer); timer = setTimeout(load, 500); };
    body.createDiv({ cls: 'sc-credit', text: 'Powered by GIPHY' });
    load();
  };
  const stickers = () => {
    const bar = body.createDiv('sc-pick-strip');
    const mine = bar.createEl('button', { text: 'My stickers' }), online = bar.createEl('button', { text: 'Online' });
    const own = () => {
      mine.addClass('sc-on');
      const grid = body.createDiv('sc-gifs');
      grid.createEl('button', { cls: 'sc-add', text: '＋' }).onclick = () => view.pickFiles('image/*', true, async (files) => {
        for (const f of files) st.stickers.push(await view.saveToVault(f.name, await f.arrayBuffer()));
        await plugin.save(); draw();
      });
      for (const path of st.stickers) {
        const src = view.url(path);
        if (!src) continue;
        const img = hold(grid.createEl('img', { attr: { src } }));
        img.onclick = () => send({ path, sticker: true });
        img.oncontextmenu = (e) => { e.preventDefault(); new ConfirmModal(view.app, 'Remove this from your stickers?', async () => { st.stickers = st.stickers.filter(x => x !== path); await plugin.save(); draw(); }, 'Remove').open(); };
      }
    };
    online.onclick = () => { body.empty(); body.append(bar); mine.removeClass('sc-on'); online.addClass('sc-on'); remote('stickers'); };
    mine.onclick = () => draw();
    own();
  };
  const views = { Emoji: emoji, Kaomoji: kaomoji, GIF: () => remote('gifs'), Stickers: stickers };
  const draw = () => {
    run++; body.empty();
    tabs.querySelectorAll('button').forEach(b => b.toggleClass('sc-on', b.textContent === tab));
    views[tab]();
  };
  for (const name of send ? Object.keys(views) : ['Emoji'])
    hold(tabs.createEl('button', { text: name })).onclick = () => { tab = name; draw(); };
  if (onDelete) hold(tabs.createEl('button', { text: '⌫' })).onclick = onDelete;
  draw();
}

// ---------- reading an EPUB inside the chat (plain text only) ----------
async function epubReader(buffer) {
  const file = unzip(buffer), decode = (data) => new TextDecoder().decode(data);
  const parse = async (name, type) => new DOMParser().parseFromString(decode(await file(name)), type);
  const all = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));
  const opfPath = all(await parse('META-INF/container.xml', 'application/xml'), 'rootfile')[0].getAttribute('full-path');
  const opf = await parse(opfPath, 'application/xml');
  const items = new Map(all(opf, 'item').map(i => [i.getAttribute('id'), i.getAttribute('href')]));
  const parts = all(opf, 'itemref').map(r => items.get(r.getAttribute('idref'))).filter(Boolean)
    .map(href => decodeURIComponent(new URL(href, 'http://x/' + opfPath).pathname.slice(1)));
  return {
    length: parts.length,
    async load(i) {
      if (!parts[i]) return [{ tag: 'p', text: 'This book has no readable pages.' }];
      const doc = await parse(parts[i], 'text/html');
      const blocks = Array.from(doc.querySelectorAll('h1,h2,h3,h4,p,li,blockquote'))
        .map(el => ({ tag: /^H/.test(el.tagName) ? 'h3' : 'p', text: el.textContent.trim() })).filter(b => b.text);
      return blocks.length ? blocks : [{ tag: 'p', text: (doc.body.textContent || '').trim() || '(No text on this page)' }];
    }
  };
}

class PluginSettingsModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.pick = { theme: 'keep', font: 'keep', fresh: true }; }
  async onOpen() {
    const plugin = this.plugin, st = plugin.settings, el = this.contentEl, pick = this.pick;
    const files = this.app.vault.getFiles().filter(f => f.extension === EXT), chats = [];
    for (const file of files) {
      try { const c = JSON.parse(await this.app.vault.cachedRead(file)); chats.push({ file, name: (c.names && c.names.them) || file.basename, data: c }); }
      catch (e) { /* skip files that can't be read */ }
    }
    el.empty();
    this.titleEl.setText('Settings');
    el.createEl('h4', { text: 'Display' });
    new Setting(el).setName('Light or dark')
      .addDropdown(d => d.addOptions({ obsidian: 'Same as phone', light: 'Light', dark: 'Dark' }).setValue(st.mode).onChange(async v => {
        st.mode = v; await plugin.save();
        await this.each(files, c => { c.theme = readTheme(c.theme); c.theme.mode = 'plugin'; });
        plugin.refreshViews();
      }));

    el.createEl('h4', { text: 'Colour theme' });
    const pal = st.palette;
    let preview = null;
    const paint = () => {
      preview.empty();
      for (const dark of [false, true]) {
        const p = makePalette(pal.seed, pal.variant, dark), card = preview.createDiv('sc-pal');
        card.style.background = p.bg;
        for (const [bg, fg, text] of [[p.them, p.themText, 'hey'], [p.me, p.meText, 'hii']]) {
          const b = card.createDiv({ cls: 'sc-pal-bubble', text });
          b.style.background = bg; b.style.color = fg;
        }
        const dots = card.createDiv('sc-pal-dots');
        for (const c of [p.accent, p.chrome, p.line]) dots.createDiv().style.background = c;
      }
    };
    const apply = async () => { paint(); await plugin.save(); plugin.refreshViews(); };
    new Setting(el).setName('Use my colour').setDesc('Colours the whole app. Turn off to get each chat’s own colours back.')
      .addToggle(t => t.setValue(pal.on).onChange(v => { pal.on = v; apply(); }));
    new Setting(el).setName('Pick a colour').addColorPicker(p => p.setValue(pal.seed).onChange(v => { pal.seed = v; pal.on = true; apply(); }));
    new Setting(el).setName('Palette style').addDropdown(d => d.addOptions(VARIANTS).setValue(pal.variant).onChange(v => { pal.variant = v; apply(); }));
    preview = el.createDiv('sc-pals');
    paint();

    el.createEl('h4', { text: 'Change all chats at once' });
    const themes = { keep: 'Keep as they are' };
    for (const [key, t] of Object.entries(THEMES)) themes[key] = t.name;
    chats.forEach((c, i) => { themes['chat:' + i] = `Copy from ${c.name}`; });
    new Setting(el).setName('Theme and bubbles').addDropdown(d => d.addOptions(themes).setValue(pick.theme).onChange(v => { pick.theme = v; }));
    new Setting(el).setName('Font').addDropdown(d => d.addOptions({ keep: 'Keep as they are', ...FONT_NAMES }).setValue(pick.font).onChange(v => { pick.font = v; }));
    new Setting(el).setName('Use for new chats too').addToggle(t => t.setValue(pick.fresh).onChange(v => { pick.fresh = v; }));
    new Setting(el).addButton(b => b.setButtonText(`Apply to all ${files.length} chats`).setCta().onClick(() => {
      if (pick.theme === 'keep' && pick.font === 'keep') return new Notice('Pick a theme or a font first.');
      new ConfirmModal(this.app, "Change every chat's look? This can't be undone.", async () => {
        const source = pick.theme.startsWith('chat:') ? chats[+pick.theme.slice(5)].data : null;
        const change = (c) => {
          c.theme = readTheme(c.theme);
          c.style = Object.assign(defaults().style, c.style);
          if (source) setLook(c, lookOf({ style: Object.assign(defaults().style, source.style), theme: readTheme(source.theme) }));
          else if (pick.theme !== 'keep') applyPreset(c, pick.theme);
          if (pick.font !== 'keep') c.style.font = pick.font;
        };
        await this.each(files, change);
        if (pick.fresh) {
          const sample = defaults();
          if (st.newLook) setLook(sample, st.newLook);
          change(sample);
          st.newLook = lookOf(sample);
          await plugin.save();
        }
        new Notice('All chats updated.');
      }, 'Apply').open();
    }));

    el.createEl('h4', { text: 'Online' });
    new Setting(el).setName('Previews and lyrics').setDesc('Sends links and song names to the sites that supply them')
      .addToggle(t => t.setValue(st.online).onChange(async v => { st.online = v; await plugin.save(); plugin.refreshViews(); }));
    new Setting(el).setName('GIPHY key').setDesc('For GIFs and online stickers')
      .addText(t => t.setValue(st.giphyKey).onChange(async v => { st.giphyKey = v.trim(); await plugin.save(); }));

    el.createEl('h4', { text: 'Your data' });
    new Setting(el).setName('Back up').setDesc('Saves every chat and its media to one file')
      .addButton(b => b.setButtonText('Back up').onClick(() => window.appData.backup(st)));
    new Setting(el).setName('Restore or import').setDesc('From an app backup or the plugin export')
      .addButton(b => b.setButtonText('Choose file').onClick(() => window.appData.restore(plugin, () => { this.close(); })));
  }
  async each(files, change) {
    for (const file of files) await this.app.vault.process(file, data => {
      try { const c = data.trim() ? JSON.parse(data) : defaults(); change(c); return JSON.stringify(c, null, 2); }
      catch (e) { return data; }
    });
  }
  onClose() { this.contentEl.empty(); }
}

class AskModal extends Modal {
  constructor(app, title, value, done) { super(app); this.heading = title; this.value = value; this.done = done; }
  onOpen() {
    this.titleEl.setText(this.heading);
    let value = this.value;
    new Setting(this.contentEl).addText(t => t.setValue(value).onChange(v => { value = v; }));
    new Setting(this.contentEl).addButton(b => b.setButtonText('Save').setCta().onClick(() => { this.close(); this.done(value.trim()); }));
  }
  onClose() { this.contentEl.empty(); }
}

const when = (time) => {
  const d = new Date(time), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 864e5);
  if (days === 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString([], days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' });
};
const summary = (m) => {
  if (!m) return 'No messages yet';
  if (!m.file) return m.text;
  if (m.voice) return '🎤 Voice message';
  if (m.song) return '🎵 ' + m.song.title;
  if (m.book) return '📖 ' + m.book.title;
  const kind = kindOf(m.file.split('.').pop());
  return { image: '📷 Photo', video: '🎬 Video', audio: '🎵 Audio', file: '📎 File' }[kind];
};
const preview = (m) => m && m.reaction ? `${m.side === 'me' ? 'Reacted' : 'You reacted'} ${m.reaction} to “${summary(m)}”` : summary(m);

// ---------- home screen ----------
class HomeView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.query = ''; this.editing = false; this.run = 0; }
  getViewType() { return HOME; }
  getDisplayText() { return 'Messages'; }
  getIcon() { return 'message-circle'; }

  async onOpen() {
    const root = this.contentEl;
    root.empty(); root.addClass('sc-home');
    const top = root.createDiv('sc-top');
    const edit = top.createEl('button', { cls: 'sc-link-btn', text: 'Edit' });
    const actions = top.createDiv('sc-actions');
    const button = (cls, icon, label, fn) => {
      const b = actions.createEl('button', { cls, attr: { 'aria-label': label } });
      setIcon(b, icon);
      b.onclick = fn;
    };
    button('sc-pill sc-settings', 'sliders-horizontal', 'Settings', () => new PluginSettingsModal(this.plugin).open());
    button('sc-pill sc-compose', 'square-pen', 'New chat', () => new AskModal(this.app, 'Who is this chat with?', '', name => this.plugin.newChat(name, this.leaf)).open());
    edit.onclick = () => { this.editing = !this.editing; edit.setText(this.editing ? 'Done' : 'Edit'); root.toggleClass('sc-editing', this.editing); };
    root.createDiv({ cls: 'sc-heading', text: 'Messages' });
    const searchBox = root.createDiv('sc-search-box');
    setIcon(searchBox.createSpan('sc-search-icon'), 'search');
    const search = searchBox.createEl('input', { cls: 'sc-search', type: 'search', attr: { placeholder: 'Search' } });
    search.oninput = () => { this.query = search.value.toLowerCase(); this.draw(); };
    this.body = root.createDiv();
    for (const name of ['create', 'modify', 'delete', 'rename'])
      this.registerEvent(this.app.vault.on(name, f => { if (f.extension === EXT) this.refresh(); }));
    this.registerEvent(this.app.workspace.on('css-change', () => this.apply()));
    this.registerEvent(this.app.workspace.on('active-leaf-change', leaf => { this.active = leaf === this.leaf; this.apply(); }));
    this.registerInterval(window.setInterval(() => { if (this.marker) fitFull(this); }, 250));
    this.active = true;
    this.apply();
    await this.load();
  }
  async onClose() { setScreen(this, false); }

  apply() {
    const dark = isDark({ mode: 'plugin' });
    this.contentEl.toggleClass('sc-dark', dark);
    paintChrome(this.contentEl, paletteOf(dark));
    setScreen(this, this.active && this.plugin.settings.full);
    if (this.marker) fitFull(this);
  }

  refresh() { clearTimeout(this.timer); this.timer = setTimeout(() => this.load(), 200); }

  async load() {
    const run = ++this.run, chats = [];
    for (const file of this.app.vault.getFiles().filter(f => f.extension === EXT)) {
      try {
        const c = JSON.parse(await this.app.vault.cachedRead(file));
        const messages = c.messages || [];
        chats.push({
          file, name: (c.names && c.names.them) || file.basename, avatar: c.avatar, status: c.status, pinned: c.pinned, unread: c.unread,
          last: messages[messages.length - 1], time: messages.length ? messages[messages.length - 1].time : file.stat.ctime,
          words: messages.map(m => m.text || '').join(' ').toLowerCase()
        });
      } catch (e) { chats.push({ file, name: file.basename, time: 0, words: '' }); }
    }
    if (run !== this.run) return;
    this.chats = chats.sort((a, b) => b.time - a.time);
    this.draw();
  }

  draw() {
    const body = this.body, q = this.query;
    body.empty();
    const chats = (this.chats || []).filter(c => !q || c.name.toLowerCase().includes(q) || c.words.includes(q));
    if (!chats.length) body.createDiv({ cls: 'sc-empty', text: q ? 'Nothing found' : 'Tap the pencil to start a chat' });
    const bind = (el, chat) => {
      el.onclick = (e) => this.editing ? this.menu(e, chat) : this.leaf.openFile(chat.file);
      el.oncontextmenu = (e) => { e.preventDefault(); this.menu(e, chat); };
    };
    const grid = body.createDiv('sc-grid');
    for (const chat of chats.filter(c => c.pinned && !q)) {
      const cell = grid.createDiv('sc-pin');
      const wrap = cell.createDiv('sc-pin-face');
      drawAvatar(wrap, this.app, chat.avatar, chat.name, 'sc-avatar-pin');
      if (chat.status) wrap.createDiv('sc-status').createDiv({ cls: 'sc-status-text', text: chat.status });
      const label = cell.createDiv('sc-pin-label');
      if (chat.unread) label.createSpan('sc-dot');
      label.createSpan({ cls: 'sc-pin-name', text: chat.name });
      bind(cell, chat);
    }
    for (const chat of chats.filter(c => !c.pinned || q)) {
      const row = body.createDiv('sc-item');
      row.createSpan('sc-dot' + (chat.unread ? '' : ' sc-hidden'));
      drawAvatar(row, this.app, chat.avatar, chat.name, 'sc-avatar-row');
      const main = row.createDiv('sc-item-main');
      const line = main.createDiv('sc-item-line');
      line.createDiv({ cls: 'sc-item-name', text: chat.name });
      const time = line.createDiv({ cls: 'sc-item-time', text: chat.last ? when(chat.time) : '' });
      setIcon(time.createSpan('sc-chevron'), 'chevron-right');
      main.createDiv({ cls: 'sc-item-last', text: preview(chat.last) });
      bind(row, chat);
    }
  }

  async update(chat, change) {
    await this.app.vault.process(chat.file, data => {
      try { const c = data.trim() ? JSON.parse(data) : defaults(); change(c); return JSON.stringify(c, null, 2); }
      catch (e) { new Notice("This chat file isn't valid JSON."); return data; }
    });
    this.load();
  }

  menu(e, chat) {
    const menu = new Menu();
    const item = (title, icon, fn) => menu.addItem(i => i.setTitle(title).setIcon(icon).onClick(fn));
    item(chat.pinned ? 'Unpin' : 'Pin to top', 'pin', () => this.update(chat, c => { c.pinned = !chat.pinned; }));
    item(chat.unread ? 'Mark as read' : 'Mark as unread', 'circle', () => this.update(chat, c => { c.unread = !chat.unread; }));
    item('Set status', 'message-square', () => new AskModal(this.app, 'Status', chat.status || '', v => this.update(chat, c => { c.status = v; })).open());
    item('Rename', 'pencil', () => new AskModal(this.app, 'Name', chat.name, v => {
      if (v) this.update(chat, c => { c.names = Object.assign({ me: 'Me' }, c.names, { them: v }); });
    }).open());
    item('Delete chat', 'trash', () => new ConfirmModal(this.app, `Delete the chat with ${chat.name}? Attached files are kept.`,
      () => this.app.fileManager.trashFile(chat.file)).open());
    menu.showAtMouseEvent(e);
  }
}

class ConfirmModal extends Modal {
  constructor(app, text, done, label = 'Delete') { super(app); this.text = text; this.done = done; this.label = label; }
  onOpen() {
    this.titleEl.setText(this.text);
    new Setting(this.contentEl)
      .addButton(b => b.setButtonText('Cancel').onClick(() => this.close()))
      .addButton(b => b.setButtonText(this.label).setWarning().onClick(() => { this.close(); this.done(); }));
  }
  onClose() { this.contentEl.empty(); }
}

class GalleryModal extends Modal {
  constructor(view) { super(view.app); this.view = view; this.tab = 'Media'; }
  onOpen() {
    const el = this.contentEl, view = this.view;
    el.empty();
    this.titleEl.setText('Shared in this chat');
    const tabs = el.createDiv('sc-tabs');
    for (const name of ['Media', 'Links', 'Audio', 'Files'])
      tabs.createEl('button', { text: name, cls: name === this.tab ? 'mod-cta' : '' }).onclick = () => { this.tab = name; this.onOpen(); };
    const list = el.createDiv('sc-gallery sc-gallery-' + this.tab.toLowerCase());
    const messages = view.chat.messages.slice().reverse();
    const group = (m) => {
      if (!m.file) return null;
      const kind = m.voice || m.song ? 'audio' : kindOf(m.file.split('.').pop());
      return kind === 'audio' ? 'Audio' : kind === 'file' ? 'Files' : 'Media';
    };
    if (this.tab === 'Links') {
      for (const m of messages) {
        const link = !m.file && findUrl(m.text);
        if (link) list.createDiv({ cls: 'sc-entry-row', text: (m.preview && m.preview.title) || link }).onclick = () => window.open(link);
      }
    } else {
      for (const m of messages.filter(m => group(m) === this.tab)) {
        const src = view.url(m.file);
        let item;
        if (this.tab === 'Media' && src) {
          item = list.createDiv('sc-thumb');
          if (kindOf(m.file.split('.').pop()) === 'video') item.createEl('video', { attr: { src: src + '#t=0.1', muted: '', preload: 'metadata' } });
          else item.createEl('img', { attr: { src } });
        } else item = list.createDiv({ cls: 'sc-entry-row', text: (m.song && m.song.title) || (m.book && m.book.title) || m.file.split('/').pop() });
        item.onclick = () => { this.close(); if (this.tab === 'Audio') view.toggle(m, view.url(m.file)); else view.openViewer(m); };
      }
    }
    if (!list.childElementCount) list.createDiv({ cls: 'sc-empty', text: 'Nothing here yet' });
  }
  onClose() { this.contentEl.empty(); }
}

class ChatView extends TextFileView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin; this.chat = defaults(); this.broken = false;
    this.staged = []; this.draft = ''; this.tried = new Set(); this.fresh = new WeakSet(); this.ui = null;
  }
  getViewType() { return VIEW; }
  getDisplayText() { return this.file ? this.file.basename : 'Self Chat'; }
  getIcon() { return 'message-circle'; }
  getViewData() { return this.broken ? this.data : JSON.stringify(this.chat, null, 2); }
  get online() { return this.plugin.settings.online; }

  setViewData(data, clear) {
    if (clear) this.clear();
    this.data = data;
    const d = defaults();
    try {
      const p = data.trim() ? JSON.parse(data) : {};
      this.chat = Object.assign(d, p, {
        version: 3,
        names: Object.assign(d.names, p.names),
        style: Object.assign(d.style, p.style),
        sounds: Object.assign(d.sounds, p.sounds),
        theme: readTheme(p.theme),
        messages: Array.isArray(p.messages) ? p.messages : []
      });
      this.broken = false;
      if (this.chat.unread) { delete this.chat.unread; this.requestSave(); }
    } catch (e) { this.broken = true; }
    this.render();
  }

  clear() {
    this.stopRecording(true); this.stopPlayer(); this.closeViewer(); this.closeActions();
    this.staged.forEach(x => this.unstage(x, false)); this.staged = [];
    this.chat = defaults(); this.broken = false; this.draft = ''; this.ui = null;
  }

  async onOpen() {
    this.registerEvent(this.app.workspace.on('css-change', () => {
      if (this.file) this.render(false);
    }));
    this.registerInterval(window.setInterval(() => this.fitBottom(), 250));
    this.registerEvent(this.app.workspace.on('active-leaf-change', leaf => {
      this.active = leaf === this.leaf;
      this.applyScreen();
    }));
    this.active = true;
  }
  async onClose() { this.stopRecording(true); this.stopPlayer(); this.closeViewer(); this.closeActions(); setScreen(this, false); }
  applyScreen() {
    setScreen(this, this.active !== false && this.plugin.settings.full);
    this.fitBottom();
  }

  // Keep the input bar clear of Obsidian's floating mobile toolbar.
  fitBottom() {
    if (this.marker) {
      const stick = this.atEnd();
      fitFull(this);
      if (stick) this.ui.list.scrollTop = this.ui.list.scrollHeight;
      return;
    }
    return; // the browser handles the keyboard; nothing to dodge in the app
    const root = this.contentEl;
    const bottom = root.getBoundingClientRect().bottom;
    const nav = document.querySelector('.mobile-navbar');
    let space = 0;
    if (nav) {
      const r = nav.getBoundingClientRect(), css = getComputedStyle(nav);
      const shown = r.height > 0 && css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0';
      if (shown && r.top < bottom) space = bottom - r.top;
    } else if (!root.contains(document.activeElement)) space = 84;
    const value = Math.max(0, Math.round(space + this.plugin.settings.lift)) + 'px';
    if (root.style.paddingBottom === value) return;
    const atEnd = this.atEnd();
    root.style.paddingBottom = value;
    if (atEnd && this.ui) this.ui.list.scrollTop = this.ui.list.scrollHeight;
  }

  atEnd() { const l = this.ui && this.ui.list; return !!l && l.scrollHeight - l.scrollTop - l.clientHeight < 40; }

  commit(scroll) { this.requestSave(); this.render(scroll); }

  url(path) {
    const f = path && this.app.vault.getAbstractFileByPath(path);
    return f ? this.app.vault.getResourcePath(f) : null;
  }
  read(path) {
    const f = this.app.vault.getAbstractFileByPath(path);
    return f ? this.app.vault.readBinary(f) : Promise.reject(new Error('Missing file'));
  }

  // ---------- drawing ----------
  // The composer is built once, so redrawing messages never closes the keyboard.
  render(scrollToEnd = true) {
    const root = this.contentEl;
    root.addClass('sc-root');
    if (this.broken) {
      root.empty(); this.ui = null;
      root.createEl('p', { text: "This chat file isn't valid JSON, so it has been left untouched." });
      return;
    }
    if (!this.ui) {
      root.empty();
      this.ui = { head: root.createDiv('sc-head'), list: root.createDiv('sc-list') };
      this.buildComposer(root);
    }
    this.applyTheme();
    this.renderHead();
    this.renderList(scrollToEnd);
    this.paintComposer();
    this.applyScreen();
    if (scrollToEnd && this.marker) this.ui.list.scrollTop = this.ui.list.scrollHeight;
  }

  applyTheme() {
    const root = this.contentEl, c = this.chat, st = c.style;
    const dark = isDark(c.theme), custom = paletteOf(dark), t = custom || c.theme.palettes[dark ? 'dark' : 'light'];
    root.toggleClass('sc-dark', dark);
    paintChrome(root, custom);
    root.toggleClass('sc-outline', st.outline);
    let font = FONTS[st.font] || FONTS.system;
    if (st.font === 'custom' && st.customFont) font = `"${st.customFont.replace(/["\\;{}]/g, '')}", sans-serif`;
    if (st.font === 'file' && st.fontFile) { this.loadFont(st.fontFile); font = `"${this.fontName(st.fontFile)}", sans-serif`; }
    for (const [k, v] of Object.entries({
      '--sc-bg': t.bg, '--sc-me': t.me, '--sc-me-text': t.meText, '--sc-them': t.them, '--sc-them-text': t.themText,
      '--sc-radius': (st.shape === 'pill' ? 22 : st.radius) + 'px', '--sc-side': st.side + 'px', '--sc-size': st.size + 'px', '--sc-zoom': String(st.size / 16), '--sc-line': st.outlineColor, '--sc-line-w': st.outlineWidth + 'px', '--sc-font': font
    })) root.style.setProperty(k, v);
    for (const key of Object.keys(THEMES)) root.toggleClass('sc-t-' + key, !custom && st.preset === key);
    root.toggleClass('sc-s-grouped', st.shape === 'grouped');
    root.style.setProperty('--sc-paw', svgUrl(paw(18, 19, 1, '#f7cfd8', '#4a3b38'), 36, 36));
  }

  fontName(path) { return 'sc-' + path.replace(/[^a-z0-9]/gi, '-'); }
  async loadFont(path) {
    this.fonts = this.fonts || new Set();
    if (this.fonts.has(path)) return;
    this.fonts.add(path);
    try {
      const face = new FontFace(this.fontName(path), await this.read(path));
      await face.load();
      document.fonts.add(face);
    } catch (e) { new Notice("That font file couldn't be loaded."); }
  }

  renderHead() {
    const head = this.ui.head, c = this.chat;
    head.empty();
    const button = (cls, icon, label, fn) => {
      const b = head.createEl('button', { cls: 'sc-headbtn ' + cls, attr: { 'aria-label': label } });
      setIcon(b, icon);
      b.onclick = fn;
    };
    button('sc-back', 'chevron-left', 'All chats', () => this.goHome());
    button('sc-menu', 'more-vertical', 'Chat menu', (e) => {
      const menu = new Menu();
      menu.addItem(i => i.setTitle('Chat details').setIcon('user').onClick(() => new SettingsModal(this).open()));
      menu.addItem(i => i.setTitle('Appearance').setIcon('sliders-horizontal').onClick(() => new StyleModal(this).open()));
      menu.addItem(i => i.setTitle('Media, links and audio').setIcon('images').onClick(() => new GalleryModal(this).open()));
      menu.showAtMouseEvent(e);
    });
    drawAvatar(head, this.app, c.avatar, c.names.them).onclick = () => new AvatarModal(this).open();
    head.createDiv({ cls: 'sc-name', text: c.names.them + ' ›' }).onclick = () => new SettingsModal(this).open();
  }

  async goHome() {
    this.closeActions();
    setScreen(this, false);
    await this.save();
    await this.leaf.setViewState({ type: HOME, active: true });
  }

  openFile(path) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file) return new Notice('Missing file: ' + path);
    setScreen(this, false);
    // Types Obsidian can't show (EPUB without a reader plugin) go to another app.
    const known = !this.app.viewRegistry || this.app.viewRegistry.getTypeByExtension(file.extension);
    if (!known && this.app.openWithDefaultApp) return this.app.openWithDefaultApp(file.path);
    this.app.workspace.getLeaf('tab').openFile(file);
  }

  renderList(scrollToEnd) {
    const list = this.ui.list, c = this.chat, oldTop = list.scrollTop;
    list.empty();
    const bg = this.url(c.theme.bgImage);
    const preset = THEMES[c.style.preset];
    const wall = !bg && !this.contentEl.hasClass('sc-palette') && preset && preset.wall;
    list.style.backgroundImage = bg ? `url("${bg}")` : wall ? wall() : '';
    list.style.backgroundSize = wall ? preset.size : 'cover';
    let last = 0, animate = false;
    const lastMine = c.messages.map(x => x.side).lastIndexOf('me');
    c.messages.forEach((m, i) => {
      if (m.time - last > 60 * 60 * 1000)
        list.createDiv({ cls: 'sc-time', text: new Date(m.time).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) });
      last = m.time;
      const next = c.messages[i + 1];
      const prev = c.messages[i - 1];
      const grouped = c.style.shape === 'grouped';
      const first = !prev || prev.side !== m.side || m.time - prev.time > 60 * 60 * 1000;
      const end = !next || next.side !== m.side || next.time - m.time > 60 * 60 * 1000 || emojiOnly(next.text || '');
      const tail = !grouped && c.style.tail && end;
      const row = list.createDiv(`sc-row sc-${m.side}` + (tail ? ' sc-tail' : '') + (first ? ' sc-first' : '') + (end ? ' sc-end' : ''));
      if (this.fresh.has(m)) { row.addClass('sc-in'); animate = true; this.fresh.delete(m); }
      if (m.reaction) row.addClass('sc-reacted');
      this.renderMessage(row, m, tail);
      if (c.style.avatars) {
        const side = row.createDiv('sc-who-col');
        const mine = m.side === 'me';
        drawAvatar(side, this.app, mine ? c.myAvatar : c.avatar, c.names[m.side], 'sc-avatar-mini');
        side.createDiv({ text: new Date(m.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) });
        row.prepend(side);
      } else if (grouped && m.side === 'them') {
        const slot = row.createDiv('sc-slot');
        if (end) drawAvatar(slot, this.app, c.avatar, c.names.them, 'sc-avatar-mini');
        row.prepend(slot);
      }
      if (c.style.receipts && i === lastMine) {
        const read = list.createDiv('sc-read');
        read.createEl('b', { text: 'Read ' });
        read.appendText(new Date(m.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      }
    });
    if (!scrollToEnd) { list.scrollTop = oldTop; return; }
    if (animate) {
      list.scrollTop = oldTop;
      requestAnimationFrame(() => list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' }));
    } else {
      const end = () => { list.scrollTop = list.scrollHeight; };
      end(); requestAnimationFrame(end);
    }
    list.querySelectorAll('img').forEach(el => el.addEventListener('load', () => { list.scrollTop = list.scrollHeight; }));
  }

  renderMessage(row, m, tail) {
    const stack = row.createDiv('sc-stack');
    if (m.file) this.renderFile(stack, m, tail);
    else {
      const link = findUrl(m.text);
      if (link) this.renderLink(stack, m, link, tail && m.text.trim() === link);
      if (!link || m.text.trim() !== link) {
        const emoji = emojiOnly(m.text);
        if (emoji && this.chat.style.preset === 'aquarium') this.renderTank(stack, m.text);
        else {
          const el = stack.createDiv({ cls: emoji ? 'sc-emoji' : 'sc-bubble', text: m.text });
          if (!emoji && tail) addTail(el);
        }
      }
    }
    if (m.reaction) {
      // The other side is the one reacting.
      const badge = stack.createDiv('sc-badge ' + (m.side === 'me' ? 'sc-badge-them' : 'sc-badge-me'));
      badge.createSpan({ text: m.reaction });
    }
    this.holdable(row, m, stack);
  }

  holdable(row, m, stack) {
    let timer = 0, x = 0, y = 0, held = false;
    const stop = () => clearTimeout(timer);
    row.addEventListener('pointerdown', (e) => {
      held = false; x = e.clientX; y = e.clientY;
      stop();
      if (e.button === 0) timer = setTimeout(() => { held = true; this.openActions(m, stack); }, 420);
    });
    row.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 9) stop(); });
    for (const name of ['pointerup', 'pointercancel', 'pointerleave']) row.addEventListener(name, stop);
    // A long press must not also open the file or link underneath.
    row.addEventListener('click', (e) => { if (held) { held = false; e.stopPropagation(); e.preventDefault(); } }, true);
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); stop(); this.openActions(m, stack); });
  }

  closeActions() { if (this.overlay) { this.overlay.remove(); this.overlay = null; } }

  openActions(m, stack) {
    if (this.overlay) return;
    if (navigator.vibrate) navigator.vibrate(12);
    const overlay = this.overlay = this.contentEl.createDiv('sc-overlay sc-overlay-' + m.side);
    overlay.onclick = (e) => { if (e.target === overlay) this.closeActions(); };
    // Tapping here shouldn't close the phone keyboard.
    overlay.onmousedown = (e) => e.preventDefault();
    const react = (emoji) => {
      this.closeActions();
      if (m.reaction === emoji) delete m.reaction; else m.reaction = emoji;
      this.commit(false);
    };
    const pill = overlay.createDiv('sc-reactions');
    for (const emoji of ['❤️', '👍', '👎', '😂', '‼️', '❓', '😭', '🔥', '🥺', '✨'])
      pill.createEl('button', { text: emoji, cls: m.reaction === emoji ? 'sc-picked' : '' }).onclick = () => react(emoji);
    pill.createEl('button', { text: '＋' }).onclick = () => {
      overlay.empty();
      overlay.addClass('sc-sheet-open');
      const sheet = overlay.createDiv('sc-picker sc-sheet');
      buildPicker(sheet, this, { onText: react });
    };
    const holder = overlay.createDiv(`sc-held sc-row sc-${m.side}`);
    holder.appendChild(stack.cloneNode(true));

    const card = overlay.createDiv('sc-actions-card');
    const item = (title, icon, fn) => {
      const b = card.createEl('button', { cls: 'sc-action-row' });
      b.createSpan({ text: title });
      setIcon(b.createSpan(), icon);
      b.onclick = () => { this.closeActions(); fn(); };
    };
    if (!m.file) {
      item('Edit', 'pencil', () => new EditModal(this, m).open());
      item('Copy', 'copy', () => navigator.clipboard.writeText(m.text));
      if (m.preview) item('Refresh preview', 'refresh-cw', () => { this.tried.delete(m.preview.url); delete m.preview; this.commit(false); });
    } else {
      item('Save to phone', 'download', () => this.openFile(m.file));
      if (kindOf(m.file.split('.').pop()) === 'image' && !this.plugin.settings.stickers.includes(m.file))
        item('Add to my stickers', 'sticker', async () => { this.plugin.settings.stickers.push(m.file); await this.plugin.save(); new Notice('Added to your stickers.'); });
      if (kindOf(m.file.split('.').pop()) === 'audio' || m.voice || m.song) {
        item(m.voice ? 'Show as song' : 'Show as voice message', 'repeat', () => { this.stopPlayer(); m.voice = !m.voice; this.commit(false); });
        if (!m.voice) {
          item(m.lyricsView ? 'Show cover card' : 'Show lyrics card', 'music', () => { this.stopPlayer(); m.lyricsView = !m.lyricsView; this.commit(false); });
          if (m.song) item('Edit song details', 'pencil', () => new SongModal(this, m).open());
        }
      }
    }
    item('Move to other side', 'arrow-left-right', () => { m.side = m.side === 'me' ? 'them' : 'me'; this.commit(false); });
    item('Undo send', 'trash', () => {
      if (this.player && this.player.m === m) this.stopPlayer();
      this.chat.messages = this.chat.messages.filter(x => x !== m); this.commit(false);
    });
  }

  renderTank(stack, text) {
    const tank = stack.createDiv('sc-bubble sc-tank');
    graphemes(text).forEach((g, i) => {
      const fish = tank.createSpan({ text: g });
      fish.style.left = (6 + (i * 37 + 11) % 82) + '%';
      fish.style.top = (8 + (i * 53 + 5) % 68) + '%';
      fish.style.animationDelay = -(i * 0.7) + 's';
    });
    addTail(tank);
  }

  renderFile(stack, m, tail) {
    const src = this.url(m.file), kind = kindOf(m.file.split('.').pop());
    if (!src) return stack.createDiv({ cls: 'sc-bubble', text: 'Missing file: ' + m.file });
    if (m.voice) return this.renderVoice(stack, m, src);
    if (m.song || kind === 'audio') return this.renderSong(stack, m, src, tail);
    const open = () => this.openViewer(m);
    if (m.sticker) { stack.createEl('img', { cls: 'sc-sticker', attr: { src } }); return; }
    if (kind === 'image') { stack.createEl('img', { cls: 'sc-media', attr: { src } }).onclick = open; return; }
    if (kind === 'video') {
      const box = stack.createDiv('sc-video');
      box.createEl('video', { cls: 'sc-media', attr: { src: src + '#t=0.1', preload: 'metadata', muted: '', playsinline: '' } });
      setIcon(box.createDiv('sc-video-play'), 'play');
      box.onclick = open;
      return;
    }
    if (isBook(m.file)) return this.renderBook(stack, m);
    const b = stack.createDiv({ cls: 'sc-bubble', text: '📎 ' + m.file.split('/').pop() });
    b.onclick = open;
    if (tail) addTail(b);
  }

  renderBook(stack, m) {
    const epub = /\.epub$/i.test(m.file), name = m.file.split('/').pop().replace(/\.[^.]+$/, '');
    const book = m.book || { title: name, author: '', count: 0, cover: '' };
    const card = stack.createDiv('sc-card sc-book');
    const cover = this.url(book.cover);
    if (cover) card.createEl('img', { attr: { src: cover } });
    setIcon(card.createDiv('sc-book-icon'), epub ? 'book-open' : 'files');
    const info = card.createDiv('sc-book-info');
    if (book.count) info.createDiv({ cls: 'sc-book-count', text: `${book.count} ${book.unit}${book.count === 1 ? '' : 'S'}` });
    info.createDiv({ cls: 'sc-book-title', text: book.title });
    if (book.author) info.createDiv({ cls: 'sc-book-author', text: book.author });
    card.onclick = () => this.openViewer(m);
    if (!m.book) this.fill(m, 'book', async () => {
      const data = await this.read(m.file);
      const found = await (epub ? readEpub(data) : readPdf(data));
      const saved = { title: found.title || name, author: found.author, count: found.count, unit: found.unit, cover: '' };
      if (found.art) {
        const png = new Uint8Array(found.art)[0] === 0x89;
        saved.cover = await this.saveToVault(`cover-${Date.now()}.${png ? 'png' : 'jpg'}`, found.art);
      }
      return saved;
    });
  }

  renderLink(stack, m, link, tail) {
    const p = m.preview && m.preview.url === link ? m.preview : null;
    if (!p) {
      const el = stack.createDiv({ cls: 'sc-bubble sc-link', text: link });
      el.onclick = () => window.open(link);
      if (tail) addTail(el);
      this.fetchPreview(m, link);
      return;
    }
    const yt = isYouTube(link);
    const card = stack.createDiv(yt ? 'sc-card sc-yt' : 'sc-card sc-web');
    card.onclick = () => window.open(link);
    if (p.image) {
      const img = card.createEl('img', { attr: { src: p.image } });
      img.onerror = () => img.remove();
    }
    const foot = card.createDiv('sc-foot');
    foot.createDiv({ cls: 'sc-title', text: p.title });
    foot.createDiv({ cls: 'sc-sub', text: yt ? hostOf(link) : p.site });
    if (yt) {
      card.style.setProperty('--sc-card', p.color);
      card.style.color = textOn(p.color);
      if (tail) addTail(card);
    }
  }

  async fetchPreview(m, link) {
    if (!this.online || this.tried.has(link)) return;
    this.tried.add(link);
    const chat = this.chat;
    try {
      const preview = await linkPreview(link);
      if (this.chat !== chat) return this.tried.delete(link);
      const atEnd = this.atEnd();
      m.preview = preview;
      this.commit(atEnd);
    } catch (e) { /* stays a plain link; tried again next time the chat is opened */ }
  }

  // ---------- audio ----------
  stopPlayer() {
    if (!this.player) return;
    this.player.audio.pause();
    cancelAnimationFrame(this.player.frame);
    this.player = null;
  }

  toggle(m, src) {
    if (this.player && this.player.m === m) {
      const a = this.player.audio;
      if (a.paused) a.play(); else a.pause();
      return;
    }
    this.stopPlayer();
    const audio = new Audio(src), p = this.player = { m, audio, frame: 0 };
    const tick = () => {
      if (this.player !== p) return;
      if (p.paint) p.paint();
      p.frame = requestAnimationFrame(tick);
    };
    audio.onended = () => { this.stopPlayer(); this.renderList(false); };
    audio.play().catch(() => new Notice("This audio format can't be played here."));
    this.renderList(false);
    tick();
  }

  playButton(parent, m, src) {
    const b = parent.createEl('button', { cls: 'sc-play', attr: { 'aria-label': 'Play or pause' } });
    const paint = () => {
      const on = this.player && this.player.m === m && !this.player.audio.paused;
      const icon = on ? 'pause' : 'play';
      if (b.dataset.icon !== icon) { b.dataset.icon = icon; setIcon(b, icon); }
    };
    paint();
    b.onclick = (e) => { e.stopPropagation(); this.toggle(m, src); };
    return paint;
  }

  renderVoice(stack, m, src) {
    const box = stack.createDiv('sc-voice');
    const paintButton = this.playButton(box, m, src);
    const wave = box.createDiv('sc-wave');
    const bars = (m.peaks || Array(36).fill(30)).map(p => {
      const bar = wave.createDiv('sc-bar-line');
      bar.style.height = Math.max(4, p * 0.34) + 'px';
      return bar;
    });
    const paint = () => {
      paintButton();
      const a = this.player && this.player.m === m && this.player.audio;
      const done = a && a.duration && isFinite(a.duration) ? a.currentTime / a.duration : 0;
      bars.forEach((bar, i) => bar.toggleClass('sc-played', !a || i / bars.length < done));
    };
    paint();
    if (this.player && this.player.m === m) this.player.paint = paint;
    wave.onclick = (e) => {
      const a = this.player && this.player.m === m && this.player.audio;
      if (!a || !isFinite(a.duration)) return this.toggle(m, src);
      const r = wave.getBoundingClientRect();
      a.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * a.duration;
    };
    if (!m.peaks) this.fill(m, 'peaks', async () => waveform(await this.read(m.file)));
  }

  // Looks something up once, stores it on the message and redraws.
  async fill(m, key, job) {
    const id = key + m.file + m.time;
    if (this.tried.has(id)) return;
    this.tried.add(id);
    const chat = this.chat;
    try {
      const value = await job();
      if (this.chat !== chat) return this.tried.delete(id);
      const atEnd = this.atEnd();
      Object.assign(m, key === 'song' ? { song: value } : { [key]: value });
      this.commit(atEnd);
    } catch (e) { /* tried again next time the chat is opened */ }
  }

  async makeSong(info) {
    const song = { title: info.title, artist: info.artist, cover: '', color: '#6e6e73' };
    if (info.art) {
      const png = new Uint8Array(info.art)[0] === 0x89;
      song.cover = await this.saveToVault(`cover-${Date.now()}.${png ? 'png' : 'jpg'}`, info.art);
      song.color = await pickColour(info.art);
    }
    return song;
  }

  renderSong(stack, m, src, tail) {
    if (!m.song) this.fill(m, 'song', async () => this.makeSong(await songInfo(m.file.split('/').pop(), await this.read(m.file), this.online)));
    const song = m.song || { title: m.file.split('/').pop(), artist: '', cover: '', color: '#6e6e73' };
    const active = this.player && this.player.m === m;
    const row = this.chat.style.song === 'row';
    const lyrics = m.lyricsView || (active && !row);
    const card = stack.createDiv('sc-card ' + (lyrics ? 'sc-lyrics' : row ? 'sc-song sc-songrow' : 'sc-song'));
    card.style.setProperty('--sc-card', song.color);
    if (lyrics) return this.renderLyrics(card, m, song, src, tail);
    if (row) {
      const art = card.createDiv('sc-thumbart'), cover = this.url(song.cover);
      if (cover) art.createEl('img', { attr: { src: cover } }); else art.setText('♫');
      this.songText(card.createDiv('sc-rowtext'), song);
      const paint = this.playButton(card, m, src);
      if (active) this.player.paint = paint;
      card.onclick = () => this.toggle(m, src);
      if (tail) addTail(card);
      return;
    }

    const art = card.createDiv('sc-art');
    const cover = this.url(song.cover);
    if (cover) art.createEl('img', { attr: { src: cover } });
    this.playButton(art, m, src);
    art.onclick = () => this.toggle(m, src);
    const foot = card.createDiv('sc-foot');
    this.songText(foot, song);
    if (tail) addTail(card);
  }

  songText(parent, song) {
    parent.createDiv({ cls: 'sc-title', text: song.title });
    if (song.artist) parent.createDiv({ cls: 'sc-sub', text: song.artist });
    parent.createDiv({ cls: 'sc-sub sc-faint', text: '♫ Music' });
  }

  renderLyrics(card, m, song, src, tail) {
    card.style.color = textOn(song.color);
    const view = card.createDiv('sc-window'), roll = view.createDiv('sc-roll');
    const clock = card.createDiv({ cls: 'sc-clock' });
    const foot = card.createDiv('sc-bottom');
    this.songText(foot.createDiv(), song);
    const paintButton = this.playButton(foot, m, src);
    if (tail) addTail(card);

    const lines = m.lyrics && m.lyrics.lines;
    let rows = [];
    if (lines && lines.length) rows = lines.map(l => roll.createDiv({ cls: 'sc-line', text: l.text }));
    else roll.createDiv({ cls: 'sc-line sc-now', text: lines ? 'No lyrics found' : this.online ? 'Finding lyrics…' : 'Online lookups are off' });
    if (!m.lyrics && m.song && this.online) this.fill(m, 'lyrics', () => findLyrics(song.title, song.artist));

    let shown = -2;
    const paint = () => {
      paintButton();
      const a = this.player && this.player.m === m && this.player.audio;
      const t = a ? a.currentTime : 0;
      clock.setText(`${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`);
      if (!rows.length) return;
      let i = 0;
      if (lines[0].t === undefined) i = a && a.duration ? Math.min(rows.length - 1, Math.floor(t / a.duration * rows.length)) : 0;
      else while (i + 1 < lines.length && lines[i + 1].t <= t + 0.2) i++;
      if (i === shown || !rows[i].offsetParent) return;
      shown = i;
      rows.forEach((r, n) => r.toggleClass('sc-now', n === i));
      roll.style.transform = `translateY(${-rows[i].offsetTop}px)`;
    };
    requestAnimationFrame(paint);
    if (this.player && this.player.m === m) this.player.paint = paint;
  }

  // ---------- viewer inside the chat ----------
  viewable() { return this.chat.messages.filter(m => m.file && !m.voice && !m.song && !m.sticker && kindOf(m.file.split('.').pop()) !== 'audio'); }

  closeViewer() {
    if (!this.viewer) return;
    this.viewer.run++;
    if (this.viewer.doc) this.viewer.doc.destroy();
    this.viewer.el.remove();
    this.viewer = null;
  }

  openViewer(m) {
    this.closeViewer(); this.closePanel();
    if (this.ui) this.ui.input.blur();
    const items = this.viewable();
    if (!items.includes(m)) return this.openFile(m.file);
    const el = this.contentEl.createDiv('sc-viewer');
    el.style.paddingTop = this.contentEl.style.paddingTop;
    // Stops Obsidian's sidebars from reacting to swipes in here.
    for (const name of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(name, e => e.stopPropagation());
    this.viewer = { el, items, index: items.indexOf(m), run: 0, doc: null };
    this.showItem();
  }

  viewerBar(title) {
    const bar = this.viewer.el.createDiv('sc-viewer-bar');
    const button = (icon, label, fn) => {
      const b = bar.createEl('button', { attr: { 'aria-label': label } });
      setIcon(b, icon);
      b.onclick = fn;
    };
    button('x', 'Close', () => this.closeViewer());
    bar.createDiv({ cls: 'sc-viewer-title', text: title });
    return button;
  }

  showItem() {
    const v = this.viewer, m = v.items[v.index], run = ++v.run;
    if (v.doc) { v.doc.destroy(); v.doc = null; }
    v.el.empty();
    const name = m.file.split('/').pop(), ext = name.split('.').pop().toLowerCase(), kind = kindOf(ext), src = this.url(m.file);
    const button = this.viewerBar(`${v.index + 1} of ${v.items.length}`);
    button('layout-grid', 'All media', () => this.showGrid());
    button('download', 'Save to phone', () => { this.closeViewer(); this.openFile(m.file); });
    const stage = v.el.createDiv('sc-stage');
    const step = (by) => {
      const next = v.index + by;
      if (next >= 0 && next < v.items.length) { v.index = next; this.showItem(); }
    };
    if (!src) stage.createDiv({ text: 'Missing file' });
    else if (kind === 'image') {
      const img = stage.createEl('img', { attr: { src } });
      img.onclick = () => stage.toggleClass('sc-zoom', !stage.hasClass('sc-zoom'));
    } else if (kind === 'video') stage.createEl('video', { attr: { src, controls: '', autoplay: '', playsinline: '' } });
    else if (ext === 'pdf') this.showPdf(stage, m, run);
    else if (ext === 'epub') this.showEpub(stage, m, run);
    else stage.createDiv({ text: name });

    const nav = v.el.createDiv('sc-viewer-nav');
    const prev = nav.createEl('button', { text: '‹ Previous' }), next = nav.createEl('button', { text: 'Next ›' });
    prev.disabled = v.index === 0; next.disabled = v.index === v.items.length - 1;
    prev.onclick = () => step(-1); next.onclick = () => step(1);
    let x = 0, y = 0;
    stage.addEventListener('pointerdown', (e) => { x = e.clientX; y = e.clientY; });
    stage.addEventListener('pointerup', (e) => {
      const dx = e.clientX - x, dy = e.clientY - y;
      if (kind === 'image' && !stage.hasClass('sc-zoom') && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    });
  }

  async showPdf(stage, m, run) {
    stage.addClass('sc-pages');
    const live = () => this.viewer && this.viewer.run === run;
    try {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: new Uint8Array((await this.read(m.file)).slice(0)) }).promise;
      if (!live()) return doc.destroy();
      this.viewer.doc = doc;
      let shown = 0;
      // Pages are drawn a few at a time so big files don't freeze the phone.
      const more = stage.createEl('button', { text: 'Show more pages' });
      const draw = async () => {
        more.remove();
        for (const end = Math.min(shown + 8, doc.numPages); shown < end && live();) {
          const page = await doc.getPage(++shown), base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(1100, stage.clientWidth * 2) / base.width });
          const canvas = stage.createEl('canvas');
          canvas.width = viewport.width; canvas.height = viewport.height;
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        }
        if (live() && shown < doc.numPages) stage.appendChild(more);
      };
      more.onclick = draw;
      await draw();
    } catch (e) { if (live()) stage.createDiv({ text: "Couldn't show this PDF here. Try saving it to your phone." }); }
  }

  async showEpub(stage, m, run) {
    stage.addClass('sc-pages');
    const live = () => this.viewer && this.viewer.run === run;
    try {
      const book = await epubReader(await this.read(m.file));
      if (!live()) return;
      let at = m.page || 0;
      const show = async () => {
        const blocks = await book.load(at);
        if (!live()) return;
        stage.empty(); stage.scrollTop = 0;
        const page = stage.createDiv('sc-reading');
        for (const b of blocks) page.createEl(b.tag, { text: b.text });
        const bar = stage.createDiv('sc-viewer-nav');
        const prev = bar.createEl('button', { text: '‹ Page' }), next = bar.createEl('button', { text: 'Page ›' });
        bar.insertBefore(createSpanEl(`${at + 1} / ${Math.max(1, book.length)}`), next);
        prev.disabled = at === 0; next.disabled = at >= book.length - 1;
        const turn = (by) => { at += by; m.page = at; this.requestSave(); show(); };
        prev.onclick = () => turn(-1); next.onclick = () => turn(1);
      };
      await show();
    } catch (e) { if (live()) stage.createDiv({ text: "Couldn't read this EPUB here." }); }
  }

  showGrid() {
    const v = this.viewer;
    v.run++; v.el.empty();
    this.viewerBar('All media');
    const grid = v.el.createDiv('sc-viewer-grid');
    v.items.forEach((m, i) => {
      const cell = grid.createDiv('sc-thumb'), src = this.url(m.file), kind = kindOf(m.file.split('.').pop());
      const cover = m.book && this.url(m.book.cover);
      if (src && kind === 'image') cell.createEl('img', { attr: { src } });
      else if (src && kind === 'video') cell.createEl('video', { attr: { src: src + '#t=0.1', muted: '', preload: 'metadata' } });
      else if (cover) cell.createEl('img', { attr: { src: cover } });
      else cell.createDiv({ cls: 'sc-thumb-name', text: m.file.split('/').pop() });
      cell.onclick = () => { v.index = i; this.showItem(); };
    });
  }

  // ---------- emoji keyboard ----------
  closePanel() {
    if (!this.ui || !this.ui.panel) return;
    this.ui.panel.empty();
    this.ui.panel.removeClass('sc-open');
  }

  togglePanel() {
    const { panel, input } = this.ui;
    if (panel.hasClass('sc-open')) { this.closePanel(); input.focus(); return; }
    const atEnd = this.atEnd();
    input.blur();
    panel.addClass('sc-open');
    const edit = (start, end, text) => {
      input.setRangeText(text, start, end, 'end');
      this.draft = input.value;
      this.paintAction();
    };
    buildPicker(panel, this, {
      onText: (text) => edit(input.selectionStart, input.selectionEnd, text),
      onDelete: () => {
        const end = input.selectionEnd, start = input.selectionStart;
        if (start !== end) return edit(start, end, '');
        const last = Array.from(new Intl.Segmenter().segment(input.value.slice(0, end))).pop();
        if (last) edit(last.index, end, '');
      },
      send: (what) => this.sendPicture(what)
    });
    this.fitBottom();
    if (atEnd) this.ui.list.scrollTop = this.ui.list.scrollHeight;
  }

  async sendPicture({ url, path, sticker }) {
    const chat = this.chat, side = chat.side;
    try {
      if (!path) {
        const data = (await requestUrl({ url })).arrayBuffer;
        const ext = new Uint8Array(data)[0] === 0x47 ? 'gif' : 'webp';
        path = await this.saveToVault(`${sticker ? 'sticker' : 'gif'}-${Date.now()}.${ext}`, data);
      }
      if (this.chat !== chat) return;
      this.playSound(side);
      this.push({ side, file: path, time: Date.now(), ...(sticker ? { sticker: true } : {}) });
    } catch (e) { new Notice("Couldn't send that. Check your connection."); }
  }

  // ---------- composer ----------
  buildComposer(root) {
    const bar = root.createDiv('sc-bar');
    const who = bar.createEl('button', { cls: 'sc-who' });
    const plus = bar.createEl('button', { cls: 'sc-round', attr: { 'aria-label': 'Attach' } });
    setIcon(plus, 'plus');
    const box = bar.createDiv('sc-box');
    const tray = box.createDiv('sc-tray');
    const line = box.createDiv('sc-entry');
    const input = line.createEl('textarea', { cls: 'sc-input', attr: { rows: '1' } });
    input.value = this.draft;
    const smile = line.createEl('button', { cls: 'sc-action sc-smile', attr: { 'aria-label': 'Emoji, GIFs and stickers' } });
    setIcon(smile, 'smile');
    const action = line.createEl('button', { cls: 'sc-action', attr: { 'aria-label': 'Send or record' } });
    const panel = root.createDiv('sc-picker');
    Object.assign(this.ui, { who, tray, input, action, panel });
    smile.onmousedown = (e) => e.preventDefault();
    smile.onclick = () => this.togglePanel();
    input.addEventListener('focus', () => this.closePanel());

    let typing = false;
    const keepKeyboard = (button) => {
      button.onpointerdown = () => { typing = document.activeElement === input; };
      button.onmousedown = (e) => e.preventDefault();
    };
    const refocus = () => { if (typing) input.focus({ preventScroll: true }); };
    keepKeyboard(who); keepKeyboard(action);
    who.onclick = () => { this.chat.side = this.chat.side === 'me' ? 'them' : 'me'; this.paintComposer(); this.requestSave(); refocus(); };
    input.oninput = () => { this.draft = input.value; this.paintAction(); };
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !this.app.isMobile) { e.preventDefault(); this.send(); }
    };
    action.onclick = () => {
      if (this.recorder) this.stopRecording();
      else if (input.value.trim() || this.staged.length) { this.send(); refocus(); }
      else this.startRecording();
    };
    plus.onclick = () => this.pickFiles('image/*,video/*,audio/*,*/*', true, (files) => this.stage(files));
  }

  paintComposer() {
    const { who, tray, input } = this.ui, c = this.chat;
    who.setText(c.names[c.side]);
    who.className = `sc-who sc-who-${c.side}`;
    input.placeholder = this.staged.length ? 'Add comment or Send' : `Message as ${c.names[c.side]}`;
    tray.empty();
    for (const x of this.staged) {
      const chip = tray.createDiv('sc-chip sc-chip-' + x.kind);
      if (x.kind === 'image') chip.createEl('img', { attr: { src: x.src } });
      else if (x.kind === 'video') chip.createEl('video', { attr: { src: x.src, muted: '', playsinline: '' } });
      else if (x.kind === 'audio') {
        if (x.artSrc) chip.createEl('img', { attr: { src: x.artSrc } });
        else chip.createDiv({ cls: 'sc-noart', text: '♫' });
        const text = chip.createDiv();
        if (x.info) this.songText(text, x.info); else text.setText('Reading song…');
      } else chip.createDiv({ text: '📎 ' + x.file.name });
      const close = chip.createEl('button', { cls: 'sc-x', attr: { 'aria-label': 'Remove' } });
      setIcon(close, 'x');
      close.onclick = () => this.unstage(x);
    }
    this.paintAction();
  }

  paintAction() {
    const { input, action } = this.ui;
    const ready = input.value.trim() || this.staged.length;
    setIcon(action, this.recorder ? 'square' : ready ? 'arrow-up' : 'mic');
    action.toggleClass('sc-ready', !!ready || !!this.recorder);
  }

  stage(files) {
    for (const file of files) {
      const kind = kindOf(file.name.split('.').pop());
      const x = { file, kind, src: URL.createObjectURL(file) };
      this.staged.push(x);
      if (kind === 'audio') x.ready = file.arrayBuffer().then(async buf => {
        x.info = await songInfo(file.name, buf, this.online);
        if (x.info.art) x.artSrc = URL.createObjectURL(new Blob([x.info.art]));
        if (this.staged.includes(x)) this.paintComposer();
      });
    }
    this.paintComposer();
  }

  unstage(x, repaint = true) {
    URL.revokeObjectURL(x.src);
    if (x.artSrc) URL.revokeObjectURL(x.artSrc);
    this.staged = this.staged.filter(y => y !== x);
    if (repaint && this.ui) this.paintComposer();
  }

  push(message) {
    this.fresh.add(message);
    this.chat.messages.push(message);
    this.commit(true);
  }

  async send() {
    if (this.sending) return;
    this.sending = true;
    const chat = this.chat, side = chat.side, items = this.staged.slice(), text = this.ui.input.value.trim();
    this.draft = this.ui.input.value = '';
    this.playSound(side);
    try {
      for (const x of items) {
        try {
          if (x.ready) await x.ready;
          const path = await this.saveToVault(x.file.name, await x.file.arrayBuffer());
          const m = { side, file: path, time: Date.now() };
          if (x.kind === 'audio') m.song = await this.makeSong(x.info);
          if (this.chat !== chat) { new Notice('Chat changed. The file is saved in your vault but was not sent.'); return; }
          this.unstage(x, false);
          this.push(m);
        } catch (e) { new Notice(`Couldn't add ${x.file.name}: ${e.message}`); }
      }
      if (text && this.chat === chat) this.push({ side, text, time: Date.now() });
    } finally { this.sending = false; }
    if (this.ui) this.paintComposer();
  }

  // Right side plays the send sound, left side the receive sound.
  playSound(side) {
    const src = this.url(this.chat.sounds[side === 'me' ? 'send' : 'receive']);
    if (src) new Audio(src).play().catch(() => {});
  }

  pickFiles(accept, multiple, done) {
    const el = document.body.createEl('input', { type: 'file', attr: { accept } });
    el.multiple = multiple;
    el.style.display = 'none';
    el.onchange = () => { done(Array.from(el.files)); el.remove(); };
    el.oncancel = () => el.remove();
    el.click();
  }

  // Picks one file, copies it into the vault and hands back its path.
  choose(accept, done) {
    const chat = this.chat;
    this.pickFiles(accept, false, async (files) => {
      if (!files[0]) return;
      try {
        const path = await this.saveToVault(files[0].name, await files[0].arrayBuffer());
        if (this.chat === chat) done(path);
      } catch (e) { new Notice(`Couldn't add ${files[0].name}: ${e.message}`); }
    });
  }

  async saveToVault(name, buffer) {
    const path = await this.app.fileManager.getAvailablePathForAttachment(name, this.file.path);
    await this.app.vault.createBinary(normalizePath(path), buffer);
    return normalizePath(path);
  }

  async startRecording() {
    if (this.starting) return;
    this.starting = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream), parts = [], chat = this.chat;
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        this.recorder = null;
        if (rec.discard) return;
        try {
          const ext = rec.mimeType.includes('mp4') ? 'm4a' : rec.mimeType.includes('ogg') ? 'ogg' : 'webm';
          const buf = await new Blob(parts).arrayBuffer();
          const path = await this.saveToVault(`voice-${Date.now()}.${ext}`, buf);
          const peaks = await waveform(buf);
          if (this.chat !== chat) return;
          this.playSound(chat.side);
          this.push({ side: chat.side, file: path, voice: true, peaks, time: Date.now() });
        } catch (e) { new Notice("Couldn't save the voice message: " + e.message); }
      };
      rec.start();
      this.recorder = rec;
      new Notice('Recording… tap the square to send.');
      this.paintAction();
    } catch (e) { new Notice('Microphone not available. You can still attach audio with +.'); }
    this.starting = false;
  }

  stopRecording(discard = false) {
    if (!this.recorder) return;
    this.recorder.discard = discard;
    this.recorder.stop();
    if (discard) this.recorder = null;
  }
}

class EditModal extends Modal {
  constructor(view, message) { super(view.app); this.view = view; this.message = message; }
  onOpen() {
    this.titleEl.setText('Edit message');
    const area = this.contentEl.createEl('textarea', { cls: 'sc-edit' });
    area.value = this.message.text;
    new Setting(this.contentEl).addButton(b => b.setButtonText('Save').setCta().onClick(() => {
      if (area.value.trim()) { this.message.text = area.value.trim(); delete this.message.preview; this.view.commit(false); }
      this.close();
    }));
  }
  onClose() { this.contentEl.empty(); }
}

class SettingsModal extends Modal {
  constructor(view) { super(view.app); this.view = view; }
  onOpen() {
    const view = this.view, chat = view.chat, plugin = view.plugin, el = this.contentEl;
    el.empty();
    this.titleEl.setText('Chat details');
    const save = () => view.commit(false);
    const th = chat.theme, mode = isDark(th) ? 'dark' : 'light';
    const file = (name, current, accept, set) => new Setting(el).setName(name).setDesc(current ? 'Added' : 'None')
      .addButton(b => b.setButtonText('Choose').onClick(() => view.choose(accept, path => { set(path); save(); this.onOpen(); })))
      .addButton(b => b.setButtonText('Remove').onClick(() => { set(''); save(); this.onOpen(); }));

    el.createEl('h4', { text: 'People' });
    for (const [key, label] of [['them', 'Their name'], ['me', 'Your name']])
      new Setting(el).setName(label).addText(t => t.setValue(chat.names[key]).onChange(v => { chat.names[key] = v || key; save(); }));
    file('Their photo', chat.avatar, 'image/*', p => { chat.avatar = p; });
    file('Your photo', chat.myAvatar, 'image/*', p => { chat.myAvatar = p; });
    new Setting(el).setName('Status').addText(t => t.setValue(chat.status).onChange(v => { chat.status = v; save(); }));
    new Setting(el).setName('Pin to top').addToggle(t => t.setValue(chat.pinned).onChange(v => { chat.pinned = v; save(); }));

    el.createEl('h4', { text: 'Background' });
    new Setting(el).setName('Light or dark').addDropdown(d => d
      .addOptions({ plugin: 'Same as the app', light: 'Light', dark: 'Dark' }).setValue(th.mode === 'obsidian' ? 'plugin' : th.mode)
      .onChange(v => { th.mode = v; save(); this.onOpen(); }));
    new Setting(el).setName('Colour').setDesc(`For ${mode} mode`)
      .addColorPicker(p => p.setValue(th.palettes[mode].bg).onChange(v => { th.palettes[mode].bg = v; save(); }));
    file('Wallpaper', th.bgImage, 'image/*', p => { th.bgImage = p; });

    el.createEl('h4', { text: 'Sounds' });
    file('Sending', chat.sounds.send, 'audio/*', p => { chat.sounds.send = p; });
    file('Receiving', chat.sounds.receive, 'audio/*', p => { chat.sounds.receive = p; });
  }
  onClose() { this.contentEl.empty(); }
}

class StyleModal extends Modal {
  constructor(view) { super(view.app); this.view = view; }
  onOpen() {
    const view = this.view, chat = view.chat, st = chat.style, el = this.contentEl;
    el.empty();
    this.titleEl.setText('Appearance');
    const save = () => view.commit(false);
    const mode = isDark(chat.theme) ? 'dark' : 'light', pal = chat.theme.palettes[mode];
    el.createEl('h4', { text: 'Theme' });
    const grid = el.createDiv('sc-themes');
    for (const [key, theme] of Object.entries(THEMES)) {
      const b = grid.createEl('button', { cls: 'sc-swatch' + (st.preset === key ? ' sc-chosen' : '') });
      const art = b.createDiv('sc-swatch-art');
      art.style.backgroundColor = theme.bg || '#ffffff';
      if (theme.wall) { art.style.backgroundImage = theme.wall(); art.style.backgroundSize = key === 'pond' ? 'cover' : theme.size; }
      for (const c of [theme.them || '#e9e9eb', theme.me || '#1f8fff']) art.createDiv('sc-swatch-bubble').style.background = c;
      b.createDiv({ text: theme.name });
      b.onclick = () => { applyPreset(chat, key); save(); this.onOpen(); };
    }
    el.createEl('h4', { text: 'Bubbles' });
    if (view.plugin.settings.palette.on) el.createEl('p', { text: 'Your colour theme is on (home ••• button), so it replaces these colours.' });
    new Setting(el).setName('Bubble style').addDropdown(d => d.addOptions({ imessage: 'iMessage (tail)', pill: 'Round pills', grouped: 'Stacked (Instagram style)' }).setValue(st.shape).onChange(v => { st.shape = v; save(); }));
    new Setting(el).setName('Song style').addDropdown(d => d.addOptions({ card: 'Big cover card', row: 'Small row with play button' }).setValue(st.song).onChange(v => { st.song = v; save(); }));
    new Setting(el).setName('Outline').addToggle(t => t.setValue(st.outline).onChange(v => { st.outline = v; save(); }));
    new Setting(el).setName('Outline colour').addColorPicker(p => p.setValue(st.outlineColor).onChange(v => { st.outlineColor = v; save(); }));
    new Setting(el).setName('Outline thickness').addSlider(s => s.setLimits(1, 6, 0.5).setValue(st.outlineWidth).setDynamicTooltip().onChange(v => { st.outlineWidth = v; save(); }));
    el.createEl('h4', { text: 'Size and layout' });
    new Setting(el).setName('Bubble and text size').addSlider(sl => sl.setLimits(12, 24, 1).setValue(st.size).setDynamicTooltip().onChange(v => { st.size = v; save(); }));
    new Setting(el).setName('Space at the sides').addSlider(sl => sl.setLimits(6, 60, 2).setValue(st.side).setDynamicTooltip().onChange(v => { st.side = v; save(); }));
    new Setting(el).setName('Photos beside messages').addToggle(t => t.setValue(st.avatars).onChange(v => { st.avatars = v; save(); }));
    new Setting(el).setName('Read receipt').addToggle(t => t.setValue(st.receipts).onChange(v => { st.receipts = v; save(); }));
    new Setting(el).setName('Bubble tail').addToggle(t => t.setValue(st.tail).onChange(v => { st.tail = v; save(); }));
    new Setting(el).setName('Corner radius').addSlider(s => s.setLimits(0, 20, 1).setValue(st.radius).setDynamicTooltip().onChange(v => { st.radius = v; save(); }));
    el.createEl('h4', { text: 'Colours' });
    for (const [key, label] of [['me', 'Right bubble'], ['meText', 'Right bubble text'], ['them', 'Left bubble'], ['themText', 'Left bubble text']])
      new Setting(el).setName(label).setDesc(`For ${mode} mode`).addColorPicker(p => p.setValue(pal[key]).onChange(v => { pal[key] = v; save(); }));
    el.createEl('h4', { text: 'Text' });
    new Setting(el).setName('Font').addDropdown(d => d
      .addOptions({ system: 'Phone default', obsidian: 'Obsidian text font', serif: 'Serif', rounded: 'Rounded', mono: 'Monospace', casual: 'Casual', handwriting: 'Handwriting', custom: 'Installed font (type name)', file: 'My font file' })
      .setValue(st.font).onChange(v => { st.font = v; save(); this.onOpen(); }));
    if (st.font === 'custom')
      new Setting(el).setName('Font name').addText(t => t.setValue(st.customFont).onChange(v => { st.customFont = v; save(); }));
    if (st.font === 'file')
      new Setting(el).setName('Font file').setDesc(st.fontFile || 'Choose a .ttf, .otf or .woff file')
        .addButton(b => b.setButtonText('Choose').onClick(() => view.choose('.ttf,.otf,.woff,.woff2', path => { st.fontFile = path; save(); this.onOpen(); })));
    new Setting(el).addButton(b => b.setButtonText('Reset to default').onClick(() => {
      chat.style = defaults().style;
      const fresh = palettes();
      for (const m of ['light', 'dark']) chat.theme.palettes[m] = { ...fresh[m], bg: chat.theme.palettes[m].bg };
      save(); this.onOpen();
    }));
  }
  onClose() { this.contentEl.empty(); }
}

class AvatarModal extends Modal {
  constructor(view) { super(view.app); this.view = view; }
  onOpen() {
    const view = this.view, chat = view.chat, el = this.contentEl;
    el.empty();
    this.titleEl.setText('Profile photo');
    const circle = el.createDiv('sc-avatar sc-avatar-big');
    const src = view.url(chat.avatar);
    if (src) circle.createEl('img', { attr: { src } });
    else circle.setText((chat.names.them.trim()[0] || '?').toUpperCase());
    new Setting(el)
      .addButton(b => b.setButtonText('Choose photo').setCta().onClick(() => view.choose('image/*', path => { chat.avatar = path; view.commit(false); this.onOpen(); })))
      .addButton(b => b.setButtonText('Remove').onClick(() => { chat.avatar = ''; view.commit(false); this.onOpen(); }));
  }
  onClose() { this.contentEl.empty(); }
}

class SongModal extends Modal {
  constructor(view, message) { super(view.app); this.view = view; this.message = message; }
  onOpen() {
    const view = this.view, m = this.message, el = this.contentEl, draft = { ...m.song };
    el.empty();
    this.titleEl.setText('Song details');
    new Setting(el).setName('Title').addText(t => t.setValue(draft.title).onChange(v => { draft.title = v; }));
    new Setting(el).setName('Artist').addText(t => t.setValue(draft.artist).onChange(v => { draft.artist = v; }));
    new Setting(el).setName('Album art').addButton(b => b.setButtonText('Choose').onClick(() => view.choose('image/*', async path => {
      m.song.cover = draft.cover = path;
      m.song.color = draft.color = await pickColour(await view.read(path));
      view.commit(false);
    })));
    new Setting(el).addButton(b => b.setButtonText('Save and find lyrics').setCta().onClick(() => {
      m.song = draft; delete m.lyrics; view.tried.delete('lyrics' + m.file + m.time); view.commit(false); this.close();
    }));
  }
  onClose() { this.contentEl.empty(); }
}

module.exports = class SelfChatPlugin extends Plugin {
  save() { return this.saveData(this.settings); }
  refreshViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) if (leaf.view.render) leaf.view.render(false);
    for (const leaf of this.app.workspace.getLeavesOfType(HOME)) if (leaf.view.apply) leaf.view.apply();
  }

  async onload() {
    PLUGIN = this;
    this.settings = Object.assign({ lift: 0, online: true, mode: 'obsidian', full: false, newLook: null, giphyKey: '', stickers: [], recent: [],
      palette: { on: false, seed: '#8e7cc3', variant: 'soft' } }, await this.loadData());
    this.registerView(VIEW, leaf => new ChatView(leaf, this));
    this.registerView(HOME, leaf => new HomeView(leaf, this));
    this.registerExtensions([EXT], VIEW);
    this.addRibbonIcon('message-circle', 'Self Chat', () => this.openHome());
    this.addCommand({ id: 'home', name: 'Open messages', callback: () => this.openHome() });
    this.addCommand({ id: 'new-chat', name: 'New chat', callback: () => new AskModal(this.app, 'Who is this chat with?', '', name => this.newChat(name)).open() });
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => this.relink(file.path, oldPath)));
  }

  async openHome() {
    const open = this.app.workspace.getLeavesOfType(HOME)[0];
    if (open) return this.app.workspace.revealLeaf(open);
    await this.app.workspace.getLeaf(true).setViewState({ type: HOME, active: true });
  }

  async newChat(name, leaf) {
    let n = 1, path = 'Chat.' + EXT;
    while (this.app.vault.getAbstractFileByPath(path)) path = `Chat ${++n}.${EXT}`;
    const chat = defaults();
    chat.names.them = name || 'New chat';
    if (this.settings.newLook) setLook(chat, copy(this.settings.newLook));
    const file = await this.app.vault.create(path, JSON.stringify(chat, null, 2));
    await (leaf || this.app.workspace.getLeaf(true)).openFile(file);
  }

  // Keep attachments linked when they are renamed or moved.
  async relink(newPath, oldPath) {
    if (this.settings.stickers.includes(oldPath)) {
      this.settings.stickers = this.settings.stickers.map(p => p === oldPath ? newPath : p);
      await this.save();
    }
    for (const f of this.app.vault.getFiles().filter(f => f.extension === EXT)) {
      const needle = JSON.stringify(oldPath);
      if (!(await this.app.vault.cachedRead(f)).includes(needle)) continue;
      await this.app.vault.process(f, data => {
        try {
          return JSON.stringify(JSON.parse(data, (key, value) => key !== 'text' && value === oldPath ? newPath : value), null, 2);
        } catch (e) { return data; }
      });
    }
  }
};

window.SelfChat = module.exports;
})();
