// The rules of the list. Runs both in the browser (instant, works offline) and
// on the server (the truth), so both always agree. No DOM and no network here.

// In the default order you walk through a shop. Frozen is last so it stays cold.
export const SECTIONS = ['produce', 'bakery', 'meat', 'dairy', 'pantry', 'snacks', 'drinks',
  'hygiene', 'pharmacy', 'household', 'pets', 'things', 'frozen', 'other'];

// Swedish, then English after the |. Words are matched whole, or as the end of a longer word
// (Swedish compounds: "äppeljuice" is a juice), see categorise().
const WORDS = {
  produce: `frukt grönsaker äpple äpplen banan bananer apelsin apelsiner clementin clementiner mandarin päron citron citroner
    lime vindruvor druvor jordgubbar blåbär hallon melon vattenmelon mango kiwi ananas avokado persika nektarin plommon
    tomat tomater körsbärstomater gurka sallad isbergssallad paprika morot morötter potatis sötpotatis lök purjolök rödlök vitlök
    broccoli blomkål vitkål spenat majskolv svamp champinjoner zucchini squash aubergine selleri rädisor ingefära basilika persilja dill
    koriander gräslök ruccola
    | fruit vegetables apple apples banana bananas orange oranges pear pears lemon lemons grapes strawberries blueberries raspberries
    pineapple avocado peach plum tomato tomatoes cucumber lettuce salad pepper peppers carrot carrots potato potatoes onion onions
    garlic cauliflower cabbage spinach mushrooms ginger basil parsley`,
  bakery: `bröd limpa fralla frallor baguette bullar kanelbullar hamburgerbröd korvbröd tunnbröd pitabröd tortillabröd rostbröd
    knäckebröd croissant bulle munkar kaka tårta muffins skorpor
    | bread buns rolls bagel bagels toast cake pita donuts`,
  meat: `kött köttfärs färs blandfärs nötfärs kyckling kycklingfilé korv falukorv prinskorv köttbullar bacon skinka salami fläskfilé
    biff entrecote kotlett kotletter lax torsk fisk räkor tonfiskfilé sill kaviar leverpastej kalkon pålägg hamburgare pulled pork tofu
    | meat mince beef chicken sausage sausages ham turkey steak pork fish salmon cod shrimp prawns meatballs`,
  dairy: `mjölk fil filmjölk yoghurt yogurt kvarg ost färskost hushållsost prästost herrgårdsost riven ost mozzarella fetaost halloumi
    smör margarin bregott grädde vispgrädde matlagningsgrädde gräddfil crème fraiche creme fraiche keso ägg havremjölk havredryck
    jäst laktosfri mjölk pudding risifrutti
    | milk cheese butter cream eggs egg cottage cheese sour cream cream cheese`,
  pantry: `pasta spaghetti makaroner nudlar ris mjöl vetemjöl socker strösocker florsocker salt peppar svartpeppar krydda kryddor
    olja olivolja rapsolja vinäger ketchup senap majonnäs sås pastasås soja sojasås buljong soppa krossade tomater tomatpuré
    kikärtor bönor linser majs tonfisk flingor müsli musli granola havregryn cornflakes sylt marmelad honung nutella
    jordnötssmör mandelsmör kakao bakpulver vaniljsocker tacoskal tacokrydda salsa couscous bulgur pesto kokosmjölk pannkaksmix
    | rice noodles macaroni flour sugar spices oil vinegar mustard mayonnaise sauce soup beans lentils corn tuna cereal oats
    oatmeal jam honey peanut butter coconut milk baking powder black pepper`,
  snacks: `chips popcorn godis choklad chokladkaka kakor kex nötter jordnötter cashewnötter ostbågar lösgodis lakrits tuggummi
    dipp dippmix russin digestive ballerina kexchoklad proteinbar
    | crisps candy sweets chocolate cookies biscuits crackers nuts gum raisins`,
  drinks: `läsk cola coca-cola pepsi fanta sprite juice saft vatten mineralvatten kolsyrat vatten kaffe te öl vin cider energidryck
    smoothie loka ramlösa festis apelsinjuice iste
    | soda water coffee tea beer wine lemonade squash drink drink`,
  hygiene: `schampo shampo balsam tvål duschkräm duschtvål tandkräm tandborste tandborstar tandtråd munskölj deodorant deo bindor
    tamponger trosskydd rakhyvel rakhyvlar raklödder hudkräm handkräm ansiktskräm solkräm bomull tops smink mascara hårspray
    våtservetter cerat läppbalsam blöjor
    | shampoo conditioner soap toothpaste toothbrush floss mouthwash pads tampons razor razors lotion sunscreen cotton makeup wipes
    diapers nappies`,
  pharmacy: `alvedon ipren panodil medicin värktabletter plåster vitaminer vitamin d-vitamin nässpray halstabletter allergitabletter
    resorb salva omeprazol
    | medicine painkillers paracetamol ibuprofen plasters band-aid vitamins`,
  household: `toapapper toalettpapper hushållspapper diskmedel tvättmedel sköljmedel disktrasa diskborste diskmaskinstabletter
    maskindiskmedel soppåsar sopsäckar plastpåsar fryspåsar bakplåtspapper aluminiumfolie plastfolie servetter allrengöring
    rengöringsmedel fönsterputs svamp disk glödlampa glödlampor batterier tändstickor ljus värmeljus kaffefilter näsdukar
    | toilet paper kitchen roll paper towels detergent dish soap fabric softener bin bags trash bags foil
    napkins cleaner bulb bulbs batteries candles tissues coffee filters`,
  pets: `foder kattfoder hundfoder veterinärfoder kattmat hundmat kattsand hundgodis kattgodis fågelmat hö
    | cat food dog food cat litter pet food`,
  things: `strumpor kalsonger trosor tröja byxor skor mössa vantar penna pennor block anteckningsbok tejp lim laddare hörlurar
    present bok leksak garn
    | socks underwear shirt trousers shoes hat gloves pen pens pencil notebook tape glue charger headphones gift book toy yarn`,
  frozen: `glass pizza fryspizza pommes pommes frites fiskpinnar frysta bär frysta grönsaker piroger isbitar glasspinnar
    | ice cream fries fish fingers popsicles ice cubes`,
};

export const norm = s => String(s ?? '').toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();

const DICT = new Map();
for (const [section, words] of Object.entries(WORDS))
  for (const w of words.split(/[ \n\t|]+/)) if (w) DICT.set(w.replace(/ /g, ' '), section);
const KEYS = [...DICT.keys()].sort((a, b) => b.length - a.length);
/** Words to suggest while typing, in one language at a time. */
export const COMMON_WORDS = Object.fromEntries(['sv', 'en'].map((lang, n) =>
  [lang, Object.values(WORDS).flatMap(words => words.split('|')[n].split(/[ \n\t]+/)).filter(Boolean).map(w => w.replace(/\u00a0/g, ' '))]));

/** Which shop section a product belongs in. 'other' when unknown. */
export function categorise(name) {
  const full = norm(name);
  if (DICT.has(full)) return DICT.get(full);
  if (/^(fryst|frysta|frozen)\b/.test(full)) return 'frozen';
  // What follows "with/without" describes the product, it is not the product.
  const text = full.split(/ (?:med|utan|with|without|från|from|till|for) |[,(]/)[0].trim();
  const letter = /[\p{L}\p{N}]/u;
  let best = null;
  for (const key of KEYS) {
    const at = text.lastIndexOf(key);
    if (at < 0) continue;
    const end = at + key.length;
    if (end < text.length && letter.test(text[end])) continue;
    const whole = at === 0 || !letter.test(text[at - 1]);
    if (!whole && key.length < 4) continue; // "te" must not match "pastete"
    // The last word names the product ("orange juice"); longest match wins ties.
    if (!best || end > best.end) best = { end, section: DICT.get(key) };
  }
  if (best) return best.section;
  // Other forms of a word: "tomaterna", "bananerna".
  for (const key of KEYS)
    if (key.length >= 4 && text.split(' ').some(w => w.startsWith(key))) return DICT.get(key);
  return 'other';
}

/** "2 mjölk, bröd" -> [{name:'mjölk',qty:2},{name:'bröd',qty:1}]. "1,5 l mjölk" stays whole. */
export function parseInput(text) {
  return String(text).split(/[\n;]|,(?!\d)/).map(part => {
    let name = part.replace(/\s+/g, ' ').trim(), qty = 1, m;
    if ((m = name.match(/^(\d{1,2})\s*(?:st|x)?\s+(?!(?:g|kg|hg|l|dl|cl|ml|liter|gram|kilo|%)\b)(\D.*)$/i))) [qty, name] = [+m[1], m[2]];
    else if ((m = name.match(/^(.*\D)\s+(?:x\s*(\d{1,2})|(\d{1,2})\s*(?:st|x))$/i))) [qty, name] = [+(m[2] || m[3]), m[1]];
    name = name.trim();
    return { name: name.charAt(0).toUpperCase() + name.slice(1, 80), qty: Math.max(1, qty) };
  }).filter(x => x.name);
}

/** "18,90 kr" -> 18.9. Nothing typed -> 0 (no price). Not a price -> null. */
export function parsePrice(text) {
  const t = String(text).toLowerCase().replace(/\s|kr|sek/g, '').replace(/:-$/, '').replace(/[,:]/, '.');
  if (!t) return 0;
  return /^\d{1,5}(\.\d{1,2})?$/.test(t) ? +t : null;
}

export const emptyState = () => ({ items: [], known: {}, order: [...SECTIONS] });

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const SWAPS = ['', 'ok', 'no'];
const STATES = ['need', 'bag', 'missing'];
const ID = /^[\w-]{6,40}$/;

// Only known fields with valid values get through.
function clean(p) {
  const out = {};
  if (p.name !== undefined && str(p.name, 80)) out.name = str(p.name, 80);
  if (p.note !== undefined) out.note = str(p.note, 200);
  if (p.qty !== undefined && Number.isFinite(+p.qty)) out.qty = Math.min(99, Math.max(1, Math.round(+p.qty)));
  if (SWAPS.includes(p.swap)) out.swap = p.swap;
  if (SECTIONS.includes(p.section)) out.section = p.section;
  if (p.store !== undefined) out.store = str(p.store, 40);
  if (p.photo === '' || ID.test(p.photo ?? '')) out.photo = p.photo;
  return out;
}

/** The special stores in use, each once. Items without one can be bought in the usual shop. */
export const storesOf = state => [...new Set([...state.items, ...Object.values(state.known)].map(x => x.store).filter(Boolean))].sort();

// "djurkliniken" and "Djurkliniken" are the same store: keep the spelling already in use.
const sameSpelling = (state, store) => storesOf(state).find(s => norm(s) === norm(store)) ?? store;

const productKey = name => 'p:' + norm(name);
export const productOf = (state, name) => state.known[productKey(name)];
/** Shown among the things often bought: chosen, or bought again, and not taken away. */
export const isUsual = known => !!known && !known.hidden && (known.fav || known.count >= 2);
/** What one of it is expected to cost, 0 when nobody has said. Kept with the product, so it is there next time. */
export const priceOf = (state, name) => productOf(state, name)?.price || 0;
/** What the list is expected to cost, without what the shop does not have. */
export function expected(state) {
  const items = state.items.filter(i => i.state !== 'missing');
  const sum = items.reduce((n, i) => n + i.qty * priceOf(state, i.name), 0);
  return { sum: Math.round(sum * 100) / 100, unknown: items.filter(i => !priceOf(state, i.name)).length };
}
/** Earlier shopping trips, newest first. Lists saved before trips existed have none. */
export const tripsOf = state => [...(state.trips ?? [])].reverse();
export const tripTotal = trip => {
  const sum = trip.items.reduce((n, i) => n + i.qty * (i.price || 0), 0);
  return { sum: Math.round(sum * 100) / 100, unknown: trip.items.filter(i => !i.price).length };
};
/** When something was last bought, 0 when no trip has it. */
export const lastBought = (state, name) => tripsOf(state).find(t => t.items.some(i => norm(i.name) === norm(name)))?.at ?? 0;
const MAX_TRIPS = 100;
export const onList = (state, name) => state.items.find(i => i.state !== 'bag' && norm(i.name) === norm(name));

// Products are remembered with their details, so adding one again needs one tap.
function remember(state, item, extra = {}) {
  const key = productKey(item.name);
  const old = state.known[key] ?? { count: 0, fav: false };
  state.known[key] = { ...old, name: item.name, note: item.note, swap: item.swap, section: item.section, photo: item.photo, store: item.store ?? '', ...extra };
  const keys = Object.keys(state.known);
  if (keys.length > 500) {
    const drop = keys.filter(k => k !== key && !isUsual(state.known[k])).sort((a, b) => (state.known[a].last ?? 0) - (state.known[b].last ?? 0))[0];
    if (drop) delete state.known[drop];
  }
}

/** Applies one change in place. Anything invalid is ignored. */
export function applyOp(state, op) {
  const item = state.items.find(i => i.id === op.id);
  switch (op.type) {
    case 'add': {
      const c = clean(op);
      if (!c.name || !ID.test(op.id ?? '') || item || onList(state, c.name) || state.items.length >= 300) return;
      const k = productOf(state, c.name) ?? {};
      const added = {
        id: op.id, state: 'need', missed: false, name: c.name, qty: c.qty ?? 1,
        note: c.note ?? k.note ?? '', swap: c.swap ?? k.swap ?? '', photo: c.photo ?? k.photo ?? '',
        store: sameSpelling(state, c.store ?? k.store ?? ''),
        section: c.section ?? k.section ?? categorise(c.name),
      };
      state.items.push(added);
      remember(state, added, { count: (k.count ?? 0) + 1, last: Number(op.at) || 0 });
      return;
    }
    case 'edit': {
      if (!item) return;
      const c = clean(op.patch ?? {});
      if (c.store) c.store = sameSpelling(state, c.store);
      const renamed = c.name && norm(c.name) !== norm(item.name);
      if (renamed && onList(state, c.name)) delete c.name;
      const old = productOf(state, item.name);
      const price = renamed && c.name ? priceOf(state, c.name) || priceOf(state, item.name) : 0;
      // A misspelling that was only ever added once should not linger in the suggestions.
      if (renamed && c.name && old && old.count <= 1 && !old.fav) delete state.known[productKey(item.name)];
      if (renamed && c.name && !c.section) c.section = productOf(state, c.name)?.section ?? categorise(c.name);
      Object.assign(item, c);
      remember(state, item, renamed && c.name ? { count: (productOf(state, c.name)?.count ?? 0) + 1, last: Number(op.at) || 0, ...(price && { price }) } : {});
      return;
    }
    case 'state':
      if (item && STATES.includes(op.state)) item.state = op.state;
      return;
    case 'remove':
      state.items = state.items.filter(i => i.id !== op.id);
      return;
    case 'finish': {
      // Only what this phone saw in the bag; what was not found stays for next time.
      const ids = new Set(Array.isArray(op.ids) ? op.ids : []);
      // What was bought, with what it was expected to cost then, is kept as a trip.
      const bought = state.items.filter(i => i.state === 'bag' && ids.has(i.id));
      if (bought.length) {
        state.trips = [...(state.trips ?? []), {
          id: String(op.op ?? 'trip-' + (Number(op.at) || 0)), at: Number(op.at) || 0, store: str(op.store, 40),
          items: bought.map(i => ({ name: i.name, qty: i.qty, price: priceOf(state, i.name) })),
        }].slice(-MAX_TRIPS);
      }
      state.items = state.items.filter(i => !(i.state === 'bag' && ids.has(i.id)));
      // "Not found" is only settled for the store that was visited.
      for (const i of state.items) if (i.state === 'missing' && (op.store === undefined || (i.store ?? '') === op.store)) Object.assign(i, { state: 'need', missed: true });
      return;
    }
    case 'fav': {
      const c = clean(op);
      if (!c.name) return;
      const k = productOf(state, c.name);
      // Taking it away only hides the button; the note, photo and store are kept for next time.
      if (k) { k.hidden = !op.fav; if (op.fav && k.count < 2) k.fav = true; }
      else if (op.fav) remember(state, { name: c.name, note: '', swap: '', photo: '', section: categorise(c.name) }, { fav: true });
      return;
    }
    case 'price': {
      const price = Math.round(+op.price * 100) / 100;
      if (!(price >= 0 && price < 1e5)) return;
      const onIt = state.items.find(i => norm(i.name) === norm(op.name));
      // Forgotten in the menu but still on the list: remember it again.
      if (!productOf(state, op.name) && onIt) remember(state, onIt);
      const k = productOf(state, op.name);
      if (!k) return;
      if (price) k.price = price; else delete k.price;
      return;
    }
    case 'forget-trip':
      if (state.trips) state.trips = state.trips.filter(t => t.id !== op.trip);
      return;
    case 'forget':
      delete state.known[productKey(op.name)];
      return;
    case 'order': {
      const valid = [...new Set(Array.isArray(op.order) ? op.order : [])].filter(s => SECTIONS.includes(s));
      state.order = [...valid, ...SECTIONS.filter(s => !valid.includes(s))];
    }
  }
}

/** Items grouped by section in walking order, empty sections left out. */
export function bySection(state, items = state.items) {
  return state.order
    .map(section => ({ section, items: items.filter(i => i.section === section) }))
    .filter(g => g.items.length);
}
