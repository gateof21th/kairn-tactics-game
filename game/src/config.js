// LANTERNFALL — Tactics of the Ashen Vale.
// Static data: terrain, unit classes and the three campaign maps.
// Everything the engine and renderer need to know about the world lives here,
// so balance can be tuned without touching rules or drawing code.

export const BOARD_W = 10;
export const BOARD_H = 8;

// Terrain keyed by the single character used in the map strings below.
// cost: movement points to enter (Infinity = impassable).
// def: damage soaked by a unit standing here. hit: penalty to attackers
// trying to hit a unit standing here. atk: bonus damage dealt from here.
export const TERRAIN = {
  '.': { name: 'Terrace Stone', cost: 1, def: 0, hit: 0, atk: 0, color: '#3d4a4a', edge: '#2c3838' },
  '~': { name: 'Floodwater', cost: 2, def: 0, hit: 0, atk: 0, color: '#1d4e5e', edge: '#173e4b' },
  'r': { name: 'Reed Bed', cost: 1, def: 2, hit: 15, atk: 0, color: '#33523a', edge: '#27402d' },
  '^': { name: 'Shrine Steps', cost: 1, def: 1, hit: 0, atk: 2, color: '#6b5a3e', edge: '#54462f' },
  'e': { name: 'Ember Crack', cost: 1, def: 0, hit: 0, atk: 0, color: '#5e2b1d', edge: '#472114', ember: true },
  '#': { name: 'Broken Wall', cost: Infinity, def: 0, hit: 0, atk: 0, color: '#23272e', edge: '#171a1f', wall: true },
};

// Unit classes. range is [min, max] in Manhattan tiles. `glyph` is the
// silhouette the renderer draws; `blurb` is shown on the unit card.
export const CLASSES = {
  keeper: {
    name: 'Lantern Keeper', side: 'player', hp: 27, move: 4, atk: 9, def: 2, range: [1, 1],
    glyph: 'lantern', color: '#f2c14e', dark: '#8a6420',
    blurb: 'Carries the last lit lantern. Click an adjacent ally to heal them for 9 instead of attacking.',
    heal: 9,
  },
  warden: {
    name: 'Stone Warden', side: 'player', hp: 38, move: 3, atk: 12, def: 5, range: [1, 1],
    glyph: 'shield', color: '#9fb4c7', dark: '#4d6478',
    blurb: 'A walking gate. Adjacent allies gain +1 DEF from his guard.',
    guard: true,
  },
  archer: {
    name: 'Tide Archer', side: 'player', hp: 21, move: 4, atk: 10, def: 1, range: [2, 3],
    glyph: 'bow', color: '#5fd0c5', dark: '#237a72',
    blurb: 'Shoots over the flood at range 2-3. Cannot fire point-blank. +1 range on Shrine Steps.',
    highRange: true,
  },
  adept: {
    name: 'Ember Adept', side: 'player', hp: 22, move: 4, atk: 11, def: 1, range: [2, 2],
    glyph: 'flame', color: '#ff8a5c', dark: '#9c4526',
    blurb: 'Lobs living embers at range 2. Enemies beside the target take 2 splash damage.',
    splash: 2,
  },
  hound: {
    name: 'Ash Hound', side: 'enemy', hp: 16, move: 5, atk: 8, def: 1, range: [1, 1],
    glyph: 'hound', color: '#b08968', dark: '#5f4630',
    blurb: 'Fast and fearless. It runs straight for the weakest lantern it can reach.',
  },
  acolyte: {
    name: 'Cinder Acolyte', side: 'enemy', hp: 16, move: 3, atk: 8, def: 1, range: [2, 2],
    glyph: 'cinder', color: '#e0655a', dark: '#7c2d26',
    blurb: 'Hurls cinders from two tiles away, then hides behind the brutes.',
  },
  brute: {
    name: 'Hollow Brute', side: 'enemy', hp: 30, move: 3, atk: 11, def: 3, range: [1, 1],
    glyph: 'brute', color: '#8d7fb8', dark: '#463a66',
    blurb: 'An empty suit of shrine armour that still remembers how to swing.',
  },
  mender: {
    name: 'Veil Mender', side: 'enemy', hp: 18, move: 4, atk: 6, def: 1, range: [1, 2],
    glyph: 'veil', color: '#c9a7d8', dark: '#6d4a7d',
    blurb: 'Stitches ash back into its allies, healing 6 HP at range 1-2.',
    heal: 6,
  },
  cantor: {
    name: 'The Ashen Cantor', side: 'enemy', hp: 34, move: 3, atk: 10, def: 3, range: [2, 2],
    glyph: 'cantor', color: '#ff5d47', dark: '#7d1f12',
    blurb: 'It sings the valley dark, two tiles at a time. Silence it to relight the vale.',
    splash: 2, boss: true,
  },
};

// The party: names ride with the class across all three maps.
export const PARTY = [
  { cls: 'keeper', name: 'Sera' },
  { cls: 'warden', name: 'Bram' },
  { cls: 'archer', name: 'Ilo' },
  { cls: 'adept', name: 'Mira' },
];

// Three encounters. `rows` is BOARD_H strings of BOARD_W terrain chars.
// `party` / `foes` are [classOrIndex, x, y] placements.
export const MAPS = [
  {
    name: 'I. The Sunken Steps',
    objective: 'Rout the ash-pack before it reaches the lanterns.',
    intro: 'The flood took the lower terraces at dusk. Something with too many teeth is wading up the steps.',
    rows: [
      '..........',
      '.rr....rr.',
      '.rr.~~....',
      '....~~..#.',
      '..^....#..',
      '..^..ee...',
      '.rr....rr.',
      '..........',
    ],
    party: [[0, 1, 6], [1, 2, 7], [2, 0, 7], [3, 3, 6]],
    foes: [['hound', 8, 1], ['hound', 9, 3], ['acolyte', 8, 5], ['hound', 7, 0]],
  },
  {
    name: 'II. The Reed Mirror',
    objective: 'Cross the mirror-water and break the cinder line.',
    intro: 'Reeds hide the far bank, and the far bank hides teeth. The water slows everyone — use it.',
    rows: [
      '..rr..rr..',
      '.r....r#..',
      '...~~...e.',
      '.#~~^^....',
      '....^^~~#.',
      '.e..~~....',
      '..r....r..',
      '.rr....rr.',
    ],
    party: [[0, 1, 7], [1, 2, 6], [2, 0, 6], [3, 3, 7]],
    foes: [['hound', 8, 0], ['acolyte', 7, 2], ['brute', 6, 4], ['acolyte', 9, 5], ['mender', 8, 7], ['hound', 5, 1]],
  },
  {
    name: 'III. The Bell Roof',
    objective: 'Silence the Ashen Cantor. Relight the vale.',
    intro: 'Above the flood, the bell still hangs — and the Cantor is singing it toward the dark.',
    rows: [
      '....^^....',
      '.#..^^..#.',
      '....ee....',
      '.rr....rr.',
      '.rr.#..rr.',
      '....~~....',
      '..e....e..',
      '..........',
    ],
    party: [[0, 4, 7], [1, 5, 7], [2, 3, 7], [3, 6, 7]],
    foes: [['cantor', 4, 0], ['brute', 3, 2], ['hound', 6, 2], ['acolyte', 1, 1], ['acolyte', 8, 1], ['mender', 5, 1], ['hound', 0, 3]],
  },
];

export const CRIT_CHANCE = 0.1;
export const BASE_HIT = 90;
export const KINDLE_HEAL = 2; // HP a unit regains when it lands a killing blow.
