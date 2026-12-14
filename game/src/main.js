// LANTERNFALL boot, input and battle orchestration.
// Rules live in engine.js, drawing in render.js; this file owns the state
// machine (title -> intro -> play -> end), mouse/keyboard input, animation
// sequencing for moves and the enemy phase, and tiny WebAudio sound effects.
// ?shot=start|play|end&seed=N stages a deterministic scene for screenshots.
import { MAPS, PARTY, CLASSES, KINDLE_HEAL } from './config.js';
import {
  makeUnit, reachable, rangeOf, forecast, strike, planEnemy,
  emberVictims, sideAlive, unitAt, dist, seededRng, healAmount,
} from './engine.js';
import { createRenderer, getButtons, tileCenter, BX, BY, TILE, W, H } from './render.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const rng = seededRng(Number.isInteger(seedParam) ? seedParam : (Math.random() * 4294967296) >>> 0);

const canvas = document.getElementById('game');
canvas.width = W; canvas.height = H;
const status = document.getElementById('status');
const renderer = createRenderer(canvas);

const s = {
  screen: 'title', mapIndex: 0, map: MAPS[0], units: [], turn: 1, phase: 'player',
  selected: null, reach: null, selectedRange: [1, 1], hover: null, cursor: null,
  cardUnit: null, cardRange: [1, 1], forecast: null, message: '', log: [],
  banner: null, floaters: [], particles: [], animPos: new Map(), shake: 0,
  time: 0, reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false,
  help: false, muted: false, busy: false, undo: null, victory: false,
  stats: { mapsCleared: 0, turns: 0, kills: 0, damage: 0 },
  carryHp: null,
};

function announce(msg) { status.textContent = msg; }
function log(line) { s.log.push(line); if (s.log.length > 30) s.log.shift(); }

// --- Sound: three oscillator voices, no audio files. ----------------------
let audio = null;
function beep(freq, dur = 0.09, type = 'sine', gain = 0.05, slide = 0) {
  if (s.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    const osc = audio.createOscillator(), g = audio.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(audio.destination);
    osc.start(t); osc.stop(t + dur);
  } catch { /* sound is decoration; silence is fine */ }
}
const sfx = {
  select: () => beep(660, 0.06, 'sine', 0.03),
  move: () => beep(330, 0.07, 'triangle', 0.03, 120),
  hit: () => beep(180, 0.13, 'sawtooth', 0.05, -110),
  crit: () => { beep(880, 0.16, 'square', 0.045, -420); beep(190, 0.16, 'sawtooth', 0.05, -120); },
  miss: () => beep(520, 0.09, 'sine', 0.025, -260),
  heal: () => { beep(523, 0.12, 'sine', 0.04); setTimeout(() => beep(784, 0.14, 'sine', 0.04), 80); },
  death: () => beep(140, 0.34, 'triangle', 0.06, -90),
  turn: () => beep(440, 0.1, 'triangle', 0.04, 160),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.22, 'sine', 0.05), i * 130)),
};

// --- Battle setup ----------------------------------------------------------
function loadMap(index) {
  s.mapIndex = index;
  s.map = MAPS[index];
  s.turn = 1; s.phase = 'player'; s.selected = null; s.reach = null;
  s.forecast = null; s.undo = null; s.busy = false; s.floaters = []; s.particles = [];
  s.units = [];
  for (const [partyIdx, x, y] of s.map.party) {
    const p = PARTY[partyIdx];
    const u = makeUnit(p.cls, p.name, x, y);
    if (s.carryHp && s.carryHp[p.name] != null) u.hp = Math.max(1, Math.min(u.maxHp, s.carryHp[p.name]));
    s.units.push(u);
  }
  for (const [cls, x, y] of s.map.foes) {
    s.units.push(makeUnit(cls, CLASSES[cls].name.replace(/^The /, ''), x, y));
  }
  s.log = [`${s.map.name} — ${s.units.filter((u) => u.side === 'enemy').length} foes in the ash.`];
  s.message = 'Select a lantern-bearer.';
  refreshCard();
  announce(`${s.map.name}. ${s.map.objective}`);
}

function refreshCard() {
  const hoverUnit = s.hover ? unitAt(s.units, s.hover.x, s.hover.y) : null;
  s.cardUnit = hoverUnit || s.selected;
  if (s.cardUnit) s.cardRange = rangeOf(s.map, s.cardUnit);
  s.forecast = null;
  if (s.selected && hoverUnit && hoverUnit.side === 'enemy' && s.phase === 'player' && !s.selected.acted) {
    const d = dist(s.selected, hoverUnit);
    const [lo, hi] = rangeOf(s.map, s.selected);
    if (d >= lo && d <= hi) {
      s.forecast = { attacker: s.selected, defender: hoverUnit, ...forecast(s.map, s.units, s.selected, hoverUnit) };
    }
  }
}

function select(unit) {
  s.selected = unit;
  s.selectedRange = rangeOf(s.map, unit);
  s.reach = unit && !unit.moved && !unit.acted ? reachable(s.map, s.units, unit) : null;
  if (unit) {
    s.message = unit.moved
      ? `${unit.name}: strike a red-ringed foe, or Wait.`
      : `${unit.name}: teal tiles to move, red rings to strike.`;
    sfx.select();
  }
  refreshCard();
}

function banner(text, color = '#f2c14e') { s.banner = { text, color, life: 1.6 }; }

function floater(unit, text, color, size = 21) {
  const c = tileCenter(unit.x, unit.y);
  s.floaters.push({ x: c.x, y: c.y - 34, text, color, size, life: 1.15 });
}

function burst(unit, color, n = 16) {
  const c = tileCenter(unit.x, unit.y);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = 40 + rng() * 130;
    s.particles.push({
      x: c.x, y: c.y - 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70,
      r: 2 + rng() * 3.4, color, life: 0.55 + rng() * 0.5,
    });
  }
}

const delay = (ms) => new Promise((r) => setTimeout(r, s.reduced ? Math.min(ms, 60) : ms));

// Slide a unit along its path tile by tile (animPos is fractional board space).
async function animatePath(unit, path) {
  if (!path || path.length < 2) return;
  sfx.move();
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    const steps = s.reduced ? 1 : 9;
    for (let k = 1; k <= steps; k++) {
      s.animPos.set(unit.id, { x: from.x + (to.x - from.x) * k / steps, y: from.y + (to.y - from.y) * k / steps });
      await delay(16);
    }
    unit.x = to.x; unit.y = to.y;
  }
  s.animPos.delete(unit.id);
}

function describeEvents(events, attacker) {
  for (const e of events) {
    if (e.type === 'miss') { floater(e.unit, 'MISS', '#9fb3ad', 17); sfx.miss(); log(`${e.by.name} misses ${e.unit.name}.`); }
    if (e.type === 'hit' || e.type === 'crit') {
      floater(e.unit, `${e.type === 'crit' ? 'CRIT ' : ''}-${e.dmg}`, e.type === 'crit' ? '#ffd166' : '#ff8a75', e.type === 'crit' ? 26 : 22);
      burst(e.unit, e.unit.side === 'enemy' ? '#ffb199' : '#f2c14e', e.type === 'crit' ? 24 : 14);
      e.type === 'crit' ? sfx.crit() : sfx.hit();
      s.shake = Math.max(s.shake, e.type === 'crit' ? 7 : 3.5);
      log(`${e.counter ? 'Counter: ' : ''}${e.by.name} hits ${e.unit.name} for ${e.dmg}${e.type === 'crit' ? ' (crit!)' : ''}.`);
      if (e.by.side === 'player') s.stats.damage += e.dmg;
    }
    if (e.type === 'splash') {
      floater(e.unit, `-${e.dmg}`, '#ffab7a', 17);
      burst(e.unit, '#ff8a5c', 8);
      log(`Embers splash ${e.unit.name} for ${e.dmg}.`);
      if (e.by.side === 'player') s.stats.damage += e.dmg;
    }
    if (e.type === 'death') {
      floater(e.unit, 'FELLED', e.unit.side === 'enemy' ? '#ffd166' : '#ff6b57', 20);
      burst(e.unit, e.unit.side === 'enemy' ? '#8d7fb8' : '#f2c14e', 30);
      sfx.death();
      log(`${e.unit.name} is felled.`);
      if (e.unit.side === 'enemy') {
        s.stats.kills++;
        if (attacker.alive && e.by === attacker && attacker.hp < attacker.maxHp) {
          attacker.hp = Math.min(attacker.maxHp, attacker.hp + KINDLE_HEAL);
          floater(attacker, `+${KINDLE_HEAL} kindled`, '#63d68a', 16);
        }
      }
    }
  }
}

async function doAttack(attacker, defender) {
  s.busy = true;
  const events = strike(s.map, s.units, attacker, defender, rng);
  describeEvents(events, attacker);
  attacker.acted = true; attacker.moved = true;
  await delay(560);
  s.busy = false;
  afterAction();
}

async function doHeal(healer, ally) {
  s.busy = true;
  const amount = Math.min(healAmount(healer), ally.maxHp - ally.hp);
  ally.hp += amount;
  floater(ally, `+${amount}`, '#63d68a', 23);
  burst(ally, '#f2c14e', 18);
  sfx.heal();
  log(`${healer.name} raises the lantern: ${ally.name} +${amount} HP.`);
  healer.acted = true; healer.moved = true;
  await delay(480);
  s.busy = false;
  afterAction();
}

function afterAction() {
  s.undo = null;
  refreshCard();
  if (checkEnd()) return;
  const next = s.units.find((u) => u.alive && u.side === 'player' && !u.acted);
  if (next && s.phase === 'player') select(next);
  else {
    s.selected = null; s.reach = null;
    s.message = 'All lanterns have acted — END TURN when ready.';
    refreshCard();
  }
}

// Returns true when the battle (or campaign) just ended.
function checkEnd() {
  if (!sideAlive(s.units, 'player')) {
    s.victory = false; s.screen = 'end'; s.selected = null;
    announce('The lanterns go out. Defeat.');
    return true;
  }
  if (!sideAlive(s.units, 'enemy')) {
    s.stats.mapsCleared = Math.max(s.stats.mapsCleared, s.mapIndex + 1);
    s.selected = null; s.reach = null;
    if (s.mapIndex >= MAPS.length - 1) {
      s.victory = true; s.screen = 'end'; sfx.win();
      announce('The vale is relit. Victory!');
    } else {
      // Survivors carry their wounds on, mended two-thirds at the next shrine;
      // a fallen lantern-bearer is relit at half strength rather than lost.
      s.carryHp = {};
      for (const u of s.units.filter((u) => u.side === 'player')) {
        s.carryHp[u.name] = u.alive ? u.hp + Math.ceil((u.maxHp - u.hp) * 2 / 3) : Math.ceil(u.maxHp / 2);
      }
      banner('TERRACE RELIT', '#63d68a');
      log('The terrace is relit. The party presses on.');
      setTimeout(() => { loadMap(s.mapIndex + 1); s.screen = 'intro'; }, s.reduced ? 150 : 1500);
    }
    return true;
  }
  return false;
}

async function emberPhase(side) {
  for (const u of emberVictims(s.map, s.units, side)) {
    u.hp -= 2;
    floater(u, '-2 ember', '#ff8a5c', 17);
    burst(u, '#ff7a3c', 10);
    log(`${u.name} stands in the embers: -2 HP.`);
    if (u.hp <= 0) { u.hp = 0; u.alive = false; floater(u, 'FELLED', '#ff6b57', 20); log(`${u.name} is felled by the embers.`); }
    await delay(340);
  }
}

async function endTurn() {
  if (s.phase !== 'player' || s.busy || s.screen !== 'play') return;
  s.busy = true; s.selected = null; s.reach = null; s.undo = null;
  await emberPhase('player');
  if (checkEnd()) { s.busy = false; return; }
  s.phase = 'enemy';
  banner('ASH PHASE', '#ff6b57');
  announce('Ash phase. The enemy moves.');
  await delay(820);
  for (const enemy of s.units.filter((u) => u.side === 'enemy')) {
    if (!enemy.alive || !sideAlive(s.units, 'player')) continue;
    enemy.acted = false;
    const plan = planEnemy(s.map, s.units, enemy);
    if (!plan) continue;
    s.cardUnit = enemy; s.cardRange = rangeOf(s.map, enemy);
    await animatePath(enemy, plan.path);
    enemy.x = plan.x; enemy.y = plan.y;
    if (plan.kind === 'attack' && plan.target.alive) {
      await delay(180);
      describeEvents(strike(s.map, s.units, enemy, plan.target, rng), enemy);
      await delay(560);
    } else if (plan.kind === 'heal' && plan.target.alive) {
      const amount = Math.min(healAmount(enemy), plan.target.maxHp - plan.target.hp);
      plan.target.hp += amount;
      floater(plan.target, `+${amount}`, '#c9a7d8', 21);
      burst(plan.target, '#c9a7d8', 14);
      sfx.heal();
      log(`${enemy.name} stitches ${plan.target.name} back together: +${amount} HP.`);
      await delay(520);
    } else {
      await delay(150);
    }
    enemy.acted = true;
    refreshCard();
    if (checkEnd()) { s.busy = false; return; }
  }
  await emberPhase('enemy');
  if (checkEnd()) { s.busy = false; return; }
  s.turn++; s.stats.turns++;
  s.phase = 'player';
  for (const u of s.units) { u.acted = false; u.moved = false; }
  banner(`TURN ${s.turn} — YOUR MOVE`, '#5fd0c5');
  sfx.turn();
  s.message = 'Select a lantern-bearer.';
  s.busy = false;
  const first = s.units.find((u) => u.alive && u.side === 'player');
  if (first) select(first);
  announce(`Turn ${s.turn}. Your move.`);
}

async function clickTile(x, y) {
  if (s.screen !== 'play' || s.phase !== 'player' || s.busy) return;
  const clicked = unitAt(s.units, x, y);
  const sel = s.selected;
  if (sel && !sel.acted && clicked && clicked !== sel) {
    if (clicked.side === 'enemy') {
      const [lo, hi] = rangeOf(s.map, sel);
      const d = dist(sel, clicked);
      if (d >= lo && d <= hi) { await doAttack(sel, clicked); return; }
      s.message = `${clicked.name} is out of ${sel.name}'s range (${lo === hi ? lo : lo + '–' + hi}).`;
      refreshCard(); return;
    }
    if (CLASSES[sel.cls].heal && dist(sel, clicked) === 1 && clicked.hp < clicked.maxHp) {
      await doHeal(sel, clicked); return;
    }
  }
  if (clicked && clicked.side === 'player') {
    if (!clicked.acted) select(clicked);
    else { s.cardUnit = clicked; s.cardRange = rangeOf(s.map, clicked); s.message = `${clicked.name} has already acted this turn.`; }
    return;
  }
  if (sel && !sel.moved && !sel.acted && s.reach) {
    const node = s.reach.get(x + ',' + y);
    if (node && (x !== sel.x || y !== sel.y)) {
      s.busy = true;
      s.undo = { unit: sel, x: sel.x, y: sel.y };
      await animatePath(sel, node.path);
      sel.moved = true;
      s.busy = false;
      select(sel); // reach clears; attack rings remain
      log(`${sel.name} moves to ${'ABCDEFGHIJ'[x]}${y + 1}.`);
      return;
    }
  }
  refreshCard();
}

function pressButton(id) {
  if (id === 'begin') {
    if (s.screen === 'title') { s.carryHp = null; s.stats = { mapsCleared: 0, turns: 0, kills: 0, damage: 0 }; loadMap(0); }
    s.screen = s.screen === 'title' ? 'intro' : 'play';
    if (s.screen === 'play') { banner('YOUR MOVE', '#5fd0c5'); const f = s.units.find((u) => u.side === 'player'); if (f) select(f); }
    sfx.turn();
  } else if (id === 'again') {
    s.carryHp = null; s.stats = { mapsCleared: 0, turns: 0, kills: 0, damage: 0 };
    loadMap(0); s.screen = 'intro';
  } else if (id === 'endTurn') endTurn();
  else if (id === 'wait' && s.selected) {
    log(`${s.selected.name} waits, lantern held high.`);
    s.selected.acted = true; s.selected.moved = true;
    afterAction();
  } else if (id === 'undo' && s.undo && !s.busy) {
    const { unit, x, y } = s.undo;
    unit.x = x; unit.y = y; unit.moved = false;
    s.undo = null;
    log(`${unit.name} steps back.`);
    select(unit);
  } else if (id === 'help') s.help = !s.help;
  else if (id === 'mute') s.muted = !s.muted;
}

function toLogical(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * W / rect.width,
    y: (event.clientY - rect.top) * H / rect.height,
  };
}

canvas.addEventListener('pointermove', (event) => {
  const p = toLogical(event);
  const tx = Math.floor((p.x - BX) / TILE), ty = Math.floor((p.y - BY) / TILE);
  s.hover = tx >= 0 && ty >= 0 && tx < 10 && ty < 8 ? { x: tx, y: ty } : null;
  refreshCard();
});

canvas.addEventListener('pointerdown', (event) => {
  const p = toLogical(event);
  if (s.help) { s.help = false; return; }
  for (const b of getButtons(s)) {
    if (b.enabled === false) continue;
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { pressButton(b.id); return; }
  }
  const tx = Math.floor((p.x - BX) / TILE), ty = Math.floor((p.y - BY) / TILE);
  if (tx >= 0 && ty >= 0 && tx < 10 && ty < 8) { s.cursor = { x: tx, y: ty }; clickTile(tx, ty); }
});

window.addEventListener('keydown', (event) => {
  const k = event.key.toLowerCase();
  if (k === 'h') { s.help = !s.help; return; }
  if (k === 'm') { s.muted = !s.muted; return; }
  if (k === 'escape') { s.help = false; if (s.selected && !s.selected.moved) { s.selected = null; s.reach = null; refreshCard(); } return; }
  if (s.screen === 'title' || s.screen === 'intro' || s.screen === 'end') {
    if (k === 'enter' || k === ' ') { event.preventDefault(); pressButton(s.screen === 'end' ? 'again' : 'begin'); }
    return;
  }
  if (s.screen !== 'play' || s.busy) return;
  s.cursor = s.cursor || (s.selected ? { x: s.selected.x, y: s.selected.y } : { x: 0, y: 0 });
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    event.preventDefault();
    s.cursor.x = Math.max(0, Math.min(9, s.cursor.x + moves[k][0]));
    s.cursor.y = Math.max(0, Math.min(7, s.cursor.y + moves[k][1]));
    s.hover = { ...s.cursor };
    refreshCard();
  } else if (k === 'enter' || k === ' ') {
    event.preventDefault();
    clickTile(s.cursor.x, s.cursor.y);
  } else if (k === 'tab') {
    event.preventDefault();
    const ready = s.units.filter((u) => u.alive && u.side === 'player' && !u.acted);
    if (ready.length) {
      const idx = ready.indexOf(s.selected);
      const next = ready[(idx + 1) % ready.length];
      s.cursor = { x: next.x, y: next.y };
      select(next);
    }
  } else if (k === 'e') endTurn();
  else if (k === 'u') pressButton('undo');
});

// --- Screenshot staging ----------------------------------------------------
// Real game states, arranged deterministically: title, a mid-battle turn on
// map II with movement + attack highlights and a forecast, and the victory.
function stageShot(name) {
  s.reduced = true;
  if (name === 'play') {
    loadMap(1);
    s.screen = 'play'; s.turn = 3; s.stats = { mapsCleared: 1, turns: 2, kills: 3, damage: 41 };
    const [sera, bram, ilo, mira] = s.units;
    Object.assign(sera, { x: 3, y: 5, hp: 19 });
    Object.assign(bram, { x: 5, y: 4, hp: 26 });
    Object.assign(ilo, { x: 4, y: 3, hp: 18 });   // on Shrine Steps: range 2-4
    Object.assign(mira, { x: 2, y: 6, hp: 14, acted: true, moved: true });
    const foes = s.units.filter((u) => u.side === 'enemy');
    Object.assign(foes[0], { x: 7, y: 3, hp: 9 });   // hound in Ilo's sights
    Object.assign(foes[1], { x: 7, y: 2, hp: 17 });
    Object.assign(foes[2], { x: 6, y: 4, hp: 29 });  // brute beside Bram
    Object.assign(foes[3], { x: 9, y: 5, hp: 12 });
    Object.assign(foes[4], { x: 8, y: 6, hp: 18 });
    Object.assign(foes[5], { x: 5, y: 1, hp: 16 });
    s.log = ['Mira lobs embers: Cinder Acolyte -5.', 'Bram holds the shrine steps.', 'Ash Hound bites Bram for 3.', 'Ilo draws on the hound…'];
    select(ilo);
    s.hover = { x: 7, y: 3 };
    s.cursor = { x: 7, y: 3 };
    refreshCard();
  } else if (name === 'end') {
    loadMap(2);
    s.screen = 'end'; s.victory = true; s.turn = 7;
    s.stats = { mapsCleared: 3, turns: 17, kills: 17, damage: 212 };
    for (const u of s.units.filter((u) => u.side === 'enemy')) { u.alive = false; u.hp = 0; }
    const hp = [17, 21, 12, 15];
    s.units.filter((u) => u.side === 'player').forEach((u, i) => { u.hp = hp[i]; });
    s.log = ['The Ashen Cantor is felled.', 'The bell rings once, clear and bright.'];
  } else {
    loadMap(0);
    s.screen = 'title';
  }
}

// --- Main loop -------------------------------------------------------------
let last = performance.now();
let painted = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  s.time = shot ? 4200 : now;
  for (const f of s.floaters) { f.y -= dt * 42; f.life -= dt; }
  s.floaters = s.floaters.filter((f) => f.life > 0);
  for (const p of s.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt; }
  s.particles = s.particles.filter((p) => p.life > 0);
  if (s.banner) s.banner.life -= dt;
  s.shake = Math.max(0, s.shake - dt * 26);
  renderer.draw(s);
  if (shot) {
    painted++;
    if (painted >= 2) window.__shotReady = true;
  }
}

if (shot) stageShot(shot);
else { loadMap(0); s.screen = 'title'; announce('Lanternfall. Press Enter or click Light the Lanterns to begin.'); }
requestAnimationFrame(frame);
