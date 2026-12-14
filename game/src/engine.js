// Pure tactics rules for LANTERNFALL: movement, combat maths and the enemy AI.
// No DOM, no canvas — this module runs identically in the browser and in Node,
// which is how the headless tests exercise real battles.
import { BOARD_W, BOARD_H, TERRAIN, CLASSES, BASE_HIT, CRIT_CHANCE } from './config.js';

let nextId = 1;

export function makeUnit(cls, name, x, y) {
  const c = CLASSES[cls];
  return {
    id: nextId++, cls, name, side: c.side, x, y,
    hp: c.hp, maxHp: c.hp, move: c.move, atk: c.atk, def: c.def,
    acted: false, moved: false, alive: true,
  };
}

export function terrainAt(map, x, y) {
  return TERRAIN[map.rows[y][x]];
}

export const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const key = (x, y) => x + ',' + y;

export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

// Effective attack range, honouring the archer's shrine-steps bonus.
export function rangeOf(map, unit) {
  const c = CLASSES[unit.cls];
  let [lo, hi] = c.range;
  if (c.highRange && map.rows[unit.y][unit.x] === '^') hi += 1;
  return [lo, hi];
}

export function canHitFrom(map, unit, fromX, fromY, target) {
  const c = CLASSES[unit.cls];
  let [lo, hi] = c.range;
  if (c.highRange && map.rows[fromY][fromX] === '^') hi += 1;
  const d = Math.abs(fromX - target.x) + Math.abs(fromY - target.y);
  return d >= lo && d <= hi;
}

// Dijkstra over terrain costs. Allies may be passed through, enemies block,
// nobody may stop on an occupied tile. Returns Map key -> {x, y, cost, path}.
export function reachable(map, units, unit) {
  const start = key(unit.x, unit.y);
  const best = new Map([[start, { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] }]]);
  const queue = [best.get(start)];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const step = terrainAt(map, x, y).cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(units, x, y);
      if (occupant && occupant.side !== unit.side) continue; // enemies block the path
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      const k = key(x, y);
      if (!best.has(k) || cost < best.get(k).cost) {
        const node = { x, y, cost, path: [...cur.path, { x, y }] };
        best.set(k, node);
        queue.push(node);
      }
    }
  }
  // Strip tiles a unit cannot end its move on (occupied by anyone but itself).
  for (const [k, node] of best) {
    const occupant = unitAt(units, node.x, node.y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

// Every tile `unit` could attack from its current position.
export function attackTiles(map, unit) {
  const [lo, hi] = rangeOf(map, unit);
  const tiles = [];
  for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d >= lo && d <= hi) tiles.push({ x, y });
  }
  return tiles;
}

// +1 DEF for a player standing next to Bram the warden (not for Bram himself).
export function guardBonus(units, unit) {
  if (unit.side !== 'player') return 0;
  return units.some((u) => u.alive && u !== unit && CLASSES[u.cls].guard && dist(u, unit) === 1) ? 1 : 0;
}

// Deterministic forecast: what the UI promises is what the dice then roll around.
export function forecast(map, units, attacker, defender) {
  const aTerr = terrainAt(map, attacker.x, attacker.y);
  const dTerr = terrainAt(map, defender.x, defender.y);
  const dmg = Math.max(1, attacker.atk + aTerr.atk - defender.def - dTerr.def - guardBonus(units, defender));
  const hit = Math.max(5, Math.min(100, BASE_HIT - dTerr.hit));
  let counter = null;
  if (defender.hp > dmg && canHitFrom(map, defender, defender.x, defender.y, attacker)) {
    const cDmg = Math.max(1, defender.atk + dTerr.atk - attacker.def - aTerr.def - guardBonus(units, attacker));
    counter = { dmg: cDmg, hit: Math.max(5, Math.min(100, BASE_HIT - aTerr.hit)) };
  }
  return { dmg, hit, crit: Math.round(CRIT_CHANCE * 100), counter, lethal: dmg >= defender.hp };
}

// Resolve one strike. `rng` is a () => [0,1) function so tests can seed it.
// Returns an event list the presentation layer animates: hit/miss/crit/splash/death.
export function strike(map, units, attacker, defender, rng) {
  const events = [];
  const f = forecast(map, units, attacker, defender);
  const roll = (chance) => rng() * 100 < chance;
  if (!roll(f.hit)) {
    events.push({ type: 'miss', unit: defender, by: attacker });
  } else {
    const crit = rng() < CRIT_CHANCE;
    const dmg = crit ? Math.ceil(f.dmg * 1.5) : f.dmg;
    defender.hp -= dmg;
    events.push({ type: crit ? 'crit' : 'hit', unit: defender, by: attacker, dmg });
    const splash = CLASSES[attacker.cls].splash || 0;
    if (splash) {
      for (const u of units) {
        if (u.alive && u.side === defender.side && u !== defender && dist(u, defender) === 1) {
          u.hp -= splash;
          events.push({ type: 'splash', unit: u, by: attacker, dmg: splash });
        }
      }
    }
  }
  for (const u of units) {
    if (u.alive && u.hp <= 0) { u.hp = 0; u.alive = false; events.push({ type: 'death', unit: u, by: attacker }); }
  }
  // Counterattack, only if the defender is still standing and in range.
  if (defender.alive && canHitFrom(map, defender, defender.x, defender.y, attacker)) {
    const cf = forecast(map, units, defender, attacker);
    if (!roll(cf.hit)) {
      events.push({ type: 'miss', unit: attacker, by: defender, counter: true });
    } else {
      const crit = rng() < CRIT_CHANCE;
      const dmg = crit ? Math.ceil(cf.dmg * 1.5) : cf.dmg;
      attacker.hp -= dmg;
      events.push({ type: crit ? 'crit' : 'hit', unit: attacker, by: defender, dmg, counter: true });
      if (attacker.hp <= 0) { attacker.hp = 0; attacker.alive = false; events.push({ type: 'death', unit: attacker, by: defender }); }
    }
  }
  return events;
}

export function healAmount(unit) {
  return CLASSES[unit.cls].heal || 0;
}

// --- Enemy AI -------------------------------------------------------------
// One enemy's whole activation, decided up front so the UI can animate it:
// { path, target|null, kind: 'attack'|'heal'|null }.
// Scoring prefers kills, then raw damage on the frailest target, then healing
// a wounded ally, then closing distance — with small bonuses for cover and
// high ground and a penalty for standing in embers.
export function planEnemy(map, units, enemy) {
  const reach = reachable(map, units, enemy);
  const foes = units.filter((u) => u.alive && u.side !== enemy.side);
  const allies = units.filter((u) => u.alive && u.side === enemy.side && u !== enemy);
  const heal = healAmount(enemy);
  let best = null;

  const consider = (score, node, target, kind) => {
    if (!best || score > best.score) best = { score, path: node.path, x: node.x, y: node.y, target, kind };
  };

  for (const node of reach.values()) {
    const terr = terrainAt(map, node.x, node.y);
    let tileScore = terr.def * 1.5 + terr.atk * 1.2 - (terr.ember ? 6 : 0);
    // Hypothetical position for range/forecast checks.
    const ghost = { ...enemy, x: node.x, y: node.y };
    for (const foe of foes) {
      if (!canHitFrom(map, ghost, node.x, node.y, foe)) continue;
      const f = forecast(map, units, ghost, foe);
      const expected = f.dmg * (f.hit / 100);
      let score = 40 + expected * 3 + (f.lethal ? 60 : 0) + (foe.maxHp - foe.hp) * 0.35;
      if (f.counter) score -= f.counter.dmg * 1.1; // respect the counterattack
      if (CLASSES[enemy.cls].splash) {
        score += foes.filter((o) => o !== foe && dist(o, foe) === 1).length * 4;
      }
      consider(score + tileScore, node, foe, 'attack');
    }
    if (heal) {
      for (const ally of allies) {
        const missing = ally.maxHp - ally.hp;
        if (missing <= 0) continue;
        const d = Math.abs(node.x - ally.x) + Math.abs(node.y - ally.y);
        const [lo, hi] = CLASSES[enemy.cls].range;
        if (d < lo || d > hi) continue;
        consider(34 + Math.min(heal, missing) * 3.2 + tileScore, node, ally, 'heal');
      }
    }
    // No action from here: value closing on the nearest foe.
    if (foes.length) {
      const nearest = Math.min(...foes.map((f) => Math.abs(node.x - f.x) + Math.abs(node.y - f.y)));
      consider(10 - nearest * 1.6 + tileScore, node, null, null);
    }
  }
  return best;
}

// Ember cracks bite whoever ends their own side's phase standing in one.
export function emberVictims(map, units, side) {
  return units.filter((u) => u.alive && u.side === side && terrainAt(map, u.x, u.y).ember);
}

export function sideAlive(units, side) {
  return units.some((u) => u.alive && u.side === side);
}

// Small seeded RNG (mulberry32) so battles and screenshots are reproducible.
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
