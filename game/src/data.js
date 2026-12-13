// Emberfox — content tables: cards, spirits, relics, potions, roadside events.
// Everything here is original to this game; effects are plain data the combat
// engine in game.js interprets, so a card is fully described by its fields.

export const RARITY_COLORS = {
  starter: '#b8a88f', common: '#cfd6e4', uncommon: '#57c7e3', rare: '#ffb347', curse: '#8a6bb8',
};

// Card fields: cost, type (attack/skill/power/curse), target (enemy/all/self/none),
// dmg+hits, block, draw, energy, poison, weak, vuln, str, heal, exhaust, icon, hue.
export const CARDS = {
  emberSwipe:   { name: 'Ember Swipe',    cost: 1, type: 'attack', rarity: 'starter',  target: 'enemy', dmg: 6,  icon: 'claw',  hue: 18 },
  lanternGuard: { name: 'Lantern Guard',  cost: 1, type: 'skill',  rarity: 'starter',  target: 'self',  block: 5, icon: 'shield', hue: 42 },
  sparkDart:    { name: 'Spark Dart',     cost: 0, type: 'attack', rarity: 'common',   target: 'enemy', dmg: 3,  icon: 'spark', hue: 48 },
  tailFlick:    { name: 'Tail Flick',     cost: 1, type: 'attack', rarity: 'common',   target: 'enemy', dmg: 4, weak: 1, icon: 'tail', hue: 28 },
  foxfire:      { name: 'Foxfire',        cost: 1, type: 'skill',  rarity: 'common',   target: 'enemy', poison: 3, icon: 'flame', hue: 160 },
  kindling:     { name: 'Kindling',       cost: 1, type: 'skill',  rarity: 'common',   target: 'self',  draw: 2, icon: 'leaf', hue: 90 },
  warmth:       { name: 'Warmth',         cost: 1, type: 'skill',  rarity: 'common',   target: 'self',  heal: 4, block: 3, icon: 'heart', hue: 350 },
  pounce:       { name: 'Pounce',         cost: 1, type: 'attack', rarity: 'common',   target: 'enemy', dmg: 8, icon: 'paw', hue: 12 },
  stoneLantern: { name: 'Stone Lantern',  cost: 2, type: 'skill',  rarity: 'common',   target: 'self',  block: 12, icon: 'lantern', hue: 200 },
  twinSparks:   { name: 'Twin Sparks',    cost: 1, type: 'attack', rarity: 'common',   target: 'enemy', dmg: 3, hits: 2, icon: 'spark', hue: 36 },
  paperCharm:   { name: 'Paper Charm',    cost: 0, type: 'skill',  rarity: 'common',   target: 'self',  block: 4, exhaust: true, icon: 'charm', hue: 55 },
  cinderTrap:   { name: 'Cinder Trap',    cost: 1, type: 'skill',  rarity: 'common',   target: 'enemy', weak: 2, vuln: 1, icon: 'trap', hue: 8 },
  spiritWard:   { name: 'Spirit Ward',    cost: 1, type: 'skill',  rarity: 'uncommon', target: 'self',  block: 7, draw: 1, icon: 'shield', hue: 190 },
  venomWick:    { name: 'Venom Wick',     cost: 1, type: 'skill',  rarity: 'uncommon', target: 'enemy', poison: 6, icon: 'drop', hue: 130 },
  moonstep:     { name: 'Moonstep',       cost: 0, type: 'skill',  rarity: 'uncommon', target: 'self',  draw: 1, block: 2, icon: 'moon', hue: 230 },
  blazingArc:   { name: 'Blazing Arc',    cost: 2, type: 'attack', rarity: 'uncommon', target: 'all',   dmg: 9, icon: 'arc', hue: 22 },
  nineFlames:   { name: 'Nine Flames',    cost: 2, type: 'attack', rarity: 'uncommon', target: 'enemy', dmg: 4, hits: 3, icon: 'flame', hue: 30 },
  lanternOil:   { name: 'Lantern Oil',    cost: 0, type: 'skill',  rarity: 'uncommon', target: 'self',  energy: 2, exhaust: true, icon: 'drop', hue: 45 },
  secondWind:   { name: 'Second Wind',    cost: 1, type: 'skill',  rarity: 'uncommon', target: 'self',  heal: 7, exhaust: true, icon: 'wind', hue: 150 },
  mirrorTail:   { name: 'Mirror Tail',    cost: 1, type: 'skill',  rarity: 'uncommon', target: 'self',  block: 6, str: 1, icon: 'tail', hue: 275 },
  howl:         { name: 'Ember Howl',     cost: 2, type: 'power',  rarity: 'uncommon', target: 'self',  str: 2, icon: 'moon', hue: 15 },
  thornVeil:    { name: 'Thorn Veil',     cost: 1, type: 'attack', rarity: 'uncommon', target: 'all',   dmg: 5, weak: 1, icon: 'leaf', hue: 110 },
  kitsuneNova:  { name: 'Kitsune Nova',   cost: 3, type: 'attack', rarity: 'rare',     target: 'all',   dmg: 16, icon: 'star', hue: 320 },
  starfall:     { name: 'Starfall Barrage', cost: 2, type: 'attack', rarity: 'rare',   target: 'enemy', dmg: 5, hits: 4, icon: 'star', hue: 250 },
  gateGuardian: { name: 'Guardian of Gates', cost: 2, type: 'skill', rarity: 'rare',   target: 'self',  block: 20, icon: 'gate', hue: 210 },
  soulHarvest:  { name: 'Soul Harvest',   cost: 1, type: 'attack', rarity: 'rare',     target: 'enemy', dmg: 10, lifesteal: true, icon: 'moon', hue: 285 },
  timeLantern:  { name: 'Time Lantern',   cost: 0, type: 'skill',  rarity: 'rare',     target: 'self',  draw: 3, exhaust: true, icon: 'lantern', hue: 175 },
  infernoWaltz: { name: 'Inferno Waltz',  cost: 2, type: 'attack', rarity: 'rare',     target: 'enemy', dmg: 9, draw: 2, icon: 'arc', hue: 5 },
  eternalFlame: { name: 'Eternal Flame',  cost: 2, type: 'power',  rarity: 'rare',     target: 'self',  str: 3, heal: 3, icon: 'flame', hue: 38 },
  phoenixHeart: { name: 'Phoenix Heart',  cost: 2, type: 'skill',  rarity: 'rare',     target: 'self',  heal: 13, exhaust: true, icon: 'heart', hue: 355 },
  wiltedPetal:  { name: 'Wilted Petal',   cost: 99, type: 'curse', rarity: 'curse',    target: 'none',  icon: 'leaf', hue: 270, unplayable: true },
};

export const REWARD_POOL = Object.keys(CARDS).filter(
  (id) => !['starter', 'curse'].includes(CARDS[id].rarity));

// Enemy kinds: hp range, art shape key, palette, and an intent cycle.
// Intent kinds: attack (dmg, hits), block, buff (str), debuff (weak/poison on you), summon.
export const ENEMIES = {
  sootImp:      { name: 'Soot Imp',        hp: [14, 18], shape: 'imp',    body: '#4a3b52', accent: '#ff9a3c', tier: 1,
                  moves: [{ k: 'attack', dmg: 5 }, { k: 'attack', dmg: 4, hits: 2 }, { k: 'block', amt: 5 }] },
  paperWraith:  { name: 'Paper Wraith',    hp: [16, 21], shape: 'wraith', body: '#d8d2c4', accent: '#7a4a8c', tier: 1,
                  moves: [{ k: 'debuff', weak: 1 }, { k: 'attack', dmg: 7 }, { k: 'attack', dmg: 6 }] },
  brineSprite:  { name: 'Brine Sprite',    hp: [18, 24], shape: 'sprite', body: '#2e6f8e', accent: '#9be7ff', tier: 1,
                  moves: [{ k: 'attack', dmg: 6 }, { k: 'block', amt: 7 }, { k: 'attack', dmg: 8 }] },
  thornBoar:    { name: 'Thorn Boar',      hp: [26, 32], shape: 'boar',   body: '#5c4a33', accent: '#a8c256', tier: 1,
                  moves: [{ k: 'buff', str: 2 }, { k: 'attack', dmg: 9 }, { k: 'attack', dmg: 7 }] },
  candleRevenant:{ name: 'Candle Revenant', hp: [24, 30], shape: 'candle', body: '#e8ddc0', accent: '#ffb347', tier: 2,
                  moves: [{ k: 'attack', dmg: 8 }, { k: 'debuff', poison: 2 }, { k: 'attack', dmg: 5, hits: 2 }] },
  mirrorMoth:   { name: 'Mirror Moth',     hp: [22, 28], shape: 'moth',   body: '#8c7ab8', accent: '#e6d9ff', tier: 2,
                  moves: [{ k: 'block', amt: 9 }, { k: 'attack', dmg: 10 }, { k: 'debuff', weak: 2 }] },
  ashSerpent:   { name: 'Ash Serpent',     hp: [30, 38], shape: 'serpent', body: '#6e3b3b', accent: '#ff6b4a', tier: 2,
                  moves: [{ k: 'attack', dmg: 11 }, { k: 'attack', dmg: 6, hits: 2 }, { k: 'buff', str: 2 }] },
  mossColossus: { name: 'Moss Colossus',   hp: [44, 54], shape: 'golem',  body: '#4d6644', accent: '#cfe8a8', tier: 2,
                  moves: [{ k: 'attack', dmg: 13 }, { k: 'block', amt: 12 }, { k: 'attack', dmg: 10 }] },
  gateOni:      { name: 'Gatekeeper Oni',  hp: [62, 72], shape: 'oni',    body: '#8e3b46', accent: '#ffd166', tier: 3, elite: true,
                  moves: [{ k: 'attack', dmg: 12 }, { k: 'buff', str: 2 }, { k: 'attack', dmg: 7, hits: 2 }, { k: 'block', amt: 10 }] },
  shrineWidow:  { name: 'Shrine Widow',    hp: [56, 66], shape: 'widow',  body: '#3b3352', accent: '#ff8fab', tier: 3, elite: true,
                  moves: [{ k: 'debuff', poison: 3 }, { k: 'attack', dmg: 11 }, { k: 'summon' }, { k: 'attack', dmg: 14 }] },
  lanternKing:  { name: 'The Hollow Lantern King', hp: [118, 118], shape: 'king', body: '#2c2140', accent: '#ffb347', tier: 4, boss: true,
                  moves: [{ k: 'attack', dmg: 14 }, { k: 'summon' }, { k: 'buff', str: 2 },
                          { k: 'attack', dmg: 8, hits: 3 }, { k: 'debuff', weak: 2 }, { k: 'attack', dmg: 18 }] },
};

export const RELICS = {
  emberBell:   { name: 'Ember Bell',     icon: 'bell',   text: '+1 Energy on turn 1 of each combat.' },
  jadeAcorn:   { name: 'Jade Acorn',     icon: 'leaf',   text: 'Heal 3 HP after each combat.' },
  ironKettle:  { name: 'Iron Kettle',    icon: 'pot',    text: '+12 Max HP, heal 12.' },
  luckyCoin:   { name: 'Lucky Coin',     icon: 'coin',   text: '+40% gold from combats.' },
  sharpWick:   { name: 'Sharp Wick',     icon: 'flame',  text: 'Start each combat with +1 Strength.' },
  paperUmbrella:{ name: 'Paper Umbrella', icon: 'umbrella', text: 'Start each combat with 7 Block.' },
  moonTeacup:  { name: 'Moon Teacup',    icon: 'moon',   text: 'Draw +1 card on turn 1.' },
  phoenixFeather:{ name: 'Phoenix Feather', icon: 'feather', text: 'Revive once at 30% HP instead of dying.' },
};

export const POTIONS = {
  healingDraught: { name: 'Healing Draught', icon: 'heart', color: '#ff6b81', text: 'Heal 12 HP.', price: 45 },
  fireBomb:       { name: 'Fire Bomb',       icon: 'flame', color: '#ff9a3c', text: 'Deal 14 damage to ALL enemies.', price: 50 },
  energyTonic:    { name: 'Energy Tonic',    icon: 'spark', color: '#57c7e3', text: 'Gain 2 Energy this turn.', price: 40 },
};

// Roadside events: each choice resolves in game.js by its `do` tag.
export const EVENTS = [
  { id: 'shrine', title: 'A Wayside Shrine', body: 'A stone shrine glows faintly. A bowl of coins sits before a fox statue whose eyes follow your lantern.',
    choices: [
      { label: 'Pray and offer 25 gold', do: 'shrinePray' },
      { label: 'Take the coins (+60 gold)', do: 'shrineSteal' },
      { label: 'Leave quietly', do: 'leave' } ] },
  { id: 'well', title: 'The Singing Well', body: 'Sweet singing rises from a mossy well. Something glitters far below the water.',
    choices: [
      { label: 'Climb down (lose 8 HP, gain a relic)', do: 'wellClimb' },
      { label: 'Drop a card in (remove a card)', do: 'wellCard' },
      { label: 'Walk on', do: 'leave' } ] },
  { id: 'merchantGhost', title: 'The Pale Merchant', body: 'A translucent merchant unrolls a mat of impossible wares. "One bargain, little fox. Choose well."',
    choices: [
      { label: 'Trade 10 HP for a rare card', do: 'ghostRare' },
      { label: 'Buy a potion (30 gold)', do: 'ghostPotion' },
      { label: 'Decline', do: 'leave' } ] },
  { id: 'fireflies', title: 'A River of Fireflies', body: 'Ten thousand fireflies stream uphill, lighting a shortcut through the pines.',
    choices: [
      { label: 'Follow them (heal 12 HP)', do: 'fliesHeal' },
      { label: 'Catch a few (gain a potion)', do: 'fliesPotion' },
      { label: 'Rest and watch (upgrade a card)', do: 'fliesUpgrade' } ] },
];
