// Emberfox — The Lantern Road. An original roguelike deckbuilder.
// You are a nine-tailed fox spirit carrying the last lantern up a haunted
// mountain road: pick a path through branching rooms, fight shadow spirits
// with a deck you build card by card, and snuff out the Hollow Lantern King.
//
// Screens: title -> map -> combat / rest / shop / event -> reward -> ... -> boss.
// Deterministic: one seeded RNG stream drives map, shuffles, rewards and
// enemy intents, so ?seed=12345 replays the same run. ?shot=title|map|combat|boss
// stages fixed scenes for screenshots. No assets, no network: all art is
// canvas drawing and all sound is synthesized (see audio.js).

import { CARDS, ENEMIES, RELICS, POTIONS, EVENTS, REWARD_POOL, RARITY_COLORS } from './data.js';
import { sfx, setMuted, isMuted } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed')) || (SHOT ? 20261213 : (Math.random() * 1e9) | 0);

// ---------- seeded RNG (mulberry32) ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(SEED);
const rand = (n) => Math.floor(rng() * n);
const pick = (arr) => arr[rand(arr.length)];
const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = rand(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// Fit the 1280x720 stage into the window, keeping the aspect ratio.
function fitStage() {
  if (params.get('full')) {
    // Screenshot staging: fill the viewport exactly (see shots.json).
    canvas.style.width = `${innerWidth}px`;
    canvas.style.height = `${innerHeight}px`;
    return;
  }
  const s = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = `${Math.floor(W * s)}px`;
  canvas.style.height = `${Math.floor(H * s)}px`;
}
addEventListener('resize', fitStage);
fitStage();

// ---------- run state ----------
let G = null;          // whole-run state
let buttons = [];      // click regions rebuilt every frame
let hover = { x: -99, y: -99, card: -1, enemy: -1 };
let particles = [];
let floaters = [];
let shake = 0;
let toast = '';
let toastUntil = 0;
let showHelp = false;

function starterDeck() {
  const deck = [];
  for (let i = 0; i < 4; i++) deck.push({ id: 'emberSwipe', up: false });
  for (let i = 0; i < 4; i++) deck.push({ id: 'lanternGuard', up: false });
  deck.push({ id: 'foxfire', up: false }, { id: 'kindling', up: false });
  return deck;
}

function newRun() {
  rng = mulberry32(SEED);
  G = {
    screen: 'title',
    hp: 75, maxHp: 75, gold: 99,
    deck: starterDeck(),
    relics: [], potions: ['healingDraught'],
    map: genMap(), current: null, visited: new Set(), floor: 0,
    combat: null, reward: null, shop: null, event: null, eventResult: null,
    pick: null, deckView: false, removePrice: 75,
    stats: { kills: 0, cardsPlayed: 0, goldEarned: 0, combats: 0 },
    featherUsed: false,
  };
}

// ---------- the lantern road map ----------
// 8 rows of rooms plus the boss shrine at the top. Each room links to 1-2
// rooms in the next row; you climb one row at a time and can never go back.
const NODE_META = {
  combat: { icon: '⚔', label: 'Spirit Fight', color: '#ff8a5c' },
  elite:  { icon: '☠', label: 'Elite Spirit', color: '#ff5c7a' },
  rest:   { icon: '☾', label: 'Rest Shrine', color: '#7ae0a3' },
  shop:   { icon: '◉', label: 'Pedlar', color: '#ffd166' },
  event:  { icon: '?', label: 'Strange Encounter', color: '#57c7e3' },
  boss:   { icon: '♛', label: 'The Hollow Lantern King', color: '#ffb347' },
};

function nodeType(row) {
  if (row === 0) return 'combat';
  if (row === 7) return rng() < 0.65 ? 'rest' : 'shop';
  const r = rng();
  if (row >= 3 && r < 0.16) return 'elite';
  if (r < 0.52) return 'combat';
  if (r < 0.68) return 'event';
  if (r < 0.82) return 'rest';
  return 'shop';
}

function genMap() {
  const rows = [];
  for (let row = 0; row < 8; row++) {
    const count = row === 0 ? 3 : 3 + rand(2);
    const nodes = [];
    for (let i = 0; i < count; i++) {
      const spread = count === 1 ? 0.5 : i / (count - 1);
      nodes.push({
        id: `${row}-${i}`, row, type: nodeType(row),
        x: 330 + spread * 620 + (rng() - 0.5) * 56,
        y: 652 - row * 60,
        next: [],
      });
    }
    rows.push(nodes);
  }
  const boss = { id: 'boss', row: 8, type: 'boss', x: 640, y: 652 - 8 * 60, next: [] };
  for (let row = 0; row < 8; row++) {
    const targets = row === 7 ? [boss] : rows[row + 1];
    for (const node of rows[row]) {
      const sorted = [...targets].sort((a, b) => Math.abs(a.x - node.x) - Math.abs(b.x - node.x));
      node.next.push(sorted[0].id);
      if (sorted[1] && rng() < 0.55) node.next.push(sorted[1].id);
    }
    // every room above must be reachable from somewhere below
    for (const t of targets) {
      if (!rows[row].some((n) => n.next.includes(t.id))) {
        const nearest = [...rows[row]].sort((a, b) => Math.abs(a.x - t.x) - Math.abs(b.x - t.x))[0];
        nearest.next.push(t.id);
      }
    }
  }
  const all = new Map();
  for (const row of rows) for (const n of row) all.set(n.id, n);
  all.set('boss', boss);
  return { rows, boss, all };
}

function availableNodes() {
  if (!G.current) return G.map.rows[0];
  return G.current.next.map((id) => G.map.all.get(id));
}

// ---------- cards ----------
function eff(card) {
  const base = CARDS[card.id];
  if (!card.up) return base;
  const e = { ...base };
  if (e.dmg) e.dmg += (e.hits || 1) > 1 ? 2 : 3;
  if (e.block) e.block += 3;
  if (e.poison) e.poison += 2;
  if (e.weak) e.weak += 1;
  if (e.vuln) e.vuln += 1;
  if (e.heal) e.heal += 3;
  if (e.str) e.str += 1;
  if (e.draw && e.draw < 3) e.draw += 1;
  return e;
}

function cardText(card) {
  const e = eff(card);
  if (e.unplayable) return ['Unplayable.', 'It wilts in your hand.'];
  const lines = [];
  if (e.dmg) lines.push(`Deal ${e.dmg} damage${e.hits > 1 ? ` × ${e.hits}` : ''}${e.target === 'all' ? ' to ALL enemies' : ''}.`);
  if (e.lifesteal) lines.push('Heal for half the damage dealt.');
  if (e.block) lines.push(`Gain ${e.block} Block.`);
  if (e.poison) lines.push(`Apply ${e.poison} Poison.`);
  if (e.weak) lines.push(`Apply ${e.weak} Weak${e.target === 'all' ? ' to ALL' : ''}.`);
  if (e.vuln) lines.push(`Apply ${e.vuln} Vulnerable.`);
  if (e.str) lines.push(`Gain ${e.str} Strength.`);
  if (e.draw) lines.push(`Draw ${e.draw} card${e.draw > 1 ? 's' : ''}.`);
  if (e.energy) lines.push(`Gain ${e.energy} Energy.`);
  if (e.heal) lines.push(`Heal ${e.heal} HP.`);
  if (e.exhaust) lines.push('Exhaust.');
  return lines;
}

function rewardCardChoices(count, rareBoost = 0) {
  const out = [];
  while (out.length < count) {
    const r = rng();
    const rarity = r < 0.10 + rareBoost ? 'rare' : r < 0.42 + rareBoost ? 'uncommon' : 'common';
    const pool = REWARD_POOL.filter((id) => CARDS[id].rarity === rarity && !out.some((c) => c.id === id));
    if (pool.length) out.push({ id: pick(pool), up: false });
  }
  return out;
}

// ---------- combat ----------
function makeEnemy(kindId, floorScale = 0) {
  const def = ENEMIES[kindId];
  const hp = def.hp[0] + rand(def.hp[1] - def.hp[0] + 1) + floorScale;
  return {
    kind: kindId, def, name: def.name, hp, maxHp: hp, block: 0,
    str: 0, weak: 0, vuln: 0, poison: 0, intent: null, moveIdx: rand(def.moves.length),
    flash: 0, lunge: 0, dead: false, bornAt: performance.now(),
  };
}

function encounterFor(node) {
  const row = node.row;
  if (node.type === 'boss') return ['lanternKing'];
  if (node.type === 'elite') return [pick(['gateOni', 'shrineWidow'])];
  const tier1 = ['sootImp', 'paperWraith', 'brineSprite', 'thornBoar'];
  const tier2 = ['candleRevenant', 'mirrorMoth', 'ashSerpent', 'mossColossus'];
  if (row <= 1) return rng() < 0.5 ? [pick(tier1)] : [pick(tier1), pick(tier1)];
  if (row <= 4) return rng() < 0.55 ? [pick(tier1), pick(tier2)] : [pick(tier2)];
  return rng() < 0.6 ? [pick(tier2), pick(tier1)] : [pick(tier2), pick(tier2)];
}

function startCombat(node) {
  const kinds = encounterFor(node);
  G.combat = {
    node, turn: 0, energy: 3, maxEnergy: 3, busy: false, over: false,
    enemies: kinds.map((k) => makeEnemy(k, node.type === 'combat' ? Math.floor(node.row / 2) : 0)),
    drawPile: shuffle(G.deck.map((c) => ({ ...c }))),
    hand: [], discard: [], exhaust: [],
    block: G.relics.includes('paperUmbrella') ? 7 : 0,
    str: G.relics.includes('sharpWick') ? 1 : 0,
    weak: 0, vuln: 0, poison: 0, selected: -1, targetIdx: 0,
    log: node.type === 'boss' ? 'The Hollow Lantern King rises…' : 'Shadow spirits block the road!',
  };
  G.screen = 'combat';
  G.stats.combats++;
  for (const e of G.combat.enemies) rollIntent(e);
  startPlayerTurn(true);
  announce(G.combat.log);
}

function rollIntent(enemy) {
  enemy.intent = enemy.def.moves[enemy.moveIdx % enemy.def.moves.length];
  enemy.moveIdx++;
  if (enemy.intent.k === 'summon' && G.combat.enemies.filter((e) => !e.dead).length >= 3) {
    enemy.intent = { k: 'attack', dmg: 10 };
  }
}

function drawCards(n) {
  const c = G.combat;
  for (let i = 0; i < n; i++) {
    if (c.hand.length >= 10) return;
    if (!c.drawPile.length) {
      if (!c.discard.length) return;
      c.drawPile = shuffle(c.discard);
      c.discard = [];
    }
    c.hand.push(c.drawPile.pop());
    sfx.draw();
  }
}

function startPlayerTurn(first = false) {
  const c = G.combat;
  c.turn++;
  c.block = first ? c.block : 0;
  c.energy = c.maxEnergy + (first && G.relics.includes('emberBell') ? 1 : 0);
  c.selected = -1;
  if (c.poison > 0) { damagePlayer(c.poison, true); c.poison--; if (checkPlayerDeath()) return; }
  drawCards(5 + (first && G.relics.includes('moonTeacup') ? 1 : 0));
  if (!first) { sfx.turn(); c.log = `Turn ${c.turn} — your move.`; }
}

function livingEnemies() { return G.combat.enemies.filter((e) => !e.dead); }

function damageEnemy(enemy, raw, { ignoreBlock = false } = {}) {
  if (enemy.dead) return 0;
  let amount = raw;
  if (enemy.vuln > 0 && !ignoreBlock) amount = Math.floor(amount * 1.5);
  let dealt = amount;
  if (!ignoreBlock && enemy.block > 0) {
    const absorbed = Math.min(enemy.block, amount);
    enemy.block -= absorbed;
    dealt = amount - absorbed;
  }
  enemy.hp -= dealt;
  enemy.flash = performance.now();
  const pos = enemyPos(G.combat.enemies.indexOf(enemy));
  burst(pos.x, pos.y - 40, '#ffb347', 10);
  addFloater(pos.x, pos.y - 110, dealt > 0 ? `-${dealt}` : 'BLOCKED', dealt > 0 ? '#ffd166' : '#9be7ff');
  if (enemy.hp <= 0 && !enemy.dead) {
    enemy.dead = true;
    G.stats.kills++;
    burst(pos.x, pos.y - 40, enemy.def.accent, 34);
    sfx.death();
    c_log(`${enemy.name} dissolves into sparks!`);
  }
  return dealt;
}

function damagePlayer(raw, ignoreBlock = false) {
  const c = G.combat;
  let amount = raw;
  if (c.vuln > 0 && !ignoreBlock) amount = Math.floor(amount * 1.5);
  let dealt = amount;
  if (!ignoreBlock && c.block > 0) {
    const absorbed = Math.min(c.block, amount);
    c.block -= absorbed;
    dealt = amount - absorbed;
  }
  G.hp -= dealt;
  shake = Math.min(10, 3 + dealt * 0.5);
  burst(255, 400, '#ff6b81', 10);
  addFloater(255, 300, dealt > 0 ? `-${dealt}` : 'BLOCKED', dealt > 0 ? '#ff8fab' : '#9be7ff');
  if (dealt > 0) sfx.hurt(); else sfx.block();
  return dealt;
}

function c_log(text) { if (G.combat) G.combat.log = text; }
function announce(text) { statusEl.textContent = text; }
function say(text) { toast = text; toastUntil = performance.now() + 2600; announce(text); }

function checkPlayerDeath() {
  if (G.hp > 0) return false;
  if (G.relics.includes('phoenixFeather') && !G.featherUsed) {
    G.featherUsed = true;
    G.hp = Math.ceil(G.maxHp * 0.3);
    say('The Phoenix Feather burns — you rise again!');
    sfx.heal();
    return false;
  }
  G.hp = 0;
  G.screen = 'gameover';
  sfx.lose();
  announce('Your lantern goes out. Run over.');
  return true;
}

async function playCard(handIdx, targetEnemy = null) {
  const c = G.combat;
  if (!c || c.busy || c.over) return;
  const card = c.hand[handIdx];
  if (!card) return;
  const e = eff(card);
  if (e.unplayable) { say('That card cannot be played.'); return; }
  if (e.cost > c.energy) { say('Not enough Energy.'); return; }
  c.energy -= e.cost;
  c.hand.splice(handIdx, 1);
  c.selected = -1;
  G.stats.cardsPlayed++;
  sfx.play();
  burst(640, 560, `hsl(${e.hue} 90% 65%)`, 14);

  const targets = e.target === 'all' ? livingEnemies()
    : e.target === 'enemy' ? [targetEnemy || livingEnemies()[0]].filter(Boolean) : [];
  if (e.dmg) {
    sfx.slash();
    for (let hit = 0; hit < (e.hits || 1); hit++) {
      let totalDealt = 0;
      for (const t of targets) {
        let dmg = e.dmg + c.str;
        if (c.weak > 0) dmg = Math.floor(dmg * 0.75);
        totalDealt += damageEnemy(t, Math.max(0, dmg));
      }
      if (e.lifesteal && totalDealt > 0) healPlayer(Math.floor(totalDealt / 2));
      if ((e.hits || 1) > 1) await delay(180);
    }
  }
  for (const t of targets) {
    if (t.dead) continue;
    if (e.poison) { t.poison += e.poison; addFloater(enemyPos(c.enemies.indexOf(t)).x, 250, `☠ ${e.poison}`, '#8be06e'); sfx.poison(); }
    if (e.weak) t.weak += e.weak;
    if (e.vuln) t.vuln += e.vuln;
  }
  if (e.block) { c.block += e.block; sfx.block(); addFloater(255, 320, `🛡 +${e.block}`, '#9be7ff'); }
  if (e.str) { c.str += e.str; sfx.buff(); addFloater(255, 320, `STR +${e.str}`, '#ffd166'); }
  if (e.heal) healPlayer(e.heal);
  if (e.energy) c.energy += e.energy;
  if (e.draw) drawCards(e.draw);
  if (e.type === 'power' || e.exhaust) c.exhaust.push(card); else c.discard.push(card);
  c_log(`Played ${e.name}${card.up ? '+' : ''}.`);
  checkCombatEnd();
}

function healPlayer(amount) {
  const before = G.hp;
  G.hp = clamp(G.hp + amount, 0, G.maxHp);
  if (G.hp > before) { addFloater(255, 310, `+${G.hp - before} HP`, '#7ae0a3'); sfx.heal(); }
}

function checkCombatEnd() {
  const c = G.combat;
  if (!c || c.over) return true;
  if (livingEnemies().length > 0) return false;
  c.over = true;
  const node = c.node;
  if (node.type === 'boss') {
    G.screen = 'victory';
    sfx.win();
    announce('The Hollow Lantern King is snuffed out. You win!');
    return true;
  }
  let gold = node.type === 'elite' ? 55 + rand(30) : 18 + rand(18) + node.row * 2;
  if (G.relics.includes('luckyCoin')) gold = Math.round(gold * 1.4);
  G.gold += gold;
  G.stats.goldEarned += gold;
  if (G.relics.includes('jadeAcorn')) healPlayer(3);
  const newRelic = node.type === 'elite' ? gainRandomRelic() : null;
  const newPotion = rng() < 0.35 && G.potions.length < 3 ? gainRandomPotion() : null;
  G.reward = { gold, cards: rewardCardChoices(3, node.type === 'elite' ? 0.15 : 0), relic: newRelic, potion: newPotion };
  G.screen = 'reward';
  sfx.coin();
  announce(`Victory! ${gold} gold. Choose a card.`);
  return true;
}

async function endTurn() {
  const c = G.combat;
  if (!c || c.busy || c.over) return;
  c.busy = true;
  c.selected = -1;
  c.discard.push(...c.hand);
  c.hand = [];
  c_log('The spirits move…');
  await delay(420);
  for (const enemy of c.enemies) {
    if (enemy.dead || G.screen !== 'combat') continue;
    if (enemy.poison > 0) {
      damageEnemy(enemy, enemy.poison, { ignoreBlock: true });
      enemy.poison--;
      sfx.poison();
      await delay(380);
      if (checkCombatEnd()) { c.busy = false; return; }
      if (enemy.dead) continue;
    }
    enemy.block = 0;
    await enemyAct(enemy);
    if (checkPlayerDeath()) { c.busy = false; return; }
    await delay(300);
  }
  if (checkCombatEnd()) { c.busy = false; return; }
  // status durations tick down after the enemy phase
  if (c.weak > 0) c.weak--;
  if (c.vuln > 0) c.vuln--;
  for (const e of c.enemies) { if (e.weak > 0) e.weak--; if (e.vuln > 0) e.vuln--; rollIntent(e); }
  c.busy = false;
  startPlayerTurn();
}

async function enemyAct(enemy) {
  const c = G.combat;
  const intent = enemy.intent;
  enemy.lunge = performance.now();
  if (intent.k === 'attack') {
    sfx.slash();
    for (let hit = 0; hit < (intent.hits || 1); hit++) {
      let dmg = intent.dmg + enemy.str;
      if (enemy.weak > 0) dmg = Math.floor(dmg * 0.75);
      damagePlayer(Math.max(0, dmg));
      c_log(`${enemy.name} strikes for ${Math.max(0, dmg)}!`);
      await delay(340);
      if (G.hp <= 0) return;
    }
  } else if (intent.k === 'block') {
    enemy.block += intent.amt;
    sfx.block();
    c_log(`${enemy.name} braces (+${intent.amt} Block).`);
  } else if (intent.k === 'buff') {
    enemy.str += intent.str;
    sfx.buff();
    addFloater(enemyPos(c.enemies.indexOf(enemy)).x, 250, `STR +${intent.str}`, '#ffd166');
    c_log(`${enemy.name} grows stronger!`);
  } else if (intent.k === 'debuff') {
    if (intent.weak) { c.weak += intent.weak; c_log(`${enemy.name} saps your strength (Weak ${intent.weak}).`); }
    if (intent.poison) { c.poison += intent.poison; c_log(`${enemy.name} poisons you (${intent.poison}).`); }
    sfx.poison();
  } else if (intent.k === 'summon') {
    const minion = makeEnemy(pick(['sootImp', 'paperWraith']));
    c.enemies.push(minion);
    rollIntent(minion);
    c_log(`${enemy.name} calls a ${minion.name}!`);
    sfx.buff();
  }
}

// ---------- relics, potions, economy ----------
function gainRandomRelic() {
  const pool = Object.keys(RELICS).filter((id) => !G.relics.includes(id));
  if (!pool.length) { G.gold += 60; return null; }
  const id = pick(pool);
  gainRelic(id);
  return id;
}
function gainRelic(id) {
  G.relics.push(id);
  if (id === 'ironKettle') { G.maxHp += 12; healPlayer(12); }
  say(`Relic gained: ${RELICS[id].name}!`);
}
function gainRandomPotion() {
  if (G.potions.length >= 3) return null;
  const id = pick(Object.keys(POTIONS));
  G.potions.push(id);
  return id;
}

function usePotion(idx) {
  const id = G.potions[idx];
  if (!id) return;
  if (id === 'healingDraught') { healPlayer(12); }
  else if (G.screen !== 'combat' || !G.combat || G.combat.over) { say('Save that for a fight.'); return; }
  else if (id === 'fireBomb') { sfx.slash(); for (const e of [...livingEnemies()]) damageEnemy(e, 14); checkCombatEnd(); }
  else if (id === 'energyTonic') { G.combat.energy += 2; sfx.buff(); }
  G.potions.splice(idx, 1);
  say(`Used ${POTIONS[id].name}.`);
}

// ---------- travelling between rooms ----------
function travelTo(node) {
  G.current = node;
  G.visited.add(node.id);
  G.floor = node.row + 1;
  sfx.click();
  if (node.type === 'combat' || node.type === 'elite' || node.type === 'boss') startCombat(node);
  else if (node.type === 'rest') { G.screen = 'rest'; announce('A rest shrine. Heal or upgrade a card.'); }
  else if (node.type === 'shop') { openShop(); }
  else if (node.type === 'event') {
    G.event = pick(EVENTS);
    G.eventResult = null;
    G.screen = 'event';
    announce(G.event.title);
  }
}

function openShop() {
  const cards = rewardCardChoices(3, 0.1).map((card) => ({
    card, price: { common: 45, uncommon: 75, rare: 130 }[CARDS[card.id].rarity] + rand(15), sold: false,
  }));
  const relicPool = Object.keys(RELICS).filter((id) => !G.relics.includes(id));
  G.shop = {
    cards,
    relic: relicPool.length ? { id: pick(relicPool), price: 150, sold: false } : null,
    potion: { id: pick(Object.keys(POTIONS)), sold: false },
  };
  G.screen = 'shop';
  announce('A pedlar spreads her wares.');
}

function openPick(title, filter, onPick, returnScreen) {
  G.pick = { title, filter, onPick, returnScreen };
  G.screen = 'pick';
}

function resolveEvent(choice) {
  const done = (text) => { G.eventResult = text; };
  switch (choice.do) {
    case 'leave': done('You walk on. The lanterns hum softly.'); break;
    case 'shrinePray':
      if (G.gold < 25) { say('Not enough gold.'); return; }
      G.gold -= 25; healPlayer(15); done('Warmth floods your tails. Healed 15 HP.'); break;
    case 'shrineSteal':
      G.gold += 60; G.deck.push({ id: 'wiltedPetal', up: false });
      done('+60 gold — but a Wilted Petal (curse) slips into your deck.'); sfx.coin(); break;
    case 'wellClimb': {
      G.hp -= 8;
      if (checkPlayerDeath()) return;
      const id = gainRandomRelic();
      done(`Scraped and dripping, you haul up ${id ? `the ${RELICS[id].name}` : 'a purse of 60 gold'}. (-8 HP)`);
      break;
    }
    case 'wellCard':
      openPick('Drop a card into the well', () => true, (i) => {
        const [gone] = G.deck.splice(i, 1);
        G.eventResult = `The singing swallows your ${CARDS[gone.id].name}.`;
        G.screen = 'event';
      }, 'event');
      return;
    case 'ghostRare': {
      G.hp -= 10;
      if (checkPlayerDeath()) return;
      const rares = REWARD_POOL.filter((id) => CARDS[id].rarity === 'rare');
      const id = pick(rares);
      G.deck.push({ id, up: false });
      done(`The merchant takes a breath of your life. Gained ${CARDS[id].name}. (-10 HP)`);
      break;
    }
    case 'ghostPotion':
      if (G.gold < 30) { say('Not enough gold.'); return; }
      if (G.potions.length >= 3) { say('Potion belt is full.'); return; }
      G.gold -= 30; gainRandomPotion(); done('A bottle changes hands. It fizzes ominously.'); break;
    case 'fliesHeal': healPlayer(12); done('The fireflies stitch your wounds with light. Healed 12 HP.'); break;
    case 'fliesPotion': {
      const id = gainRandomPotion();
      done(id ? `You bottle a glow: gained ${POTIONS[id].name}.` : 'Your belt is full; the fireflies drift away.');
      break;
    }
    case 'fliesUpgrade':
      openPick('Upgrade a card', (c) => !c.up && !CARDS[c.id].unplayable, (i) => {
        G.deck[i].up = true;
        G.eventResult = `${CARDS[G.deck[i].id].name} kindles brighter (+).`;
        G.screen = 'event';
      }, 'event');
      return;
    default: done('Nothing happens.');
  }
  sfx.click();
}

// ---------- particles & floaters ----------
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 190;
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.7 + Math.random() * 0.5, t: 0, color, r: 2 + Math.random() * 3.5 });
  }
}
function addFloater(x, y, text, color) {
  floaters.push({ x, y, text, color, t: 0 });
}
function stepFx(dt) {
  for (const p of particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; }
  particles = particles.filter((p) => p.t < p.life);
  for (const f of floaters) { f.t += dt; f.y -= 42 * dt; }
  floaters = floaters.filter((f) => f.t < 1.25);
  shake = Math.max(0, shake - dt * 26);
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, { size = 16, color = '#f3e9d2', align = 'center', weight = 600, font = 'Georgia, serif', alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}
function wrap(str, x, y, maxWidth, lineHeight, opts = {}) {
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    ctx.font = `${opts.weight || 600} ${opts.size || 16}px ${opts.font || 'Georgia, serif'}`;
    if (ctx.measureText(trial).width > maxWidth && line) { text(line, x, yy, opts); line = word; yy += lineHeight; }
    else line = trial;
  }
  if (line) text(line, x, yy, opts);
  return yy;
}
function button(x, y, w, h, label, fn, { color = '#3a2158', border = '#ffb347', size = 17, disabled = false } = {}) {
  const hot = !disabled && hover.x >= x && hover.x <= x + w && hover.y >= y && hover.y <= y + h;
  ctx.save();
  rr(x, y, w, h, 12);
  ctx.fillStyle = disabled ? '#2a2438' : hot ? '#54337e' : color;
  ctx.fill();
  ctx.strokeStyle = disabled ? '#554d6b' : border;
  ctx.lineWidth = hot ? 3 : 2;
  ctx.stroke();
  ctx.restore();
  text(label, x + w / 2, y + h / 2 + 1, { size, color: disabled ? '#8d84a3' : '#ffe9c4' });
  if (!disabled) buttons.push({ x, y, w, h, fn });
  return hot;
}
function panel(x, y, w, h) {
  ctx.save();
  rr(x, y, w, h, 18);
  ctx.fillStyle = 'rgba(24,12,40,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// Deterministic decorative fireflies (same field every frame, drifting by time).
const FIREFLIES = Array.from({ length: 46 }, (_, i) => {
  const r = mulberry32(9000 + i);
  return { x: r() * W, y: 60 + r() * 520, ph: r() * 6.28, sp: 0.4 + r() * 0.9 };
});

function drawBackdrop(t, mood = 'night') {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  if (mood === 'boss') { sky.addColorStop(0, '#1a0b26'); sky.addColorStop(0.6, '#3d1230'); sky.addColorStop(1, '#571f2b'); }
  else { sky.addColorStop(0, '#160b2e'); sky.addColorStop(0.55, '#2c1547'); sky.addColorStop(1, '#4a2150'); }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // stars
  ctx.fillStyle = 'rgba(255,240,210,0.8)';
  const starRng = mulberry32(4242);
  for (let i = 0; i < 90; i++) {
    const sx = starRng() * W, sy = starRng() * 300, sr = starRng() * 1.6 + 0.4;
    ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.7 + i));
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // moon with halo
  const moonGlow = ctx.createRadialGradient(1090, 105, 10, 1090, 105, 150);
  moonGlow.addColorStop(0, 'rgba(255,230,180,0.5)');
  moonGlow.addColorStop(1, 'rgba(255,230,180,0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(920, 0, 340, 280);
  ctx.fillStyle = '#ffeec9';
  ctx.beginPath(); ctx.arc(1090, 105, 44, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(230,205,160,0.7)';
  ctx.beginPath(); ctx.arc(1072, 92, 9, 0, 6.29); ctx.arc(1106, 122, 7, 0, 6.29); ctx.fill();
  // mountain layers
  const ridge = (base, amp, color, seed) => {
    const r = mulberry32(seed);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 80) ctx.lineTo(x, base - r() * amp);
    ctx.lineTo(W, H);
    ctx.closePath(); ctx.fill();
  };
  ridge(430, 130, '#241238', 11);
  ridge(520, 100, '#1a0d2c', 23);
  // torii gate silhouette, centre-back
  ctx.fillStyle = 'rgba(20,8,26,0.9)';
  ctx.fillRect(548, 268, 184, 16);
  ctx.fillRect(566, 300, 148, 11);
  ctx.fillRect(578, 268, 18, 240);
  ctx.fillRect(684, 268, 18, 240);
  ctx.fillRect(631, 284, 18, 60);
  // pine silhouettes
  const pine = (x, base, s) => {
    ctx.fillStyle = '#12081f';
    ctx.fillRect(x - 4 * s, base - 60 * s, 8 * s, 60 * s);
    for (let i = 0; i < 4; i++) {
      const wdt = (64 - i * 13) * s, yy = base - (52 + i * 30) * s;
      ctx.beginPath();
      ctx.moveTo(x - wdt / 2, yy); ctx.lineTo(x + wdt / 2, yy); ctx.lineTo(x, yy - 44 * s);
      ctx.closePath(); ctx.fill();
    }
  };
  pine(70, 560, 1.15); pine(150, 580, 0.8); pine(1215, 565, 1.05); pine(1145, 590, 0.7); pine(455, 545, 0.55); pine(835, 548, 0.5);
  // ground
  const ground = ctx.createLinearGradient(0, 500, 0, H);
  ground.addColorStop(0, '#2e1a3e');
  ground.addColorStop(1, '#180b26');
  ctx.fillStyle = ground;
  ctx.fillRect(0, 505, W, H - 505);
  ctx.fillStyle = 'rgba(255,190,110,0.10)';
  ctx.beginPath(); ctx.ellipse(640, 545, 560, 46, 0, 0, 6.29); ctx.fill();
  // stone lanterns along the road
  for (const lx of [120, 420, 860, 1160]) drawStoneLantern(lx, 512, t);
  // fireflies
  for (const f of FIREFLIES) {
    const fx = f.x + Math.sin(t * f.sp + f.ph) * 22;
    const fy = f.y + Math.cos(t * f.sp * 0.8 + f.ph) * 14;
    const a = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.6 + f.ph));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = '#ffd98a';
    ctx.shadowColor = '#ffb347';
    ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.arc(fx, fy, 2.1, 0, 6.29); ctx.fill();
    ctx.restore();
  }
}

function drawStoneLantern(x, y, t) {
  ctx.save();
  ctx.fillStyle = '#241636';
  ctx.fillRect(x - 5, y - 52, 10, 52);
  rr(x - 17, y - 84, 34, 34, 5); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 24, y - 84); ctx.lineTo(x + 24, y - 84); ctx.lineTo(x, y - 106);
  ctx.closePath(); ctx.fill();
  const flicker = 0.75 + 0.25 * Math.sin(t * 7 + x);
  ctx.globalAlpha = flicker;
  ctx.fillStyle = '#ffc46b';
  ctx.shadowColor = '#ff9a3c';
  ctx.shadowBlur = 22;
  rr(x - 10, y - 78, 20, 22, 4); ctx.fill();
  ctx.restore();
}

// ---------- character art ----------
function drawFox(x, y, s, t, flash) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const bob = Math.sin(t * 2.2) * 3;
  ctx.translate(0, bob);
  // nine tails fanned behind (three drawn large, tips glowing)
  for (let i = -2; i <= 2; i++) {
    const sway = Math.sin(t * 1.8 + i * 0.9) * 6;
    const grad = ctx.createLinearGradient(0, 0, -90 + i * 8, -120);
    grad.addColorStop(0, '#c75b21');
    grad.addColorStop(0.75, '#f08a3c');
    grad.addColorStop(1, '#ffe3b3');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-18, -34);
    ctx.quadraticCurveTo(-105 + i * 26 + sway, -64 + Math.abs(i) * 10, -72 + i * 36 + sway, -156 + Math.abs(i) * 20);
    ctx.quadraticCurveTo(-38 + i * 16, -84, -4, -52);
    ctx.closePath(); ctx.fill();
  }
  // legs
  ctx.fillStyle = '#a34a1d';
  for (const lx of [-26, -8, 22, 38]) { rr(lx, -34, 11, 36, 5); ctx.fill(); }
  ctx.fillStyle = '#5c2c10';
  for (const lx of [-26, -8, 22, 38]) { rr(lx - 1, -6, 14, 7, 3); ctx.fill(); }
  // body
  const bodyGrad = ctx.createLinearGradient(0, -95, 0, -25);
  bodyGrad.addColorStop(0, '#f59a4a');
  bodyGrad.addColorStop(1, '#d96f28');
  ctx.fillStyle = flash ? '#ffffff' : bodyGrad;
  ctx.beginPath(); ctx.ellipse(4, -60, 52, 34, -0.08, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffe9cf';
  ctx.beginPath(); ctx.ellipse(14, -44, 34, 18, -0.1, 0, 6.29); ctx.fill();
  // scarf
  ctx.fillStyle = '#7a2e4f';
  rr(28, -98, 34, 14, 7); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(32, -86);
  ctx.quadraticCurveTo(8, -70 + Math.sin(t * 3) * 4, -6, -46 + Math.sin(t * 3 + 1) * 5);
  ctx.quadraticCurveTo(14, -52, 30, -64);
  ctx.closePath(); ctx.fill();
  // head
  ctx.fillStyle = flash ? '#ffffff' : '#f59a4a';
  ctx.beginPath(); ctx.arc(56, -102, 30, 0, 6.29); ctx.fill();
  // ears
  for (const [ex, tilt] of [[38, -0.25], [70, 0.3]]) {
    ctx.save();
    ctx.translate(ex, -126); ctx.rotate(tilt);
    ctx.fillStyle = '#d96f28';
    ctx.beginPath(); ctx.moveTo(-11, 6); ctx.lineTo(0, -30); ctx.lineTo(12, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5c2c10';
    ctx.beginPath(); ctx.moveTo(-5, 2); ctx.lineTo(0, -18); ctx.lineTo(6, 2); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // muzzle + nose + eye
  ctx.fillStyle = '#fff3e0';
  ctx.beginPath(); ctx.ellipse(80, -92, 17, 12, 0.15, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#33190c';
  ctx.beginPath(); ctx.arc(94, -96, 4.4, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#2a1608';
  ctx.beginPath(); ctx.arc(62, -108, 4.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(63.5, -109.5, 1.6, 0, 6.29); ctx.fill();
  // cheek flame mark
  ctx.fillStyle = 'rgba(255,120,60,0.85)';
  ctx.beginPath(); ctx.ellipse(44, -92, 6, 9, 0.5, 0, 6.29); ctx.fill();
  // lantern on a stick, held forward
  const sway = Math.sin(t * 2.4) * 4;
  ctx.strokeStyle = '#4a2c14';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(48, -58); ctx.lineTo(112, -118); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(112, -118); ctx.lineTo(112 + sway, -96); ctx.stroke();
  const lx = 112 + sway, ly = -78;
  const glow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 86);
  glow.addColorStop(0, 'rgba(255,196,107,0.55)');
  glow.addColorStop(1, 'rgba(255,196,107,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lx - 90, ly - 90, 180, 180);
  ctx.fillStyle = '#8c3b2e';
  rr(lx - 15, ly - 20, 30, 7, 3); ctx.fill();
  rr(lx - 15, ly + 13, 30, 7, 3); ctx.fill();
  const lampGrad = ctx.createLinearGradient(0, ly - 14, 0, ly + 14);
  lampGrad.addColorStop(0, '#ffe3a3');
  lampGrad.addColorStop(1, '#ff9a3c');
  ctx.fillStyle = lampGrad;
  ctx.shadowColor = '#ffb347';
  ctx.shadowBlur = 26;
  ctx.beginPath(); ctx.ellipse(lx, ly, 15, 17, 0, 0, 6.29); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(140,59,46,0.8)';
  ctx.lineWidth = 1.6;
  for (const off of [-9, 0, 9]) {
    ctx.beginPath(); ctx.ellipse(lx, ly, Math.abs(off) + 3, 17, 0, 0, 6.29); ctx.stroke();
  }
  ctx.restore();
}

function drawEnemyArt(enemy, x, y, s, t) {
  const { shape, body, accent } = enemy.def;
  const flash = performance.now() - enemy.flash < 140;
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 2 + x * 0.01) * 4);
  ctx.scale(s, s);
  const fill = flash ? '#ffffff' : body;
  const eyes = (ex1, ex2, ey, r = 4.5) => {
    ctx.fillStyle = accent;
    ctx.shadowColor = accent; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(ex1, ey, r, 0, 6.29); ctx.arc(ex2, ey, r, 0, 6.29); ctx.fill();
    ctx.shadowBlur = 0;
  };
  if (shape === 'imp') {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.ellipse(0, -52, 42, 48, 0, 0, 6.29); ctx.fill();
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 26, -92); ctx.quadraticCurveTo(dir * 52, -118, dir * 44, -140);
      ctx.quadraticCurveTo(dir * 30, -118, dir * 14, -100);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(dir * 48, -48, 13, 26, dir * 0.5, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.ellipse(0, -36, 24, 28, 0, 0, 6.29); ctx.fill();
    eyes(-15, 15, -68);
    ctx.strokeStyle = accent; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -46, 13, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const tx of [-9, 9]) { ctx.beginPath(); ctx.moveTo(tx - 4, -38); ctx.lineTo(tx + 4, -38); ctx.lineTo(tx, -28); ctx.closePath(); ctx.fill(); }
  } else if (shape === 'wraith') {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(-38, -6);
    ctx.quadraticCurveTo(-46, -96, 0, -118);
    ctx.quadraticCurveTo(46, -96, 38, -6);
    for (let i = 0; i < 5; i++) ctx.quadraticCurveTo(30 - i * 15, -22 - (i % 2) * 12, 22 - i * 15, -6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(122,74,140,0.35)';
    ctx.beginPath(); ctx.ellipse(0, -52, 26, 40, 0, 0, 6.29); ctx.fill();
    eyes(-14, 14, -88, 5.5);
    ctx.fillStyle = '#241636';
    ctx.beginPath(); ctx.ellipse(0, -58, 8, 13, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -118); ctx.lineTo(0, -138); ctx.stroke();
    ctx.fillStyle = accent;
    rr(-9, -152, 18, 16, 3); ctx.fill();
  } else if (shape === 'sprite') {
    const grad = ctx.createLinearGradient(0, -130, 0, 0);
    grad.addColorStop(0, flash ? '#fff' : '#57b7d9');
    grad.addColorStop(1, fill);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -138);
    ctx.quadraticCurveTo(46, -70, 40, -34);
    ctx.quadraticCurveTo(34, -2, 0, -2);
    ctx.quadraticCurveTo(-34, -2, -40, -34);
    ctx.quadraticCurveTo(-46, -70, 0, -138);
    ctx.closePath(); ctx.fill();
    for (const dir of [-1, 1]) {
      ctx.fillStyle = 'rgba(155,231,255,0.55)';
      ctx.beginPath(); ctx.ellipse(dir * 46, -58, 20, 10, dir * 0.7, 0, 6.29); ctx.fill();
    }
    eyes(-14, 14, -62);
    ctx.strokeStyle = '#dff6ff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -44, 10, 0.3, Math.PI - 0.3); ctx.stroke();
  } else if (shape === 'boar') {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.ellipse(-4, -52, 62, 42, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#46351f';
    for (const lx of [-38, 26]) { rr(lx, -26, 13, 28, 5); ctx.fill(); }
    // thorn spikes along the back
    ctx.fillStyle = accent;
    for (let i = 0; i < 6; i++) {
      const sx = -52 + i * 19, sy = -88 + Math.abs(i - 2.5) * 7;
      ctx.beginPath(); ctx.moveTo(sx - 7, sy + 12); ctx.lineTo(sx, sy - 20); ctx.lineTo(sx + 8, sy + 12); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.ellipse(52, -56, 30, 27, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#8a6b4a';
    ctx.beginPath(); ctx.ellipse(78, -48, 13, 11, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#46351f';
    ctx.beginPath(); ctx.arc(74, -48, 3, 0, 6.29); ctx.arc(83, -48, 3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff6e0';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(64, -34); ctx.quadraticCurveTo(84, -30 + dir * 2, 88, -50);
      ctx.quadraticCurveTo(74, -40, 62, -40);
      ctx.closePath(); ctx.fill();
    }
    eyes(46, 64, -70, 4);
  } else if (shape === 'candle') {
    ctx.fillStyle = fill;
    rr(-30, -104, 60, 104, 12); ctx.fill();
    ctx.fillStyle = 'rgba(255,179,71,0.35)';
    rr(-30, -104, 60, 26, 12); ctx.fill();
    for (const dir of [-1, 1]) {
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.ellipse(dir * 44, -56, 12, 30, dir * 0.45, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.ellipse(dir * 24, -108, 8, 20, dir * 0.3, 0, 6.29); ctx.fill();
    }
    const flick = Math.sin(t * 9 + x) * 3;
    const flame = ctx.createLinearGradient(0, -168, 0, -112);
    flame.addColorStop(0, '#fff3c4'); flame.addColorStop(0.55, '#ffb347'); flame.addColorStop(1, '#ff6b4a');
    ctx.fillStyle = flash ? '#fff' : flame;
    ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 30;
    ctx.beginPath();
    ctx.moveTo(0, -172 + flick);
    ctx.quadraticCurveTo(20, -138, 13, -118);
    ctx.quadraticCurveTo(6, -106, 0, -106);
    ctx.quadraticCurveTo(-6, -106, -13, -118);
    ctx.quadraticCurveTo(-20, -138, 0, -172 + flick);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    eyes(-13, 13, -76, 5);
    ctx.strokeStyle = '#7a5a33'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -50, 11, Math.PI + 0.4, -0.4); ctx.stroke();
  } else if (shape === 'moth') {
    for (const dir of [-1, 1]) {
      const flap = Math.sin(t * 6 + x) * 0.14;
      ctx.save();
      ctx.rotate(dir * flap);
      const wing = ctx.createRadialGradient(dir * 50, -84, 6, dir * 50, -84, 66);
      wing.addColorStop(0, flash ? '#fff' : '#c9b3ea');
      wing.addColorStop(1, 'rgba(108,84,160,0.75)');
      ctx.fillStyle = wing;
      ctx.beginPath(); ctx.ellipse(dir * 56, -92, 52, 30, dir * -0.55, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.ellipse(dir * 44, -38, 38, 22, dir * 0.5, 0, 6.29); ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(dir * 72, -104, 9, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#3b2a5c';
      ctx.beginPath(); ctx.arc(dir * 72, -104, 4.5, 0, 6.29); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.ellipse(0, -62, 21, 52, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 3;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 6, -110);
      ctx.quadraticCurveTo(dir * 30, -142, dir * 44, -138);
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(dir * 45, -138, 5, 0, 6.29); ctx.fill();
    }
    eyes(-8, 8, -96, 4.5);
  } else if (shape === 'serpent') {
    ctx.strokeStyle = fill;
    ctx.lineCap = 'round';
    ctx.lineWidth = 30;
    ctx.beginPath();
    ctx.moveTo(-58, -14);
    ctx.quadraticCurveTo(30, -6, 26, -44);
    ctx.quadraticCurveTo(22, -80, -20, -84);
    ctx.quadraticCurveTo(-52, -88, -34, -118);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,179,71,0.5)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-58, -22);
    ctx.quadraticCurveTo(24, -14, 20, -48);
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.ellipse(-26, -128, 30, 21, -0.35, 0, 6.29); ctx.fill();
    ctx.fillStyle = accent;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-44 + i * 13, -146 + i * 3);
      ctx.lineTo(-38 + i * 13, -168 + i * 4);
      ctx.lineTo(-30 + i * 13, -144 + i * 3);
      ctx.closePath(); ctx.fill();
    }
    eyes(-40, -16, -134, 4.5);
    ctx.strokeStyle = '#ff5c7a'; ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-54, -120); ctx.lineTo(-74, -114);
    ctx.moveTo(-74, -114); ctx.lineTo(-84, -120);
    ctx.moveTo(-74, -114); ctx.lineTo(-83, -106);
    ctx.stroke();
  } else if (shape === 'golem') {
    ctx.fillStyle = fill;
    rr(-52, -118, 104, 96, 26); ctx.fill();
    for (const dir of [-1, 1]) {
      rr(dir > 0 ? 44 : -78, -104, 34, 86, 15); ctx.fill();
      rr(dir > 0 ? 8 : -44, -30, 36, 32, 10); ctx.fill();
    }
    ctx.fillStyle = flash ? '#fff' : '#3d5535';
    rr(-40, -146, 80, 44, 16); ctx.fill();
    // moss + glowing cracks
    ctx.fillStyle = accent;
    for (const [mx, my, mr] of [[-30, -140, 15], [8, -148, 18], [36, -136, 12], [-44, -96, 13], [40, -70, 11]]) {
      ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(207,232,168,0.8)'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-16, -104); ctx.lineTo(-6, -80); ctx.lineTo(-20, -58); ctx.lineTo(-8, -38);
    ctx.moveTo(24, -100); ctx.lineTo(16, -72); ctx.lineTo(30, -50);
    ctx.stroke();
    eyes(-16, 16, -124, 5.5);
    ctx.fillStyle = '#22301d';
    rr(-18, -104, 36, 8, 4); ctx.fill();
  } else if (shape === 'oni') {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.ellipse(0, -58, 56, 62, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,190,0.22)';
    ctx.beginPath(); ctx.ellipse(0, -38, 34, 40, 0, 0, 6.29); ctx.fill();
    for (const dir of [-1, 1]) {
      ctx.fillStyle = '#f2e3c2';
      ctx.beginPath();
      ctx.moveTo(dir * 30, -112);
      ctx.quadraticCurveTo(dir * 58, -150, dir * 50, -178);
      ctx.quadraticCurveTo(dir * 34, -146, dir * 16, -122);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.ellipse(dir * 62, -66, 17, 42, dir * 0.35, 0, 6.29); ctx.fill();
    }
    // spiked club
    ctx.save();
    ctx.translate(78, -104); ctx.rotate(0.5 + Math.sin(t * 2.4) * 0.06);
    ctx.fillStyle = '#5c3a21';
    rr(-8, -8, 16, 96, 7); ctx.fill();
    ctx.fillStyle = '#8a8f9e';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(i % 2 ? 11 : -11, 8 + i * 18, 5.5, 0, 6.29); ctx.fill(); }
    ctx.restore();
    eyes(-19, 19, -92, 6);
    ctx.strokeStyle = '#2c1216'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-34, -106); ctx.lineTo(-8, -98); ctx.moveTo(34, -106); ctx.lineTo(8, -98); ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const tx of [-16, 16]) { ctx.beginPath(); ctx.moveTo(tx - 6, -52); ctx.lineTo(tx + 6, -52); ctx.lineTo(tx, -72); ctx.closePath(); ctx.fill(); }
    ctx.strokeStyle = '#2c1216'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, -58, 22, 0.35, Math.PI - 0.35); ctx.stroke();
  } else if (shape === 'widow') {
    // spider legs
    ctx.strokeStyle = '#241a38';
    ctx.lineWidth = 8; ctx.lineCap = 'round';
    for (const dir of [-1, 1]) for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(dir * 18, -46 - i * 4);
      ctx.quadraticCurveTo(dir * (74 + i * 8), -70 - i * 16, dir * (88 + i * 10), -8 - i * 6);
      ctx.stroke();
    }
    const dress = ctx.createLinearGradient(0, -150, 0, 0);
    dress.addColorStop(0, flash ? '#fff' : '#57487d');
    dress.addColorStop(1, fill);
    ctx.fillStyle = dress;
    ctx.beginPath();
    ctx.moveTo(0, -142);
    ctx.quadraticCurveTo(30, -80, 52, -2);
    ctx.quadraticCurveTo(0, 12, -52, -2);
    ctx.quadraticCurveTo(-30, -80, 0, -142);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(0, -46, 10, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e9dcc8';
    ctx.beginPath(); ctx.arc(0, -152, 21, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#1c142e';
    ctx.beginPath(); ctx.arc(0, -160, 23, Math.PI, 0); ctx.fill();
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 20, -168);
      ctx.quadraticCurveTo(dir * 34, -110, dir * 24, -70);
      ctx.quadraticCurveTo(dir * 14, -112, dir * 10, -150);
      ctx.closePath(); ctx.fill();
    }
    eyes(-8, 8, -152, 3.6);
    ctx.fillStyle = '#b83a5c';
    ctx.beginPath(); ctx.ellipse(0, -140, 5, 3, 0, 0, 6.29); ctx.fill();
  } else if (shape === 'king') {
    // vast hollow lantern body
    const glow = ctx.createRadialGradient(0, -105, 12, 0, -105, 190);
    glow.addColorStop(0, 'rgba(255,170,80,0.4)');
    glow.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-200, -300, 400, 400);
    for (const dir of [-1, 1]) {
      ctx.strokeStyle = '#1d142e';
      ctx.lineWidth = 17; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(dir * 62, -96);
      ctx.quadraticCurveTo(dir * 122, -76 + Math.sin(t * 1.7 + dir) * 8, dir * 132, -18);
      ctx.stroke();
      ctx.fillStyle = '#1d142e';
      for (let f = 0; f < 3; f++) {
        ctx.beginPath(); ctx.ellipse(dir * (126 + f * 9), -6 + f * 3, 6, 17, dir * (0.25 + f * 0.22), 0, 6.29); ctx.fill();
      }
    }
    const bodyGrad = ctx.createLinearGradient(0, -212, 0, -8);
    bodyGrad.addColorStop(0, flash ? '#fff' : '#4a3566');
    bodyGrad.addColorStop(0.55, flash ? '#fff' : '#33234c');
    bodyGrad.addColorStop(1, '#1d142e');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath(); ctx.ellipse(0, -108, 84, 104, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,179,71,0.55)';
    ctx.lineWidth = 3;
    for (const off of [-56, -28, 0, 28, 56]) {
      ctx.beginPath(); ctx.ellipse(0, -108, Math.max(8, 84 - Math.abs(off) * 0.55), 104, 0, 0, 6.29); ctx.stroke();
    }
    // torn paper patches with inner fire
    ctx.fillStyle = 'rgba(255,170,80,0.85)';
    ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.ellipse(-38, -64, 15, 22, 0.4, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(44, -142, 11, 16, -0.5, 0, 6.29); ctx.fill();
    ctx.shadowBlur = 0;
    // caps + crown of candle stubs
    ctx.fillStyle = '#141021';
    rr(-46, -226, 92, 20, 7); ctx.fill();
    rr(-40, -22, 80, 18, 7); ctx.fill();
    for (let i = -2; i <= 2; i++) {
      const cx = i * 26, ch = 26 + (2 - Math.abs(i)) * 12;
      ctx.fillStyle = '#e8ddc0';
      rr(cx - 6, -226 - ch, 12, ch, 4); ctx.fill();
      ctx.fillStyle = '#ffb347';
      ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.ellipse(cx, -234 - ch + Math.sin(t * 8 + i * 2) * 2, 5.5, 10, 0, 0, 6.29); ctx.fill();
      ctx.shadowBlur = 0;
    }
    // hollow eyes + jagged grin, lit from inside
    ctx.fillStyle = '#ffb347';
    ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 24;
    ctx.beginPath(); ctx.ellipse(-30, -142, 13, 19, 0.15, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(30, -142, 13, 19, -0.15, 0, 6.29); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-42, -92);
    for (let i = 0; i <= 6; i++) ctx.lineTo(-42 + i * 14, -92 + (i % 2 ? 20 : 0));
    ctx.lineTo(42, -74); ctx.lineTo(-42, -74);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

// Small drawn glyphs for card art, relics and potions.
function drawIcon(kind, x, y, s, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const flamePath = () => {
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.quadraticCurveTo(13, -2, 9, 8);
    ctx.quadraticCurveTo(5, 16, 0, 16);
    ctx.quadraticCurveTo(-5, 16, -9, 8);
    ctx.quadraticCurveTo(-13, -2, 0, -17);
    ctx.closePath(); ctx.fill();
  };
  switch (kind) {
    case 'flame': flamePath(); break;
    case 'claw':
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 9 - 5, -14);
        ctx.quadraticCurveTo(i * 9 + 7, 0, i * 9 - 3, 15);
        ctx.quadraticCurveTo(i * 9 + 1, 0, i * 9 - 8, -12);
        ctx.closePath(); ctx.fill();
      } break;
    case 'shield':
      ctx.beginPath();
      ctx.moveTo(0, -16); ctx.lineTo(14, -10); ctx.lineTo(14, 2);
      ctx.quadraticCurveTo(14, 13, 0, 18);
      ctx.quadraticCurveTo(-14, 13, -14, 2);
      ctx.lineTo(-14, -10); ctx.closePath(); ctx.fill(); break;
    case 'spark': case 'star':
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, r = i % 2 ? 6 : 17;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); break;
    case 'tail':
      ctx.beginPath();
      ctx.moveTo(-12, 15);
      ctx.quadraticCurveTo(-16, -12, 4, -17);
      ctx.quadraticCurveTo(17, -8, 10, 6);
      ctx.quadraticCurveTo(4, 16, -12, 15);
      ctx.closePath(); ctx.fill(); break;
    case 'leaf':
      ctx.beginPath();
      ctx.moveTo(-13, 13);
      ctx.quadraticCurveTo(-13, -13, 14, -14);
      ctx.quadraticCurveTo(13, 13, -13, 13);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(20,40,20,0.55)';
      ctx.beginPath(); ctx.moveTo(-11, 11); ctx.quadraticCurveTo(0, 0, 11, -11); ctx.stroke(); break;
    case 'heart':
      ctx.beginPath();
      ctx.moveTo(0, 15);
      ctx.quadraticCurveTo(-19, 1, -13, -9);
      ctx.quadraticCurveTo(-7, -17, 0, -8);
      ctx.quadraticCurveTo(7, -17, 13, -9);
      ctx.quadraticCurveTo(19, 1, 0, 15);
      ctx.closePath(); ctx.fill(); break;
    case 'paw':
      ctx.beginPath(); ctx.ellipse(0, 7, 10, 8, 0, 0, 6.29); ctx.fill();
      for (const [px, py] of [[-13, -3], [-5, -9], [5, -9], [13, -3]]) {
        ctx.beginPath(); ctx.ellipse(px, py, 4.4, 5.6, 0, 0, 6.29); ctx.fill();
      } break;
    case 'lantern':
      rr(-11, -16, 22, 6, 2); ctx.fill();
      rr(-11, 11, 22, 6, 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0, 12, 13, 0, 0, 6.29); ctx.fill(); break;
    case 'charm':
      rr(-8, -16, 16, 32, 2); ctx.fill();
      ctx.strokeStyle = 'rgba(90,40,20,0.8)';
      ctx.beginPath(); ctx.moveTo(-4, -9); ctx.lineTo(4, -9); ctx.moveTo(0, -9); ctx.lineTo(0, 8); ctx.moveTo(-4, 2); ctx.lineTo(4, 2); ctx.stroke(); break;
    case 'trap':
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
        ctx.lineTo(Math.cos(a) * 16, Math.sin(a) * 16);
      }
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, 6.29); ctx.fill(); break;
    case 'drop':
      ctx.beginPath();
      ctx.moveTo(0, -17);
      ctx.quadraticCurveTo(13, 2, 10, 9);
      ctx.quadraticCurveTo(6, 16, 0, 16);
      ctx.quadraticCurveTo(-6, 16, -10, 9);
      ctx.quadraticCurveTo(-13, 2, 0, -17);
      ctx.closePath(); ctx.fill(); break;
    case 'moon':
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, 6.29); ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath(); ctx.arc(8, -5, 12, 0, 6.29); ctx.fill();
      ctx.globalCompositeOperation = 'source-over'; break;
    case 'arc':
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, 6, 15, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      flamePath(); break;
    case 'wind':
      ctx.lineWidth = 4;
      for (const [wy, len] of [[-8, 26], [0, 32], [8, 22]]) {
        ctx.beginPath();
        ctx.moveTo(-len / 2, wy);
        ctx.quadraticCurveTo(len / 4, wy - 5, len / 2, wy);
        ctx.stroke();
      } break;
    case 'gate':
      ctx.fillRect(-16, -14, 32, 5);
      ctx.fillRect(-12, -6, 24, 4);
      ctx.fillRect(-13, -14, 5, 30);
      ctx.fillRect(8, -14, 5, 30); break;
    case 'bell':
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.quadraticCurveTo(13, -8, 12, 8);
      ctx.lineTo(16, 13); ctx.lineTo(-16, 13); ctx.lineTo(-12, 8);
      ctx.quadraticCurveTo(-13, -8, 0, -15);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(0, 17, 4, 0, 6.29); ctx.fill(); break;
    case 'coin':
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(120,80,10,0.8)';
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, 6.29); ctx.stroke(); break;
    case 'pot':
      ctx.beginPath(); ctx.ellipse(0, 4, 15, 12, 0, 0, 6.29); ctx.fill();
      rr(-9, -13, 18, 6, 3); ctx.fill(); break;
    case 'umbrella':
      ctx.beginPath(); ctx.arc(0, 2, 17, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(0, 13); ctx.quadraticCurveTo(0, 18, 7, 16); ctx.stroke(); break;
    case 'feather':
      ctx.beginPath();
      ctx.moveTo(-10, 16);
      ctx.quadraticCurveTo(-14, -12, 13, -16);
      ctx.quadraticCurveTo(14, 8, -6, 14);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(90,40,10,0.6)';
      ctx.beginPath(); ctx.moveTo(-9, 14); ctx.lineTo(11, -13); ctx.stroke(); break;
    default: flamePath();
  }
  ctx.restore();
}

// ---------- cards on screen ----------
const CARD_W = 138, CARD_H = 192;
function drawCard(card, x, y, { scale = 1, hovered = false, selected = false, dimmed = false, angle = 0 } = {}) {
  const e = eff(card);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  if (dimmed) ctx.globalAlpha = 0.55;
  const w = CARD_W, h = CARD_H;
  ctx.shadowColor = selected ? '#ffb347' : 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = selected ? 26 : 12;
  ctx.shadowOffsetY = 5;
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  grad.addColorStop(0, `hsl(${e.hue} 42% 26%)`);
  grad.addColorStop(0.45, '#2b1b42');
  grad.addColorStop(1, '#1d1230');
  rr(-w / 2, -h / 2, w, h, 13);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = selected ? '#ffd98a' : RARITY_COLORS[e.rarity];
  ctx.lineWidth = selected || hovered ? 3.4 : 2.2;
  ctx.stroke();
  // art window
  const art = ctx.createRadialGradient(0, -38, 6, 0, -38, 62);
  art.addColorStop(0, `hsl(${e.hue} 85% 62%)`);
  art.addColorStop(1, `hsl(${e.hue} 65% 24%)`);
  rr(-w / 2 + 9, -h / 2 + 34, w - 18, 66, 9);
  ctx.fillStyle = art;
  ctx.fill();
  ctx.save();
  rr(-w / 2 + 9, -h / 2 + 34, w - 18, 66, 9);
  ctx.clip();
  ctx.fillStyle = 'rgba(20,10,34,0.35)';
  ctx.beginPath(); ctx.ellipse(0, -8, 58, 16, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (const [sx, sy] of [[-42, -76], [38, -84], [18, -64], [-24, -58]]) {
    ctx.beginPath(); ctx.arc(sx, sy, 1.8, 0, 6.29); ctx.fill();
  }
  ctx.restore();
  drawIcon(e.icon, 0, -38, 1.55, 'rgba(255,246,224,0.96)');
  // name
  text(`${e.name}${card.up ? '+' : ''}`, 10, -h / 2 + 18, { size: e.name.length > 16 ? 12 : e.name.length > 12 ? 13.5 : 15.5, color: '#ffe9c4' });
  // type + rarity
  text(`${e.type.toUpperCase()} · ${e.rarity.toUpperCase()}`, 0, 8, { size: 10.5, color: RARITY_COLORS[e.rarity], font: 'Verdana, sans-serif', weight: 700 });
  // rules text
  let ly = 30;
  for (const line of cardText(card)) ly = wrap(line, 0, ly, w - 22, 17, { size: 13.5, color: '#f0e4cc' }) + 17;
  // cost orb
  if (!e.unplayable) {
    const orb = ctx.createRadialGradient(-w / 2 + 4, -h / 2 + 2, 3, -w / 2 + 10, -h / 2 + 10, 24);
    orb.addColorStop(0, '#bdf0ff');
    orb.addColorStop(0.55, '#3fa8d8');
    orb.addColorStop(1, '#1c5f8c');
    ctx.fillStyle = orb;
    ctx.shadowColor = '#57c7e3';
    ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(-w / 2 + 11, -h / 2 + 11, 17, 0, 6.29); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#dff6ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(String(e.cost), -w / 2 + 11, -h / 2 + 12, { size: 19, color: '#ffffff', font: 'Verdana, sans-serif', weight: 800 });
  }
  ctx.restore();
}

function handLayout() {
  const c = G.combat;
  const n = c.hand.length;
  const spacing = Math.min(130, 840 / Math.max(1, n));
  return c.hand.map((card, i) => {
    const mid = (n - 1) / 2;
    const lift = hover.card === i || c.selected === i ? 42 : 0;
    return {
      card, i,
      x: 640 + (i - mid) * spacing,
      y: 628 + Math.abs(i - mid) * 7 - lift,
      angle: (i - mid) * 0.045,
    };
  });
}

function enemyPos(i) {
  const n = G.combat ? G.combat.enemies.length : 1;
  const spacing = n === 1 ? 0 : n === 2 ? 215 : 185;
  const startX = n === 1 ? 880 : 880 - spacing * (n - 1) / 2;
  return { x: startX + i * spacing, y: 430 };
}
function enemyScale(enemy) {
  const n = G.combat.enemies.length;
  const base = enemy.def.boss ? 1.28 : enemy.def.elite ? 1.12 : 0.98;
  return n >= 3 ? base * 0.82 : base;
}

// ---------- HUD ----------
function drawTopBar() {
  ctx.save();
  ctx.fillStyle = 'rgba(16,8,28,0.82)';
  ctx.fillRect(0, 0, W, 54);
  ctx.fillStyle = 'rgba(255,179,71,0.4)';
  ctx.fillRect(0, 54, W, 2);
  ctx.restore();
  drawIcon('heart', 34, 27, 0.95, '#ff6b81');
  text(`${G.hp} / ${G.maxHp}`, 58, 28, { size: 19, align: 'left', color: G.hp <= G.maxHp * 0.3 ? '#ff8fab' : '#ffe9c4' });
  // hp bar
  rr(150, 19, 150, 15, 7);
  ctx.fillStyle = '#3a2438'; ctx.fill();
  rr(150, 19, 150 * clamp(G.hp / G.maxHp, 0, 1), 15, 7);
  ctx.fillStyle = G.hp <= G.maxHp * 0.3 ? '#ff5c7a' : '#e05260'; ctx.fill();
  drawIcon('coin', 336, 27, 0.95, '#ffd166');
  text(`${G.gold}`, 358, 28, { size: 19, align: 'left' });
  text(`Floor ${Math.max(1, G.floor)} / 9`, 452, 28, { size: 16, align: 'left', color: '#cbb8e8' });
  text(`Deck ${G.deck.length}`, 566, 28, { size: 16, align: 'left', color: '#cbb8e8' });
  buttons.push({ x: 560, y: 6, w: 96, h: 42, fn: () => { G.deckView = true; sfx.click(); } });
  // relics
  let rx = 680;
  for (const id of G.relics) {
    ctx.save();
    ctx.beginPath(); ctx.arc(rx, 27, 17, 0, 6.29);
    ctx.fillStyle = '#33204f'; ctx.fill();
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
    drawIcon(RELICS[id].icon, rx, 27, 0.72, '#ffd98a');
    if (Math.hypot(hover.x - rx, hover.y - 27) < 19) {
      panel(rx - 110, 62, 220, 58);
      text(RELICS[id].name, rx, 80, { size: 15, color: '#ffd98a' });
      wrap(RELICS[id].text, rx, 100, 204, 16, { size: 12.5 });
    }
    rx += 42;
  }
  // potions
  let px = 1052;
  for (let i = 0; i < 3; i++) {
    const id = G.potions[i];
    ctx.save();
    rr(px - 17, 9, 34, 36, 9);
    ctx.fillStyle = id ? '#33204f' : 'rgba(40,30,58,0.5)';
    ctx.fill();
    ctx.strokeStyle = id ? POTIONS[id].color : '#4a3d63';
    ctx.lineWidth = 1.8; ctx.stroke();
    ctx.restore();
    if (id) {
      drawIcon(POTIONS[id].icon, px, 27, 0.78, POTIONS[id].color);
      const idx = i;
      buttons.push({ x: px - 17, y: 9, w: 34, h: 36, fn: () => usePotion(idx) });
      if (Math.abs(hover.x - px) < 19 && hover.y < 50) {
        panel(px - 105, 62, 210, 58);
        text(POTIONS[id].name, px, 80, { size: 15, color: POTIONS[id].color });
        wrap(`${POTIONS[id].text} Click to use.`, px, 100, 194, 16, { size: 12.5 });
      }
    }
    px += 42;
  }
  button(1184, 9, 82, 36, isMuted() ? '♪ Off' : '♪ On', () => { setMuted(!isMuted()); }, { size: 14 });
}

// ---------- screens ----------
function drawTitle(t) {
  drawBackdrop(t);
  // a looming king silhouette far behind, clear of the fox
  ctx.save();
  ctx.globalAlpha = 0.38;
  drawEnemyArt({ def: ENEMIES.lanternKing, flash: 0 }, 1168, 452, 0.92, t);
  ctx.restore();
  drawFox(852, 552, 1.85, t, false);
  text('EMBERFOX', 360, 150, { size: 84, color: '#ffd98a', weight: 800 });
  text('— THE LANTERN ROAD —', 360, 208, { size: 26, color: '#ffb347' });
  wrap('You are the nine-tailed keeper of the last lantern. Climb the haunted road, '
    + 'build your deck card by card, and snuff out the Hollow Lantern King before your light goes out.',
    360, 262, 560, 27, { size: 18, color: '#e8dcc2' });
  button(230, 360, 260, 58, '▶  Begin the Climb', () => { G.screen = 'map'; sfx.buff(); announce('Choose your first room on the map.'); }, { size: 20 });
  button(230, 432, 260, 46, showHelp ? 'Hide How to Play' : 'How to Play', () => { showHelp = !showHelp; sfx.click(); }, { size: 16 });
  text(`Seed ${SEED} · add ?seed=123 to replay a run`, 360, 512, { size: 14, color: '#a893c4' });
  text('Mouse or keys 1-9 play cards · E end turn · D deck · M mute', 360, 540, { size: 14, color: '#a893c4' });
  if (showHelp) {
    panel(640, 96, 420, 330);
    text('How to Play', 850, 126, { size: 24, color: '#ffd98a' });
    const lines = [
      '🗺  Pick a glowing room on the map. Fights, elites, rest shrines, a pedlar and strange events branch upward to the boss.',
      '🃏  Each turn: 3 Energy, draw 5 cards. Click a card, then click a spirit to aim it. Block absorbs damage; Poison ticks each turn; Weak blunts attacks; Vulnerable amplifies them.',
      '👁  The bubble above each spirit is its intent — plan around it!',
      '✦  Win fights to draft new cards, earn gold, relics and potions. Rest to heal or upgrade; the pedlar sells cards and removes curses.',
      '♛  Reach the summit and defeat the Hollow Lantern King. If your HP hits 0, the lantern goes out.',
    ];
    let y = 162;
    for (const line of lines) y = wrap(line, 850, y, 380, 21, { size: 14.5, color: '#e8dcc2' }) + 30;
  }
}

function drawMap(t) {
  drawBackdrop(t);
  drawTopBar();
  text('THE LANTERN ROAD', 640, 84, { size: 30, color: '#ffd98a', weight: 800 });
  text(G.current ? 'Choose your next room — the road only climbs.' : 'Choose your first room.', 640, 114, { size: 16, color: '#cbb8e8' });
  // legend
  panel(28, 150, 232, 348);
  text('Rooms', 134, 176, { size: 19, color: '#ffd98a' });
  let ly = 208;
  for (const key of ['combat', 'elite', 'rest', 'shop', 'event', 'boss']) {
    const meta = NODE_META[key];
    ctx.save();
    ctx.beginPath(); ctx.arc(62, ly, 15, 0, 6.29);
    ctx.fillStyle = '#2b1b42'; ctx.fill();
    ctx.strokeStyle = meta.color; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    text(meta.icon, 62, ly + 1, { size: 15, color: meta.color });
    text(meta.label, 88, ly, { size: meta.label.length > 18 ? 13 : 14.5, align: 'left' });
    ly += 40;
  }
  wrap('Elites guard relics. Rest before the summit — the King waits at the top.',
    134, ly + 6, 186, 19, { size: 13, color: '#cbb8e8' });
  // edges
  const avail = new Set(availableNodes().map((n) => n.id));
  for (const node of G.map.all.values()) {
    for (const nextId of node.next) {
      const target = G.map.all.get(nextId);
      const onPath = G.visited.has(node.id) && G.visited.has(nextId);
      const open = (G.current === node || (!G.current && node.row === 0)) && avail.has(nextId);
      ctx.save();
      ctx.strokeStyle = onPath ? 'rgba(255,209,102,0.95)' : open ? 'rgba(255,179,71,0.75)' : 'rgba(160,140,200,0.28)';
      ctx.lineWidth = onPath || open ? 3.4 : 2;
      ctx.setLineDash(onPath ? [] : [7, 7]);
      ctx.beginPath();
      ctx.moveTo(node.x, node.y);
      ctx.quadraticCurveTo((node.x + target.x) / 2, (node.y + target.y) / 2 - 8, target.x, target.y);
      ctx.stroke();
      ctx.restore();
    }
  }
  // nodes
  for (const node of G.map.all.values()) {
    const meta = NODE_META[node.type];
    const isAvail = avail.has(node.id);
    const isCurrent = G.current === node;
    const visited = G.visited.has(node.id);
    const r = node.type === 'boss' ? 34 : 25;
    const pulse = isAvail ? 1 + Math.sin(t * 4) * 0.09 : 1;
    ctx.save();
    if (isAvail) { ctx.shadowColor = meta.color; ctx.shadowBlur = 24; }
    ctx.beginPath(); ctx.arc(node.x, node.y, r * pulse, 0, 6.29);
    ctx.fillStyle = visited ? '#4a3418' : isAvail ? '#3d2560' : '#211536';
    ctx.fill();
    ctx.strokeStyle = isCurrent ? '#ffffff' : meta.color;
    ctx.lineWidth = isCurrent ? 3.6 : 2.4;
    ctx.globalAlpha = visited && !isCurrent ? 0.75 : 1;
    ctx.stroke();
    ctx.restore();
    text(visited && !isCurrent ? '✓' : meta.icon, node.x, node.y + 1,
      { size: node.type === 'boss' ? 30 : 21, color: meta.color });
    if (isAvail) {
      const hot = Math.hypot(hover.x - node.x, hover.y - node.y) < r + 8;
      if (hot) {
        panel(node.x - 105, node.y - r - 66, 210, 44);
        text(meta.label, node.x, node.y - r - 44, { size: 16, color: meta.color });
      }
      buttons.push({ x: node.x - r - 6, y: node.y - r - 6, w: (r + 6) * 2, h: (r + 6) * 2, fn: () => travelTo(node) });
    }
  }
  // fox marker at current position (or road start)
  const foxAt = G.current || { x: 640, y: 692 };
  drawFox(foxAt.x - 66, foxAt.y + 30, 0.38, t, false);
  if (!G.current) text('You are here — pick a glowing room above.', 640, 700, { size: 14.5, color: '#a893c4' });
}

function intentLabel(intent, enemy) {
  if (intent.k === 'attack') {
    let dmg = intent.dmg + enemy.str;
    if (enemy.weak > 0) dmg = Math.floor(dmg * 0.75);
    return { label: `⚔ ${Math.max(0, dmg)}${intent.hits > 1 ? ` × ${intent.hits}` : ''}`, color: '#ff8a5c', sub: 'attacking' };
  }
  if (intent.k === 'block') return { label: `🛡 ${intent.amt}`, color: '#9be7ff', sub: 'bracing' };
  if (intent.k === 'buff') return { label: `↑ STR +${intent.str}`, color: '#ffd166', sub: 'growing stronger' };
  if (intent.k === 'debuff') {
    return intent.weak
      ? { label: `↓ Weak ${intent.weak}`, color: '#c9a7eb', sub: 'sapping you' }
      : { label: `☠ Poison ${intent.poison}`, color: '#8be06e', sub: 'poisoning you' };
  }
  return { label: '✦ Summon', color: '#ff8fab', sub: 'calling help' };
}

function statusPips(x, y, parts) {
  const shown = parts.filter(Boolean);
  if (!shown.length) return;
  const label = shown.join('   ');
  ctx.font = '700 13px Verdana, sans-serif';
  const w = ctx.measureText(label).width + 20;
  rr(x - w / 2, y - 12, w, 24, 12);
  ctx.fillStyle = 'rgba(16,8,28,0.8)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  text(label, x, y + 1, { size: 13, font: 'Verdana, sans-serif', weight: 700, color: '#e8dcc2' });
}

function hpBar(x, y, w, hp, maxHp, block) {
  rr(x - w / 2, y, w, 17, 8);
  ctx.fillStyle = 'rgba(16,8,28,0.85)';
  ctx.fill();
  rr(x - w / 2 + 2, y + 2, (w - 4) * clamp(hp / maxHp, 0, 1), 13, 6);
  ctx.fillStyle = hp <= maxHp * 0.3 ? '#ff5c7a' : '#d94f5c';
  ctx.fill();
  text(`${Math.max(0, hp)} / ${maxHp}`, x, y + 9, { size: 12.5, font: 'Verdana, sans-serif', weight: 800, color: '#fff' });
  if (block > 0) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x - w / 2 - 4, y + 8, 15, 0, 6.29);
    ctx.fillStyle = '#1c5f8c'; ctx.fill();
    ctx.strokeStyle = '#9be7ff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    text(`🛡${block}`, x - w / 2 - 4, y + 9, { size: 12, font: 'Verdana, sans-serif', weight: 800, color: '#dff6ff' });
  }
}

function drawCombat(t) {
  const c = G.combat;
  drawBackdrop(t, c.node.type === 'boss' ? 'boss' : 'night');
  drawTopBar();
  text(c.node.type === 'boss' ? '♛ THE SUMMIT SHRINE ♛' : c.node.type === 'elite' ? '☠ ELITE SPIRIT ☠' : `Floor ${G.floor} — Spirit Fight`,
    640, 82, { size: 21, color: '#ffd98a', weight: 800 });
  text(`Turn ${c.turn}`, 640, 108, { size: 14.5, color: '#cbb8e8' });

  // player
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(255, 442, 105, 17, 0, 0, 6.29); ctx.fill();
  ctx.restore();
  const playerFlash = shake > 4;
  drawFox(255, 440, 1.32, t, playerFlash);
  text('Emberfox, Lantern Keeper', 255, 466, { size: 15.5, color: '#ffd98a' });
  hpBar(255, 478, 190, G.hp, G.maxHp, c.block);
  statusPips(255, 520, [
    c.str ? `STR +${c.str}` : '', c.weak ? `Weak ${c.weak}` : '',
    c.vuln ? `Vulnerable ${c.vuln}` : '', c.poison ? `☠ Poison ${c.poison}` : '',
  ]);

  // enemies
  c.enemies.forEach((enemy, i) => {
    const pos = enemyPos(i);
    const scale = enemyScale(enemy);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(pos.x, pos.y + 8, 82 * scale, 14, 0, 0, 6.29); ctx.fill();
    ctx.restore();
    if (enemy.dead) {
      text('✦', pos.x, pos.y - 60, { size: 30, color: 'rgba(255,217,138,0.6)' });
      return;
    }
    const lungeAge = performance.now() - enemy.lunge;
    const lungeX = lungeAge < 420 ? -Math.sin((lungeAge / 420) * Math.PI) * 46 : 0;
    const targeted = c.selected >= 0 && hover.enemy === i;
    if (targeted) {
      ctx.save();
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.ellipse(pos.x, pos.y - 78 * scale, 92 * scale, 104 * scale, 0, 0, 6.29); ctx.stroke();
      ctx.restore();
    }
    drawEnemyArt(enemy, pos.x + lungeX, pos.y, scale, t);
    // intent bubble
    const intent = intentLabel(enemy.intent, enemy);
    const iy = pos.y - 196 * scale - 34;
    ctx.save();
    rr(pos.x - 62, iy - 21, 124, 42, 13);
    ctx.fillStyle = 'rgba(16,8,28,0.88)';
    ctx.fill();
    ctx.strokeStyle = intent.color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pos.x - 9, iy + 21); ctx.lineTo(pos.x + 9, iy + 21); ctx.lineTo(pos.x, iy + 33);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16,8,28,0.88)';
    ctx.fill();
    ctx.restore();
    text(intent.label, pos.x, iy - 4, { size: 17, color: intent.color, font: 'Verdana, sans-serif', weight: 800 });
    text(intent.sub, pos.x, iy + 13, { size: 10.5, color: '#cbb8e8', font: 'Verdana, sans-serif' });
    text(enemy.name, pos.x, pos.y + 30, { size: 15.5, color: '#ffe9c4' });
    hpBar(pos.x, pos.y + 42, 168, enemy.hp, enemy.maxHp, enemy.block);
    statusPips(pos.x, pos.y + 84, [
      enemy.str ? `STR +${enemy.str}` : '', enemy.weak ? `Weak ${enemy.weak}` : '',
      enemy.vuln ? `Vulnerable ${enemy.vuln}` : '', enemy.poison ? `☠ Poison ${enemy.poison}` : '',
    ]);
    if (!c.busy && !c.over) {
      buttons.push({
        x: pos.x - 88 * scale, y: pos.y - 200 * scale, w: 176 * scale, h: 215 * scale,
        fn: () => {
          if (c.selected >= 0) playCard(c.selected, enemy);
          else say(`${enemy.name}: ${intent.label} next.`);
        },
        enemyIndex: i,
      });
    }
  });

  // incoming-damage forecast: total telegraphed attack vs current Block,
  // so the player can decide whether to spend Energy on defence.
  let incoming = 0;
  for (const enemy of livingEnemies()) {
    if (enemy.intent.k !== 'attack') continue;
    let dmg = enemy.intent.dmg + enemy.str;
    if (enemy.weak > 0) dmg = Math.floor(dmg * 0.75);
    if (c.vuln > 0) dmg = Math.floor(dmg * 1.5);
    incoming += Math.max(0, dmg) * (enemy.intent.hits || 1);
  }
  if (incoming > 0 && !c.over) {
    const through = Math.max(0, incoming - c.block);
    panel(64, 172, 478, 38);
    text(through > 0
      ? `⚠ Incoming ${incoming} damage — ${through} through your Block`
      : `🛡 Incoming ${incoming} damage — fully blocked`,
      303, 192, { size: 14.5, color: through > 0 ? '#ff8fab' : '#9be7ff', font: 'Verdana, sans-serif', weight: 700 });
  }

  // targeting arrow from the selected card to the hovered spirit
  if (c.selected >= 0 && hover.enemy >= 0 && !c.enemies[hover.enemy].dead) {
    const slot = handLayout()[c.selected];
    const target = enemyPos(hover.enemy);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,217,138,0.9)';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -t * 46;
    ctx.beginPath();
    ctx.moveTo(slot.x, slot.y - CARD_H / 2);
    ctx.quadraticCurveTo((slot.x + target.x) / 2, 330, target.x, target.y - 120);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.moveTo(target.x, target.y - 104);
    ctx.lineTo(target.x - 10, target.y - 126);
    ctx.lineTo(target.x + 10, target.y - 126);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // combat log (left column, clear of the enemies' intent bubbles)
  panel(64, 126, 478, 40);
  text(c.log, 303, 147, { size: 15, color: '#e8dcc2' });
  if (c.selected >= 0) {
    text('Choose a spirit to aim at — Esc to cancel', 303, 232, { size: 15, color: '#ffd98a' });
  }

  // energy orb
  const orb = ctx.createRadialGradient(84, 588, 6, 96, 606, 62);
  orb.addColorStop(0, '#d8f6ff');
  orb.addColorStop(0.5, '#3fa8d8');
  orb.addColorStop(1, '#144a73');
  ctx.save();
  ctx.fillStyle = orb;
  ctx.shadowColor = '#57c7e3';
  ctx.shadowBlur = 24;
  ctx.beginPath(); ctx.arc(96, 606, 47, 0, 6.29); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#dff6ff'; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.restore();
  text(`${c.energy}/${c.maxEnergy}`, 96, 600, { size: 27, font: 'Verdana, sans-serif', weight: 800, color: '#fff' });
  text('ENERGY', 96, 626, { size: 11.5, font: 'Verdana, sans-serif', weight: 800, color: '#dff6ff' });

  // piles
  const pile = (x, y, count, label, hue) => {
    ctx.save();
    rr(x - 34, y - 48, 68, 96, 9);
    const g = ctx.createLinearGradient(0, y - 48, 0, y + 48);
    g.addColorStop(0, `hsl(${hue} 45% 32%)`);
    g.addColorStop(1, `hsl(${hue} 50% 18%)`);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.7)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    drawIcon('flame', x, y - 8, 1.05, 'rgba(255,233,196,0.9)');
    text(String(count), x, y + 24, { size: 19, font: 'Verdana, sans-serif', weight: 800, color: '#fff' });
    text(label, x, y + 62, { size: 12, font: 'Verdana, sans-serif', weight: 700, color: '#cbb8e8' });
  };
  pile(196, 606, c.drawPile.length, 'DRAW PILE', 265);
  pile(1096, 606, c.discard.length, 'DISCARD', 20);
  if (c.exhaust.length) text(`Exhausted ${c.exhaust.length}`, 1096, 688, { size: 12, color: '#a893c4' });

  // hand of cards
  const layout = handLayout();
  hover.card = -1;
  for (const slot of layout) {
    if (Math.abs(hover.x - slot.x) < CARD_W / 2 && Math.abs(hover.y - slot.y) < CARD_H / 2) hover.card = slot.i;
  }
  for (const slot of layout) {
    const e = eff(slot.card);
    drawCard(slot.card, slot.x, slot.y, {
      hovered: hover.card === slot.i,
      selected: c.selected === slot.i,
      dimmed: e.unplayable || e.cost > c.energy || c.busy,
      angle: slot.angle,
    });
    if (hover.card === slot.i && !c.busy) {
      text(`${slot.i + 1}`, slot.x, slot.y - CARD_H / 2 - 58, { size: 14, color: '#ffd98a', font: 'Verdana, sans-serif', weight: 800 });
    }
  }
  // card click regions (topmost last)
  if (!c.busy && !c.over) {
    for (const slot of layout) {
      buttons.push({
        x: slot.x - CARD_W / 2, y: slot.y - CARD_H / 2, w: CARD_W, h: CARD_H, cardIndex: slot.i,
        fn: () => clickHandCard(slot.i),
      });
    }
  }

  button(1138, 452, 128, 54, c.busy ? '…' : 'End Turn ⏎', () => endTurn(), { size: 17, disabled: c.busy || c.over });
  text('E', 1202, 522, { size: 12, color: '#a893c4' });
}

function clickHandCard(i) {
  const c = G.combat;
  const card = c.hand[i];
  if (!card) return;
  const e = eff(card);
  if (e.unplayable) { say('A Wilted Petal cannot be played. Remove it at a pedlar or shrine.'); return; }
  if (e.cost > c.energy) { say(`Need ${e.cost} Energy — you have ${c.energy}.`); return; }
  if (e.target === 'enemy' && livingEnemies().length > 1) {
    c.selected = c.selected === i ? -1 : i;
    sfx.click();
    if (c.selected >= 0) say(`Aim ${e.name} at a spirit.`);
  } else {
    playCard(i, livingEnemies()[0] || null);
  }
}

function drawReward(t) {
  drawBackdrop(t);
  drawTopBar();
  panel(240, 96, 800, 520);
  text('✦ VICTORY ✦', 640, 146, { size: 38, color: '#ffd98a', weight: 800 });
  const r = G.reward;
  let sub = `The spirits scatter into sparks.  +${r.gold} gold`;
  if (r.relic) sub += `  ·  Relic: ${RELICS[r.relic].name}`;
  if (r.potion) sub += `  ·  Potion: ${POTIONS[r.potion].name}`;
  text(sub, 640, 188, { size: 17, color: '#e8dcc2' });
  text('Choose a card for your deck:', 640, 228, { size: 19, color: '#ffb347' });
  r.cards.forEach((card, i) => {
    const x = 640 + (i - 1) * 216, y = 386;
    const hot = Math.abs(hover.x - x) < CARD_W / 2 && Math.abs(hover.y - y) < CARD_H / 2;
    drawCard(card, x, y - (hot ? 14 : 0), { scale: 1.12, hovered: hot });
    buttons.push({
      x: x - 84, y: y - 118, w: 168, h: 236,
      fn: () => {
        G.deck.push(card);
        say(`${CARDS[card.id].name} added to your deck (${G.deck.length} cards).`);
        sfx.buff();
        G.screen = 'map';
      },
    });
  });
  button(540, 540, 200, 48, 'Skip — take none', () => { G.screen = 'map'; sfx.click(); });
}

function drawRest(t) {
  drawBackdrop(t);
  drawTopBar();
  drawStoneLantern(640, 470, t);
  panel(340, 110, 600, 430);
  text('☾ Rest Shrine', 640, 162, { size: 34, color: '#7ae0a3', weight: 800 });
  wrap('Moss, incense, and a kettle that never quite boils. The road can wait a little while.',
    640, 206, 500, 24, { size: 16.5, color: '#e8dcc2' });
  const healAmt = Math.floor(G.maxHp * 0.3);
  button(430, 268, 420, 62, `Rest — heal ${healAmt} HP  (${G.hp} → ${Math.min(G.maxHp, G.hp + healAmt)})`, () => {
    healPlayer(healAmt);
    G.screen = 'map';
  }, { size: 17 });
  button(430, 348, 420, 62, 'Kindle — upgrade a card (+)', () => {
    openPick('Upgrade a card', (c) => !c.up && !CARDS[c.id].unplayable, (i) => {
      G.deck[i].up = true;
      say(`${CARDS[G.deck[i].id].name} kindles brighter (+).`);
      sfx.buff();
      G.screen = 'map';
    }, 'rest');
  }, { size: 17 });
  button(540, 440, 200, 48, 'Leave', () => { G.screen = 'map'; sfx.click(); });
}

function drawShop(t) {
  drawBackdrop(t);
  drawTopBar();
  panel(150, 92, 980, 540);
  text('◉ The Pedlar of the Pines', 640, 138, { size: 32, color: '#ffd166', weight: 800 });
  text(`"Fine wares for a fine fox."   Your gold: ${G.gold}`, 640, 174, { size: 16.5, color: '#e8dcc2' });
  G.shop.cards.forEach((slot, i) => {
    const x = 330 + i * 196, y = 330;
    drawCard(slot.card, x, y, { scale: 0.98, dimmed: slot.sold || G.gold < slot.price });
    if (slot.sold) text('SOLD', x, y, { size: 26, color: '#ff8fab', weight: 800 });
    else {
      button(x - 62, y + 108, 124, 40, `◉ ${slot.price} gold`, () => {
        if (G.gold < slot.price) { say('Not enough gold.'); return; }
        G.gold -= slot.price;
        slot.sold = true;
        G.deck.push(slot.card);
        sfx.coin();
        say(`Bought ${CARDS[slot.card.id].name}.`);
      }, { size: 15, disabled: G.gold < slot.price });
    }
  });
  // relic + potion + removal column
  const rx = 950;
  if (G.shop.relic) {
    const { id, price, sold } = G.shop.relic;
    panel(rx - 118, 208, 236, 118);
    drawIcon(RELICS[id].icon, rx - 82, 240, 1.1, '#ffd98a');
    text(RELICS[id].name, rx + 18, 240, { size: 16.5, color: '#ffd98a' });
    wrap(RELICS[id].text, rx, 272, 212, 18, { size: 13 });
    if (sold) text('SOLD', rx, 306, { size: 16, color: '#ff8fab', weight: 800 });
    else button(rx - 70, 292, 140, 34, `◉ ${price} gold`, () => {
      if (G.gold < price) { say('Not enough gold.'); return; }
      G.gold -= price;
      G.shop.relic.sold = true;
      gainRelic(id);
      sfx.coin();
    }, { size: 14, disabled: G.gold < price });
  }
  const pot = G.shop.potion;
  panel(rx - 118, 342, 236, 104);
  drawIcon(POTIONS[pot.id].icon, rx - 82, 370, 1.05, POTIONS[pot.id].color);
  text(POTIONS[pot.id].name, rx + 22, 370, { size: 15.5, color: POTIONS[pot.id].color });
  wrap(POTIONS[pot.id].text, rx, 398, 212, 18, { size: 13 });
  if (pot.sold) text('SOLD', rx, 428, { size: 16, color: '#ff8fab', weight: 800 });
  else button(rx - 70, 414, 140, 34, `◉ ${POTIONS[pot.id].price} gold`, () => {
    if (G.gold < POTIONS[pot.id].price) { say('Not enough gold.'); return; }
    if (G.potions.length >= 3) { say('Potion belt is full.'); return; }
    G.gold -= POTIONS[pot.id].price;
    pot.sold = true;
    G.potions.push(pot.id);
    sfx.coin();
  }, { size: 14, disabled: G.gold < POTIONS[pot.id].price });
  button(430, 540, 420, 52, `✂ Remove a card from your deck — ${G.removePrice} gold`, () => {
    if (G.gold < G.removePrice) { say('Not enough gold.'); return; }
    openPick('Remove a card', () => true, (i) => {
      const [gone] = G.deck.splice(i, 1);
      G.gold -= G.removePrice;
      G.removePrice += 25;
      say(`Removed ${CARDS[gone.id].name} from your deck.`);
      sfx.coin();
      G.screen = 'shop';
    }, 'shop');
  }, { size: 16, disabled: G.gold < G.removePrice });
  button(1040, 540, 150, 52, 'Leave →', () => { G.screen = 'map'; sfx.click(); });
}

function drawEvent(t) {
  drawBackdrop(t);
  drawTopBar();
  panel(340, 120, 600, 470);
  text('? Strange Encounter', 640, 168, { size: 17, color: '#57c7e3' });
  text(G.event.title, 640, 208, { size: 32, color: '#ffd98a', weight: 800 });
  wrap(G.event.body, 640, 262, 510, 26, { size: 17, color: '#e8dcc2' });
  if (G.eventResult) {
    panel(400, 330, 480, 96);
    wrap(G.eventResult, 640, 366, 440, 24, { size: 16.5, color: '#ffe9c4' });
    button(530, 470, 220, 54, 'Continue →', () => { G.screen = 'map'; sfx.click(); }, { size: 18 });
  } else {
    G.event.choices.forEach((choice, i) => {
      button(420, 340 + i * 72, 440, 56, choice.label, () => resolveEvent(choice), { size: 16.5 });
    });
  }
}

function drawPick(t) {
  drawBackdrop(t);
  drawTopBar();
  const { title, filter, onPick, returnScreen } = G.pick;
  text(title, 640, 92, { size: 30, color: '#ffd98a', weight: 800 });
  const eligible = G.deck.map((card, i) => ({ card, i })).filter(({ card }) => filter(card));
  if (!eligible.length) text('No eligible cards.', 640, 200, { size: 18 });
  const perRow = 7;
  eligible.forEach(({ card, i }, k) => {
    const x = 190 + (k % perRow) * 152;
    const y = 230 + Math.floor(k / perRow) * 216;
    const hot = Math.abs(hover.x - x) < 66 && Math.abs(hover.y - y) < 92;
    drawCard(card, x, y - (hot ? 10 : 0), { scale: 0.92, hovered: hot });
    buttons.push({ x: x - 66, y: y - 92, w: 132, h: 184, fn: () => onPick(i) });
  });
  button(560, 648, 160, 46, '← Back', () => { G.screen = returnScreen; sfx.click(); });
}

function drawDeckOverlay() {
  ctx.save();
  ctx.fillStyle = 'rgba(10,5,20,0.86)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  text(`Your Deck — ${G.deck.length} cards`, 640, 56, { size: 30, color: '#ffd98a', weight: 800 });
  const sorted = [...G.deck].sort((a, b) => CARDS[a.id].name.localeCompare(CARDS[b.id].name));
  const perRow = 8;
  sorted.forEach((card, k) => {
    const x = 128 + (k % perRow) * 146;
    const y = 196 + Math.floor(k / perRow) * 208;
    drawCard(card, x, y, { scale: 0.9 });
  });
  if (G.relics.length) {
    text(`Relics: ${G.relics.map((id) => RELICS[id].name).join(' · ')}`, 640, 664, { size: 15, color: '#cbb8e8' });
  }
  button(1130, 30, 120, 44, 'Close ✕', () => { G.deckView = false; sfx.click(); });
}

function drawEndScreen(t, won) {
  drawBackdrop(t, won ? 'night' : 'boss');
  if (won) {
    drawFox(640, 520, 1.7, t, false);
    for (let i = 0; i < 26; i++) {
      const r = mulberry32(i * 77);
      const fx = 200 + r() * 880, fy = 120 + r() * 300 + Math.sin(t * 2 + i) * 12;
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3 + i * 1.7);
      ctx.fillStyle = '#ffd98a';
      ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(fx, fy, 3.4, 0, 6.29); ctx.fill();
      ctx.restore();
    }
    text('☀ DAWN BREAKS ☀', 640, 128, { size: 54, color: '#ffd98a', weight: 800 });
    wrap('The Hollow Lantern King cracks, sighs, and goes out like a candle at sunrise. '
      + 'Your lantern is the first light on the road — and every spirit bows as you pass.',
      640, 196, 760, 28, { size: 18.5, color: '#e8dcc2' });
  } else {
    ctx.save();
    ctx.globalAlpha = 0.85;
    drawEnemyArt({ def: ENEMIES.lanternKing, flash: 0 }, 640, 520, 1.35, t);
    ctx.restore();
    text('THE LANTERN GOES OUT', 640, 128, { size: 50, color: '#ff8fab', weight: 800 });
    wrap(`On floor ${G.floor}, the shadows close over the road. But foxes are patient, `
      + 'and the lantern can always be lit again.', 640, 196, 760, 28, { size: 18.5, color: '#e8dcc2' });
  }
  const s = G.stats;
  panel(440, 258, 400, 150);
  text('Run Summary', 640, 288, { size: 21, color: '#ffd98a' });
  text(`Floors climbed: ${G.floor} / 9      Spirits defeated: ${s.kills}`, 640, 324, { size: 16 });
  text(`Cards played: ${s.cardsPlayed}      Deck size: ${G.deck.length}`, 640, 352, { size: 16 });
  text(`Gold earned: ${s.goldEarned}      Relics: ${G.relics.length}`, 640, 380, { size: 16 });
  button(505, 448, 270, 58, '↻ Light the Lantern Again', () => { newRun(); G.screen = 'map'; sfx.buff(); }, { size: 18 });
  text(`Seed ${SEED}`, 640, 540, { size: 14, color: '#a893c4' });
}

// ---------- screenshot staging ----------
function stageShot(name) {
  newRun();
  if (name === 'title') { G.screen = 'title'; showHelp = false; return; }
  // a believable mid-run build for the other scenes
  G.deck.push(
    { id: 'nineFlames', up: true }, { id: 'spiritWard', up: false },
    { id: 'blazingArc', up: false }, { id: 'venomWick', up: false },
    { id: 'mirrorTail', up: false }, { id: 'moonstep', up: false },
  );
  G.relics = ['emberBell', 'paperUmbrella', 'luckyCoin'];
  G.potions = ['healingDraught', 'fireBomb'];
  G.gold = 143;
  if (name === 'map') {
    G.hp = 61;
    // walk a path up three rows so visited rooms and the frontier show
    let node = G.map.rows[0][1];
    for (let step = 0; step < 3; step++) {
      G.visited.add(node.id);
      G.current = node;
      G.floor = node.row + 1;
      node = G.map.all.get(node.next[0]);
    }
    G.screen = 'map';
    return;
  }
  if (name === 'combat' || name === 'boss') {
    const boss = name === 'boss';
    G.hp = boss ? 47 : 61;
    G.floor = boss ? 9 : 5;
    const node = boss ? G.map.boss : { ...G.map.rows[4][1], type: 'combat' };
    G.current = node;
    G.visited.add(node.id);
    startCombat(node);
    const c = G.combat;
    if (boss) {
      const imp = makeEnemy('sootImp');
      imp.hp = 11; imp.intent = { k: 'attack', dmg: 5, hits: 2 };
      c.enemies.push(imp);
      c.enemies[0].hp = 86;
      c.enemies[0].intent = { k: 'attack', dmg: 8, hits: 3 };
      c.enemies[0].poison = 4;
      c.turn = 4;
      c.hand = [
        { id: 'kitsuneNova', up: false }, { id: 'nineFlames', up: true },
        { id: 'gateGuardian', up: false }, { id: 'soulHarvest', up: false },
        { id: 'timeLantern', up: false },
      ];
      c.log = 'The King\'s candles gutter — finish it, little fox!';
    } else {
      c.enemies = [makeEnemy('candleRevenant'), makeEnemy('mirrorMoth')];
      c.enemies[0].hp = 19; c.enemies[0].poison = 3; c.enemies[0].intent = { k: 'attack', dmg: 8 };
      c.enemies[1].hp = 24; c.enemies[1].block = 9; c.enemies[1].intent = { k: 'debuff', weak: 2 };
      c.turn = 3;
      c.str = 1;
      c.block = 7;
      c.hand = [
        { id: 'nineFlames', up: true }, { id: 'spiritWard', up: false },
        { id: 'foxfire', up: false }, { id: 'emberSwipe', up: true },
        { id: 'moonstep', up: false },
      ];
      c.log = 'The Candle Revenant is burning down — press the attack!';
    }
    c.energy = 3;
    c.discard = [{ id: 'lanternGuard', up: false }, { id: 'kindling', up: false }];
    c.drawPile = shuffle(G.deck.slice(0, 9).map((card) => ({ ...card })));
    return;
  }
  G.screen = 'title';
}

// ---------- input ----------
function toGameCoords(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (W / rect.width),
    y: (event.clientY - rect.top) * (H / rect.height),
  };
}
canvas.addEventListener('pointermove', (event) => { hover = { ...hover, ...toGameCoords(event) }; });
canvas.addEventListener('pointerdown', (event) => {
  const p = toGameCoords(event);
  hover = { ...hover, ...p };
  // topmost region wins: regions are pushed back-to-front each frame
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { b.fn(); return; }
  }
  if (G.screen === 'combat' && G.combat) G.combat.selected = -1;
});
addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') { setMuted(!isMuted()); say(isMuted() ? 'Sound off.' : 'Sound on.'); return; }
  if (key === 'd' && G.screen !== 'title') { G.deckView = !G.deckView; return; }
  if (key === 'escape') {
    if (G.deckView) G.deckView = false;
    else if (G.combat) G.combat.selected = -1;
    return;
  }
  if (G.screen === 'title' && (key === 'enter' || key === ' ')) { G.screen = 'map'; return; }
  if (G.screen !== 'combat' || !G.combat || G.combat.busy) return;
  if (key === 'e' || key === 'enter' && G.combat.selected < 0) { endTurn(); return; }
  const num = Number(key);
  if (num >= 1 && num <= 9) clickHandCard(num - 1);
  if ((key === 'arrowleft' || key === 'arrowright') && G.combat.selected >= 0) {
    const living = livingEnemies();
    if (living.length) {
      G.combat.targetIdx = (G.combat.targetIdx + (key === 'arrowright' ? 1 : living.length - 1)) % living.length;
      hover.enemy = G.combat.enemies.indexOf(living[G.combat.targetIdx]);
    }
  }
  if (key === 'enter' && G.combat.selected >= 0) {
    const living = livingEnemies();
    playCard(G.combat.selected, living[G.combat.targetIdx % Math.max(1, living.length)]);
  }
});

// ---------- main loop ----------
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const t = SHOT ? 1.234 : now / 1000;
  stepFx(dt);
  buttons = [];
  hover.enemy = -1;
  ctx.save();
  if (shake > 0.2 && !SHOT) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  switch (G.screen) {
    case 'title': drawTitle(t); break;
    case 'map': drawMap(t); break;
    case 'combat': drawCombat(t); break;
    case 'reward': drawReward(t); break;
    case 'rest': drawRest(t); break;
    case 'shop': drawShop(t); break;
    case 'event': drawEvent(t); break;
    case 'pick': drawPick(t); break;
    case 'victory': drawEndScreen(t, true); break;
    case 'gameover': drawEndScreen(t, false); break;
    default: drawTitle(t);
  }
  // enemy hover for targeting highlight (regions recorded during drawCombat)
  for (const b of buttons) {
    if (b.enemyIndex !== undefined && hover.x >= b.x && hover.x <= b.x + b.w && hover.y >= b.y && hover.y <= b.y + b.h) {
      hover.enemy = b.enemyIndex;
    }
  }
  // particles + floaters above everything
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = 1 - p.t / p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  for (const f of floaters) {
    ctx.save();
    ctx.globalAlpha = 1 - f.t / 1.25;
    text(f.text, f.x, f.y, { size: 21, color: f.color, font: 'Verdana, sans-serif', weight: 800 });
    ctx.restore();
  }
  if (G.deckView) drawDeckOverlay();
  if (toast && now < toastUntil) {
    ctx.font = '600 16px Georgia, serif';
    const w = ctx.measureText(toast).width + 44;
    panel(640 - w / 2, 664, w, 42);
    text(toast, 640, 686, { size: 16, color: '#ffe9c4' });
  }
  ctx.restore();
  requestAnimationFrame(frame);
}

if (SHOT) stageShot(SHOT);
else newRun();
announce('Emberfox — The Lantern Road. Press Begin the Climb to start.');
requestAnimationFrame(frame);
