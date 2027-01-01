/* COWBOY SHOWDOWN - HTML5 canvas arena shooter. No build step, no dependencies. */
(() => {
'use strict';
const W = 960, H = 540, GROUND = 482, G = 2300;
const FONT = '"Rye","Rockwell Extra Bold","Rockwell","Georgia",serif';
const canvas = document.getElementById('game');
const NEW_HERO = new URLSearchParams(location.search).get('hero') === 'new';
const GUN_X = NEW_HERO ? 58 : 46, GUN_Y = NEW_HERO ? 86 : 126;
const ctx = canvas.getContext('2d');

// ------------------------------------------------------------ assets
const ASSET_LIST = ['bg_desert_road.jpg', 'bg_wild_west_town.jpg', 'bg_gold_mine.jpg', 'bg_night_camp.jpg',
  'main_hero', 'snake', 'eagle', 'tumbleweed', 'cowboy_riding_horse', 'outfit_sheriff', 'outfit_bandit_hunter',
  'expression_angry', 'expression_happy', 'expression_shocked', 'expression_heroic',
  'dynamite', 'tnt_dynamite_box', 'gold_coins_bag', 'sheriff_badge', 'whiskey_bottle',
  'wooden_barrel', 'wooden_crate', 'wanted_poster', 'cowboy_hat', 'revolver'];
const IMG = {};
function loadAssets() {
  return Promise.all(ASSET_LIST.map(n => new Promise(res => {
    const im = new Image(); const file = n.includes('.') ? n : n + '.png';
    im.onload = () => { IMG[n.replace(/\.\w+$/, '')] = im; res(); };
    im.onerror = () => { console.warn('missing', n); res(); };
    im.src = 'assets/' + file;
  })));
}
const whiteCache = new Map();
function whiteOf(img) {
  let c = whiteCache.get(img);
  if (!c) {
    c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    whiteCache.set(img, c);
  }
  return c;
}
// draw sprite: anchored at (x,y), horizontally centred, ay = pivot fraction from top (1 = feet)
function spr(img, x, y, h, o) {
  if (!img) return;
  o = o || {};
  const w = img.width * h / img.height, ay = o.ay === undefined ? 1 : o.ay;
  ctx.save(); ctx.translate(x, y);
  if (o.rot) ctx.rotate(o.rot);
  ctx.scale((o.flip ? -1 : 1) * (o.sx || 1), o.sy || 1);
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  ctx.drawImage(img, -w / 2, -h * ay, w, h);
  if (o.flash > 0) { ctx.globalAlpha = Math.min(1, o.flash); ctx.drawImage(whiteOf(img), -w / 2, -h * ay, w, h); }
  ctx.restore();
}
function shadow(x, groundY, w, alpha) {
  ctx.save(); ctx.globalAlpha = alpha === undefined ? 0.28 : alpha; ctx.fillStyle = '#2a1608';
  ctx.beginPath(); ctx.ellipse(x, groundY, w, w * 0.2, 0, 0, 7); ctx.fill(); ctx.restore();
}
function text(str, x, y, size, o) {
  o = o || {};
  ctx.save(); ctx.font = `${o.weight || 'bold'} ${size}px ${FONT}`;
  ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'alphabetic';
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  ctx.lineJoin = 'round'; ctx.lineWidth = o.lw || Math.max(3, size / 6);
  ctx.strokeStyle = o.stroke || '#2a1608'; ctx.strokeText(str, x, y);
  ctx.fillStyle = o.fill || '#f7e2b0'; ctx.fillText(str, x, y);
  ctx.restore();
}
function panel(x, y, w, h, r, alpha) {
  ctx.save(); ctx.globalAlpha = alpha === undefined ? 0.78 : alpha;
  ctx.fillStyle = '#3a2416'; ctx.strokeStyle = '#e6c27a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r || 10); ctx.fill(); ctx.globalAlpha = 1; ctx.stroke(); ctx.restore();
}

// ------------------------------------------------------------ helpers
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
const sign = v => (v < 0 ? -1 : 1);
const overlap = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const hb = e => ({ l: e.x - e.hw, r: e.x + e.hw, t: e.y - e.hh, b: e.y });

// ------------------------------------------------------------ input
const KEYMAP = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  jump: ['ArrowUp', 'KeyW', 'Space'], fire: ['KeyJ', 'KeyX', 'KeyZ'],
  bomb: ['KeyK', 'KeyC', 'KeyE'], reload: ['KeyR'], start: ['Enter', 'Space'],
};
const keys = {}, latch = {}, vk = {}, botIn = {};
const prevAct = {}, I = {};
const ACTS = Object.keys(KEYMAP);
const mouse = { x: W / 2, y: H / 2, active: false, down: false, t: 0 };
window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  for (const a of ACTS) if (KEYMAP[a].includes(e.code)) latch[a] = true;
  Sound.init(); Sound.resume();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyM') Sound.toggleMute();
  mouse.active = false;
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (S.state === 'play') togglePause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.state === 'play') togglePause(true); });

function toGame(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  const p = toGame(e); mouse.x = p.x; mouse.y = p.y; mouse.active = true; mouse.t = S.t;
});
canvas.addEventListener('pointerdown', e => {
  Sound.init(); Sound.resume();
  const p = toGame(e);
  // UI icons
  if (Math.hypot(p.x - 928, p.y - 26) < 18) { togglePause(); return; }
  if (Math.hypot(p.x - 892, p.y - 26) < 18) { Sound.toggleMute(); return; }
  if (e.pointerType === 'mouse') {
    mouse.x = p.x; mouse.y = p.y; mouse.active = true; mouse.t = S.t; mouse.down = true; latch.fire = true;
  }
  if (S.state === 'title' || S.state === 'gameover' || S.state === 'victory') latch.start = true;
  if (S.state === 'paused') togglePause();
});
window.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') mouse.down = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

// touch buttons
const touchEl = document.getElementById('touch');
touchEl.querySelectorAll('.tb').forEach(b => {
  const k = b.dataset.k, ids = new Set();
  const on = e => { e.preventDefault(); Sound.init(); Sound.resume(); ids.add(e.pointerId); vk[k] = true; latch[k] = true; b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (_) {} };
  const off = e => { ids.delete(e.pointerId); if (!ids.size) { vk[k] = false; b.classList.remove('on'); } };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
});
// tapping the canvas on touch devices starts / continues menus
canvas.addEventListener('touchstart', e => {
  if (S.state === 'title' || S.state === 'gameover' || S.state === 'victory') latch.start = true;
}, { passive: true });

function pollInput() {
  for (const a of ACTS) {
    const cur = KEYMAP[a].some(c => keys[c]) || !!vk[a] || !!botIn[a] || (a === 'fire' && mouse.down);
    I[a] = cur; I[a + 'E'] = !!latch[a] || (cur && !prevAct[a]) || false;
    prevAct[a] = cur; latch[a] = false;
  }
}

// ------------------------------------------------------------ stage data
const STAGES = [
  { name: 'DESERT ROAD', bg: 'bg_desert_road', quota: 12, maxAlive: 4, interval: 1.8,
    types: { snake: 5, weed: 4 }, tip: 'Jump on snakes to squash them!',
    covers: [{ k: 'barrel', x: 230 }, { k: 'crate', x: 720 }] },
  { name: 'WILD WEST TOWN', bg: 'bg_wild_west_town', quota: 18, maxAlive: 6, interval: 1.5,
    types: { snake: 3, weed: 3, eagle: 2, sheriff: 5 }, tip: 'Crooked sheriffs pop up from behind cover.',
    covers: [{ k: 'crate', x: 170 }, { k: 'barrel', x: 480 }, { k: 'crate', x: 790 }] },
  { name: 'GOLD MINE', bg: 'bg_gold_mine', quota: 22, maxAlive: 7, interval: 1.3,
    types: { snake: 2, weed: 3, eagle: 3, sheriff: 4, rider: 3 }, tip: 'Shoot the TNT box to blow up the gang!',
    covers: [{ k: 'crate', x: 190 }, { k: 'tnt', x: 480 }, { k: 'barrel', x: 780 }] },
  { name: 'NIGHT CAMP SHOWDOWN', bg: 'bg_night_camp', quota: 10, maxAlive: 6, interval: 1.4, boss: true,
    types: { snake: 2, weed: 3, eagle: 3, sheriff: 4, rider: 2 }, tip: 'The Bandit Hunter is coming...',
    covers: [{ k: 'crate', x: 150 }, { k: 'tnt', x: 330 }, { k: 'tnt', x: 650 }, { k: 'crate', x: 820 }] },
];
const COVER = {
  crate: { img: 'wooden_crate', h: 80 }, barrel: { img: 'wooden_barrel', h: 86 }, tnt: { img: 'tnt_dynamite_box', h: 78 },
};

// ------------------------------------------------------------ state
const S = {
  state: 'loading', t: 0, stageIdx: 0, score: 0, stageScore: 0, hi: 0, shake: 0, timeScale: 1,
  kills: 0, bossReached: false, spawnT: 1, combo: 0, comboT: 0, introT: 0, clearT: 0, bossIntroT: 0, boss: null,
  deadT: 0, faceT: 0, face: 'heroic', endT: 0, flashRed: 0, newHi: false,
};
try { S.hi = +localStorage.getItem('cs_hi') || 0; } catch (e) {}
const P = { x: W / 2, y: GROUND, vx: 0, vy: 0, hw: 18, hh: 116, face: 1, hp: 5, maxHp: 5, inv: 0, ground: true,
  coyote: 0, ammo: 6, reload: 0, cool: 0, bombs: 1, rapid: 0, shootAnim: 0, land: 0, anim: 0, dead: false, rot: 0 };
let enemies = [], bullets = [], ebullets = [], bombs = [], pickups = [], corpses = [], particles = [], texts = [], covers = [];
const stage = () => STAGES[S.stageIdx];

// ------------------------------------------------------------ effects
function addP(o) { particles.push(Object.assign({ vx: 0, vy: 0, g: 0, life: 0.6, max: 0.6, size: 4, color: '#fff', type: 'circle', rot: 0, vr: 0, drag: 0 }, o, { max: o.life || 0.6 })); }
function burst(x, y, n, o) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, 6.283), s = rand(o.min || 60, o.max || 300);
    addP({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + (o.up || 0), g: o.g === undefined ? 700 : o.g,
      life: rand(o.l0 || 0.3, o.l1 || 0.7), size: rand(o.s0 || 3, o.s1 || 6), color: pick(o.colors || ['#ffd54a', '#fff6c0']), type: o.type || 'circle', drag: o.drag || 0, vr: rand(-8, 8) });
  }
}
const hitSpark = (x, y) => burst(x, y, 7, { min: 80, max: 260, colors: ['#ffe27a', '#fff', '#ff9d3a'], g: 400, l0: .15, l1: .35, s0: 2, s1: 4 });
function floatText(str, x, y, color, size) { texts.push({ str, x, y, vy: -60, life: 1.0, max: 1.0, color: color || '#ffe27a', size: size || 24 }); }
function shake(a) { S.shake = Math.max(S.shake, a); }
function addScore(n, x, y, noCombo) {
  const mult = noCombo ? 1 : Math.min(5, 1 + Math.floor(S.combo / 3));
  const v = n * mult; S.score += v;
  if (x !== undefined) floatText('+' + v + (mult > 1 ? ' x' + mult : ''), x, y, mult > 1 ? '#ff9d3a' : '#ffe27a', 22);
}
function setFace(f, t) { S.face = f; S.faceT = t; }

function explode(x, y, r, dmgE, hurtPlayer, bossDmg) {
  Sound.fx.boom(); shake(16);
  burst(x, y, 26, { min: 80, max: 420, colors: ['#ff6a1a', '#ffb02e', '#ffe27a', '#fff'], g: 200, l0: .3, l1: .8, s0: 5, s1: 13, drag: 1.2 });
  burst(x, y, 14, { min: 40, max: 200, colors: ['#4a3a30', '#6b5a4c'], g: -60, l0: .8, l1: 1.5, s0: 12, s1: 24, drag: 1.5 });
  addP({ x, y, type: 'ring', life: 0.45, size: r, color: '#ffd27a' });
  addP({ x, y, type: 'flash', life: 0.18, size: r * 1.3, color: '#fff2c0' });
  for (const e of enemies.slice()) {
    if (e.dead) continue;
    const b = hb(e), cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2;
    if (e.type === 'sheriff' && !e.exposed) continue;
    if (Math.hypot(cx - x, cy - y) < r + e.hw * 0.6) damage(e, e.type === 'boss' ? (bossDmg || 8) : dmgE, true);
  }
  for (const c of covers.slice()) {
    if (c.k === 'tnt' && !c.dead && Math.hypot(c.x - x, GROUND - 40 - y) < r) setTimeout(() => blowTnt(c), 90);
  }
  if (hurtPlayer && !P.dead && Math.hypot(P.x - x, (P.y - 60) - y) < r) hurtPlayerBy(1, x);
}
function blowTnt(c) {
  if (c.dead) return; c.dead = true;
  for (const e of enemies) if (e.cover === c) { e.coverGone = true; }
  explode(c.x, GROUND - 40, 130, 8, true);
  covers = covers.filter(k => k !== c);
}

// ------------------------------------------------------------ damage / kills
function damage(e, d, noBlood) {
  if (e.dead) return false;
  if (e.type === 'sheriff' && !e.exposed && !e.coverGone) return false;
  e.hp -= d; e.flash = 1;
  Sound.fx.hit();
  if (e.hp <= 0) { kill(e); return true; }
  return true;
}
function kill(e) {
  e.dead = true;
  Sound.fx.kill();
  const b = hb(e), cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2;
  burst(cx, cy, 10, { min: 80, max: 320, colors: ['#fff', '#ffe27a', '#ffb02e'], g: 500, l0: .2, l1: .5, s0: 3, s1: 7, type: 'star' });
  addP({ x: cx, y: cy, type: 'ring', life: 0.35, size: 50, color: '#fff' });
  if (e.type === 'boss') { bossDefeated(); return; }
  S.combo++; S.comboT = 2.6;
  addScore(e.pts, cx, cy - 20);
  if (S.combo >= 6 && S.combo % 3 === 0) setFace('heroic', 1.2);
  corpses.push({ img: e.spr, x: cx, y: cy, h: e.dh, flip: e.flip, rot: 0, vr: sign(e.vx || P.face) * rand(6, 12), vx: sign(rand(-1, 1)) * rand(80, 200), vy: -rand(420, 640), life: 1.5 });
  if (!S.boss || e.type !== 'boss') S.kills++;
  const r = Math.random();
  if (r < 0.26) dropPickup('coin', cx, cy);
  else if (r < 0.37 && P.hp < P.maxHp) dropPickup('badge', cx, cy);
  else if (r < 0.46) dropPickup('whiskey', cx, cy);
  else if (r < 0.56 && P.bombs < 3) dropPickup('bomb', cx, cy);
}
function dropPickup(k, x, y) { pickups.push({ k, x, y: Math.min(y, GROUND - 30), vy: -380, vx: rand(-60, 60), life: 9, t: 0 }); }

function hurtPlayerBy(n, fromX) {
  if (P.inv > 0 || P.dead || S.state !== 'play') return;
  P.hp -= n; P.inv = 1.4; P.vx = sign(P.x - (fromX === undefined ? P.x - 1 : fromX)) * 340; P.vy = -420; P.ground = false;
  Sound.fx.hurt(); shake(12); S.flashRed = 0.35; S.combo = 0; setFace('shocked', 1);
  burst(P.x, P.y - 70, 12, { min: 80, max: 280, colors: ['#fff', '#ff9d3a'], g: 400, l0: .2, l1: .5, type: 'star', s0: 3, s1: 7 });
  if (P.hp <= 0) { P.dead = true; S.deadT = 0; S.timeScale = 0.4; P.vy = -650; P.vx = -P.face * 120; setFace('shocked', 99); }
}

// ------------------------------------------------------------ spawning
function makeCover(c) { const d = COVER[c.k]; const img = IMG[d.img]; return { k: c.k, x: c.x, h: d.h, w: img.width * d.h / img.height, dead: false, shakeT: 0 }; }
function enemyBase(type, x, y, o) { return Object.assign({ type, x, y, vx: 0, vy: 0, hw: 20, hh: 40, hp: 1, flash: 0, t: 0, dead: false, flip: false, pts: 100, dh: 60, spr: IMG.snake }, o); }
function spawn(type) {
  const side = Math.random() < 0.5 ? -1 : 1, sx = side < 0 ? -60 : W + 60;
  const lvl = S.stageIdx;
  switch (type) {
    case 'snake': enemies.push(enemyBase('snake', sx, GROUND, { hw: 25, hh: 48, dh: 64, spr: IMG.snake, spd: 72 + lvl * 16 + rand(0, 25), pts: 100, vx: -side * 70, coil: rand(0, 6) })); break;
    case 'weed': enemies.push(enemyBase('weed', sx, GROUND, { hw: 34, hh: 54, dh: 70, spr: IMG.tumbleweed, hp: 1, pts: 120, dir: -side, spd: 185 + lvl * 25, hopT: rand(0.1, 0.7), rot: 0 })); break;
    case 'eagle': {
      if (enemies.filter(e => e.type === 'eagle').length >= 2) return false;
      enemies.push(enemyBase('eagle', sx, rand(70, 120), { hw: 42, hh: 38, dh: 66, spr: IMG.eagle, hp: 2, pts: 200, st: 'enter', hx: rand(160, W - 160), hy: rand(80, 150), tt: 0, dvx: 0, dvy: 0 })); Sound.fx.screech(); break;
    }
    case 'sheriff': {
      const free = covers.filter(c => !c.dead && !enemies.some(e => e.cover === c));
      if (!free.length) return false;
      const c = pick(free);
      enemies.push(enemyBase('sheriff', c.x, GROUND - c.h + 14, { hw: 27, hh: 56, dh: 84, spr: IMG.outfit_sheriff, hp: 3, pts: 250, cover: c, st: 'hidden', tt: rand(0.4, 1.6), rise: 0, exposed: false, shot: false })); break;
    }
    case 'rider': {
      if (enemies.some(e => e.type === 'rider')) return false;
      enemies.push(enemyBase('rider', sx, GROUND, { hw: 40, hh: 90, dh: 106, spr: IMG.cowboy_riding_horse, hp: 4, pts: 400, dir: -side, spd: 330, passes: 0, wait: 0 })); break;
    }
  }
  return true;
}
function weightedType(w) {
  const tot = Object.values(w).reduce((a, b) => a + b, 0); let r = Math.random() * tot;
  for (const k in w) { r -= w[k]; if (r <= 0) return k; } return Object.keys(w)[0];
}
function updateSpawner(dt) {
  const st = stage();
  S.spawnT -= dt; if (S.spawnT > 0) return;
  const minions = enemies.filter(e => e.type !== 'boss').length;
  const cap = S.boss ? 2 : st.maxAlive;
  if (minions >= cap) { S.spawnT = 0.4; return; }
  if (!S.boss && S.kills + minions >= st.quota) { S.spawnT = 0.4; return; }
  let types = st.types;
  if (S.boss) types = { weed: 3, eagle: 2 };
  for (let i = 0; i < 4; i++) if (spawn(weightedType(types))) break;
  S.spawnT = (S.boss ? 3.6 : st.interval) * rand(0.75, 1.25);
}

// ------------------------------------------------------------ player
function aimDir() {
  const mx = P.x + P.face * GUN_X, my = P.y - GUN_Y;
  if (mouse.active && S.t - mouse.t < 4) {
    const a = Math.atan2(mouse.y - my, mouse.x - mx);
    P.face = Math.cos(a) >= 0 ? 1 : -1; return a;
  }
  let base = P.face > 0 ? 0 : Math.PI, best = null, bd = 1e9;
  for (const e of enemies) {
    if (e.dead || (e.type === 'sheriff' && !e.exposed)) continue;
    const b = hb(e), cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2 - 4;
    const dx = cx - mx, dy = cy - my;
    if (dx * P.face <= 20 || Math.abs(dx) > 640) continue;
    let da = Math.atan2(dy, dx) - base; while (da > Math.PI) da -= 6.283; while (da < -Math.PI) da += 6.283;
    if (Math.abs(da) < 0.62 && Math.abs(dx) < bd) { bd = Math.abs(dx); best = da; }
  }
  return best === null ? base : base + best;
}
function shoot() {
  if (P.cool > 0 || P.reload > 0 || P.dead) return;
  if (P.ammo <= 0) { startReload(); return; }
  const a = aimDir(), mx = P.x + P.face * GUN_X, my = P.y - GUN_Y;
  bullets.push({ x: mx, y: my, vx: Math.cos(a) * 980, vy: Math.sin(a) * 980, life: 1.1, a });
  P.cool = P.rapid > 0 ? 0.11 : 0.2; P.shootAnim = 0.14; if (P.rapid <= 0) P.ammo--;
  Sound.fx.shoot(); shake(1.5);
  P.vx -= P.face * 20;
  burst(mx + Math.cos(a) * 14, my + Math.sin(a) * 14, 4, { min: 60, max: 200, colors: ['#fff6c0', '#ffb02e'], g: 0, l0: .06, l1: .14, s0: 3, s1: 6 });
  addP({ x: mx + Math.cos(a) * 10, y: my + Math.sin(a) * 10, type: 'flash', life: 0.06, size: 26, color: '#fff2c0' });
  if (P.ammo <= 0) startReload();
}
function startReload() { if (P.reload > 0 || P.ammo >= 6 || P.rapid > 0) return; P.reload = 0.85; Sound.fx.reload(); }
function throwBomb() {
  if (P.bombs <= 0 || P.dead) return;
  P.bombs--; Sound.fx.throw();
  let vx = P.face * 380, vy = -560;
  if (mouse.active && S.t - mouse.t < 4) { const dx = mouse.x - P.x; vx = clamp(dx * 1.05, -560, 560); }
  bombs.push({ x: P.x + P.face * 20, y: P.y - 110, vx, vy, t: 1.5, owner: 'player', rot: 0, bounce: 0 });
}
function updatePlayer(dt) {
  if (P.dead) {
    P.vy += G * dt; P.y += P.vy * dt; P.x += P.vx * dt; P.rot += dt * 7 * -P.face; return;
  }
  P.anim += dt; P.cool -= dt; P.shootAnim -= dt; P.inv -= dt; P.land -= dt; P.rapid -= dt;
  const dir = (I.right ? 1 : 0) - (I.left ? 1 : 0);
  const target = dir * 285;
  P.vx += (target - P.vx) * Math.min(1, dt * (P.ground ? 16 : 9));
  if (dir && !(mouse.active && S.t - mouse.t < 4)) P.face = dir;
  if (P.ground) P.coyote = 0.09; else P.coyote -= dt;
  if (I.jumpE) P.jbuf = 0.12; P.jbuf = (P.jbuf || 0) - dt;
  if (P.jbuf > 0 && P.coyote > 0) { P.vy = -835; P.ground = false; P.coyote = 0; P.jbuf = 0; Sound.fx.jump(); burst(P.x, P.y, 6, { min: 30, max: 120, colors: ['#d9b57a', '#c19a5a'], g: 100, l0: .25, l1: .5, s0: 3, s1: 6, up: -40 }); }
  if (!I.jump && P.vy < -250) P.vy += G * 1.4 * dt; // variable jump height
  const prevY = P.y;
  P.vy += G * dt; P.x += P.vx * dt; P.y += P.vy * dt;
  P.x = clamp(P.x, 28, W - 28);
  // landing on ground / crate tops
  let landed = false, floor = GROUND;
  if (P.vy >= 0) {
    for (const c of covers) {
      const top = GROUND - c.h;
      if (prevY <= top + 6 && P.y >= top && Math.abs(P.x - c.x) < c.w / 2 + 8) { floor = Math.min(floor, top); }
    }
  }
  if (P.y >= floor && P.vy >= 0) {
    if (!P.ground && P.vy > 300) { P.land = 0.14; Sound.fx.land(); burst(P.x, floor, 5, { min: 30, max: 110, colors: ['#d9b57a', '#c19a5a'], g: 80, l0: .2, l1: .4, s0: 3, s1: 5, up: -30 }); }
    P.y = floor; P.vy = 0; P.ground = true;
  } else if (P.y < floor - 1) {
    // walked off an edge?
    if (P.ground && P.y < GROUND - 1 && !covers.some(c => Math.abs(P.x - c.x) < c.w / 2 + 8 && Math.abs(P.y - (GROUND - c.h)) < 2)) P.ground = false;
    if (P.vy !== 0 && P.y < floor - 1) P.ground = false;
  }
  if (I.fire || I.fireE) shoot();
  if (I.reloadE) startReload();
  if (I.bombE) throwBomb();
  if (P.reload > 0) { P.reload -= dt; if (P.reload <= 0) P.ammo = 6; }
  if (P.rapid > 0 && P.ammo < 6) P.ammo = 6;
  if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) S.combo = 0; }
  if (S.faceT > 0 && !P.dead) { S.faceT -= dt; if (S.faceT <= 0) S.face = 'heroic'; }
}

// ------------------------------------------------------------ enemies
function enemyShoot(x, y, tx, ty, spd, o) {
  const a = Math.atan2(ty - y, tx - x);
  ebullets.push(Object.assign({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 4 }, o));
  Sound.fx.shoot();
}
function updateEnemy(e, dt) {
  e.t += dt; e.flash = Math.max(0, e.flash - dt * 6);
  const pb = hb(P);
  switch (e.type) {
    case 'snake': {
      const d = sign(P.x - e.x); e.vx += (d * e.spd - e.vx) * dt * 3; e.x += e.vx * dt; e.flip = e.vx > 0; e.coil += dt * 9;
      break;
    }
    case 'weed': {
      e.x += e.dir * e.spd * dt; e.hopT -= dt;
      if (e.y >= GROUND && e.hopT <= 0) { e.vy = -rand(300, 460); e.hopT = rand(0.5, 1.0); }
      e.vy += G * 0.7 * dt; e.y += e.vy * dt; if (e.y > GROUND) { e.y = GROUND; e.vy = 0; }
      e.rot += e.dir * dt * 3;
      if ((e.dir > 0 && e.x > W + 90) || (e.dir < 0 && e.x < -90)) e.gone = true;
      break;
    }
    case 'eagle': updateEagle(e, dt); break;
    case 'sheriff': updateSheriff(e, dt); break;
    case 'rider': {
      if (e.wait > 0) { e.wait -= dt; if (e.wait <= 0) { e.dir = -e.dir; e.x = e.dir > 0 ? -90 : W + 90; } break; }
      e.x += e.dir * e.spd * dt; e.flip = e.dir < 0;
      if (e.t % 0.3 < dt) burst(e.x - e.dir * 40, GROUND - 4, 2, { min: 20, max: 90, colors: ['#d9b57a', '#c19a5a'], g: -30, l0: .3, l1: .6, s0: 5, s1: 10 });
      if ((e.dir > 0 && e.x > W + 110) || (e.dir < 0 && e.x < -110)) { e.passes++; e.wait = 1.4; }
      break;
    }
    case 'boss': updateBoss(e, dt); break;
  }
  // contact with player
  if (e.dead || P.dead || e.type === 'sheriff') return;
  if (e.type === 'rider' && e.wait > 0) return;
  if (overlap(hb(e), pb)) {
    const stompable = e.type === 'snake' || e.type === 'weed' || e.type === 'rider';
    if (stompable && P.vy > 120 && P.y - 20 < e.y - e.hh * 0.55) {
      P.vy = -620; P.ground = false; shake(4); hitSpark(P.x, P.y);
      damage(e, 2);
    } else if (e.type === 'boss') {
      hurtPlayerBy(1, e.x);
    } else hurtPlayerBy(1, e.x);
  }
}
function updateEagle(e, dt) {
  e.flip = (e.st === 'dive' ? e.dvx : (e.hx - e.x)) < 0;
  switch (e.st) {
    case 'enter': {
      const dx = e.hx - e.x, dy = e.hy - e.y, d = Math.hypot(dx, dy);
      if (d < 14) { e.st = 'aim'; e.tt = 0; break; }
      e.x += dx / d * 250 * dt; e.y += dy / d * 250 * dt; break;
    }
    case 'aim': {
      e.tt += dt; e.y = e.hy + Math.sin(e.t * 22) * 2;
      if (e.tt > 0.7) {
        const tx = P.x, ty = P.y - 60, dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
        e.dvx = dx / d * 470; e.dvy = dy / d * 470; e.st = 'dive'; Sound.fx.screech();
      }
      break;
    }
    case 'dive': {
      e.x += e.dvx * dt; e.y += e.dvy * dt;
      if (e.y > GROUND - 12 || e.x < -80 || e.x > W + 80) { e.st = 'climb'; e.hx = rand(120, W - 120); e.hy = rand(80, 150); }
      break;
    }
    case 'climb': {
      e.y -= 340 * dt; e.x += (e.hx - e.x) * dt * 1.5;
      if (e.y <= e.hy + 5) { e.st = 'aim'; e.tt = 0; }
      break;
    }
  }
}
function updateSheriff(e, dt) {
  const c = e.cover;
  if (e.coverGone || !c || c.dead) {
    // cover destroyed: he's out in the open, dies
    if (!e.dead) { e.hp = 0; e.exposed = true; kill(e); }
    return;
  }
  e.x = c.x; const baseY = GROUND - c.h + 16;
  e.tt -= dt;
  switch (e.st) {
    case 'hidden': e.rise = Math.max(0, e.rise - dt * 4); if (e.tt <= 0) { e.st = 'rising'; e.tt = 0.3; } break;
    case 'rising': e.rise = Math.min(1, e.rise + dt * 4); if (e.tt <= 0) { e.st = 'aim'; e.tt = 0.75; e.shot = false; Sound.fx.warn(); } break;
    case 'aim': if (e.tt <= 0 && !e.shot) { e.shot = true; e.tt = 0.55; enemyShoot(e.x - sign(e.x - P.x) * 22, e.y - 62 - 10, P.x, P.y - 70, 300); e.shotFlash = 0.1; } else if (e.shot && e.tt <= 0) { e.st = 'lowering'; e.tt = 0.3; } break;
    case 'lowering': e.rise = Math.max(0, e.rise - dt * 4); if (e.tt <= 0) { e.st = 'hidden'; e.tt = rand(1.1, 2.6); } break;
  }
  e.exposed = e.rise > 0.55;
  e.y = baseY + (1 - e.rise) * 80;
  e.flip = P.x < e.x ? false : true;
  if (e.shotFlash > 0) e.shotFlash -= dt;
}

// ------------------------------------------------------------ boss
function spawnBoss() {
  S.bossReached = true;
  const b = enemyBase('boss', W + 220, GROUND + 18, { hw: 82, hh: 190, dh: 236, spr: IMG.outfit_bandit_hunter, hp: 60, max: 60, pts: 5000, st: 'enter', atkT: 2, pend: null, n: 0, phase: 1, bob: 0 });
  enemies.push(b); S.boss = b; S.bossIntroT = 2.4; Sound.fx.roar(); Sound.play('boss'); shake(8);
}
function lobDynamite(x0, y0, tx, owner) {
  const T = 1.05, g = 1300, ty = GROUND - 6;
  bombs.push({ x: x0, y: y0, vx: (tx - x0) / T, vy: (ty - y0 - 0.5 * g * T * T) / T, g, t: T, owner, rot: 0, tx, warn: true, bounce: 99 });
}
function updateBoss(e, dt) {
  e.bob += dt;
  if (e.hp < e.max / 2 && e.phase === 1) { e.phase = 2; e.pend = null; e.atkT = 0.8; Sound.fx.roar(); shake(10); floatText('ENRAGED!', e.x, GROUND - 230, '#ff6a4a', 34);
    dropPickup('badge', rand(120, 300), 40); dropPickup('bomb', rand(660, 840), 40); dropPickup('whiskey', rand(380, 560), 40); }
  if (e.st === 'enter') { e.x -= 190 * dt; if (e.x <= W - 170) { e.st = 'fight'; } return; }
  const want = clamp(P.x < W / 2 ? P.x + 380 : P.x - 380, 190, W - 150);
  const sp = e.phase === 2 ? 110 : 70;
  e.x += clamp(want - e.x, -sp * dt, sp * dt);
  e.flip = P.x > e.x;
  const gx = e.x + (e.flip ? 38 : -38), gy = GROUND - 20;
  if (e.pend) {
    e.pend.t -= dt;
    if (e.pend.t <= 0) {
      const k = e.pend.kind; e.pend = null;
      if (k === 'fan') {
        const n = e.phase === 2 ? 4 : 3, base = Math.atan2((P.y - 70) - gy, P.x - gx);
        for (let i = 0; i < n; i++) { const a = base + (i - (n - 1) / 2) * 0.2; ebullets.push({ x: gx, y: gy, vx: Math.cos(a) * 285, vy: Math.sin(a) * 285, life: 4 }); }
        Sound.fx.shoot(); shake(3);
      } else if (k === 'bomb') {
        const n = e.phase === 2 ? 3 : 1;
        for (let i = 0; i < n; i++) lobDynamite(gx, gy - 70, clamp(P.x + (i - (n - 1) / 2) * 150 + rand(-30, 30), 40, W - 40), 'enemy');
        Sound.fx.throw();
      } else if (k === 'summon') {
        spawn('eagle'); spawn('weed'); Sound.fx.screech();
      }
    }
  } else {
    e.atkT -= dt;
    if (e.atkT <= 0) {
      const seq = e.phase === 2 ? ['fan', 'bomb', 'summon', 'fan', 'bomb'] : ['fan', 'bomb', 'fan'];
      const kind = seq[e.n++ % seq.length];
      e.pend = { kind, t: kind === 'summon' ? 0.6 : 0.65 }; Sound.fx.warn();
      e.atkT = e.phase === 2 ? 2.1 : 2.9;
    }
  }
}
function bossDefeated() {
  S.state = 'bossdown'; S.endT = 0; S.timeScale = 0.3; shake(22);
  ebullets.length = 0;
  const b = S.boss;
  for (let i = 0; i < 8; i++) setTimeout(() => { burst(b.x + rand(-70, 70), GROUND - rand(20, 200), 14, { min: 80, max: 380, colors: ['#ff6a1a', '#ffb02e', '#fff'], g: 150, l0: .4, l1: .9, s0: 6, s1: 14 }); Sound.fx.boom(); }, i * 160);
  for (let i = 0; i < 26; i++) pickups.push({ k: 'coin', x: b.x + rand(-60, 60), y: GROUND - 150, vy: -rand(300, 700), vx: rand(-220, 220), life: 12, t: 0 });
  addScore(b.pts, b.x, GROUND - 240, true);
  corpses.push({ img: b.spr, x: b.x, y: GROUND - 110, h: b.dh, flip: b.flip, rot: 0, vr: 3, vx: 120, vy: -420, life: 3 });
  Sound.stop(); setFace('happy', 99);
}

// ------------------------------------------------------------ projectiles / pickups
function updateBullets(dt) {
  for (const b of bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > GROUND + 10) { b.life = 0; if (b.y > GROUND) hitSpark(b.x, GROUND); continue; }
    const pt = { l: b.x - 6, r: b.x + 6, t: b.y - 6, b: b.y + 6 };
    for (const e of enemies) {
      if (e.dead || (e.type === 'sheriff' && !e.exposed) || (e.type === 'rider' && e.wait > 0)) continue;
      if (overlap(hb(e), pt)) { if (damage(e, 1)) { hitSpark(b.x, b.y); b.life = 0; break; } }
    }
    if (b.life <= 0) continue;
    for (const c of covers) {
      if (c.k === 'tnt' && Math.abs(b.x - c.x) < c.w / 2 && b.y > GROUND - c.h && b.y < GROUND) { b.life = 0; hitSpark(b.x, b.y); blowTnt(c); break; }
    }
  }
  bullets = bullets.filter(b => b.life > 0);
  for (const b of ebullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.x < -30 || b.x > W + 30 || b.y < -30 || b.y > GROUND + 12) { b.life = 0; continue; }
    if (!P.dead && overlap({ l: b.x - 6, r: b.x + 6, t: b.y - 6, b: b.y + 6 }, hb(P))) { b.life = 0; hurtPlayerBy(1, b.x - sign(b.vx) * 10); hitSpark(b.x, b.y); }
  }
  ebullets = ebullets.filter(b => b.life > 0);
}
function updateBombs(dt) {
  for (const b of bombs) {
    b.vy += (b.g || 1500) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt; b.rot += dt * 9 * sign(b.vx);
    if (Math.random() < 0.6) addP({ x: b.x + (b.vx > 0 ? -8 : 8), y: b.y - 22, vx: rand(-30, 30), vy: rand(-60, -20), life: .3, size: rand(2, 4), color: pick(['#ffd54a', '#ff8a2a']), g: 0 });
    let boom = false;
    if (b.y >= GROUND - 4) { b.y = GROUND - 4; if (b.owner === 'enemy' || b.bounce >= 1) boom = true; else { b.vy *= -0.4; b.vx *= 0.6; b.bounce++; } }
    if (b.t <= 0) boom = true;
    if (b.owner === 'player') for (const e of enemies) {
      if (!e.dead && !(e.type === 'sheriff' && !e.exposed) && overlap(hb(e), { l: b.x - 10, r: b.x + 10, t: b.y - 10, b: b.y + 10 })) boom = true;
    }
    if (boom) { b.dead = true; explode(b.x, b.y, b.owner === 'enemy' ? 95 : 125, 10, b.owner === 'enemy', 8); }
  }
  bombs = bombs.filter(b => !b.dead);
}
function updatePickups(dt) {
  for (const p of pickups) {
    p.t += dt; p.life -= dt; p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.y > GROUND - 14) { p.y = GROUND - 14; p.vy *= -0.4; p.vx *= 0.7; if (Math.abs(p.vy) < 60) p.vy = 0; }
    p.x = clamp(p.x, 20, W - 20);
    if (!P.dead && Math.abs(p.x - P.x) < 40 && p.y > P.y - 140 && p.y < P.y + 10) {
      p.life = 0; Sound.fx[p.k === 'coin' ? 'coin' : 'pickup']();
      if (p.k === 'coin') { addScore(250, p.x, p.y - 10, true); }
      else if (p.k === 'badge') { P.hp = Math.min(P.maxHp, P.hp + 1); floatText('+1 HEALTH', p.x, p.y - 10, '#7dff9a'); }
      else if (p.k === 'whiskey') { P.rapid = 8; P.ammo = 6; P.reload = 0; floatText('FIREWATER!', p.x, p.y - 10, '#ffb02e'); setFace('angry', 2); }
      else if (p.k === 'bomb') { P.bombs = Math.min(3, P.bombs + 1); floatText('+DYNAMITE', p.x, p.y - 10, '#ff6a4a'); }
      burst(p.x, p.y, 8, { min: 60, max: 200, colors: ['#fff', '#ffe27a'], g: 100, l0: .2, l1: .5, type: 'star', s0: 3, s1: 6 });
    }
  }
  pickups = pickups.filter(p => p.life > 0);
}
function updateFx(dt) {
  for (const p of particles) { p.life -= dt; p.vy += p.g * dt; if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; } p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; }
  particles = particles.filter(p => p.life > 0);
  for (const t of texts) { t.life -= dt; t.y += t.vy * dt; }
  texts = texts.filter(t => t.life > 0);
  for (const c of corpses) { c.life -= dt; c.vy += 1700 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt; }
  corpses = corpses.filter(c => c.life > 0 && c.y < H + 300);
}

// ------------------------------------------------------------ flow
function togglePause(forcePause) {
  if (S.state === 'play') { S.state = 'paused'; for (const k in keys) keys[k] = false; }
  else if (S.state === 'paused' && !forcePause) S.state = 'play';
}
function resetStage(idx, skipWarm) {
  S.stageIdx = idx; const st = stage(); if (!skipWarm) S.bossReached = false;
  enemies = []; bullets = []; ebullets = []; bombs = []; pickups = []; corpses = []; particles = []; texts = [];
  covers = st.covers.map(makeCover);
  S.kills = skipWarm ? st.quota : 0; S.spawnT = 1.4; S.boss = null; S.combo = 0; S.comboT = 0; S.timeScale = 1; S.flashRed = 0;
  Object.assign(P, { x: W / 2, y: GROUND, vx: 0, vy: 0, inv: 1, ground: true, ammo: 6, reload: 0, cool: 0, rapid: 0, dead: false, rot: 0, shootAnim: 0 });
  S.state = 'intro'; S.introT = 2.6; setFace('heroic', 0);
  Sound.play(st.boss ? 'normal' : 'normal');
}
function newGame() {
  S.score = 0; S.stageScore = 0; S.newHi = false; P.hp = P.maxHp; P.bombs = 1;
  Sound.fx.start(); resetStage(0);
}
function retryStage() { S.score = S.stageScore; P.hp = P.maxHp; P.bombs = Math.max(1, P.bombs); Sound.fx.start(); resetStage(S.stageIdx, stage().boss && S.bossReached); }
function saveHi() { if (S.score > S.hi) { S.hi = S.score; S.newHi = true; try { localStorage.setItem('cs_hi', S.hi); } catch (e) {} } }
function stageClear() {
  S.state = 'clear'; S.clearT = 0; ebullets.length = 0; P.inv = 99; Sound.fx.clear(); setFace('happy', 99);
  for (const e of enemies) { if (e.dead) continue; e.dead = true; burst(e.x, e.y - e.hh / 2, 8, { colors: ['#fff', '#ffe27a'], type: 'star', g: 300 }); for (let i = 0; i < 3; i++) pickups.push({ k: 'coin', x: e.x, y: e.y - 40, vy: -rand(300, 500), vx: rand(-100, 100), life: 6, t: 0 }); }
  enemies = []; bombs = [];
}

function step(dt) {
  S.t += dt;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 40);
  if (S.flashRed > 0) S.flashRed -= dt;
  pollInput();
  if (window.__botTick) window.__botTick();
  switch (S.state) {
    case 'title': if (I.startE || I.fireE) newGame(); updateFx(dt); break;
    case 'intro':
      S.introT -= dt; updateFx(dt);
      if (S.introT <= 0) { S.state = 'play'; if (stage().boss) Sound.play('normal'); }
      break;
    case 'play': play(dt * S.timeScale); break;
    case 'bossdown': {
      S.endT += dt; const d = dt * S.timeScale; updateFx(d); updatePickups(d); updatePlayer(d);
      if (S.endT > 0.8) S.timeScale = Math.min(1, S.timeScale + dt * 0.5);
      if (S.endT > 4.2) { saveHi(); S.state = 'victory'; S.endT = 0; Sound.fx.win(); }
      break;
    }
    case 'clear': {
      S.clearT += dt; updateFx(dt); updatePickups(dt); updatePlayer(dt);
      if (S.clearT > 0.4 && !S.bonus) { S.bonus = true; const b = P.hp * 500; addScore(b, P.x, P.y - 160, true); floatText('HEALTH BONUS', P.x, P.y - 190, '#7dff9a'); }
      if (S.clearT > 3.2) { S.bonus = false; S.stageScore = S.score; P.hp = Math.min(P.maxHp, P.hp + 1); resetStage(S.stageIdx + 1); }
      break;
    }
    case 'gameover': S.endT += dt; updateFx(dt); if (S.endT > 0.8 && (I.startE || I.fireE)) retryStage(); break;
    case 'victory': S.endT += dt; updateFx(dt); if (S.endT > 1 && (I.startE || I.fireE)) newGame(); break;
    case 'paused': updateFx(0); break;
  }
}
function play(dt) {
  updatePlayer(dt);
  if (S.bossIntroT > 0) S.bossIntroT -= dt;
  const st = stage();
  updateSpawner(dt);
  for (const e of enemies) if (!e.dead) updateEnemy(e, dt);
  enemies = enemies.filter(e => !e.dead && !e.gone);
  updateBullets(dt); updateBombs(dt); updatePickups(dt); updateFx(dt);
  for (const c of covers) { /* idle */ }
  if (P.dead) {
    S.deadT += dt / Math.max(0.01, S.timeScale);
    if (S.deadT > 1.8) { S.timeScale = 1; saveHi(); S.state = 'gameover'; S.endT = 0; Sound.stop(); Sound.fx.over(); setFace('shocked', 99); }
    return;
  }
  if (!S.boss && S.kills >= st.quota) {
    if (st.boss) spawnBoss(); else stageClear();
  }
}

// ------------------------------------------------------------ rendering
function fadeBottom(img, frac) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'destination-out';
  const g = x.createLinearGradient(0, img.height * (1 - frac), 0, img.height);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = g; x.fillRect(0, img.height * (1 - frac), img.width, img.height * frac);
  return c;
}
function drawBG(idx) {
  const im = IMG[STAGES[idx].bg]; if (!im) return;
  const px = (P.x - W / 2) / W;
  ctx.drawImage(im, -40 - px * 36, -21, 1040, 583);
  const g = ctx.createLinearGradient(0, GROUND - 40, 0, H);
  g.addColorStop(0, 'rgba(30,14,4,0)'); g.addColorStop(1, 'rgba(30,14,4,.35)');
  ctx.fillStyle = g; ctx.fillRect(0, GROUND - 40, W, H);
}
function drawAmbience() {
  const t = S.t, id = S.stageIdx;
  ctx.save();
  if (id === 3) { // campfire flames and embers
    const fx = 440 - (P.x - W / 2) / W * 36, fy = 420;
    ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createRadialGradient(fx, fy - 40, 5, fx, fy - 40, 190 + Math.sin(t * 11) * 12);
    gl.addColorStop(0, 'rgba(255,140,40,.28)'); gl.addColorStop(1, 'rgba(255,120,20,0)'); ctx.fillStyle = gl; ctx.fillRect(fx - 220, fy - 260, 440, 340);
    for (let i = 0; i < 7; i++) {
      const x = fx + (i - 3) * 13, hh = 48 + Math.sin(t * 9 + i * 2.3) * 16 - Math.abs(i - 3) * 8, lean = Math.sin(t * 6 + i) * 9;
      ctx.fillStyle = 'rgba(255,' + (110 + (i % 3) * 45) + ',20,.28)';
      ctx.beginPath(); ctx.moveTo(x - 10, fy); ctx.quadraticCurveTo(x - 10, fy - hh * .5, x + lean, fy - hh); ctx.quadraticCurveTo(x + 12, fy - hh * .4, x + 10, fy); ctx.fill();
    }
    for (let i = 0; i < 22; i++) { const k = (t * (.25 + (i % 5) * .05) + i * .137) % 1; ctx.fillStyle = `rgba(255,190,80,${1 - k})`; ctx.fillRect(fx + Math.sin(i * 7 + t * 2) * (20 + k * 60), fy - 30 - k * 250, 3, 3); }
  } else { // drifting dust
    for (let i = 0; i < 26; i++) { const x = (i * 149 + t * (40 + (i % 4) * 22)) % (W + 60) - 30, y = 330 + (i * 47) % 160 + Math.sin(t * 2 + i) * 6; ctx.fillStyle = `rgba(245,215,160,${.22 + (i % 3) * .1})`; ctx.beginPath(); ctx.arc(x, y, 1.5 + (i % 3), 0, 7); ctx.fill(); }
  }
  ctx.restore();
}
function drawCover(c) {
  const d = COVER[c.k], img = IMG[d.img];
  spr(img, c.x, GROUND + 6, c.h, c.k === 'tnt' && Math.sin(S.t * 8) > 0.9 ? { flash: 0.25 } : {});
}
function drawEnemy(e) {
  const t = S.t;
  switch (e.type) {
    case 'snake': {
      shadow(e.x, GROUND + 2, 28);
      const near = Math.abs(P.x - e.x) < 130, lunge = near ? Math.max(0, Math.sin(S.t * 9 + e.coil)) : 0;
      ctx.save(); ctx.translate(e.x, e.y + 4); ctx.scale(1 + lunge * .12, 1 - lunge * .08);
      Rig.wave(ctx, e.spr, (e.flip ? 1 : -1) * lunge * 8, 0, e.dh, { flip: e.flip, flash: e.flash, white: whiteOf(e.spr) }, e.coil, 9);
      ctx.restore(); break;
    }
    case 'weed': {
      shadow(e.x, GROUND + 2, 36 - (GROUND - e.y) * 0.05, 0.25 * clamp(1 - (GROUND - e.y) / 250, 0.3, 1));
      const sq = clamp(1 + e.vy / 2500, 0.85, 1.15);
      spr(e.spr, e.x, e.y - e.dh / 2 + 4, e.dh, { ay: 0.5, rot: e.rot, sy: sq, sx: 2 - sq, flash: e.flash }); break;
    }
    case 'eagle': {
      shadow(e.x, GROUND + 2, 30, 0.15);
      const rot = e.st === 'dive' ? Math.atan2(e.dvy, Math.abs(e.dvx)) * 0.55 * (e.dvx < 0 ? -1 : 1) : 0;
      const dive = e.st === 'dive', w = Math.sin(e.t * (dive ? 26 : 13));
      const flap = dive ? -.55 + w * .08 : w * .55;
      Rig.draw(ctx, 'eagle', e.x, e.y - e.dh / 2 + (dive ? 0 : -w * 5), e.dh, { ay: 0.5, rot, flip: e.flip, flash: e.flash },
        { wingL: { rot: flap, sx: 1 - Math.abs(flap) * .18 }, wingR: { rot: -flap, sx: 1 - Math.abs(flap) * .18 }, body: { rot: w * .03 } });
      if (e.st === 'aim') { ctx.save(); ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 30); text('!', e.x, e.y - e.dh - 4, 30, { align: 'center', fill: '#ff5a3a' }); ctx.restore(); }
      break;
    }
    case 'rider': {
      if (e.wait > 0) break;
      shadow(e.x, GROUND + 4, 56);
      const b = Math.sin(t * 22);
      const g = e.t * 17, leg = o => ({ rot: Math.sin(g + o) * .36, dy: -Math.max(0, Math.cos(g + o)) * .04 });
      Rig.draw(ctx, 'cowboy_riding_horse', e.x, GROUND + 4 + Math.abs(b) * -6, e.dh, { flip: e.flip, rot: Math.sin(g) * 0.04, flash: e.flash },
        { hindA: leg(0), hindB: leg(1.2), foreA: leg(3.1), body: { rot: Math.sin(g) * .025 }, man: { rot: Math.sin(g * .5) * .04, dy: -Math.abs(Math.cos(g)) * .025 } }); break;
    }
    case 'boss': {
      shadow(e.x, GROUND + 6, 120, 0.3);
      const br = Math.sin(e.bob * 3);
      const wind = e.pend ? clamp(1 - e.pend.t / .65, 0, 1) : 0, rage = e.phase === 2 ? 1 : 0, walk = e.st === 'enter' ? 1 : 0;
      Rig.draw(ctx, 'outfit_bandit_hunter', e.x, e.y + br * 3 - Math.abs(Math.sin(e.t * 8)) * 7 * walk, e.dh, { flip: e.flip, flash: e.flash * .35 }, {
        torso: { rot: Math.sin(e.bob * 1.7) * .025 - wind * .05, sy: 1 + br * .016 },
        head: { rot: Math.sin(e.bob * 2.1) * .06 + wind * .10 + Math.sin(t * 40) * .02 * rage, dy: br * .006 },
        armL: { rot: -wind * .22 + br * .025, dy: -wind * .05 },
        armR: { rot: wind * .22 - br * .025, dy: -wind * .05 } });
      if (e.t % 0.12 < 0.017) addP({ x: e.x + rand(-80, 80), y: GROUND + 8, vx: rand(-30, 30), vy: rand(-40, -10), life: .5, size: rand(8, 16), color: '#b99a6a', g: -20, drag: 1 });
      if (e.pend) {
        ctx.save(); ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 30);
        const gx = e.x + (e.flip ? 38 : -38);
        const gr = ctx.createRadialGradient(gx, GROUND - 20, 2, gx, GROUND - 20, 46); gr.addColorStop(0, '#ff4a2a'); gr.addColorStop(1, 'rgba(255,74,42,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(gx, GROUND - 20, 46, 0, 7); ctx.fill(); ctx.restore();
        text('!', e.x, e.y - e.dh - 6, 44, { align: 'center', fill: '#ff4a2a' });
      }
      break;
    }
  }
}
function drawSheriff(e) {
  const kick = e.shotFlash > 0 ? e.shotFlash / .1 : 0, br = Math.sin(e.t * 3);
  Rig.draw(ctx, 'outfit_sheriff', e.x, e.y, e.dh, { flip: e.flip, flash: e.flash * .35 }, {
    torso: { rot: Math.sin(e.t * 2) * .02 - kick * .05, sy: 1 + br * .012 },
    head: { rot: e.st === 'aim' ? .06 : Math.sin(e.t * 4) * .09, dy: br * .006 },
    arm: { rot: (e.st === 'aim' ? -.10 : .04) - kick * .22 } });
  if (e.shotFlash > 0) { ctx.save(); ctx.fillStyle = '#fff2c0'; ctx.beginPath(); ctx.arc(e.x + (P.x < e.x ? -34 : 34), e.y - 38, 14, 0, 7); ctx.fill(); ctx.restore(); }
  if (e.st === 'aim' && !e.shot) { ctx.save(); ctx.globalAlpha = 0.6 + 0.4 * Math.sin(S.t * 30); text('!', e.x, e.y - e.dh - 2, 28, { align: 'center', fill: '#ff5a3a' }); ctx.restore(); }
}
function heroPose(speed, air, time, aim, recoil) {
  const pose = {}, br = Math.sin(time * 3);
  if (air) {
    const up = air < 0;
    pose.legL = { rot: up ? .42 : .16, dy: up ? -.045 : -.01 };
    pose.legR = { rot: up ? -.30 : -.20, dy: up ? -.02 : -.005 };
    pose.torso = { rot: up ? .03 : -.02 };
    pose.head = { rot: up ? -.08 : .07, dy: up ? 0 : -.008 };
  } else if (speed > .12) {
    const c = time * 15, a = Math.sin(c), lift = Math.cos(c);
    pose.legL = { rot: a * .30, dy: -Math.max(0, lift) * .06 };
    pose.legR = { rot: -a * .30, dy: -Math.max(0, -lift) * .06 };
    pose.torso = { rot: .06 + a * .03, dy: -Math.abs(a) * .012 };
    pose.head = { rot: -a * .05, dy: Math.abs(lift) * .008 };
  } else {
    pose.torso = { sy: 1 + br * .012 };
    pose.head = { rot: Math.sin(time * 1.3) * .045, dy: br * .004 };
  }
  pose.arm = { rot: aim + br * .025 - recoil * .45, dx: -recoil * .045 };
  return pose;
}
function drawPlayer() {
  let sx = 1, sy = 1, rot = 0, bob = 0, alpha;
  if (P.dead) rot = P.rot;
  else if (!P.ground) { if (P.vy < 0) { sx = 0.94; sy = 1.07; } else { sx = 1.04; sy = 0.96; } }
  else if (Math.abs(P.vx) > 40) { bob = -Math.abs(Math.sin(P.anim * 15)) * 5; rot = (P.vx / 285) * 0.06; }
  if (P.land > 0) { sy *= 0.92; sx *= 1.06; }
  if (P.shootAnim > 0) rot -= P.face * 0.07 * (P.shootAnim / 0.14);
  if (P.inv > 0 && !P.dead && P.inv < 50 && Math.floor(S.t * 20) % 2) alpha = 0.45;
  const gy = P.dead ? GROUND : floorBelow();
  shadow(P.x, gy + 2, 34 - Math.min(14, (gy - P.y) * 0.08), clamp(0.3 - (gy - P.y) / 700, 0.08, 0.3));
  let aim = 0;
  if (mouse.active && S.t - mouse.t < 4) aim = clamp(Math.atan2(mouse.y - (P.y - 106), Math.max(20, Math.abs(mouse.x - P.x))), -.55, .55) * .8;
  const recoil = P.shootAnim > 0 ? P.shootAnim / 0.14 : 0;
  if (P.reload > 0) aim = .45 + Math.sin(S.t * 30) * .12;
  if (NEW_HERO) {
    const mode = P.dead ? 'dead' : !P.ground ? (P.vy < 0 ? 'jump' : 'fall') : Math.abs(P.vx) > 40 ? 'run' : 'idle';
    const ang = mouse.active && S.t - mouse.t < 4 ? clamp(Math.atan2(mouse.y - (P.y - GUN_Y), Math.max(20, Math.abs(mouse.x - P.x))), -.9, .7) : 0;
    Toon.draw(ctx, P.x, P.y, 156, { flip: P.face < 0, rot: P.dead ? P.rot : 0, sx: P.land > 0 ? 1.06 : 1, sy: P.land > 0 ? .92 : 1, alpha },
      { mode, t: P.anim, aim: ang, recoil, reload: P.reload > 0 });
    return;
  }
  Rig.draw(ctx, 'main_hero', P.x, P.y + bob, 148, { flip: P.face < 0, rot, sx, sy, alpha, flash: P.rapid > 0 && Math.sin(S.t * 14) > 0.6 ? 0.18 : 0 },
    heroPose(Math.abs(P.vx) / 285, P.ground || P.dead ? 0 : Math.sign(P.vy) || 1, P.anim, aim, recoil));
}
function floorBelow() {
  let f = GROUND; for (const c of covers) if (Math.abs(P.x - c.x) < c.w / 2 + 8 && P.y <= GROUND - c.h + 6) f = Math.min(f, GROUND - c.h); return f;
}
function drawProjectiles() {
  ctx.save(); ctx.lineCap = 'round';
  for (const b of bullets) {
    ctx.strokeStyle = 'rgba(255,200,80,.5)'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.strokeStyle = '#fffbe0'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(b.x - b.vx * 0.014, b.y - b.vy * 0.014); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (const b of ebullets) {
    ctx.fillStyle = '#2a1608'; ctx.beginPath(); ctx.arc(b.x, b.y, 8, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff5a2a'; ctx.beginPath(); ctx.arc(b.x, b.y, 5.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(b.x - 1, b.y - 1, 2.2, 0, 7); ctx.fill();
  }
  ctx.restore();
  for (const b of bombs) {
    if (b.owner === 'enemy' && b.warn) {
      ctx.save(); const k = 0.5 + 0.5 * Math.sin(S.t * 18); ctx.globalAlpha = 0.35 + 0.3 * k;
      ctx.strokeStyle = '#ff4a2a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(b.tx, GROUND + 4, 95, 18, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,60,30,.15)'; ctx.fill(); ctx.restore();
    }
    spr(IMG.dynamite, b.x, b.y, 44, { ay: 0.5, rot: b.rot });
  }
}
function drawParticles() {
  for (const p of particles) {
    const k = clamp(p.life / p.max, 0, 1);
    ctx.save(); ctx.globalAlpha = p.type === 'ring' ? k : Math.min(1, k * 1.6);
    if (p.type === 'circle') { ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * k), 0, 7); ctx.fill(); }
    else if (p.type === 'star') {
      ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.beginPath();
      const s = p.size * (0.4 + k * 0.8);
      for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.4 : s * 1.2, a = i * Math.PI / 4; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#2a1608'; ctx.lineWidth = 1.2; ctx.stroke();
    } else if (p.type === 'ring') { ctx.strokeStyle = p.color; ctx.lineWidth = 6 * k + 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - k) + 8, 0, 7); ctx.stroke(); }
    else if (p.type === 'flash') { const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size); g.addColorStop(0, p.color); g.addColorStop(1, 'rgba(255,200,100,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  for (const t of texts) text(t.str, t.x, t.y, t.size, { align: 'center', fill: t.color, alpha: clamp(t.life / t.max * 2, 0, 1) });
}
function drawPickups() {
  const m = { coin: ['gold_coins_bag', 40], badge: ['sheriff_badge', 40], whiskey: ['whiskey_bottle', 46], bomb: ['dynamite', 44] };
  for (const p of pickups) {
    if (p.life < 2 && Math.floor(S.t * 12) % 2) continue;
    const [n, h] = m[p.k], bob = Math.sin(p.t * 5) * 3;
    ctx.save(); const g = ctx.createRadialGradient(p.x, p.y - h / 2, 2, p.x, p.y - h / 2, 34); g.addColorStop(0, 'rgba(255,240,170,.55)'); g.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y - h / 2, 34, 0, 7); ctx.fill(); ctx.restore();
    spr(IMG[n], p.x, p.y + bob, h, p.k === 'coin' ? { sx: Math.max(.15, Math.abs(Math.cos(p.t * 6))) } : { rot: Math.sin(p.t * 4) * .15 });
  }
}
function drawScene() {
  drawBG(S.stageIdx);
  drawAmbience();
  for (const e of enemies) if (e.type === 'sheriff') drawSheriff(e);
  for (const c of covers) drawCover(c);
  for (const e of enemies) if (e.type !== 'sheriff') drawEnemy(e);
  drawPickups();
  for (const c of corpses) spr(c.img, c.x, c.y, c.h, { ay: 0.5, rot: c.rot, flip: c.flip, flash: c.life > 1.4 ? 1 : 0, alpha: clamp(c.life * 2, 0, 1) });
  drawPlayer();
  drawProjectiles();
  drawParticles();
  if (mouse.active && S.state === 'play') {
    ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(mouse.x, mouse.y, 12, 0, 7); ctx.moveTo(mouse.x - 18, mouse.y); ctx.lineTo(mouse.x + 18, mouse.y); ctx.moveTo(mouse.x, mouse.y - 18); ctx.lineTo(mouse.x, mouse.y + 18); ctx.stroke(); ctx.restore();
  }
}
function vignette() {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 1.0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,4,0,.5)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function drawHUD() {
  // portrait + health + ammo
  panel(10, 10, 318, 92, 12);
  ctx.save(); ctx.beginPath(); ctx.arc(54, 56, 36, 0, 7); ctx.clip();
  ctx.fillStyle = '#d9b57a'; ctx.fillRect(10, 10, 90, 90);
  const f = IMG['expression_' + S.face] || IMG.expression_heroic;
  if (f) ctx.drawImage(f, 54 - 52, 56 - 52 * f.height / f.width + 14, 104, 104 * f.height / f.width);
  ctx.restore();
  ctx.strokeStyle = '#e6c27a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(54, 56, 36, 0, 7); ctx.stroke();
  for (let i = 0; i < P.maxHp; i++) spr(IMG.sheriff_badge, 118 + i * 38, 50, 34, { alpha: i < P.hp ? 1 : 0.25, ay: 1 });
  // cylinder
  for (let i = 0; i < 6; i++) {
    const full = P.reload > 0 ? (i < 6 * (1 - P.reload / 0.85)) : i < P.ammo;
    ctx.fillStyle = full ? (P.rapid > 0 ? '#ff9d3a' : '#ffe27a') : '#4a3426'; ctx.strokeStyle = '#2a1608'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(128 + i * 20, 76, 7, 0, 7); ctx.fill(); ctx.stroke();
  }
  spr(IMG.dynamite, 268, 94, 30); text('x' + P.bombs, 284, 90, 20);
  if (P.rapid > 0) text('FIREWATER ' + Math.ceil(P.rapid), 128, 96, 12, { lw: 3, fill: '#ffb02e' });
  // score
  text('SCORE', W / 2, 26, 15, { align: 'center', fill: '#e6c27a' });
  text(String(S.score).padStart(6, '0'), W / 2, 54, 34, { align: 'center' });
  if (S.combo >= 3) text('COMBO x' + Math.min(5, 1 + Math.floor(S.combo / 3)), W / 2, 78, 18, { align: 'center', fill: '#ff9d3a' });
  // stage + bounty
  const st = stage();
  text(st.name, W - 14, 70, 17, { align: 'right' });
  const prog = S.boss ? 1 : clamp(S.kills / st.quota, 0, 1);
  panel(W - 234, 78, 220, 18, 8, 0.8);
  ctx.fillStyle = '#c9402a'; ctx.beginPath(); ctx.roundRect(W - 231, 81, 214 * prog, 12, 5); ctx.fill();
  text(S.boss ? 'SHOWDOWN!' : `BOUNTY ${Math.min(S.kills, st.quota)}/${st.quota}`, W - 124, 92, 11, { align: 'center', lw: 3 });
  // icons
  ctx.save(); ctx.font = '700 24px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(58,36,22,.8)'; ctx.strokeStyle = '#e6c27a'; ctx.lineWidth = 2;
  for (const x of [892, 928]) { ctx.beginPath(); ctx.arc(x, 26, 17, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = '#f7e2b0'; ctx.font = '700 16px sans-serif';
  ctx.fillText(Sound.muted ? '\u2715' : '\u266A', 892, 27); ctx.fillText(S.state === 'paused' ? '\u25B6' : '\u275A\u275A', 928, 27);
  ctx.restore();
  // boss bar
  if (S.boss && !S.boss.dead) {
    const b = S.boss, w = 420, x = (W - w) / 2, y = H - 38;
    panel(x - 4, y - 4, w + 8, 24, 8, 0.85);
    ctx.fillStyle = '#7a1d12'; ctx.beginPath(); ctx.roundRect(x, y, w, 16, 5); ctx.fill();
    ctx.fillStyle = b.phase === 2 ? '#ff6a2a' : '#e8402a'; ctx.beginPath(); ctx.roundRect(x, y, Math.max(2, w * b.hp / b.max), 16, 5); ctx.fill();
    text('THE BANDIT HUNTER', W / 2, y - 10, 18, { align: 'center' });
  }
  if (S.flashRed > 0) { ctx.fillStyle = `rgba(200,20,10,${S.flashRed * 0.5})`; ctx.fillRect(0, 0, W, H); }
}
function dim(a) { ctx.fillStyle = `rgba(10,4,0,${a})`; ctx.fillRect(0, 0, W, H); }
function drawTitle() {
  drawBG(0); dim(0.28);
  const t = S.t;
  spr(IMG.wanted_poster, 855, 100, 215, { ay: 0, rot: Math.sin(t * 1.6) * 0.04 });
  ctx.save(); ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(855, 0); ctx.lineTo(855, 104); ctx.stroke(); ctx.restore();
  shadow(200, GROUND + 2, 70);
  const spin = Math.max(0, Math.sin(t * 1.1));
  Rig.draw(ctx, 'main_hero', 200, GROUND, 330, {}, heroPose(0, 0, t, -spin * spin * .35, 0));
  spr(IMG.cowboy_hat, 505, 96, 66, { ay: 1, rot: -0.2 + Math.sin(t * 2) * 0.03 });
  text('COWBOY', 505, 200, 92, { align: 'center', fill: '#f7e2b0', lw: 14 });
  text('SHOWDOWN', 505, 280, 62, { align: 'center', fill: '#ff9d3a', lw: 11 });
  text('Dust. Lead. Glory.', 505, 318, 22, { align: 'center', weight: 'normal' });
  if (Math.floor(t * 1.8) % 2 === 0) text(isTouch ? 'TAP TO START' : 'PRESS ENTER OR CLICK TO START', W / 2, 410, 28, { align: 'center' });
  const ctl = isTouch ? 'Use the on-screen buttons: move, jump, FIRE, TNT' : 'A / D move   W / Space jump   J or Click shoot   K dynamite   R reload   P pause   M mute';
  text(ctl, W / 2, 462, 15, { align: 'center', weight: 'normal', lw: 4 });
  text('Stomp snakes. Shoot the TNT. Beat the Bandit Hunter.', W / 2, 488, 15, { align: 'center', weight: 'normal', lw: 4 });
  text('HIGH SCORE ' + String(S.hi).padStart(6, '0'), W / 2, 520, 18, { align: 'center', fill: '#e6c27a' });
}
function banner(h, a) { ctx.fillStyle = `rgba(20,8,2,${a})`; ctx.fillRect(0, H / 2 - h / 2, W, h); ctx.fillStyle = '#e6c27a'; ctx.fillRect(0, H / 2 - h / 2, W, 3); ctx.fillRect(0, H / 2 + h / 2 - 3, W, 3); }
function drawOverlay() {
  const st = stage();
  if (S.state === 'intro') {
    const k = clamp(S.introT / 2.6, 0, 1), a = clamp(Math.min((1 - k) * 8, k * 5), 0, 1);
    ctx.save(); ctx.globalAlpha = a; banner(190, 0.82);
    text('STAGE ' + (S.stageIdx + 1), W / 2, H / 2 - 30, 26, { align: 'center', fill: '#e6c27a' });
    text(st.name, W / 2, H / 2 + 22, 50, { align: 'center' });
    text(st.tip, W / 2, H / 2 + 62, 20, { align: 'center', weight: 'normal', fill: '#ffe9b0' });
    ctx.restore();
  } else if (S.state === 'play' && S.bossIntroT > 0) {
    const a = clamp(S.bossIntroT * 2, 0, 1) * clamp((2.4 - S.bossIntroT) * 4, 0, 1);
    ctx.save(); ctx.globalAlpha = a; banner(120, 0.8);
    text('WANTED: THE BANDIT HUNTER', W / 2, H / 2 + 6, 44, { align: 'center', fill: '#ff6a4a' });
    text('Dead or alive!', W / 2, H / 2 + 40, 20, { align: 'center', weight: 'normal' });
    ctx.restore();
  } else if (S.state === 'clear') {
    const k = clamp(S.clearT * 4, 0, 1); ctx.save(); ctx.globalAlpha = k; banner(150, 0.75);
    text('BOUNTY COLLECTED!', W / 2, H / 2 + 6, 52, { align: 'center' });
    text('Health bonus +' + (P.hp * 500), W / 2, H / 2 + 44, 22, { align: 'center', fill: '#7dff9a', weight: 'normal' });
    ctx.restore();
  } else if (S.state === 'paused') {
    dim(0.6); text('PAUSED', W / 2, 250, 76, { align: 'center' });
    text(isTouch ? 'Tap anywhere to resume' : 'Press P or click to resume', W / 2, 296, 22, { align: 'center', weight: 'normal' });
  } else if (S.state === 'gameover') {
    dim(Math.min(0.72, S.endT)); const k = clamp(S.endT * 2, 0, 1);
    ctx.save(); ctx.globalAlpha = k;
    if (IMG.expression_shocked) spr(IMG.expression_shocked, W / 2, 210, 150, { ay: 1 });
    text("YOU'RE DEAD, PARTNER", W / 2, 290, 54, { align: 'center', fill: '#ff6a4a' });
    text('SCORE ' + String(S.score).padStart(6, '0') + (S.newHi ? '   NEW HIGH SCORE!' : '   BEST ' + S.hi), W / 2, 335, 24, { align: 'center' });
    if (S.endT > 0.8 && Math.floor(S.t * 2) % 2 === 0) text(isTouch ? 'TAP TO RETRY THE STAGE' : 'PRESS ENTER OR CLICK TO RETRY THE STAGE', W / 2, 400, 24, { align: 'center' });
    ctx.restore();
  } else if (S.state === 'victory') {
    dim(Math.min(0.62, S.endT * 0.6)); const k = clamp(S.endT * 2, 0, 1);
    ctx.save(); ctx.globalAlpha = k;
    if (IMG.expression_happy) spr(IMG.expression_happy, W / 2, 190, 140);
    text('SHOWDOWN WON!', W / 2, 272, 66, { align: 'center' });
    text('The town is safe, sheriff.', W / 2, 312, 24, { align: 'center', weight: 'normal' });
    text('FINAL SCORE ' + String(S.score).padStart(6, '0') + (S.newHi ? '  NEW HIGH SCORE!' : ''), W / 2, 360, 28, { align: 'center', fill: '#ffe27a' });
    if (S.endT > 1 && Math.floor(S.t * 2) % 2 === 0) text(isTouch ? 'TAP TO PLAY AGAIN' : 'PRESS ENTER OR CLICK TO PLAY AGAIN', W / 2, 424, 24, { align: 'center' });
    ctx.restore();
  }
}
function render() {
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (S.state === 'loading') return;
  ctx.save();
  if (S.shake > 0) ctx.translate(rand(-S.shake, S.shake), rand(-S.shake, S.shake));
  if (S.state === 'title') { drawTitle(); ctx.restore(); vignette(); return; }
  drawScene();
  ctx.restore();
  vignette();
  drawHUD();
  drawOverlay();
}

// ------------------------------------------------------------ bot (for ?bot / demo capture)
const params = new URLSearchParams(location.search);
if (params.has('bot')) {
  const god = params.get('bot') === 'god';
  let bombT = 0;
  window.__botTick = () => {
    for (const k of ['left', 'right', 'jump', 'fire', 'bomb']) botIn[k] = false;
    if (['title', 'gameover', 'victory'].includes(S.state)) { if (S.endT > 1.2 || S.state === 'title') latch.start = true; return; }
    if (S.state !== 'play') return;
    if (god) P.inv = Math.max(P.inv, 0.5);
    let tgt = null, bd = 1e9;
    for (const e of enemies) {
      if (e.dead || (e.type === 'sheriff' && !e.exposed) || (e.type === 'rider' && e.wait > 0)) continue;
      const d = Math.abs(e.x - P.x) - (e.type === 'boss' ? 300 : 0); if (d < bd) { bd = d; tgt = e; }
    }
    bombT -= 1 / 60;
    if (tgt) {
      mouse.active = true; mouse.t = S.t; mouse.x = tgt.x; mouse.y = tgt.y - tgt.hh * 0.5;
      botIn.fire = true;
      const dx = tgt.x - P.x, want = tgt.type === 'boss' ? 330 : 260;
      if (Math.abs(dx) < want - 40) { if (P.x < 90) botIn.right = true; else if (P.x > W - 90) botIn.left = true; else if (dx > 0) botIn.left = true; else botIn.right = true; }
      else if (Math.abs(dx) > want + 80) { if (dx > 0) botIn.right = true; else botIn.left = true; }
      const ground = tgt.type === 'snake' || tgt.type === 'weed' || tgt.type === 'rider';
      if (ground && Math.abs(dx) < 130 && P.ground) { botIn.jump = true; if (dx > 0) botIn.right = true; else botIn.left = true; }
      if ((tgt.type === 'boss' || bd < 110) && P.bombs > 0 && bombT <= 0 && Math.abs(dx) < 430) { botIn.bomb = true; bombT = 3; }
    }
    for (const b of ebullets) if (Math.abs(b.x - P.x) < 150 && Math.abs(b.y - (P.y - 60)) < 90 && P.ground) botIn.jump = true;
    for (const b of bombs) if (b.owner === 'enemy' && Math.abs(b.tx - P.x) < 130) { botIn.left = b.tx > P.x; botIn.right = !botIn.left; }
    if (!tgt && pickups.length) { const p = pickups[0]; if (p.x > P.x + 20) botIn.right = true; else if (p.x < P.x - 20) botIn.left = true; }
  };
}

// ------------------------------------------------------------ boot
const isTouch = (window.matchMedia && matchMedia('(pointer:coarse)').matches) || 'ontouchstart' in window;
const rotateEl = document.getElementById('rotate');
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  let w = vw, h = w * 9 / 16; if (h > vh) { h = vh; w = h * 16 / 9; }
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  if (isTouch) { touchEl.hidden = false; rotateEl.hidden = vw >= vh; }
}
window.addEventListener('resize', resize); window.addEventListener('orientationchange', resize);

let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
  let n = 0; while (acc >= 1 / 60 && n++ < 5) { step(1 / 60); acc -= 1 / 60; }
  render(); requestAnimationFrame(frame);
}
window.__CS = { step, S, P, get enemies() { return enemies; }, STAGES, resetStage, newGame, mouse };
resize();
Promise.race([loadAssets(), new Promise(r => setTimeout(r, 15000))]).then(() => {
  if (IMG.outfit_bandit_hunter) IMG.boss_fade = fadeBottom(IMG.outfit_bandit_hunter, 0.22);
  for (const k of Rig.keys) Rig.build(k, k === 'outfit_bandit_hunter' ? IMG.boss_fade : IMG[k]);
  document.getElementById('loading').remove();
  S.state = 'title'; last = performance.now();
  if (params.get('stage')) { newGame(); resetStage(+params.get('stage') - 1); }
  requestAnimationFrame(frame);
});
})();
