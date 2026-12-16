import { bySection, COMMON_WORDS, expected, tripsOf, tripTotal, isUsual, lastBought, norm, onList, parseInput, parsePrice, priceOf, productOf, SECTIONS, storesOf } from './core.js';
import { unseal } from './login.js';
import { newId, Store } from './store.js';
import { TEXT } from './text.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const saved = {
  get: k => { try { return localStorage.getItem('shop.' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('shop.' + k, v); } catch { /* private mode: works until closed */ } },
};

let lang = saved.get('lang') === 'en' ? 'en' : 'sv'; // Swedish unless English was chosen in the menu
let T = TEXT[lang];
let tab = 'add', login, store, undoOps, showAll = false, editUsual = false, hideBag = false, shopStore = saved.get('store') ?? '', editing = null, wakeLock = null;
try { login = JSON.parse(saved.get('login')); } catch { /* ask for the word */ }

// ---- Logging in ----------------------------------------------------------

/** '' when it worked, otherwise which message to show. */
async function logIn(word) {
  let file;
  try {
    const res = await fetch('login.json', { cache: 'no-store' });
    if (res.status === 404) return 'notReady';
    file = await res.json();
  } catch { return 'noNet'; }
  const token = await unseal(file, word);
  if (!token) return 'wrongWord';
  login = { api: file.api ?? 'https://api.github.com', repo: file.repo, token };
  saved.set('word', word);
  saved.set('login', JSON.stringify(login));
  return '';
}

async function start() {
  // #add=word and #shop=word are the links sent to a phone. They stay in the
  // address so a home-screen icon made from the page logs in too.
  const m = location.hash.match(/^#(add|shop)(?:=(.+))?$/);
  tab = m?.[1] ?? (saved.get('tab') === 'shop' ? 'shop' : 'add');
  let linkWord = '';
  try { linkWord = decodeURIComponent(m?.[2] ?? ''); } catch { /* a damaged link: ask for the word */ }
  texts();
  if (!login) {
    const problem = linkWord ? await logIn(linkWord) : 'ask';
    if (problem) {
      $('login').hidden = false;
      if (problem !== 'ask') $('login-msg').textContent = T[problem];
      return;
    }
  }
  open();
}

$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  $('login-msg').textContent = T.opening;
  const problem = await logIn($('word').value);
  $('login-msg').textContent = problem ? T[problem] : '';
  if (!problem) open();
});

let renewed = false;
function open() {
  if (isApple) history.replaceState(null, '', `#${tab}=${encodeURIComponent(saved.get('word') ?? '')}`);
  showInstall();
  $('login').hidden = true;
  $('app').hidden = false;
  store = new Store(login, localStorage, () => {
    // The key was replaced: the same family word unlocks the new one.
    if (store.status === 'login' && !renewed) {
      renewed = true;
      logIn(saved.get('word') ?? '').then(problem => {
        if (!problem) { store.login = login; store.sync(); }
      });
    }
    render();
  });
  render();
  keepAwake();
  const tick = () => { if (!document.hidden) { store.sync(); checkVersion(); } };
  tick();
  setInterval(tick, 5000);
  addEventListener('online', tick);
  waitForNews();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) store.sync(); else { store.resume(); waitForNews(); }
    keepAwake();
  });
  addEventListener('pageshow', e => { if (e.persisted) { store.resume(); waitForNews(); } });
}

// Say so when the list on the screen may be old, but not for the usual split second.
let slow = false;
function waitForNews() {
  slow = false;
  render();
  clearTimeout(waitForNews.timer);
  waitForNews.timer = setTimeout(() => { slow = true; render(); }, 1000);
}

// The screen stays on while shopping.
async function keepAwake() {
  if (tab === 'shop' && !document.hidden) {
    if (!wakeLock || wakeLock.released) wakeLock = await navigator.wakeLock?.request('screen').catch(() => null);
  } else { wakeLock?.release(); wakeLock = null; }
}

// ---- Drawing -------------------------------------------------------------

function texts() {
  document.documentElement.lang = lang;
  document.title = T.title;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = T[el.dataset.t];
  for (const el of document.querySelectorAll('[data-label]')) el.setAttribute('aria-label', T[el.dataset.label]);
  $('i-newstore').placeholder = T.storeName;
  $('i-swap').innerHTML = ['', 'ok', 'no'].map(v => `<option value="${v}">${T.swap[v]}</option>`).join('');
  $('i-section').innerHTML = SECTIONS.map(s => `<option value="${s}">${T.sections[s]}</option>`).join('');
  $('s-lang').value = lang;
  $('install-how').textContent = isApple ? T.installApple : T.installOther;
}

// Untouched parts are left alone, so nothing flickers or loses focus on a sync.
const drawn = new Map();
function draw(id, html) {
  if (drawn.get(id) === html) return;
  drawn.set(id, html);
  $(id).innerHTML = html;
  for (const img of $(id).querySelectorAll('img[data-photo]')) showPhoto(img, img.dataset.photo);
}

const photos = new Map();
async function showPhoto(img, id) {
  try {
    if (!photos.has(id)) photos.set(id, loadPhoto(id));
    img.src = await photos.get(id);
  } catch { photos.delete(id); img.hidden = true; }
}
async function loadPhoto(id) {
  const cache = await globalThis.caches?.open('photos').catch(() => null);
  const url = new URL(`photo/${id}`, location.href).href;
  let res = await cache?.match(url);
  if (!res) {
    res = new Response(await store.getPhoto(id));
    await cache?.put(url, res.clone());
  }
  return URL.createObjectURL(await res.blob());
}

const qty = i => (i.qty > 1 ? `<b class="qty">${i.qty} ×</b> ` : '');
const thumb = i => (i.photo ? `<img class="thumb" data-photo="${esc(i.photo)}" alt="">` : '');
const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const TICK = `<span class="tick">${icon('M5 13l5 5 9-11')}</span>`;

// Whole kronor without decimals: "90 kr", "18,90 kr".
const kr = n => `${n.toLocaleString(lang === 'sv' ? 'sv-SE' : 'en-GB', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}\u00a0kr`;

const storeOf = i => i.store ?? '';
/** "Köpt i går" for a week, so nobody adds again what was just bought. */
function boughtNote(name) {
  const at = lastBought(store.state, name);
  if (!at) return '';
  const day = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
  const ago = day(Date.now()) - day(at);
  return ago > 7 ? '' : T.bought(ago <= 0 ? T.today : ago === 1 ? T.yesterday : new Date(at).toLocaleDateString(lang === 'sv' ? 'sv-SE' : 'en-GB', { day: 'numeric', month: 'short' }));
}
/** The store being shopped in; back to the usual shop when nothing is left for a special one. */
const currentStore = () => (store.state.items.some(i => storeOf(i) === shopStore) ? shopStore : '');

function render() {
  const s = store.state;
  $('add-view').hidden = tab !== 'add';
  $('shop-view').hidden = tab !== 'shop';
  for (const t of ['add', 'shop']) $('tab-' + t).setAttribute('aria-current', t === tab ? 'page' : 'false');
  // Special stores that have something on the list right now. Without any, shopping looks as usual.
  const stores = [...new Set(s.items.map(storeOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, lang));
  const here = currentStore();
  const items = s.items.filter(i => storeOf(i) === here);
  const inBag = items.filter(i => i.state === 'bag').length;
  $('heading').textContent = tab === 'shop' && items.length ? T.progress(inBag, items.length) : T.title;
  $('status').textContent = store.status === 'offline' ? T.offline : store.status === 'login' ? T.loginOld : slow && !store.checked ? T.updating : '';

  // Favourites first, then what is bought again and again. Alphabetical, so
  // each thing keeps its place.
  const usual = Object.values(s.known).filter(isUsual)
    .sort((a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name, lang));
  if (!usual.length) editUsual = false;
  const shown = showAll ? usual : usual.slice(0, 12);
  draw('usual', !usual.length ? '' : `<div class="head"><h2>${T.usual}</h2><button data-act="edit-usual">${editUsual ? T.done : T.change}</button></div>
    <p>${editUsual ? T.usualEdit : T.usualHint}</p><div class="grid${editUsual ? ' editing' : ''}">${shown.map(k => `
    <button ${editUsual ? `data-act="drop-usual" aria-label="${esc(T.dropUsual(k.name))}"` : `data-act="usual" aria-pressed="${!!onList(s, k.name)}"`} data-name="${esc(k.name)}">${thumb(k)}<span class="text">${esc(k.name)}${k.store ? `<span class="note">${esc(k.store)}</span>` : ''}${!onList(s, k.name) && boughtNote(k.name) ? `<span class="bought">${esc(boughtNote(k.name))}</span>` : ''}</span>${editUsual ? `<span class="cross">${icon('M6 6l12 12M18 6L6 18')}</span>` : TICK}</button>`).join('')}</div>
    ${usual.length > 12 ? `<button data-act="show-all">${showAll ? T.showLess : T.showMore}</button>` : ''}`);

  const total = expected(s);
  const sum = !total.sum ? '' : `<div class="total"><span class="text"><b>${T.total}</b>${total.unknown ? `<span class="note">${T.noPrice(total.unknown)}</span>` : ''}</span><b>${kr(total.sum)}</b></div>`;
  const rowPrice = i => {
    const price = priceOf(s, i.name);
    return price ? `<b class="cost">${kr(i.qty * price)}</b>` : '';
  };
  draw('mine', `<h2>${T.mine}</h2>` + (!s.items.length ? `<p>${T.empty}</p>` : `<ul>${s.items.map(i => `
    <li class="${i.state}"><button data-act="details" data-id="${esc(i.id)}">${thumb(i)}
      <span class="text"><span class="name">${qty(i)}${esc(i.name)}</span>${i.note ? `<span class="note">${esc(i.note)}</span>` : ''}${i.store ? `<span class="note">${esc(T.onlyAt(i.store))}</span>` : ''}</span>
      <span class="state">${rowPrice(i)}${T[i.state]}</span></button></li>`).join('')}</ul>${sum}`));

  const priceButton = i => {
    const price = priceOf(s, i.name);
    return `<button class="price${price ? '' : ' none'}" data-act="price" data-id="${esc(i.id)}" aria-label="${esc(T.priceFor(i.name))}${price ? ': ' + kr(price) : ''}">${price ? kr(price) + (i.qty > 1 ? T.each : '') : T.price}</button>`;
  };
  const shopRow = i => `
    <li class="${i.state}"><button class="tap" data-act="bag" data-id="${esc(i.id)}" aria-pressed="${i.state === 'bag'}">
      <span class="box">${TICK}</span>${thumb(i)}
      <span class="text"><span class="name">${qty(i)}${esc(i.name)}</span>
        ${i.note ? `<span class="note">${esc(i.note)}</span>` : ''}
        ${i.swap ? `<span class="swap ${i.swap}">${T.swap[i.swap]}</span>` : ''}
        ${i.state === 'missing' ? `<span class="note">${T.missing}</span>` : i.missed && i.state === 'need' ? `<span class="note">${T.missed}</span>` : ''}</span></button>
      ${priceButton(i)}
      <button class="icon" data-act="details" data-id="${esc(i.id)}" aria-label="${esc(T.details(i.name))}">${icon('M5 12h.01M12 12h.01M19 12h.01')}</button></li>`;
  const picker = !stores.length ? '' : `<div class="stores"><p>${T.whichStore}</p>${['', ...stores].map(name => `
    <button data-act="store" data-store="${esc(name)}" aria-pressed="${name === here}">${esc(name || T.anyStore)} (${s.items.filter(i => storeOf(i) === name && i.state !== 'bag').length})</button>`).join('')}</div>`;
  draw('shop-view', !items.length ? `${picker}<p class="empty">${stores.length ? T.storeEmpty : T.shopEmpty}</p>` : `${picker}
    <label class="check"><input id="hide-bag" type="checkbox" ${hideBag ? 'checked' : ''}> <span>${T.hide}</span></label>
    ${bySection(s, items).map(g => {
      const rows = hideBag ? g.items.filter(i => i.state !== 'bag') : g.items;
      return rows.length ? `<section><h2>${T.sections[g.section]}</h2><ul>${rows.map(shopRow).join('')}</ul></section>` : '';
    }).join('')}
    ${inBag ? `<button class="primary finish" data-act="finish">${T.finish}</button>` : ''}`);

  const mover = (n, by, label, off, path) =>
    `<button class="icon" data-act="move" data-n="${n}" data-by="${by}" aria-label="${label}" ${off ? 'disabled' : ''}>${icon(path)}</button>`;
  if ($('history').open) drawHistory();
  $('open-history').textContent = T.history;
  $('update').firstElementChild.textContent = T.newVersion;
  $('update').lastElementChild.textContent = T.update;

  draw('s-order', s.order.map((section, n) => {
    const name = T.sections[section];
    return `<li><span>${name}</span>${mover(n, -1, T.up(name), n === 0, 'M6 15l6-6 6 6')}${mover(n, 1, T.down(name), n === s.order.length - 1, 'M6 9l6 6 6-6')}</li>`;
  }).join(''));
  draw('s-known', Object.values(s.known).sort((a, b) => a.name.localeCompare(b.name, lang))
    .map(k => `<li><span>${esc(k.name)}</span><button data-act="forget" data-name="${esc(k.name)}">${T.forget}</button></li>`).join(''));
}

// ---- Adding --------------------------------------------------------------

/** Tell what happened; with ops, offer to take it back for a while. */
function say(text, ops) {
  $('said').textContent = text;
  undoOps = ops;
  $('undo').hidden = !ops;
  $('undo-text').textContent = text;
  clearTimeout(say.timer);
  if (ops) say.timer = setTimeout(() => { $('undo').hidden = true; }, 8000);
}

function addText(text) {
  const items = parseInput(text);
  if (!items.length) return;
  const added = [], already = [];
  for (const i of items) {
    if (onList(store.state, i.name)) { already.push(i.name); continue; }
    const name = productOf(store.state, i.name)?.name ?? i.name;
    store.change({ type: 'add', id: newId(), name, qty: i.qty });
    added.push(name);
  }
  $('what').value = '';
  suggest();
  say([added.length && T.added(added.join(', ')), already.length && T.already(already.join(', '))].filter(Boolean).join(' '));
}

const splitTyped = () => $('what').value.split(/,(?!\d)/);

function suggest() {
  const q = norm(splitTyped().pop().replace(/^\s*\d{1,2}\s+/, ''));
  let hits = [];
  if (q.length >= 2) {
    const known = Object.values(store.state.known).sort((a, b) => b.count - a.count).map(k => k.name).filter(n => norm(n).includes(q));
    const common = COMMON_WORDS[lang].filter(w => w.startsWith(q)).map(w => w[0].toUpperCase() + w.slice(1));
    const mine = new Set(known.map(norm));
    hits = [...known, ...common.filter(n => !mine.has(norm(n)))].slice(0, 5);
  }
  draw('suggest', hits.map(n => `<button type="button" data-act="pick" data-name="${esc(n)}">${esc(n)}</button>`).join(''));
}

$('what').addEventListener('input', suggest);
$('add-form').addEventListener('submit', e => { e.preventDefault(); addText($('what').value); });

// ---- One item ------------------------------------------------------------

const NEW_STORE = '+'.repeat(41); // longer than any store name can be
const itemById = id => store.state.items.find(i => i.id === id);

function openItem(id) {
  const was = itemById(id);
  if (!was) return;
  editing = { id, was, photo: was.photo, wasFav: isUsual(productOf(store.state, was.name)) };
  $('i-name').value = was.name;
  $('i-qty').textContent = was.qty;
  $('i-note').value = was.note;
  $('i-swap').value = was.swap;
  $('i-store').innerHTML = [['', T.anyStore], ...storesOf(store.state).map(n => [n, n])].map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')
    + `<option value="${esc(NEW_STORE)}">${T.newStore}</option>`;
  $('i-store').value = storeOf(was);
  $('i-newstore').value = '';
  $('i-newstore').hidden = true;
  $('i-section').value = was.section;
  $('i-fav').checked = editing.wasFav;
  $('i-missing').textContent = was.state === 'missing' ? T.unsetMissing : T.setMissing;
  $('i-msg').textContent = '';
  drawItemPhoto();
  $('item').showModal();
  document.activeElement?.blur(); // no keyboard popping up before anyone asked for it
  $('item').scrollTop = 0;
}

function drawItemPhoto() {
  const img = $('i-photo');
  img.hidden = !editing.photo;
  img.removeAttribute('src');
  $('i-nophoto').hidden = !editing.photo;
  if (editing.photo) showPhoto(img, editing.photo);
}

$('item-form').addEventListener('submit', () => {
  const now = { name: $('i-name').value.trim(), qty: +$('i-qty').textContent, note: $('i-note').value.trim(),
    swap: $('i-swap').value, section: $('i-section').value, photo: editing.photo,
    store: $('i-store').value === NEW_STORE ? $('i-newstore').value.trim() || storeOf(editing.was) : $('i-store').value };
  // Only what was changed here, so a change from the other phone is not undone.
  const patch = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== (editing.was[k] ?? '') && !(k === 'name' && !v)));
  if (Object.keys(patch).length) store.change({ type: 'edit', id: editing.id, patch });
  const name = itemById(editing.id)?.name ?? editing.was.name;
  if ($('i-fav').checked !== editing.wasFav) store.change({ type: 'fav', name, fav: $('i-fav').checked });
});

$('i-file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const mine = editing;
  $('i-msg').textContent = T.photoSaving;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.75));
    const photo = await store.putPhoto(new Uint8Array(await blob.arrayBuffer()));
    // Saved at once: nobody should lose a photo by forgetting the Save button.
    store.change({ type: 'edit', id: mine.id, patch: { photo } });
    mine.photo = photo;
    mine.was = { ...mine.was, photo };
    if (editing === mine) { $('i-msg').textContent = ''; drawItemPhoto(); }
  } catch { if (editing === mine) $('i-msg').textContent = T.photoFail; }
});

// ---- Earlier shopping ----------------------------------------------------

// Made here and not in index.html, so it works even with a saved copy of an older page.
document.body.insertAdjacentHTML('beforeend', '<dialog id="history" aria-labelledby="h-title"><div id="h-body"></div></dialog>');
$('settings').querySelector('h2').insertAdjacentHTML('afterend', '<button id="open-history" data-act="history"></button>');
let trip = null; // the one being looked at, or null for all of them

const when = at => !at ? '' : new Date(at).toLocaleString(lang === 'sv' ? 'sv-SE' : 'en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
const totalLine = (label, t) => !t.sum && !t.unknown ? '' : `<div class="total"><span class="text"><b>${label}</b>${t.unknown ? `<span class="note">${T.noPrice(t.unknown)}</span>` : ''}</span><b>${t.sum ? kr(t.sum) : ''}</b></div>`;

function drawHistory() {
  const trips = tripsOf(store.state);
  const t = trip && trips.find(x => x.id === trip);
  if (!t) {
    trip = null;
    draw('h-body', `<h2 id="h-title">${T.history}</h2><p class="soft">${trips.length ? T.historyText : T.noTrips}</p>
      <ul class="trips">${trips.map(x => { const sum = tripTotal(x).sum; return `<li><button data-act="trip" data-trip="${esc(x.id)}">
        <span class="text"><span class="name">${esc(when(x.at))}</span><span class="note">${esc(x.store || T.anyStore)} · ${T.things(x.items.length)}</span></span>
        ${sum ? `<b class="cost">${kr(sum)}</b>` : ''}</button></li>`; }).join('')}</ul>
      <button class="primary" data-act="close" data-t="done">${T.done}</button>`);
    return;
  }
  const rows = t.items.map((i, n) => {
    const there = !!onList(store.state, i.name);
    return `<li><label class="check"><input type="checkbox" data-n="${n}" ${there ? 'disabled' : 'checked'}>
      <span class="text"><span class="name">${qty(i)}${esc(i.name)}</span>${there ? `<span class="note">${T.onListNow}</span>` : ''}</span>
      ${i.price ? `<b class="cost">${kr(i.qty * i.price)}</b>` : ''}</label></li>`;
  }).join('');
  draw('h-body', `<h2 id="h-title">${esc(when(t.at))}</h2><p class="soft">${esc(t.store || T.anyStore)}</p>
    <ul class="trip">${rows}</ul>${totalLine(T.tripSum, tripTotal(t))}
    <p class="soft">${T.tripPick}</p>
    <button class="primary" data-act="trip-add" id="trip-add"></button>
    <button data-act="trip-back">${T.back}</button>
    <button class="danger" data-act="trip-forget">${T.tripForget}</button>`);
  countPicked();
}
function countPicked() {
  const n = $('h-body').querySelectorAll('input:checked').length;
  $('trip-add').textContent = T.tripAdd(n);
  $('trip-add').disabled = !n;
}

// ---- What it should cost -------------------------------------------------

// Made here and not in index.html, so it works even with a saved copy of an older page.
document.body.insertAdjacentHTML('beforeend', `<dialog id="price" aria-labelledby="p-title"><form id="price-form" method="dialog">
  <h2 id="p-title"></h2>
  <label for="p-price" data-t="priceEach"></label>
  <input id="p-price" inputmode="decimal" autocomplete="off" enterkeyhint="done" maxlength="12">
  <p id="p-msg" role="alert"></p>
  <button class="primary" data-t="save"></button>
  <button type="button" data-act="close" data-t="cancel"></button>
</form></dialog>`);
let pricing = null;
$('price-form').addEventListener('submit', e => {
  const price = parsePrice($('p-price').value);
  if (price === null) { e.preventDefault(); $('p-msg').textContent = T.priceWrong; return; }
  if (price !== pricing.was) store.change({ type: 'price', name: pricing.name, price });
});

// ---- Taps ----------------------------------------------------------------

function takeOff(item) {
  store.change({ type: 'remove', id: item.id });
  const id = newId();
  say(T.removed(item.name), [{ ...item, type: 'add', id }, { type: 'state', id, state: item.state }]);
}

const actions = {
  tab(el) { tab = el.dataset.tab; editUsual = false; saved.set('tab', tab); say(''); render(); scrollTo(0, 0); keepAwake(); },
  pick(el) {
    const parts = splitTyped();
    const amount = parts.pop().match(/^\s*\d{1,2}\s+/)?.[0] ?? '';
    addText([...parts, amount + el.dataset.name].join(','));
    $('what').focus();
  },
  usual(el) {
    const name = el.dataset.name, item = onList(store.state, name);
    if (item) return takeOff(item);
    store.change({ type: 'add', id: newId(), name });
    say(T.added(name));
  },
  'edit-usual'() { editUsual = !editUsual; say(''); render(); },
  'drop-usual'(el) {
    const name = el.dataset.name;
    store.change({ type: 'fav', name, fav: false });
    say(T.droppedUsual(name), [{ type: 'fav', name, fav: true }]);
  },
  'show-all'() { showAll = !showAll; render(); },
  price(el) {
    const item = itemById(el.dataset.id);
    if (!item) return;
    pricing = { name: item.name, was: priceOf(store.state, item.name) };
    $('p-title').textContent = T.priceFor(item.name);
    $('p-price').value = pricing.was ? String(pricing.was).replace('.', lang === 'sv' ? ',' : '.') : '';
    $('p-msg').textContent = '';
    $('price').showModal();
    $('p-price').focus();
    $('p-price').select();
  },
  history() { trip = null; drawn.delete('h-body'); drawHistory(); $('history').showModal(); $('history').scrollTop = 0; },
  trip(el) { trip = el.dataset.trip; drawHistory(); $('history').scrollTop = 0; },
  'trip-back'() { trip = null; drawHistory(); $('history').scrollTop = 0; },
  'trip-add'() {
    const t = tripsOf(store.state).find(x => x.id === trip);
    if (!t) return;
    const added = [], undo = [];
    for (const box of $('h-body').querySelectorAll('input:checked')) {
      const i = t.items[+box.dataset.n];
      if (!i || onList(store.state, i.name)) continue;
      const id = newId();
      store.change({ type: 'add', id, name: productOf(store.state, i.name)?.name ?? i.name, qty: i.qty });
      added.push(i.name);
      undo.push({ type: 'remove', id });
    }
    $('history').close();
    $('settings').close();
    tab = 'add'; saved.set('tab', tab); render(); scrollTo(0, 0); keepAwake();
    if (added.length) say(T.added(added.join(', ')), undo);
  },
  'trip-forget'() {
    const t = tripsOf(store.state).find(x => x.id === trip);
    if (!t || !confirm(T.tripForgetQ(when(t.at)))) return;
    store.change({ type: 'forget-trip', trip: t.id });
    trip = null;
    drawHistory();
  },
  details(el) { openItem(el.dataset.id); },
  store(el) { shopStore = el.dataset.store; saved.set('store', shopStore); render(); scrollTo(0, 0); },
  bag(el) {
    const item = itemById(el.dataset.id);
    if (!item) return;
    const state = item.state === 'bag' ? 'need' : 'bag';
    store.change({ type: 'state', id: item.id, state });
    // With ticked things hidden, a mistaken tap must be easy to take back.
    if (hideBag) say(`${item.name}: ${T.bag}`, [{ type: 'state', id: item.id, state: item.state }]);
  },
  update() { location.reload(); }, // unsent changes are saved on the phone and come along
  undo() { const ops = undoOps ?? []; say(''); ops.forEach(op => store.change(op)); },
  less() { $('i-qty').textContent = Math.max(1, +$('i-qty').textContent - 1); },
  more() { $('i-qty').textContent = Math.min(99, +$('i-qty').textContent + 1); },
  nophoto() { editing.photo = ''; drawItemPhoto(); },
  missing() {
    store.change({ type: 'state', id: editing.id, state: editing.was.state === 'missing' ? 'need' : 'missing' });
    $('item').close();
  },
  remove() { $('item').close(); const item = itemById(editing.id); if (item) takeOff(item); },
  close(el) { el.closest('dialog').close(); },
  finish() { $('finish').showModal(); },
  'finish-yes'() {
    $('finish').close();
    say('');
    const here = currentStore();
    store.change({ type: 'finish', store: here, ids: store.state.items.filter(i => i.state === 'bag' && storeOf(i) === here).map(i => i.id) });
    scrollTo(0, 0);
  },
  settings() { $('s-msg').textContent = ''; $('settings').showModal(); $('settings').scrollTop = 0; },
  move(el) {
    const order = [...store.state.order], n = +el.dataset.n, by = +el.dataset.by;
    [order[n], order[n + by]] = [order[n + by], order[n]];
    store.change({ type: 'order', order });
    // Keyboard and screen reader stay on the section that moved.
    $('s-order').children[n + by].querySelector(`[data-by="${by}"]`).focus({ preventScroll: true });
  },
  async install() {
    if (!installer) { $('install-how').hidden = false; return; }
    installer.prompt();
    await installer.userChoice;
    installer = null; // the browser allows each offer once
    showInstall();
  },
  forget(el) { store.change({ type: 'forget', name: el.dataset.name }); },
  async share(el) {
    const url = `${location.origin}${location.pathname}#${el.dataset.tab}=${encodeURIComponent(saved.get('word') ?? '')}`;
    try {
      if (navigator.share) await navigator.share({ title: T.title, url });
      else { await navigator.clipboard.writeText(url); $('s-msg').textContent = T.copied; }
    } catch (e) { if (e.name !== 'AbortError') $('s-msg').textContent = url; }
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) actions[el.dataset.act]?.(el);
});
document.addEventListener('change', e => {
  if (e.target.id === 'i-store') {
    $('i-newstore').hidden = e.target.value !== NEW_STORE;
    if (!$('i-newstore').hidden) $('i-newstore').focus();
  }
  if (e.target.closest?.('#h-body')) countPicked();
  if (e.target.id === 'hide-bag') { hideBag = e.target.checked; render(); }
  if (e.target.id === 's-lang') { lang = e.target.value; T = TEXT[lang]; saved.set('lang', lang); texts(); render(); }
});

// ---- Installing as an app -----------------------------------------------

// An installed iPhone app starts with empty storage. Without a manifest the icon
// opens the exact address it was made from, so put the login link there.
const isApple = 'standalone' in navigator;
if (isApple) document.querySelector('link[rel=manifest]').remove();

let installer = null;
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function showInstall() { $('install').hidden = installed(); }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; });
addEventListener('appinstalled', () => { $('install').hidden = true; });

// A new version is fetched in the background; it is used once the page is opened again.
document.querySelector('header').insertAdjacentHTML('beforeend', '<div id="update" role="status" hidden><span></span><button data-act="update"></button></div>');
const sw = navigator.serviceWorker;
const showUpdate = () => { $('update').hidden = false; };
sw?.addEventListener('message', e => { if (e.data === 'new-version') showUpdate(); });
// The worker itself was replaced, and brought new files with it. The very first one is no news.
if (sw?.controller) sw.addEventListener('controllerchange', showUpdate);
let nextCheck = Date.now() + 3000; // first let this page get all its files
function checkVersion() {
  if (Date.now() < nextCheck) return;
  nextCheck = Date.now() + 5 * 60_000;
  sw?.controller?.postMessage('check');
  if (sw?.controller) sw.getRegistration().then(r => r?.update()).catch(() => {});
}

// On localhost saved copies would hide code changes; open /?sw to test offline use.
if ('serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search === '?sw')) navigator.serviceWorker.register('sw.js');
start();
