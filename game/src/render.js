// Canvas renderer for LANTERNFALL. Draws the whole scene — board, units,
// panel, title and end screens — from the state object main.js maintains.
// No images, no fonts, no network: every pixel is vector drawing below.
import { BOARD_W, BOARD_H, TERRAIN, CLASSES } from './config.js';

export const W = 1280, H = 800;
export const TILE = 76;
export const BX = 36, BY = 118;              // board origin
export const PX = 824, PW = 420;             // side panel

const INK = '#eef3f0', DIM = '#9fb3ad', GOLD = '#f2c14e', TEAL = '#5fd0c5', RED = '#ff6b57';
const PANEL = 'rgba(13,22,26,0.92)', LINE = 'rgba(159,179,173,0.35)';

export const tileCenter = (x, y) => ({ x: BX + x * TILE + TILE / 2, y: BY + y * TILE + TILE / 2 });

// Buttons are laid out here so drawing and hit-testing can never disagree.
export function getButtons(s) {
  const b = [];
  if (s.screen === 'title') b.push({ id: 'begin', x: W / 2 - 170, y: 612, w: 340, h: 58, label: 'LIGHT THE LANTERNS  ▸' });
  if (s.screen === 'intro') b.push({ id: 'begin', x: W / 2 - 170, y: 590, w: 340, h: 58, label: 'BEGIN THE BATTLE  ▸' });
  if (s.screen === 'end') b.push({ id: 'again', x: W / 2 - 170, y: 612, w: 340, h: 58, label: s.victory ? 'PLAY THE CAMPAIGN AGAIN' : 'TRY THE VALE AGAIN' });
  if (s.screen === 'play') {
    b.push({ id: 'endTurn', x: PX + 16, y: 716, w: 188, h: 52, label: 'END TURN  [E]', enabled: s.phase === 'player' && !s.busy });
    b.push({ id: 'wait', x: PX + 216, y: 716, w: 88, h: 52, label: 'WAIT', enabled: !!s.selected && s.phase === 'player' && !s.busy });
    b.push({ id: 'undo', x: PX + 316, y: 716, w: 88, h: 52, label: 'UNDO', enabled: !!s.undo && !s.busy });
    b.push({ id: 'help', x: 1136, y: 22, w: 52, h: 40, label: '?' });
    b.push({ id: 'mute', x: 1196, y: 22, w: 52, h: 40, label: s.muted ? '✕♪' : '♪' });
  }
  return b;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 600, font = 'Georgia, serif') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, x, y, maxW, size, color = INK, lh = size * 1.35, align = 'left', weight = 500) {
  ctx.font = `${weight} ${size}px Georgia, serif`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, color, align, weight);
      line = word; yy += lh;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, color, align, weight);
  return yy + lh;
}

// Deterministic per-tile speckle so the board has texture without flicker.
function hash(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}

function drawBackdrop(ctx, s) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#101c2b'); g.addColorStop(0.55, '#14262e'); g.addColorStop(1, '#0b1512');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Distant flooded terraces and a low moon.
  ctx.fillStyle = '#f4e3b2';
  ctx.beginPath(); ctx.arc(1150, 92, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(244,227,178,0.07)';
  ctx.beginPath(); ctx.arc(1150, 92, 54, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = `rgba(${18 + i * 5},${38 + i * 6},${44 + i * 5},0.85)`;
    const y = 560 + i * 52;
    ctx.beginPath(); ctx.moveTo(0, y);
    for (let x = 0; x <= W; x += 80) ctx.lineTo(x, y - 26 - 30 * Math.sin(x / 190 + i * 1.7));
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  }
  // Drifting lantern motes.
  for (let i = 0; i < 46; i++) {
    const x = (hash(i, 7, 1) * W + Math.sin(s.time / 2400 + i) * 14 + W) % W;
    const y = (hash(i, 7, 2) * H + s.time / (90 + i * 3)) % H;
    ctx.fillStyle = `rgba(242,193,78,${0.12 + 0.2 * hash(i, 7, 3)})`;
    ctx.beginPath(); ctx.arc(x, H - y, 1.6 + hash(i, 7, 4) * 2.2, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTile(ctx, s, x, y) {
  const ch = s.map.rows[y][x];
  const t = TERRAIN[ch];
  const px = BX + x * TILE, py = BY + y * TILE;
  ctx.fillStyle = t.color;
  rr(ctx, px + 2, py + 2, TILE - 4, TILE - 4, 9); ctx.fill();
  ctx.strokeStyle = t.edge; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  rr(ctx, px + 2, py + 2, TILE - 4, TILE - 4, 9); ctx.clip();
  if (ch === '~') {
    ctx.strokeStyle = 'rgba(150,220,230,0.5)'; ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const wy = py + 18 + i * 20 + Math.sin(s.time / 700 + x + i * 2) * 2;
      ctx.beginPath();
      for (let wx = 0; wx <= TILE; wx += 8) {
        const yy = wy + Math.sin((wx + s.time / 9) / 13) * 3;
        wx === 0 ? ctx.moveTo(px + wx, yy) : ctx.lineTo(px + wx, yy);
      }
      ctx.stroke();
    }
  } else if (ch === 'r') {
    ctx.strokeStyle = '#5d8a5f'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const rx = px + 10 + hash(x, y, i) * (TILE - 20);
      const sway = Math.sin(s.time / 900 + i + x) * 3;
      ctx.beginPath(); ctx.moveTo(rx, py + TILE - 8);
      ctx.quadraticCurveTo(rx + sway, py + TILE / 2, rx + sway * 2, py + 12 + hash(y, x, i) * 14);
      ctx.stroke();
    }
  } else if (ch === '^') {
    ctx.strokeStyle = 'rgba(242,193,78,0.75)'; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(px + 10 + i * 7, py + TILE - 14 - i * 16);
      ctx.lineTo(px + TILE - 10 - i * 7, py + TILE - 14 - i * 16);
      ctx.stroke();
    }
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(px + TILE / 2, py + 16, 5, 0, Math.PI * 2); ctx.fill();
  } else if (ch === 'e') {
    ctx.strokeStyle = '#ff7a3c'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.shadowColor = '#ff5a1f'; ctx.shadowBlur = 9 + Math.sin(s.time / 300 + x * y) * 4;
    ctx.beginPath();
    ctx.moveTo(px + 12, py + TILE - 16);
    ctx.lineTo(px + 30, py + 40); ctx.lineTo(px + 44, py + 52); ctx.lineTo(px + TILE - 14, py + 18);
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else if (ch === '#') {
    ctx.fillStyle = '#31363f';
    ctx.fillRect(px + 8, py + 18, TILE - 16, TILE - 26);
    ctx.fillStyle = '#3d434e';
    ctx.fillRect(px + 8, py + 18, TILE - 16, 12);
    ctx.fillRect(px + 14, py + 8, 20, 14); ctx.fillRect(px + TILE - 34, py + 10, 18, 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 8, py + 46); ctx.lineTo(px + TILE - 8, py + 46); ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(px + 10 + hash(x, y, i) * (TILE - 20), py + 10 + hash(y, x, i + 9) * (TILE - 20), 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Little vector silhouettes, one per class glyph.
function drawGlyph(ctx, glyph, cx, cy, scale, color) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const P = (pts, close = false, fill = false) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    if (close) ctx.closePath();
    fill ? ctx.fill() : ctx.stroke();
  };
  if (glyph === 'lantern') {
    P([[-7, -12], [7, -12], [9, 8], [-9, 8]], true);
    ctx.beginPath(); ctx.arc(0, -2, 4.5, 0, Math.PI * 2); ctx.fill();
    P([[0, -12], [0, -18]]); P([[-6, 12], [6, 12]]);
  } else if (glyph === 'shield') {
    P([[0, -15], [11, -10], [11, 3], [0, 15], [-11, 3], [-11, -10]], true, true);
    ctx.fillStyle = 'rgba(10,16,20,0.55)';
    P([[0, -9], [6, -6], [6, 2], [0, 9], [-6, 2], [-6, -6]], true, true);
  } else if (glyph === 'bow') {
    ctx.beginPath(); ctx.arc(-4, 0, 15, -1.15, 1.15); ctx.stroke();
    P([[3.5, -13.5], [3.5, 13.5]]); P([[-12, 0], [13, 0]]); P([[13, 0], [7, -4]]); P([[13, 0], [7, 4]]);
  } else if (glyph === 'flame' || glyph === 'cinder') {
    ctx.beginPath();
    ctx.moveTo(0, -16); ctx.quadraticCurveTo(11, -4, 8, 6);
    ctx.quadraticCurveTo(5, 15, 0, 15); ctx.quadraticCurveTo(-9, 13, -8, 4);
    ctx.quadraticCurveTo(-7, -5, 0, -16); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,200,0.9)';
    ctx.beginPath(); ctx.arc(0, 6, 3.6, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'hound') {
    P([[-14, 6], [-8, -4], [4, -6], [12, -12], [15, -5], [9, -1], [12, 10], [6, 10], [3, 3], [-6, 4], [-9, 11], [-14, 11]], true, true);
    ctx.fillStyle = '#1a120b'; ctx.beginPath(); ctx.arc(10, -7, 1.8, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'brute') {
    P([[-12, 14], [-13, -6], [-6, -14], [6, -14], [13, -6], [12, 14]], true, true);
    ctx.fillStyle = 'rgba(10,8,18,0.8)';
    ctx.fillRect(-7, -7, 14, 4);
    ctx.fillStyle = '#ff6b57'; ctx.fillRect(-5, -6, 3, 2); ctx.fillRect(2, -6, 3, 2);
  } else if (glyph === 'veil') {
    ctx.beginPath();
    ctx.moveTo(0, -16); ctx.quadraticCurveTo(13, -8, 11, 14);
    ctx.lineTo(4, 9); ctx.lineTo(0, 14); ctx.lineTo(-4, 9); ctx.lineTo(-11, 14);
    ctx.quadraticCurveTo(-13, -8, 0, -16); ctx.fill();
    ctx.fillStyle = 'rgba(20,12,28,0.85)';
    ctx.beginPath(); ctx.arc(0, -5, 5, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'cantor') {
    P([[-13, 15], [-9, -8], [0, -17], [9, -8], [13, 15]], true, true);
    ctx.fillStyle = 'rgba(26,6,4,0.9)';
    ctx.beginPath(); ctx.arc(0, -6, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, -6, 10, 0.4, Math.PI - 0.4); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(-10, -14, 2.6, 0, Math.PI * 2); ctx.arc(10, -14, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawUnit(ctx, s, u) {
  if (!u.alive) return;
  const pos = s.animPos.get(u.id) || { x: u.x, y: u.y };
  const cx = BX + pos.x * TILE + TILE / 2;
  const bob = s.reduced ? 0 : Math.sin(s.time / 520 + u.id * 1.7) * 2;
  const cy = BY + pos.y * TILE + TILE / 2 + bob;
  const c = CLASSES[u.cls];
  const dim = u.side === 'player' && u.acted && s.phase === 'player';
  ctx.save();
  if (dim) ctx.globalAlpha = 0.45;
  // Ground shadow + side ring.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(cx, BY + pos.y * TILE + TILE - 10, 24, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? TEAL : RED;
  ctx.lineWidth = s.selected === u ? 4 : 2.5;
  ctx.beginPath(); ctx.ellipse(cx, BY + pos.y * TILE + TILE - 10, 25, 8, 0, 0, Math.PI * 2); ctx.stroke();
  if (s.selected === u) {
    ctx.strokeStyle = `rgba(242,193,78,${0.65 + 0.35 * Math.sin(s.time / 180)})`;
    ctx.lineWidth = 3;
    rr(ctx, BX + u.x * TILE + 3, BY + u.y * TILE + 3, TILE - 6, TILE - 6, 10); ctx.stroke();
  }
  // Cloak body.
  const g = ctx.createLinearGradient(cx, cy - 26, cx, cy + 24);
  g.addColorStop(0, c.color); g.addColorStop(1, c.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 27);
  ctx.quadraticCurveTo(cx + 21, cy - 12, cx + 18, cy + 22);
  ctx.lineTo(cx - 18, cy + 22);
  ctx.quadraticCurveTo(cx - 21, cy - 12, cx, cy - 27);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  // Head.
  ctx.fillStyle = u.side === 'player' ? '#f0d7b8' : '#3a3230';
  ctx.beginPath(); ctx.arc(cx, cy - 19, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.stroke();
  if (u.side === 'enemy') {
    ctx.fillStyle = '#ffb199';
    ctx.beginPath(); ctx.arc(cx - 3.4, cy - 19, 1.7, 0, Math.PI * 2); ctx.arc(cx + 3.4, cy - 19, 1.7, 0, Math.PI * 2); ctx.fill();
  }
  // Lantern glow for the keeper; class glyph on the cloak.
  if (u.cls === 'keeper') {
    const glow = ctx.createRadialGradient(cx + 20, cy + 2, 2, cx + 20, cy + 2, 44);
    glow.addColorStop(0, 'rgba(242,193,78,0.55)'); glow.addColorStop(1, 'rgba(242,193,78,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx + 20, cy + 2, 44, 0, Math.PI * 2); ctx.fill();
  }
  drawGlyph(ctx, c.glyph, cx, cy + 6, 0.92, 'rgba(255,252,240,0.95)');
  if (c.boss) text(ctx, '♛', cx, cy - 40, 24, GOLD, 'center', 700, 'Georgia, serif');
  // HP bar with numbers — always legible, never colour alone.
  const bw = 52, bx = cx - bw / 2, by = BY + pos.y * TILE + TILE - 22;
  ctx.fillStyle = 'rgba(5,10,12,0.85)'; rr(ctx, bx - 2, by - 2, bw + 4, 13, 4); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#63d68a' : frac > 0.25 ? GOLD : RED;
  if (frac > 0) { rr(ctx, bx, by, bw * frac, 9, 3); ctx.fill(); }
  text(ctx, `${u.hp}`, cx, by + 4.5, 11, '#ffffff', 'center', 800, 'Verdana, sans-serif');
  if (dim) text(ctx, '✓', cx + 24, cy - 24, 17, TEAL, 'center', 800, 'Verdana, sans-serif');
  ctx.restore();
}

function drawHighlights(ctx, s) {
  if (s.phase !== 'player' || s.busy) return;
  if (s.selected && !s.selected.moved && s.reach) {
    for (const node of s.reach.values()) {
      if (node.x === s.selected.x && node.y === s.selected.y) continue;
      ctx.fillStyle = 'rgba(120,240,225,0.34)';
      rr(ctx, BX + node.x * TILE + 5, BY + node.y * TILE + 5, TILE - 10, TILE - 10, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(150,250,238,0.85)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(220,255,250,0.9)';
      ctx.beginPath(); ctx.arc(BX + node.x * TILE + TILE / 2, BY + node.y * TILE + TILE / 2, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (s.selected) {
    for (const u of s.units) {
      if (!u.alive || u === s.selected) continue;
      const foe = u.side === 'enemy';
      const allyHeal = !foe && CLASSES[s.selected.cls].heal && u.hp < u.maxHp;
      if (!foe && !allyHeal) continue;
      const d = Math.abs(u.x - s.selected.x) + Math.abs(u.y - s.selected.y);
      const [lo, hi] = s.selectedRange;
      const inRange = allyHeal ? d === 1 : d >= lo && d <= hi;
      if (!inRange) continue;
      ctx.strokeStyle = foe ? RED : '#63d68a';
      ctx.lineWidth = 3.5;
      rr(ctx, BX + u.x * TILE + 4, BY + u.y * TILE + 4, TILE - 8, TILE - 8, 10); ctx.stroke();
      if (foe) {
        // A drawn target reticle — no reliance on symbol-font coverage.
        const tx = BX + u.x * TILE + TILE - 14, ty = BY + u.y * TILE + 14;
        ctx.strokeStyle = RED; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(tx, ty, 7, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tx - 11, ty); ctx.lineTo(tx - 4, ty); ctx.moveTo(tx + 4, ty); ctx.lineTo(tx + 11, ty);
        ctx.moveTo(tx, ty - 11); ctx.lineTo(tx, ty - 4); ctx.moveTo(tx, ty + 4); ctx.lineTo(tx, ty + 11);
        ctx.stroke();
      } else {
        text(ctx, '+', BX + u.x * TILE + TILE - 13, BY + u.y * TILE + 14, 19, '#63d68a', 'center', 800, 'Verdana, sans-serif');
      }
    }
  }
  if (s.hover && s.phase === 'player') {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
    rr(ctx, BX + s.hover.x * TILE + 3, BY + s.hover.y * TILE + 3, TILE - 6, TILE - 6, 10); ctx.stroke();
  }
  if (s.cursor) {
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]);
    rr(ctx, BX + s.cursor.x * TILE + 6, BY + s.cursor.y * TILE + 6, TILE - 12, TILE - 12, 9); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawHeader(ctx, s) {
  text(ctx, 'LANTERNFALL', 36, 34, 34, GOLD, 'left', 800);
  text(ctx, 'TACTICS OF THE ASHEN VALE', 38, 62, 13, DIM, 'left', 700, 'Verdana, sans-serif');
  const foes = s.units.filter((u) => u.alive && u.side === 'enemy').length;
  const party = s.units.filter((u) => u.alive && u.side === 'player').length;
  text(ctx, s.map.name, 430, 34, 24, INK, 'left', 700);
  text(ctx, `Turn ${s.turn}   ·   ${s.phase === 'player' ? 'YOUR MOVE' : 'ASH PHASE'}   ·   Lanterns ${party}/4   ·   Foes left ${foes}`,
    430, 63, 15, s.phase === 'player' ? TEAL : RED, 'left', 700, 'Verdana, sans-serif');
  // Objective ribbon under the board.
  ctx.fillStyle = PANEL; rr(ctx, BX, BY + BOARD_H * TILE + 12, BOARD_W * TILE, 40, 10); ctx.fill();
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, '◈ ' + s.map.objective, BX + 16, BY + BOARD_H * TILE + 32, 16.5, INK, 'left', 600);
}

function drawTurnOrder(ctx, s, y) {
  text(ctx, 'TURN ORDER', PX + 16, y, 12, DIM, 'left', 800, 'Verdana, sans-serif');
  let x = PX + 16;
  const ordered = [...s.units.filter((u) => u.side === 'player'), ...s.units.filter((u) => u.side === 'enemy')];
  for (const u of ordered) {
    ctx.save();
    if (!u.alive) ctx.globalAlpha = 0.22;
    else if (u.acted) ctx.globalAlpha = 0.45;
    ctx.fillStyle = CLASSES[u.cls].dark;
    ctx.beginPath(); ctx.arc(x + 17, y + 30, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = s.selected === u ? GOLD : u.side === 'player' ? TEAL : RED;
    ctx.lineWidth = s.selected === u ? 3.5 : 2; ctx.stroke();
    drawGlyph(ctx, CLASSES[u.cls].glyph, x + 17, y + 30, 0.72, '#fffcf0');
    if (!u.alive) text(ctx, '✕', x + 17, y + 30, 20, RED, 'center', 800, 'Verdana, sans-serif');
    ctx.restore();
    x += 40;
  }
  text(ctx, 'your four act in any order, then the ash moves', PX + 16, y + 62, 12.5, DIM, 'left', 500);
}

function drawUnitCard(ctx, s, y) {
  const u = s.cardUnit;
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  rr(ctx, PX + 16, y, PW - 32, 184, 12); ctx.fill();
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.stroke();
  if (!u) {
    wrap(ctx, 'Select a lantern-bearer to see their move and range. Hover any unit or tile to inspect it.',
      PX + 32, y + 34, PW - 64, 16, DIM, 23);
    return;
  }
  const c = CLASSES[u.cls];
  drawGlyph(ctx, c.glyph, PX + 52, y + 40, 1.25, c.color);
  text(ctx, u.name, PX + 88, y + 28, 24, INK, 'left', 800);
  text(ctx, c.name + (u.side === 'enemy' ? '  ·  ASH' : ''), PX + 88, y + 54, 14, u.side === 'enemy' ? RED : TEAL, 'left', 700, 'Verdana, sans-serif');
  const [lo, hi] = s.cardRange;
  const stats = [
    [`HP ${u.hp}/${u.maxHp}`, `MOVE ${u.move}`],
    [`ATK ${u.atk}`, `DEF ${u.def}`],
    [`RANGE ${lo === hi ? lo : lo + '–' + hi}`, u.acted ? 'ACTED ✓' : 'READY'],
  ];
  stats.forEach((row, i) => row.forEach((cell, j) =>
    text(ctx, cell, PX + 32 + j * 190, y + 86 + i * 23, 15.5, INK, 'left', 700, 'Verdana, sans-serif')));
  wrap(ctx, c.blurb, PX + 32, y + 150, PW - 64, 13.5, DIM, 18);
}

function drawForecast(ctx, s, y) {
  if (!s.forecast) return y;
  const f = s.forecast;
  ctx.fillStyle = 'rgba(255,107,87,0.10)';
  rr(ctx, PX + 16, y, PW - 32, 86, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,107,87,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, `${f.attacker.name} strikes ${f.defender.name}`, PX + 32, y + 22, 17, INK, 'left', 800, 'Verdana, sans-serif');
  text(ctx, `${f.dmg} dmg · ${f.hit}% hit · ${f.crit}% crit${f.lethal ? ' · LETHAL' : ''}`,
    PX + 32, y + 47, 15.5, f.lethal ? RED : GOLD, 'left', 700, 'Verdana, sans-serif');
  text(ctx, f.counter ? `Counter: ${f.counter.dmg} dmg · ${f.counter.hit}% hit` : 'No counterattack',
    PX + 32, y + 70, 14, DIM, 'left', 600, 'Verdana, sans-serif');
  return y + 96;
}

function drawLegend(ctx, y) {
  const items = [['r', 'Reeds +2 DEF'], ['^', 'Shrine +2 ATK'], ['~', 'Water: 2 to enter'], ['e', 'Ember: 2 dmg/turn'], ['#', 'Wall']];
  let x = PX + 16;
  text(ctx, 'TERRAIN', x, y, 12, DIM, 'left', 800, 'Verdana, sans-serif');
  items.forEach(([ch, label], i) => {
    const ix = PX + 16 + (i % 3) * 132, iy = y + 22 + Math.floor(i / 3) * 26;
    ctx.fillStyle = TERRAIN[ch].color;
    rr(ctx, ix, iy - 9, 20, 18, 4); ctx.fill();
    ctx.strokeStyle = TERRAIN[ch].edge; ctx.stroke();
    text(ctx, label, ix + 26, iy, 12, DIM, 'left', 600, 'Verdana, sans-serif');
  });
}

function drawPanel(ctx, s) {
  ctx.fillStyle = PANEL;
  rr(ctx, PX, 88, PW, 680, 16); ctx.fill();
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.stroke();
  drawTurnOrder(ctx, s, 112);
  drawUnitCard(ctx, s, 196);
  let y = drawForecast(ctx, s, 390);
  if (!s.forecast) {
    text(ctx, s.message || '', PX + 16, 406, 15, GOLD, 'left', 600);
    y = 426;
  }
  // Battle log, newest last.
  text(ctx, 'BATTLE LOG', PX + 16, Math.max(y, 486), 12, DIM, 'left', 800, 'Verdana, sans-serif');
  s.log.slice(-5).forEach((line, i) =>
    text(ctx, line, PX + 16, Math.max(y, 486) + 24 + i * 21, 13.5, i === s.log.slice(-5).length - 1 ? INK : DIM, 'left', 500, 'Verdana, sans-serif'));
  drawLegend(ctx, 640);
}

function drawButtons(ctx, s) {
  for (const b of getButtons(s)) {
    const enabled = b.enabled !== false;
    const primary = ['begin', 'again', 'endTurn'].includes(b.id);
    ctx.save();
    if (!enabled) ctx.globalAlpha = 0.38;
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (primary) { g.addColorStop(0, '#e8a93c'); g.addColorStop(1, '#b97a1e'); }
    else { g.addColorStop(0, 'rgba(255,255,255,0.13)'); g.addColorStop(1, 'rgba(255,255,255,0.05)'); }
    ctx.fillStyle = g;
    rr(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = primary ? '#ffd98a' : LINE; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.h > 50 ? 19 : 15,
      primary ? '#241703' : INK, 'center', 800, 'Verdana, sans-serif');
    ctx.restore();
  }
}

function drawFloaters(ctx, s) {
  for (const p of s.particles) {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of s.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
    text(ctx, f.text, f.x, f.y, f.size, f.color, 'center', 800, 'Verdana, sans-serif');
  }
  ctx.globalAlpha = 1;
}

function drawBanner(ctx, s) {
  if (!s.banner || s.banner.life <= 0) return;
  const a = Math.min(1, s.banner.life * 2, (1.6 - s.banner.life) * 3);
  ctx.save(); ctx.globalAlpha = Math.max(0, a);
  ctx.fillStyle = 'rgba(8,14,17,0.78)';
  ctx.fillRect(0, 330, W, 118);
  ctx.fillStyle = s.banner.color; ctx.fillRect(0, 330, W, 3); ctx.fillRect(0, 445, W, 3);
  text(ctx, s.banner.text, W / 2, 389, 52, s.banner.color, 'center', 800);
  ctx.restore();
}

function drawTitle(ctx, s) {
  // Lanterns flanking the title cards, clear of the text.
  for (const [x, y] of [[104, 452], [1176, 452], [104, 668], [1176, 668]]) {
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 92);
    glow.addColorStop(0, 'rgba(242,193,78,0.5)'); glow.addColorStop(1, 'rgba(242,193,78,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 92, 0, Math.PI * 2); ctx.fill();
    drawGlyph(ctx, 'lantern', x, y, 1.7, GOLD);
    ctx.strokeStyle = 'rgba(159,179,173,0.5)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y + 26); ctx.lineTo(x, y + 120); ctx.stroke();
  }
  text(ctx, 'LANTERNFALL', W / 2, 168, 96, GOLD, 'center', 800);
  text(ctx, 'T A C T I C S   O F   T H E   A S H E N   V A L E', W / 2, 232, 21, TEAL, 'center', 700, 'Verdana, sans-serif');
  wrap(ctx, 'The flood came at dusk, and the ash came with it. Four lantern-bearers cross three drowned terraces to silence the singer who is putting out the valley, one light at a time.',
    W / 2, 292, 820, 20, INK, 30, 'center');
  // Party cards.
  const party = [['keeper', 'Sera'], ['warden', 'Bram'], ['archer', 'Ilo'], ['adept', 'Mira']];
  party.forEach(([cls, name], i) => {
    const x = W / 2 - 392 + i * 200, y = 386;
    ctx.fillStyle = PANEL; rr(ctx, x, y, 184, 148, 14); ctx.fill();
    ctx.strokeStyle = CLASSES[cls].color; ctx.lineWidth = 2; ctx.stroke();
    drawGlyph(ctx, CLASSES[cls].glyph, x + 92, y + 44, 1.5, CLASSES[cls].color);
    text(ctx, name, x + 92, y + 88, 21, INK, 'center', 800);
    text(ctx, CLASSES[cls].name, x + 92, y + 112, 13, DIM, 'center', 700, 'Verdana, sans-serif');
    const c = CLASSES[cls];
    text(ctx, `HP ${c.hp} · MOV ${c.move} · RNG ${c.range[0] === c.range[1] ? c.range[0] : c.range[0] + '–' + c.range[1]}`,
      x + 92, y + 132, 12, TEAL, 'center', 700, 'Verdana, sans-serif');
  });
  text(ctx, 'Mouse: select · move · attack      Keys: arrows + Enter · Tab next unit · E end turn · U undo · H help',
    W / 2, 574, 15.5, DIM, 'center', 600, 'Verdana, sans-serif');
}

function drawIntro(ctx, s) {
  ctx.fillStyle = 'rgba(6,12,15,0.72)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PANEL; rr(ctx, W / 2 - 430, 168, 860, 470, 20); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, s.map.name.toUpperCase(), W / 2, 238, 46, GOLD, 'center', 800);
  wrap(ctx, s.map.intro, W / 2, 312, 720, 21, INK, 31, 'center');
  text(ctx, '◈ ' + s.map.objective, W / 2, 424, 19, TEAL, 'center', 700);
  const foes = s.units.filter((u) => u.side === 'enemy');
  text(ctx, `Enemy force: ${foes.length}  ·  Your lanterns carry their wounds between maps (mended two-thirds).`,
    W / 2, 478, 16, DIM, 'center', 600, 'Verdana, sans-serif');
  text(ctx, 'Teal tiles: where the selected unit can move.  Red rings: who it can strike.  Reeds hide, shrines empower, embers burn.',
    W / 2, 522, 15, DIM, 'center', 600, 'Verdana, sans-serif');
}

function drawEnd(ctx, s) {
  ctx.fillStyle = 'rgba(6,12,15,0.66)'; ctx.fillRect(0, 0, W, H);
  if (s.victory) {
    for (let i = 0; i < 9; i++) {
      const x = 110 + i * 132, y = 150 + Math.sin(i * 1.6) * 26;
      const glow = ctx.createRadialGradient(x, y, 4, x, y, 84);
      glow.addColorStop(0, 'rgba(242,193,78,0.55)'); glow.addColorStop(1, 'rgba(242,193,78,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 84, 0, Math.PI * 2); ctx.fill();
      drawGlyph(ctx, 'lantern', x, y, 1.6, GOLD);
    }
  }
  text(ctx, s.victory ? 'THE VALE RELIT' : 'THE LANTERNS GO OUT', W / 2, 286, 68, s.victory ? GOLD : RED, 'center', 800);
  wrap(ctx, s.victory
    ? 'The Cantor’s last note breaks over the bell roof. Below, terrace by terrace, the valley answers with light.'
    : 'Ash settles over the terraces. But a lantern carried once can be carried again.',
    W / 2, 356, 760, 20, INK, 30, 'center');
  const st = s.stats;
  const rows = [
    ['Maps cleared', `${st.mapsCleared} / 3`],
    ['Turns taken', `${st.turns}`],
    ['Foes felled', `${st.kills}`],
    ['Lanterns standing', `${s.units.filter((u) => u.alive && u.side === 'player').length} / 4`],
    ['Damage dealt', `${st.damage}`],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, W / 2 - 190, 440 + i * 32, 18, DIM, 'left', 600, 'Verdana, sans-serif');
    text(ctx, v, W / 2 + 190, 440 + i * 32, 18, INK, 'right', 800, 'Verdana, sans-serif');
  });
}

function drawHelp(ctx, s) {
  ctx.fillStyle = 'rgba(6,12,15,0.78)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PANEL; rr(ctx, W / 2 - 450, 92, 900, 616, 20); ctx.fill();
  ctx.strokeStyle = TEAL; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'HOW TO KEEP THE LIGHT', W / 2, 146, 36, GOLD, 'center', 800);
  const lines = [
    ['Your turn', 'Each of your four acts once, in any order: move (teal tiles), then attack a red-ringed foe, heal with Sera, or Wait. Then the ash phase runs itself.'],
    ['Ranges', 'Sera & Bram strike adjacent tiles. Mira lobs embers exactly 2 away (splash hurts neighbours). Ilo shoots 2–3 away — never point-blank — and 2–4 from Shrine Steps.'],
    ['Terrain', 'Reed Beds: +2 DEF and attackers miss more. Shrine Steps: +2 ATK, +1 DEF. Floodwater costs 2 movement. Ember Cracks burn whoever ends their phase there for 2. Walls block.'],
    ['Counters', 'A defender who survives and has you in range strikes back. The forecast panel always shows damage, hit chance and the counter before you commit.'],
    ['Kindling', 'Landing a killing blow rekindles the attacker for +2 HP. Bram’s guard gives adjacent allies +1 DEF.'],
    ['Keys', 'Arrows move the gold cursor, Enter selects/confirms, Tab cycles ready units, E ends the turn, U undoes a move, Esc cancels, H help, M mute.'],
  ];
  let y = 196;
  for (const [head, body] of lines) {
    text(ctx, head, W / 2 - 400, y, 18, TEAL, 'left', 800, 'Verdana, sans-serif');
    y = wrap(ctx, body, W / 2 - 400, y + 27, 800, 16.5, INK, 23) + 14;
  }
  text(ctx, 'Click anywhere or press H / Esc to return to the battle.', W / 2, 672, 15, DIM, 'center', 600, 'Verdana, sans-serif');
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  function draw(s) {
    ctx.save();
    if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
    drawBackdrop(ctx, s);
    if (s.screen === 'title') {
      drawTitle(ctx, s);
    } else {
      for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) drawTile(ctx, s, x, y);
      drawHighlights(ctx, s);
      // Far units first so near ones overlap naturally.
      [...s.units].sort((a, b) => a.y - b.y).forEach((u) => drawUnit(ctx, s, u));
      drawHeader(ctx, s);
      drawPanel(ctx, s);
      if (s.screen === 'intro') drawIntro(ctx, s);
      if (s.screen === 'end') drawEnd(ctx, s);
    }
    drawFloaters(ctx, s);
    drawBanner(ctx, s);
    if (s.help) drawHelp(ctx, s);
    drawButtons(ctx, s);
    ctx.restore();
  }
  return { draw };
}
