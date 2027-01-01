// Stands in for the parts of Obsidian the chat code uses, with storage kept in the browser.
(() => {
const P = HTMLElement.prototype;
P.createEl = function (tag, o = {}) {
  const e = document.createElement(tag);
  if (typeof o === 'string') o = { cls: o };
  if (o.cls) e.className = o.cls;
  if (o.text !== undefined) e.textContent = o.text;
  if (o.type) e.type = o.type;
  for (const [k, v] of Object.entries(o.attr || {})) e.setAttribute(k, v);
  this.appendChild(e);
  return e;
};
P.createDiv = function (o) { return this.createEl('div', o); };
P.createSpan = function (o) { return this.createEl('span', o); };
P.empty = function () { this.replaceChildren(); };
P.addClass = function (...c) { this.classList.add(...c); };
P.removeClass = function (...c) { this.classList.remove(...c); };
P.hasClass = function (c) { return this.classList.contains(c); };
P.toggleClass = function (c, on) { this.classList.toggle(c, on); };
P.setText = function (t) { this.textContent = t; };
P.appendText = function (t) { this.append(t); };

const ICONS = {
  'arrow-up': 'M12 19V5M6 11l6-6 6 6', 'chevron-left': 'M15 5l-7 7 7 7', 'chevron-right': 'M9 5l7 7-7 7', x: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16 16l4 4', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', square: 'M7 7h10v10H7z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0M12 18v3', smile: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M8 14c2 3 6 3 8 0M9 9v.5M15 9v.5',
  'more-vertical': 'M12 5v.5M12 12v.5M12 19v.5', 'more-horizontal': 'M5 12h.5M12 12h.5M19 12h.5', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', pencil: 'M4 20l1-4L16 5l3 3L8 19z',
  'square-pen': 'M20 13v7H4V4h7M9 15l1-4 8-8 3 3-8 8z', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  'sliders-horizontal': 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6', images: 'M3 6h14v13H3zM7 3h14v13M6 16l4-4 6 6', user: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4 21c1-8 15-8 16 0',
  'book-open': 'M3 5c4-1 7 0 9 2c2-2 5-3 9-2v13c-4-1-7 0-9 2c-2-2-5-3-9-2zM12 7v13', files: 'M8 3h8l4 4v10H8zM16 3v4h4M8 7H4v14h11v-4', 'layout-grid': 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  'message-square': 'M4 4h16v12H9l-5 4z', 'refresh-cw': 'M20 11a8 8 0 1 0-2 6M20 4v7h-7', sticker: 'M14 3H5v18h14V8zM14 3v5h5M8 14c2 3 6 3 8 0', music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3h3M20 16a3 3 0 1 1-3-3h3',
  repeat: 'M17 3l4 4-4 4M3 11V7h18M7 21l-4-4 4-4M21 13v4H3', 'arrow-left-right': 'M7 8h14l-4-4M17 16H3l4 4', pin: 'M9 3h6l-1 7 4 4H6l4-4zM12 14v7', circle: 'M12 6a6 6 0 1 0 0 12a6 6 0 0 0 0-12',
  undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10', redo: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10', check: 'M5 13l5 5L19 7', shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3',
  'skip-forward': 'M5 6l9 6-9 6zM18 6v12', 'alert-circle': 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 8v5M12 16v.5', reply: 'M10 8V4L3 11l7 7v-4c6 0 9 2 11 6c0-7-4-12-11-12z', 'map-pin': 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11M12 8a2 2 0 1 0 0 4a2 2 0 0 0 0-4',
  heart: 'M12 20S3 14.500 3 8.500a4.500 4.500 0 0 1 9-1.500a4.500 4.500 0 0 1 9 1.500C21 14.500 12 20 12 20z', upload: 'M12 16V4M7 9l5-5 5 5M5 20h14', 'volume-2': 'M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12',
  palette: 'M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500s0-2.500 1.500-2.500h2a4 4 0 0 0 4-4c0-5-4-9-9-9M7 11v.5M10 7v.5M15 7v.5', sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19',
  moon: 'M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z', 'sun-moon': 'M12 8a3 3 0 1 0 4 4a4 4 0 0 1-4-4M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19', type: 'M4 7V4h16v3M12 4v16M9 20h6',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5', globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', 'sticky-note': 'M4 4h16v11l-5 5H4zM15 20v-5h5', video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3', info: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 11v5M12 8v.5',
  'external-link': 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', maximize: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  settings: 'M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'
};
const setIcon = (el, name) => {
  el.innerHTML = `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name] || ICONS.circle}"/></svg>`;
};

// ---------- storage ----------
const db = new Promise((done, fail) => {
  const open = indexedDB.open('selfchat', 1);
  open.onupgradeneeded = () => { open.result.createObjectStore('files', { keyPath: 'path' }); open.result.createObjectStore('meta'); };
  open.onsuccess = () => done(open.result);
  open.onerror = () => fail(open.error);
});
const tx = async (store, mode, fn) => {
  const d = await db;
  return new Promise((done, fail) => {
    const t = d.transaction(store, mode), req = fn(t.objectStore(store));
    t.oncomplete = () => done(req && req.result);
    t.onerror = t.onabort = () => fail(t.error || new Error('Storage is full'));
  });
};
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', pdf: 'application/pdf', epub: 'application/epub+zip', selfchat: 'application/json' };

const files = new Map(), listeners = {};
const emit = (name, ...args) => (listeners[name] || []).slice().forEach(fn => fn(...args));
const on = (name, fn) => { (listeners[name] = listeners[name] || []).push(fn); return () => { listeners[name] = listeners[name].filter(x => x !== fn); }; };
const info = (path) => {
  const name = path.split('/').pop(), dot = name.lastIndexOf('.');
  return { path, name, basename: dot < 0 ? name : name.slice(0, dot), extension: dot < 0 ? '' : name.slice(dot + 1).toLowerCase() };
};
async function write(path, data) {
  const old = files.get(path), file = old || info(path);
  const blob = new Blob([data], { type: TYPES[file.extension] || 'application/octet-stream' });
  const stat = { ctime: old ? old.stat.ctime : Date.now(), mtime: Date.now(), size: blob.size };
  await tx('files', 'readwrite', s => s.put({ path, blob, stat }));
  if (file.url) URL.revokeObjectURL(file.url);
  Object.assign(file, { blob, stat, url: null });
  files.set(path, file);
  emit(old ? 'modify' : 'create', file);
  return file;
}
const free = (path) => {
  const dot = path.lastIndexOf('.'), stem = path.slice(0, dot), ext = path.slice(dot);
  for (let n = 1, p = path; ; p = `${stem} ${++n}${ext}`) if (!files.has(p)) return p;
};
const vault = {
  on, getFiles: () => [...files.values()], getAbstractFileByPath: (p) => files.get(p) || null,
  getResourcePath: (f) => f.url || (f.url = URL.createObjectURL(f.blob)),
  read: (f) => f.blob.text(), cachedRead: (f) => f.blob.text(), readBinary: (f) => f.blob.arrayBuffer(),
  create: write, createBinary: write, modify: (f, d) => write(f.path, d), modifyBinary: (f, d) => write(f.path, d),
  async process(f, fn) { const next = fn(await f.blob.text()); await write(f.path, next); return next; },
  async remove(f) { await tx('files', 'readwrite', s => s.delete(f.path)); if (f.url) URL.revokeObjectURL(f.url); files.delete(f.path); emit('delete', f); }
};

// ---------- little UI pieces ----------
const layers = []; // things the back button can close, newest last
const layer = window.selfChatLayer = (close) => { layers.push(close); return () => { const i = layers.indexOf(close); if (i >= 0) layers.splice(i, 1); }; };

class Notice {
  constructor(text) {
    const host = document.getElementById('toasts');
    const t = host.createDiv({ cls: 'toast', text });
    setTimeout(() => t.remove(), 3500);
  }
}
class Modal {
  constructor(app) {
    this.app = app;
    this.shade = document.createElement('div'); this.shade.className = 'shade';
    const sheet = this.shade.createDiv('sheet'), bar = sheet.createDiv('sheet-bar');
    bar.createDiv('sheet-grip');
    this.titleEl = bar.createEl('h3');
    const done = bar.createEl('button', { cls: 'sheet-done', text: 'Done' });
    done.onclick = () => this.close();
    this.contentEl = sheet.createDiv('sheet-body');
    this.modalEl = sheet; this.containerEl = this.shade;
    this.shade.onclick = (e) => { if (e.target === this.shade) this.close(); };
  }
  open() { document.body.appendChild(this.shade); this.drop = layer(() => this.close()); this.onOpen(); if (/^(Ask|Confirm)/.test(this.constructor.name)) this.shade.querySelector('.sheet-done').textContent = 'Cancel'; }
  close() { if (!this.shade.isConnected) return; this.drop(); this.onClose(); this.shade.remove(); }
  onOpen() {} onClose() {}
}
const chain = (obj, methods) => { for (const [k, fn] of Object.entries(methods)) obj[k] = (...a) => { fn(...a); return obj; }; return obj; };
class Setting {
  constructor(parent) {
    this.el = parent.createDiv('setting');
    this.info = this.el.createDiv('setting-info');
    this.control = this.el.createDiv('setting-control');
  }
  setName(t) { this.info.createDiv({ cls: 'setting-name', text: t }); return this; }
  setDesc(t) { this.info.createDiv({ cls: 'setting-desc', text: t }); return this; }
  input(type, cb, event, read, extra) {
    const el = this.control.createEl('input', { type });
    const c = chain({}, { setValue: (v) => { if (type === 'checkbox') el.checked = !!v; else el.value = v; },
      setDisabled: (v) => { el.disabled = v; }, onChange: (fn) => el.addEventListener(event, () => fn(read(el))), ...extra(el) });
    cb(c);
    return this;
  }
  addText(cb) { return this.input('text', cb, 'input', el => el.value, () => ({})); }
  addToggle(cb) { this.control.addClass('is-toggle'); return this.input('checkbox', cb, 'change', el => el.checked, () => ({})); }
  addColorPicker(cb) { return this.input('color', cb, 'change', el => el.value, () => ({})); }
  addSlider(cb) {
    this.el.addClass('is-wide');
    return this.input('range', cb, 'input', el => +el.value, el => ({
      setLimits: (a, b, step) => { el.min = a; el.max = b; el.step = step; }, setDynamicTooltip: () => {} }));
  }
  addDropdown(cb) {
    const el = this.control.createEl('select');
    cb(chain({}, { addOptions: (o) => { for (const [k, v] of Object.entries(o)) el.createEl('option', { text: v, attr: { value: k } }); },
      setValue: (v) => { el.value = v; }, onChange: (fn) => el.addEventListener('change', () => fn(el.value)) }));
    return this;
  }
  addButton(cb) {
    const el = this.control.createEl('button', { cls: 'btn' });
    cb(chain({}, { setButtonText: (t) => el.setText(t), setCta: () => el.addClass('mod-cta'), setWarning: () => el.addClass('mod-warning'),
      onClick: (fn) => { el.onclick = fn; } }));
    return this;
  }
}
class Menu {
  constructor() { this.items = []; }
  addItem(cb) {
    const item = {};
    cb(chain(item, { setTitle: (t) => { item.title = t; }, setIcon: (i) => { item.icon = i; }, onClick: (fn) => { item.run = fn; } }));
    this.items.push(item);
    return this;
  }
  showAtMouseEvent() {
    const shade = document.body.createDiv('shade menu-shade'), card = shade.createDiv('menu');
    const close = () => { drop(); shade.remove(); };
    const drop = layer(close);
    shade.onclick = (e) => { if (e.target === shade) close(); };
    for (const item of this.items) {
      const b = card.createEl('button');
      b.createSpan({ text: item.title });
      setIcon(b.createSpan(), item.icon);
      b.onclick = () => { close(); item.run(); };
    }
  }
}

// ---------- views ----------
class View {
  constructor(leaf) { this.leaf = leaf; this.app = app; this.contentEl = document.createElement('div'); this.contentEl.className = 'view-content'; this.cleanup = []; }
  registerEvent(off) { this.cleanup.push(off); }
  registerInterval(id) { this.cleanup.push(() => clearInterval(id)); }
  async onOpen() {} async onClose() {}
}
class ItemView extends View {}
class TextFileView extends View {
  requestSave() { this.dirty = true; clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.save(), 300); }
  async save() {
    clearTimeout(this.saveTimer);
    if (!this.dirty || !this.file || !files.has(this.file.path)) return;
    this.dirty = false;
    this.data = this.saved = this.getViewData();
    try { await write(this.file.path, this.saved); }
    catch (e) { this.dirty = true; new Notice("Couldn't save. Your phone's storage may be full."); }
  }
}

const factories = {};
let plugin, applyTheme = () => {};
const leaf = {
  view: null, type: null,
  async show(type, file) {
    const old = this.view;
    if (old) { if (old.save) await old.save(); await old.onClose(); old.cleanup.forEach(f => f()); old.contentEl.remove(); }
    const view = this.view = factories[type](this);
    this.type = type;
    document.getElementById('root').appendChild(view.contentEl);
    if (file) view.file = file;
    await view.onOpen();
    if (file) { view.saved = await file.blob.text(); view.setViewData(view.saved, true); }
  },
  openFile(file) { return this.show('self-chat-view', file); },
  setViewState({ type }) { return this.show(type); }
};
on('modify', async (f) => {
  const v = leaf.view;
  if (!v || v.file !== f) return;
  const data = await f.blob.text();
  if (data !== v.saved) { v.saved = data; v.setViewData(data, false); }
});

const saveToPhone = (name, blob) => {
  const a = document.body.createEl('a', { attr: { download: name, href: URL.createObjectURL(blob) } });
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
};
const workspace = {
  on,
  getLeavesOfType: (type) => leaf.type === type ? [leaf] : [],
  getLeaf: () => ({ openFile: (f) => f.extension === 'selfchat' ? leaf.openFile(f) : saveToPhone(f.name, f.blob), setViewState: (s) => leaf.setViewState(s) }),
  revealLeaf: () => {}, openLinkText: (p) => { const f = files.get(p); if (f) saveToPhone(f.name, f.blob); }
};
const app = {
  vault, workspace, isMobile: matchMedia('(pointer: coarse)').matches,
  fileManager: {
    getAvailablePathForAttachment: async (name) => free('media/' + (name.replace(/[\\/:*?"<>|#]/g, '_') || 'file.bin')),
    trashFile: (f) => vault.remove(f)
  }
};

class Plugin {
  constructor() { this.app = app; }
  registerView(type, factory) { factories[type] = factory; }
  registerExtensions() {} addRibbonIcon() {} addCommand() {} registerEvent() {}
  loadData() { return tx('meta', 'readonly', s => s.get('settings')); }
  saveData(data) { applyTheme(); return tx('meta', 'readwrite', s => s.put(JSON.parse(JSON.stringify(data)), 'settings')); }
}

let pdf = null;
window.obsidian = {
  Plugin, TextFileView, ItemView, Modal, Setting, Menu, Notice, setIcon,
  Platform: { isAndroidApp: false },
  normalizePath: (p) => p.replace(/\/+/g, '/').replace(/^\//, ''),
  async requestUrl(o) {
    const { url, throw: throws = true } = typeof o === 'string' ? { url: o } : o;
    const r = await fetch(url);
    if (throws && !r.ok) throw new Error('HTTP ' + r.status);
    const buffer = await r.arrayBuffer();
    return { status: r.status, arrayBuffer: buffer, get text() { return new TextDecoder().decode(buffer); } };
  },
  loadPdfJs: () => pdf || (pdf = import('./pdf.min.mjs').then(lib => { lib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs'; return lib; }))
};

// ---------- backup and restore ----------
window.appData = {
  async backup(settings) {
    new Notice('Making your backup…');
    const entries = [];
    for (const f of files.values()) entries.push({ name: f.path, data: new Uint8Array(await f.blob.arrayBuffer()) });
    entries.push({ name: 'selfchat-settings.json', data: new TextEncoder().encode(JSON.stringify({ ...settings, giphyKey: '' })) });
    saveToPhone(`SelfChat-backup-${new Date().toISOString().slice(0, 10)}.zip`, makeZip(entries));
  },
  restore(plug, done) {
    const input = document.body.createEl('input', { type: 'file', attr: { accept: '.zip,application/zip' } });
    input.hidden = true;
    input.onchange = async () => {
      const picked = input.files[0];
      input.remove();
      if (!picked) return;
      try { const n = await window.appData.load(plug, await picked.arrayBuffer()); done(); new Notice(n ? `Added ${n} chat${n === 1 ? '' : 's'}.` : 'Those chats are already here.'); }
      catch (e) { new Notice("Couldn't restore: " + e.message); }
    };
    input.click();
  },
  // Adds to what is already here; nothing existing is overwritten.
  async load(plug, buffer) {
    const entries = await readZip(buffer), moved = new Map(), chats = [];
    const fresh = ![...files.values()].some(f => f.extension === 'selfchat');
    let settings = null, added = 0;
    const same = async (path, data) => {
      const f = files.get(path);
      if (!f || f.blob.size !== data.length) return false;
      const mine = new Uint8Array(await f.blob.arrayBuffer());
      return mine.every((b, i) => b === data[i]);
    };
    for (const e of entries) {
      if (e.name === 'selfchat-settings.json') settings = JSON.parse(new TextDecoder().decode(e.data));
      else if (e.name.endsWith('.selfchat')) chats.push(e);
      else if (!await same(e.name, e.data)) {
        const path = free(e.name);
        if (path !== e.name) moved.set(e.name, path);
        await write(path, e.data);
      }
    }
    if (!settings && !chats.length) throw new Error('No chats in that file');
    const remap = (text) => JSON.parse(text, (k, v) => k !== 'text' && typeof v === 'string' && moved.has(v) ? moved.get(v) : v);
    for (const e of chats) {
      let data;
      try { data = new TextEncoder().encode(JSON.stringify(remap(new TextDecoder().decode(e.data)), null, 2)); } catch (err) { data = e.data; }
      if (await same(e.name, data)) continue;
      await write(free(e.name), data);
      added++;
    }
    if (settings) {
      const s = remap(JSON.stringify(settings));
      plug.settings.stickers = [...new Set([...plug.settings.stickers, ...(s.stickers || [])])];
      if (fresh) for (const k of ['mode', 'palette', 'newLook', 'recent', 'online']) if (s[k] !== undefined) plug.settings[k] = s[k];
      await plug.save();
      plug.refreshViews();
    }
    return added;
  }
};

// ---------- start ----------
async function start() {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const theme = () => {
    const mode = plugin && plugin.settings && plugin.settings.mode;
    const on = mode === 'dark' || (mode !== 'light' && dark.matches);
    if (document.body.classList.contains('theme-dark') === on) return;
    document.body.classList.toggle('theme-dark', on);
    emit('css-change');
  };
  applyTheme = theme;
  dark.addEventListener('change', theme);
  document.body.classList.add('is-mobile');
  theme();
  for (const rec of await tx('files', 'readonly', s => s.getAll())) files.set(rec.path, Object.assign(info(rec.path), { blob: rec.blob, stat: rec.stat }));
  plugin = new window.SelfChat();
  await plugin.onload();
  plugin.settings.full = false;
  theme();
  await leaf.show('self-chat-home');
  window.selfChat = { plugin, leaf, app };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

  // Android's back button closes what's on top, then returns to the chat list, then leaves.
  let depth = 0;
  addEventListener('pointerup', () => { while (depth < 3) history.pushState(++depth, ''); }, true);
  addEventListener('popstate', () => {
    if (!depth) return;
    depth--;
    const v = leaf.view;
    if (layers.length) layers[layers.length - 1]();
    else if (v.viewer) v.closeViewer();
    else if (v.overlay) v.closeActions();
    else if (v.ui && v.ui.panel && v.ui.panel.hasClass('sc-open')) v.closePanel();
    else if (leaf.type === 'self-chat-view') v.goHome();
    else { const n = depth + 1; depth = 0; history.go(-n); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && leaf.view.save) leaf.view.save(); });
  addEventListener('pagehide', () => { if (leaf.view.save) leaf.view.save(); });
}
addEventListener('DOMContentLoaded', () => start().catch(e => { document.getElementById('root').textContent = "Self Chat couldn't start: " + e.message; }));
})();
