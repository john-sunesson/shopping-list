import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { applyOp, bySection, categorise, COMMON_WORDS, emptyState, expected, lastBought, tripsOf, tripTotal, isUsual, parseInput, parsePrice, priceOf, productOf, SECTIONS, storesOf } from '../docs/core.js';
import { seal, unseal } from '../docs/login.js';
import { Store } from '../docs/store.js';
import { TEXT } from '../docs/text.js';
import { startDev } from '../scripts/dev.js';

const dev = await startDev();
after(() => dev.server.close());

const make = (...ops) => { const s = emptyState(); ops.forEach(op => applyOp(s, op)); return s; };
const add = (id, name, more) => ({ type: 'add', id, name, ...more });
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const phone = (storage = memory()) => {
  const s = new Store(dev.login, storage);
  return s;
};
const names = store => store.state.items.map(i => i.name).sort();

test('products land in the right section, in Swedish and English', () => {
  const cases = {
    mjölk: 'dairy', 'laktosfri mjölk': 'dairy', bröd: 'bakery', äppeljuice: 'drinks', apelsinjuice: 'drinks', 'orange juice': 'drinks',
    mjölkchoklad: 'snacks', schampo: 'hygiene', toapapper: 'household', toalettpapper: 'household', glass: 'frozen', vaniljglass: 'frozen',
    'frysta ärtor': 'frozen', tomater: 'produce', 'krossade tomater': 'pantry', ost: 'dairy', 'chips med ost': 'snacks', alvedon: 'pharmacy',
    kattmat: 'pets', veterinärfoder: 'pets', strumpor: 'things', 'peanut butter': 'pantry', 'ice cream': 'frozen', milk: 'dairy', kycklingfilé: 'meat',
    leverpastej: 'meat', 'Ketchup Heinz': 'pantry', pastasås: 'pantry', hamburgerbröd: 'bakery', frost: 'other', xyzzy: 'other',
  };
  for (const [name, section] of Object.entries(cases)) assert.equal(categorise(name), section, name);
});

test('suggestions are in one language, and every text exists in both', () => {
  assert.ok(COMMON_WORDS.sv.includes('mjölk') && !COMMON_WORDS.sv.includes('milk'));
  assert.ok(COMMON_WORDS.en.includes('milk') && !COMMON_WORDS.en.includes('mjölk'));
  assert.equal(categorise('|'), 'other');
  assert.deepEqual(Object.keys(TEXT.sv).sort(), Object.keys(TEXT.en).sort());
  assert.deepEqual(Object.keys(TEXT.sv.sections), Object.keys(TEXT.en.sections));
});

test('amounts and several items in one go', () => {
  assert.deepEqual(parseInput('2 mjölk, bröd,  bananer x3'), [{ name: 'Mjölk', qty: 2 }, { name: 'Bröd', qty: 1 }, { name: 'Bananer', qty: 3 }]);
  assert.deepEqual(parseInput('1,5 l mjölk'), [{ name: '1,5 l mjölk', qty: 1 }]);
  assert.deepEqual(parseInput('500 g färs'), [{ name: '500 g färs', qty: 1 }]);
  assert.deepEqual(parseInput(' , '), []);
});

test('the list follows the walking order, which can be changed', () => {
  const s = make(add('item-1', 'Glass'), add('item-2', 'Mjölk'), add('item-3', 'Äpplen'));
  assert.deepEqual(bySection(s).map(g => g.section), ['produce', 'dairy', 'frozen']);
  applyOp(s, { type: 'order', order: ['dairy', 'nonsense', 'dairy'] });
  assert.equal(s.order.length, SECTIONS.length);
  assert.deepEqual(bySection(s).map(g => g.section), ['dairy', 'produce', 'frozen']);
});

test('the same thing is never on the list twice, but can be added once it is in the bag', () => {
  const s = make(add('item-1', 'Mjölk'), add('item-2', ' mjölk '));
  assert.equal(s.items.length, 1);
  applyOp(s, { type: 'state', id: 'item-1', state: 'bag' });
  applyOp(s, add('item-3', 'Mjölk'));
  assert.equal(s.items.length, 2);
});

test('details and a corrected section are remembered for next time', () => {
  const s = make(add('item-1', 'Oboy'));
  assert.equal(s.items[0].section, 'other');
  applyOp(s, { type: 'edit', id: 'item-1', patch: { section: 'drinks', note: 'The yellow one', swap: 'no' } });
  applyOp(s, { type: 'remove', id: 'item-1' });
  applyOp(s, add('item-2', 'oboy'));
  assert.equal(s.items[0].section, 'drinks');
  assert.equal(s.items[0].note, 'The yellow one');
  assert.equal(s.items[0].swap, 'no');
  assert.equal(productOf(s, 'OBOY').count, 2);
});

test('finishing clears the bag and keeps what was not found', () => {
  const s = make(add('item-1', 'Mjölk'), add('item-2', 'Bröd'), add('item-3', 'Ost'),
    { type: 'state', id: 'item-1', state: 'bag' }, { type: 'state', id: 'item-2', state: 'missing' }, { type: 'finish', ids: ['item-1'] });
  assert.deepEqual(s.items.map(i => [i.name, i.state, i.missed]), [['Bröd', 'need', true], ['Ost', 'need', false]]);
});

test('a special store is remembered, and spelled one way', () => {
  const s = make(add('item-1', 'Veterinärfoder'), add('item-2', 'Mjölk'), { type: 'edit', id: 'item-1', patch: { store: 'Djurkliniken' } },
    { type: 'remove', id: 'item-1' }, add('item-3', 'veterinärfoder'), add('item-4', 'Kattgodis', { store: ' djurkliniken ' }));
  assert.deepEqual(s.items.map(i => [i.id, i.store]), [['item-2', ''], ['item-3', 'Djurkliniken'], ['item-4', 'Djurkliniken']]);
  assert.deepEqual(storesOf(s), ['Djurkliniken']);
  applyOp(s, { type: 'edit', id: 'item-3', patch: { store: '' } });
  assert.equal(productOf(s, 'Veterinärfoder').store, '');
});

test('something can be taken away from the often bought, and its details are kept', () => {
  const s = make(add('item-1', 'Oboy', { note: 'Gul' }), { type: 'remove', id: 'item-1' }, add('item-2', 'Oboy'), { type: 'remove', id: 'item-2' });
  assert.ok(isUsual(productOf(s, 'Oboy')));
  applyOp(s, { type: 'fav', name: 'Oboy', fav: false });
  assert.ok(!isUsual(productOf(s, 'Oboy')));
  applyOp(s, add('item-3', 'Oboy'));
  assert.equal(s.items[0].note, 'Gul');
  assert.ok(!isUsual(productOf(s, 'Oboy')), 'stays away when bought again');
  applyOp(s, { type: 'fav', name: 'Oboy', fav: true });
  assert.ok(isUsual(productOf(s, 'Oboy')));
});

test('prices can be typed the way people write them', () => {
  const cases = { '18,90': 18.9, '18.90 kr': 18.9, 18: 18, '18:50': 18.5, '20:-': 20, '1 299': 1299, '': 0, ' ': 0, dyrt: null, '-5': null, '1,234': null };
  for (const [text, price] of Object.entries(cases)) assert.equal(parsePrice(text), price, text);
});

test('a price stays with the product: next time, after a rename, and when forgotten in the menu', () => {
  const s = make(add('item-1', 'Mjölk'), { type: 'price', name: 'mjölk', price: 18.9 }, { type: 'remove', id: 'item-1' }, add('item-2', 'Mjölk'));
  assert.equal(priceOf(s, 'Mjölk'), 18.9);
  applyOp(s, { type: 'edit', id: 'item-2', patch: { note: 'Röd' } });
  assert.equal(priceOf(s, 'Mjölk'), 18.9);
  applyOp(s, { type: 'edit', id: 'item-2', patch: { name: 'Lättmjölk' } });
  assert.equal(priceOf(s, 'Lättmjölk'), 18.9);
  applyOp(s, { type: 'forget', name: 'Lättmjölk' });
  applyOp(s, { type: 'price', name: 'Lättmjölk', price: 17 });
  assert.equal(priceOf(s, 'Lättmjölk'), 17);
  for (const price of [-1, 'x', 1e9, undefined]) applyOp(s, { type: 'price', name: 'Lättmjölk', price });
  assert.equal(priceOf(s, 'Lättmjölk'), 17);
  applyOp(s, { type: 'price', name: 'Lättmjölk', price: 0 });
  assert.ok(!('price' in productOf(s, 'Lättmjölk')));
});

test('the expected total counts amounts, and says how many have no price', () => {
  const s = make(add('item-1', 'Mjölk', { qty: 3 }), add('item-2', 'Bröd'), add('item-3', 'Ost'), add('item-4', 'Te'),
    { type: 'price', name: 'Mjölk', price: 18.9 }, { type: 'price', name: 'Ost', price: 80 }, { type: 'price', name: 'Te', price: 30.1 },
    { type: 'state', id: 'item-3', state: 'missing' }, { type: 'state', id: 'item-4', state: 'bag' });
  assert.deepEqual(expected(s), { sum: 86.8, unknown: 1 });
});

test('finishing keeps what was bought, with its price then, as a trip', () => {
  const s = make(add('item-1', 'Mjölk', { qty: 2 }), add('item-2', 'Bröd'), add('item-3', 'Ost'), { type: 'price', name: 'Mjölk', price: 18.9 },
    { type: 'state', id: 'item-1', state: 'bag' }, { type: 'state', id: 'item-2', state: 'bag' }, { type: 'state', id: 'item-3', state: 'missing' },
    { type: 'finish', store: '', ids: ['item-1', 'item-2'], op: 'op-1', at: 1000 });
  assert.deepEqual(tripsOf(s), [{ id: 'op-1', at: 1000, store: '', items: [{ name: 'Mjölk', qty: 2, price: 18.9 }, { name: 'Bröd', qty: 1, price: 0 }] }]);
  assert.deepEqual(tripTotal(tripsOf(s)[0]), { sum: 37.8, unknown: 1 });
  applyOp(s, { type: 'price', name: 'Mjölk', price: 25 });
  assert.equal(tripsOf(s)[0].items[0].price, 18.9, 'an old trip keeps its old price');
  applyOp(s, { type: 'finish', store: '', ids: [], op: 'op-2' });
  assert.equal(tripsOf(s).length, 1, 'nothing bought, nothing saved');
  for (let n = 0; n < 120; n++) applyOp(s, add('item-x' + n, 'Te'), { type: 'state', id: 'item-x' + n, state: 'bag' }) || applyOp(s, { type: 'state', id: 'item-x' + n, state: 'bag' }) || applyOp(s, { type: 'finish', ids: ['item-x' + n], op: 'trip-' + n });
  assert.equal(tripsOf(s).length, 100);
  assert.equal(tripsOf(s)[0].id, 'trip-119');
  applyOp(s, { type: 'forget-trip', trip: 'trip-119' });
  assert.equal(tripsOf(s)[0].id, 'trip-118');
  assert.deepEqual(tripsOf(emptyState()), []);
});

test('finishing in one store leaves the other stores alone', () => {
  const s = make(add('item-1', 'Mjölk'), add('item-2', 'Bröd'), add('item-3', 'Foder', { store: 'Vet' }), add('item-4', 'Sand', { store: 'Vet' }),
    { type: 'state', id: 'item-1', state: 'bag' }, { type: 'state', id: 'item-2', state: 'missing' },
    { type: 'state', id: 'item-3', state: 'bag' }, { type: 'state', id: 'item-4', state: 'missing' },
    { type: 'finish', store: '', ids: ['item-1'] });
  assert.deepEqual(s.items.map(i => [i.name, i.state]), [['Bröd', 'need'], ['Foder', 'bag'], ['Sand', 'missing']]);
});

test('bad changes are ignored', () => {
  const s = make(add('x', 'Too short id'), { type: 'nope' }, { type: 'edit', id: 'gone-1' }, add('item-1', 'Ok', { qty: 1e9, section: 'bad', swap: 'bad' }),
    { type: 'state', id: 'item-1', state: 'bad' });
  assert.equal(s.items.length, 1);
  assert.deepEqual([s.items[0].qty, s.items[0].section, s.items[0].state], [99, 'other', 'need']);
});

test('the family word unlocks the key, whatever the capitals; a wrong word does not', async () => {
  const sealed = await seal('secret-key', 'Blå Hunden');
  assert.equal(await unseal(sealed, ' blåhunden '), 'secret-key');
  assert.equal(await unseal(sealed, 'wrong'), null);
  assert.ok(!JSON.stringify(sealed).includes('secret-key'));
});

test('two phones changing the list at the same moment both get through', async () => {
  dev.files.clear();
  const a = phone(), b = phone();
  a.change(add('item-a1', 'Mjölk'));
  b.change(add('item-b1', 'Bröd'));
  await Promise.all([a.sync(), b.sync()]);
  await Promise.all([a.sync(), b.sync()]);
  assert.deepEqual(names(a), ['Bröd', 'Mjölk']);
  assert.deepEqual(names(b), ['Bröd', 'Mjölk']);
  b.change({ type: 'state', id: 'item-a1', state: 'bag' });
  await b.sync();
  await a.sync();
  assert.equal(a.state.items.find(i => i.id === 'item-a1').state, 'bag');
  clearTimeout(a.timer); clearTimeout(b.timer);
});

test('changes made without signal survive closing the page and are sent later', async () => {
  dev.files.clear();
  const disk = memory();
  const offline = new Store({ ...dev.login, api: 'http://localhost:1' }, disk);
  offline.change(add('item-1', 'Ägg'));
  clearTimeout(offline.timer);
  await offline.sync();
  assert.equal(offline.status, 'offline');
  assert.deepEqual(names(offline), ['Ägg']);
  const reopened = phone(disk);
  assert.deepEqual(names(reopened), ['Ägg']);
  await reopened.sync();
  assert.equal(reopened.status, 'ok');
  const other = phone();
  await other.sync();
  assert.deepEqual(names(other), ['Ägg']);
});

test('a save whose answer was lost is not counted twice', async () => {
  dev.files.clear();
  const disk = memory();
  const a = phone(disk);
  a.change(add('item-1', 'Ost'));
  clearTimeout(a.timer);
  const queued = disk.getItem('shop.pending');
  await a.sync();
  disk.setItem('shop.pending', queued);
  const again = phone(disk);
  await again.sync();
  assert.equal(again.state.items.length, 1);
  assert.equal(productOf(again.state, 'Ost').count, 1);
});

test('a phone that slept in the middle of fetching shows the new list as soon as it is opened', async () => {
  dev.files.clear();
  const dad = phone(), kid = phone();
  dad.change(add('item-1', 'Ostbågar'));
  await dad.sync(); await kid.sync();
  const real = globalThis.fetch;
  globalThis.fetch = (url, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason)));
  const before = kid.sync();
  globalThis.fetch = real;
  dad.change({ type: 'state', id: 'item-1', state: 'bag' }); dad.change({ type: 'finish', ids: ['item-1'] });
  await dad.sync();
  const start = Date.now();
  const opened = kid.resume();
  assert.equal(kid.checked, false, 'known to be possibly old');
  await Promise.all([opened, before]);
  while (kid.running) await kid.running;
  assert.deepEqual(names(kid), []);
  assert.ok(kid.checked && kid.status === 'ok' && Date.now() - start < 2000);
  assert.ok(lastBought(kid.state, 'ostbågar') > 0);
  clearTimeout(dad.timer);
});

test('a save that is cut off when the phone sleeps is sent again and counts once', async () => {
  dev.files.clear();
  const a = phone();
  await a.sync();
  a.change(add('item-1', 'Te'));
  clearTimeout(a.timer);
  const real = globalThis.fetch;
  let cut = true, arrived;
  const saved = new Promise(r => { arrived = r; });
  globalThis.fetch = async (url, o) => {
    const res = await real(url, o);
    if (o.method !== 'PUT' || !cut) return res;
    cut = false; arrived(); // GitHub has it, but the answer never comes
    return new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason)));
  };
  const first = a.sync();
  await saved;
  await Promise.all([a.resume(), first]);
  globalThis.fetch = real;
  assert.deepEqual([a.pending.length, a.state.items.length, productOf(a.state, 'Te').count], [0, 1, 1]);
});

test('one failed drawing does not stop the phone from fetching', async () => {
  dev.files.clear();
  const a = phone(), b = phone();
  a.change(add('item-1', 'Te'));
  await a.sync();
  b.onChange = () => { throw new Error('drawing'); };
  await b.sync().catch(() => {});
  b.onChange = () => {};
  a.change(add('item-2', 'Ris'));
  await a.sync(); await b.sync();
  assert.deepEqual(names(b), ['Ris', 'Te']);
  clearTimeout(a.timer);
});

test('an expired key is reported, and the list stays visible', async () => {
  dev.files.clear();
  const disk = memory();
  const a = phone(disk);
  a.change(add('item-1', 'Te'));
  clearTimeout(a.timer);
  await a.sync();
  const expired = new Store({ ...dev.login, token: 'old' }, disk);
  await expired.sync();
  assert.equal(expired.status, 'login');
  assert.deepEqual(names(expired), ['Te']);
});
