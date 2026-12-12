import { daysSince, status, hash, extractJSON, safeUrl, vennLayout, spotIn, daysToBirthday, daysToEvent, peopleICS, nameFromLinkedIn } from './lib.js';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const bdayText = b => { const d = daysToBirthday(b); return d === null ? '' : `${MONTHS[+b.slice(0, 2) - 1]} ${+b.slice(3)} · ${d === 0 ? 'today!' : d === 1 ? 'tomorrow' : `in ${d} days`}`; };
const inDays = d => d === 0 ? 'today!' : d === 1 ? 'tomorrow' : d === -1 ? 'yesterday' : d > 0 ? `in ${d} days` : `${-d} days ago`;
const evText = e => { const [y, m, d] = e.date.split('-'); return `${MONTHS[m - 1]} ${+d}${e.yearly ? ' every year' : `, ${y}`} · ${inDays(daysToEvent(e))}`; };
// Birthdays and card dates coming up within `within` days, soonest first.
const soonDates = (within = 30) => state.people.flatMap(p => [
  ...(daysToBirthday(p.birthday) !== null ? [{ p, what: 'Birthday', d: daysToBirthday(p.birthday), text: bdayText(p.birthday) }] : []),
  ...p.events.map(e => ({ p, what: e.what || 'Date', d: daysToEvent(e), text: evText(e) })),
]).filter(x => x.d !== null && x.d >= 0 && x.d <= within).sort((a, b) => a.d - b.d);

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KEY = 'peoplepark-v1';
const DEFAULT_MODEL = 'claude-opus-5-5';

const GROUPS = ['Family', 'Close friends', 'Friends from work', 'Work', 'School', 'Community', 'Other'];
const HUE = { 'Family': 18, 'Close friends': 275, 'Friends from work': 192, 'Work': 222, 'School': 46, 'Community': 330, 'Other': 160 };
const SKINS = ['#ffe0bd', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e'];
const HAIRC = ['#2b1b0e', '#4a2c17', '#8b5a2b', '#d4a55a', '#f0d890', '#b23a2a', '#666', '#e8e8e8', '#6a4bc4', '#2fb8a8', '#ff6fae'];
const CLOTHES = ['#ff7a59', '#4f9dde', '#5bbf6a', '#f2c230', '#b267d6', '#ef5d8f', '#38b2a8', '#3b3f5c', '#ffffff'];
const HAIRS = ['short', 'long', 'bun', 'spiky', 'curly', 'bald', 'afro', 'mohawk', 'pigtails', 'ponytail'];
const HATS = ['none', 'cap', 'beanie', 'crown', 'tophat', 'propeller', 'wizard', 'viking', 'catears', 'party', 'halo', 'headphones'];
const EYES = ['big', 'dot', 'happy', 'wink'];
const FACES = ['none', 'mustache', 'beard', 'freckles'];
const TOPS = ['tee', 'stripes', 'hoodie', 'suit', 'star'];
const PETS = ['none', 'dog', 'cat', 'duck', 'slime'];
const INK = '#2d2a32';

let state = JSON.parse(localStorage.getItem(KEY) || 'null') || { people: [], settings: { apiKey: '', model: DEFAULT_MODEL, about: '' } };
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const uid = () => Math.random().toString(36).slice(2, 10);

function randomLook(seed) {
  const h = hash(seed), pick = (a, n) => a[(h >>> n) % a.length];
  return { skin: pick(SKINS, 0), hair: pick(HAIRS, 3), hairColor: pick(HAIRC, 6), shirt: pick(CLOTHES, 9), pants: pick(['#3b3f5c', '#5a4632', '#2e5d8a', '#777'], 12), hat: (h >>> 15) % 3 === 0 ? pick(HATS.slice(1), 17) : 'none', glasses: (h >>> 20) % 4 === 0, ...extraLook(seed + '!') };
}
// Looks saved before eyes/faces/tops/pets existed get them from the person's id, so they stay the same every visit.
function extraLook(seed) {
  const h = hash(seed + 'x'), pick = (a, n) => a[(h >>> n) % a.length];
  return { eyes: pick(EYES, 0), face: (h >>> 4) % 3 ? 'none' : pick(FACES.slice(1), 6), top: pick(TOPS, 9), pet: (h >>> 13) % 4 ? 'none' : pick(PETS.slice(1), 16), shoes: pick(['#2d2a32', '#ffffff', '#ff5a3c', '#4f9dde', '#f2c230'], 19), hatColor: pick(CLOTHES, 22) };
}
const lookOf = p => ({ ...extraLook(p.id), ...p.look });
function newPerson(o = {}) {
  return { id: uid(), name: 'New friend', groups: ['Other'], knows: [], introducedBy: null, tags: [], company: '', title: '', linkedin: '', email: '', location: '', howMet: '', notes: '', nudgeDays: 30, lastContact: null, log: [], events: [], ...o, look: o.look || randomLook(o.name || uid()) };
}
// v1 people had a single `group`; now everyone has `groups` (a person can be in several circles).
function migrate(p) {
  if (!p.groups?.length) p.groups = [p.group || 'Other'];
  delete p.group; p.knows ||= []; p.introducedBy ??= null; p.events ||= []; return p;
}
state.people.forEach(migrate);
const byId = id => state.people.find(p => p.id === id);
const colorOf = (g, l = 80, a = 1) => `hsl(${HUE[g] ?? hash(g) % 360} 78% ${l}% / ${a})`;
const allGroups = () => [...new Set([...GROUPS, ...state.people.flatMap(p => p.groups)])];

// ---------- world layout & motion ----------
const cv = $('world'), panel = $('panel'); let ctx = cv.getContext('2d');
let sets = [], rt = new Map(), cam = { x: 0, y: 0, z: 1 }, selected = null, hover = null, filter = '';

function layout() {
  sets = vennLayout(state.people, GROUPS, sets);
  for (const p of state.people) {
    const s = spotIn(sets, p.groups), r = rt.get(p.id);
    if (!r) rt.set(p.id, { ...s, wait: Math.random() * 3, phase: Math.random() * 6, at: true });
    else Object.assign(r, { tx: s.x, ty: s.y, at: false }); // circles moved: walk to the new spot
  }
  for (const id of rt.keys()) if (!byId(id)) rt.delete(id);
  $('empty').style.display = state.people.length ? 'none' : '';
  updateReach();
}

function fit() {
  if (!sets.length) return;
  const x0 = Math.min(...sets.map(s => s.x - s.r)), x1 = Math.max(...sets.map(s => s.x + s.r));
  const y0 = Math.min(...sets.map(s => s.y - s.r)), y1 = Math.max(...sets.map(s => s.y + s.r));
  cam.z = Math.min(innerWidth / (x1 - x0 + 80), (innerHeight - 90) / (y1 - y0 + 80), 1.6);
  cam.x = (x0 + x1) / 2 - innerWidth / 2 / cam.z; cam.y = (y0 + y1) / 2 - (innerHeight + 70) / 2 / cam.z;
}

function update(dt) {
  for (const p of state.people) {
    const r = rt.get(p.id); if (!r || p === selected) continue;
    if (r.hopT > 0) r.hopT -= dt; else if (r.at && Math.random() < dt * .04) r.hopT = .5; // the odd happy hop while idle
    if (r.at) { if ((r.wait -= dt) <= 0) { const s = spotIn(sets, p.groups); r.tx = s.x; r.ty = s.y; r.at = false; } continue; }
    const dx = r.tx - r.x, dy = r.ty - r.y, d = Math.hypot(dx, dy), v = 28 * dt;
    if (d < v) { r.at = true; r.wait = 1 + Math.random() * 4; } else { r.x += dx / d * v; r.y += dy / d * v; r.phase += dt * 10; r.dir = Math.sign(dx) || r.dir; }
  }
}

// ---------- drawing ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

const ol = (w = 2.4) => { ctx.lineWidth = w; ctx.strokeStyle = INK; ctx.stroke(); }; // cartoon outline
const disc = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); };
const oval = (x, y, rx, ry, a = 0) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, a, 0, 7); };

// Grass tile with tufts and flowers, drawn once and repeated in world space so it pans with the park.
const grass = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 320; const g = c.getContext('2d');
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#7fcc75'; g.fillRect(0, 0, 320, 320);
  for (let i = 0; i < 14; i++) { g.fillStyle = "#84cf7a"; g.beginPath(); g.ellipse(rnd() * 320, rnd() * 320, 30 + rnd() * 40, 18 + rnd() * 20, 0, 0, 7); g.fill(); }
  g.lineCap = 'round'; g.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const x = rnd() * 320, y = rnd() * 320; g.strokeStyle = rnd() < .5 ? "#72c06b" : "#8fd685";
    g.beginPath(); g.moveTo(x - 3, y - 4); g.lineTo(x - 1, y + 2); g.moveTo(x + 1, y - 6); g.lineTo(x + 1, y + 2); g.moveTo(x + 4, y - 4); g.lineTo(x + 3, y + 2); g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const x = rnd() * 320, y = rnd() * 320; g.fillStyle = ['#fff', '#ffe066', '#ffb3d1'][i % 3];
    for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.26) * 3, y + Math.sin(k * 1.26) * 3, 2.2, 0, 7); g.fill(); }
    g.fillStyle = '#f2a900'; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill();
  }
  return c;
})();
cv.style.backgroundImage = `url(${grass.toDataURL()})`; // grass is the canvas's CSS background: filling it on the canvas cost ~65ms a frame in Chrome without GPU
// Without a GPU every pixel is drawn on the CPU, so draw at 1x there (less sharp on Retina, about twice as fast).
const noGPU = !document.createElement('canvas').getContext('webgl');

function tree(x, y, k) {
  ctx.fillStyle = '#0002'; oval(x, y + 2, 20, 6); ctx.fill();
  ctx.fillStyle = '#8a5a34'; rr(x - 5, y - 18, 10, 20, 3); ctx.fill(); ol(2);
  const leaf = ['#3f9b4b', '#4aa857', '#358a44'][k % 3];
  ctx.fillStyle = leaf; ctx.beginPath(); ctx.arc(x - 12, y - 26, 13, 0, 7); ctx.arc(x + 12, y - 26, 13, 0, 7); ctx.arc(x, y - 38, 16, 0, 7); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2.2; disc(x - 12, y - 26, 13); ctx.stroke(); disc(x + 12, y - 26, 13); ctx.stroke(); disc(x, y - 38, 16); ctx.stroke();
  ctx.fillStyle = leaf; ctx.beginPath(); ctx.arc(x - 12, y - 26, 11.8, 0, 7); ctx.arc(x + 12, y - 26, 11.8, 0, 7); ctx.arc(x, y - 38, 14.8, 0, 7); ctx.fill(); // hide inner outlines
  ctx.fillStyle = '#ffffff40'; oval(x - 5, y - 44, 6, 4, -.5); ctx.fill();
  if (k % 4 === 0) { ctx.fillStyle = '#ff5a5a'; for (const [ax, ay] of [[-10, -28], [8, -36], [12, -24]]) { disc(x + ax, y + ay, 2.6); ctx.fill(); } }
}

let signs = []; // where each circle's sign sits, for hit-free placement
function drawSets() {
  const cx = sets.reduce((t, s) => t + s.x, 0) / (sets.length || 1), cy = sets.reduce((t, s) => t + s.y, 0) / (sets.length || 1);
  signs = [];
  for (const s of sets) { // sign just outside the circle, facing away from the middle, clear of other circles and signs
    const out = sets.length > 1 && Math.hypot(s.x - cx, s.y - cy) > 20 ? Math.atan2(s.y - cy, s.x - cx) : -Math.PI / 2;
    let best;
    for (let i = 0; i < 24; i++) {
      const a = out + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, x = s.x + Math.cos(a) * (s.r + 26), y = s.y + Math.sin(a) * (s.r + 22);
      const bad = sets.filter(o => o !== s && Math.hypot(x - o.x, y - o.y) < o.r + 20).length + signs.filter(g => Math.abs(g.x - x) < 120 && Math.abs(g.y - y) < 36).length;
      if (!best || bad < best.bad) best = { s, x, y, bad };
      if (!bad) break;
    }
    signs.push(best);
  }
  const trees = [];
  for (const s of sets) { // trees just outside each circle, unless another circle or a sign is there
    const h = hash(s.g);
    for (let i = 0; i < 9; i++) {
      const a = ((h >>> (i * 3)) % 628) / 100 + i * .7, d = s.r + 44 + ((h >>> i) % 40), tx = s.x + Math.cos(a) * d, ty = s.y + Math.sin(a) * d;
      if (sets.some(o => Math.hypot(tx - o.x, ty - 28 - o.y) < o.r + 40) || signs.some(g => Math.hypot(tx - g.x, ty - g.y) < 90)) continue;
      trees.push([tx, ty, h + i]);
    }
  }
  trees.sort((a, b) => a[1] - b[1]).forEach(t => tree(...t));
  for (const s of sets) { ctx.fillStyle = colorOf(s.g, 82, .45); disc(s.x, s.y, s.r); ctx.fill(); }
  for (const s of sets) {
    ctx.strokeStyle = colorOf(s.g, 42, .9); ctx.lineWidth = 5; disc(s.x, s.y, s.r); ctx.stroke();
    ctx.strokeStyle = '#ffffffb0'; ctx.lineWidth = 2.5; ctx.setLineDash([3, 9]); disc(s.x, s.y, s.r - 7); ctx.stroke(); ctx.setLineDash([]);
  }
}
function drawSigns() { // drawn over people so circle names are always readable
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const { s, x, y } of signs) { // chunky game-style sign: colored name plate + count badge
    ctx.font = '800 17px ui-rounded, "SF Pro Rounded", system-ui'; const w = ctx.measureText(s.g).width + 26;
    ctx.fillStyle = INK; rr(x - w / 2, y - 14 + 4, w, 30, 10); ctx.fill();
    ctx.fillStyle = colorOf(s.g, 50); rr(x - w / 2, y - 14, w, 30, 10); ctx.fill(); ol(3);
    ctx.fillStyle = '#ffffff30'; rr(x - w / 2 + 4, y - 11, w - 8, 9, 5); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeStyle = colorOf(s.g, 28); ctx.lineJoin = 'round'; ctx.strokeText(s.g, x, y + 1); ctx.fillText(s.g, x, y + 1);
    ctx.fillStyle = '#fffdf7'; disc(x + w / 2, y - 12, 11); ctx.fill(); ol(2.5);
    ctx.fillStyle = INK; ctx.font = '800 12px ui-rounded, system-ui'; ctx.fillText(s.n, x + w / 2, y - 11.5);
  }
  ctx.textBaseline = 'alphabetic';
}

// Links show only for the person you hover or open, so the park stays readable. "Introduced by" is dashed gold.
function linked(p) {
  return new Set([...p.knows, p.introducedBy, ...state.people.filter(q => q.introducedBy === p.id).map(q => q.id)].filter(Boolean));
}
function drawLinks(focus) {
  if (!focus) return;
  const line = (a, b, intro) => {
    const ra = rt.get(a.id), rb = rt.get(b.id); if (!ra || !rb) return;
    ctx.lineCap = 'round'; ctx.setLineDash(intro ? [10, 8] : []);
    ctx.lineWidth = 7; ctx.strokeStyle = '#fffdf7cc'; ctx.beginPath(); ctx.moveTo(ra.x, ra.y - 30); ctx.lineTo(rb.x, rb.y - 30); ctx.stroke();
    ctx.lineWidth = 3.5; ctx.strokeStyle = intro ? '#e0a100' : INK; ctx.stroke();
  };
  for (const id of focus.knows) { const q = byId(id); if (q) line(focus, q, false); }
  const i = focus.introducedBy && byId(focus.introducedBy); if (i) line(i, focus, true);
  for (const q of state.people) if (q.introducedBy === focus.id) line(focus, q, true);
  ctx.setLineDash([]);
}

function drawPet(kind, x, t, seed, moving) {
  const b = moving ? Math.abs(Math.sin(t * 12 + seed)) * 3 : Math.sin(t * 3 + seed) * .8, y = -b;
  ctx.fillStyle = '#0002'; oval(x, 1, 9, 3); ctx.fill();
  if (kind === 'slime') {
    const sq = 1 + Math.sin(t * 6 + seed) * .08;
    ctx.fillStyle = '#7be36a'; ctx.beginPath(); ctx.ellipse(x, -6 * sq, 9 / sq, 8 * sq, 0, Math.PI, 0); ctx.lineTo(x + 9 / sq, 0); ctx.lineTo(x - 9 / sq, 0); ctx.closePath(); ctx.fill(); ol(2);
    ctx.fillStyle = '#fff8'; oval(x - 3, -10 * sq, 2.5, 1.6, -.4); ctx.fill();
    ctx.fillStyle = INK; disc(x - 3, -5, 1.4); ctx.fill(); disc(x + 3, -5, 1.4); ctx.fill(); return;
  }
  if (kind === 'duck') {
    ctx.fillStyle = '#ffd93b'; oval(x, y - 5, 8, 5.5); ctx.fill(); ol(2); disc(x + 5, y - 12, 4.5); ctx.fill(); ol(2);
    ctx.fillStyle = '#ff8c1a'; oval(x + 10, y - 11, 3, 1.6); ctx.fill(); ol(1.5);
    ctx.fillStyle = INK; disc(x + 6, y - 13, 1); ctx.fill(); return;
  }
  const fur = kind === 'dog' ? '#c98a4b' : '#8e8e9e', wag = Math.sin(t * (kind === 'dog' ? 18 : 3) + seed);
  ctx.strokeStyle = INK; ctx.lineWidth = 5.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 7, y - 7); ctx.quadraticCurveTo(x - 12, y - 10, x - 11 + wag * 2, y - 16); ctx.stroke();
  ctx.strokeStyle = fur; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = fur; oval(x, y - 6, 8, 5); ctx.fill(); ol(2);
  ctx.fillRect(x - 6, y - 3, 3, 4); ctx.fillRect(x + 3, y - 3, 3, 4);
  disc(x + 6, y - 12, 5.5); ctx.fill(); ol(2);
  if (kind === 'dog') { ctx.fillStyle = '#7a4a22'; oval(x + 3, y - 12, 2.5, 4.5, .4); ctx.fill(); ol(1.5); }
  else { ctx.fillStyle = fur; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + 6 + s * 5, y - 14); ctx.lineTo(x + 6 + s * 4, y - 21); ctx.lineTo(x + 6 + s * 1, y - 16); ctx.fill(); ol(1.5); } }
  ctx.fillStyle = INK; disc(x + 8, y - 13, 1.1); ctx.fill(); disc(x + 11, y - 11, 1.2); ctx.fill();
}

// Chibi characters: big heads, ink outlines, blinking, bouncing walk, and a wave when you point at them.
function drawPerson(p, x, y, phase = 0, moving = false, big = 1, hop = 0, wave = false, dir = 1) {
  const L = lookOf(p), st = status(p), t = performance.now() / 1000, seed = hash(p.id) % 1000;
  const step = moving ? Math.sin(phase) : 0, bounce = moving ? Math.abs(Math.cos(phase)) * 2.5 : (Math.sin(t * 2 + seed) + 1) * .6;
  ctx.save(); ctx.translate(x, y); ctx.scale(big, big); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = '#0003'; oval(0, 1, Math.max(8, 15 - hop * .5), 4.5); ctx.fill();
  if (L.pet !== 'none') drawPet(L.pet, -24 * (dir || 1), t, seed, moving);
  ctx.translate(0, -hop - bounce);
  // legs + shoes
  for (const [lx, s] of [[-4.5, step], [4.5, -step]]) {
    ctx.fillStyle = L.pants; rr(lx - 3.5 + s * 2.5, -15, 7, 12, 3); ctx.fill(); ol(2);
    ctx.fillStyle = L.shoes; oval(lx + s * 2.5 + 1, -2.5, 5, 3.2); ctx.fill(); ol(2);
  }
  // arms (drawn behind the body), the right one waves
  const arm = (sx, a) => {
    ctx.save(); ctx.translate(sx, -29); ctx.rotate(a);
    ctx.fillStyle = L.shirt; rr(-3, -2, 6, 13, 3); ctx.fill(); ol(2);
    ctx.fillStyle = L.skin; disc(0, 12, 3.6); ctx.fill(); ol(2); ctx.restore();
  };
  arm(-10, .25 + step * .6);
  arm(10, wave ? -2.6 + Math.sin(t * 14) * .45 : -.25 - step * .6);
  // body
  ctx.fillStyle = L.shirt; rr(-11, -33, 22, 21, 8); ctx.fill(); ol();
  ctx.save(); rr(-11, -33, 22, 21, 8); ctx.clip();
  const dark = L.shirt === '#ffffff' ? '#ccd' : '#0003';
  if (L.top === 'stripes') { ctx.fillStyle = '#ffffff90'; ctx.fillRect(-12, -27, 24, 3.5); ctx.fillRect(-12, -20, 24, 3.5); }
  if (L.top === 'hoodie') { ctx.fillStyle = dark; rr(-6, -21, 12, 6, 3); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-3, -32); ctx.lineTo(-3, -25); ctx.moveTo(3, -32); ctx.lineTo(3, -25); ctx.stroke(); }
  if (L.top === 'suit') { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-5, -34); ctx.lineTo(0, -24); ctx.lineTo(5, -34); ctx.fill(); ctx.fillStyle = '#e23b3b'; ctx.beginPath(); ctx.moveTo(-1.5, -31); ctx.lineTo(1.5, -31); ctx.lineTo(2.5, -21); ctx.lineTo(0, -18); ctx.lineTo(-2.5, -21); ctx.fill(); }
  if (L.top === 'star') { ctx.fillStyle = '#ffe066'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2.4 : 5.5; ctx.lineTo(Math.cos(a) * r, -23 + Math.sin(a) * r); } ctx.fill(); }
  if (L.top === 'tee') { ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -34, 5, .3, Math.PI - .3); ctx.stroke(); }
  ctx.restore();
  // head
  const hy = -50, R = 17, hc = L.hairColor, hat = L.hat;
  ctx.fillStyle = hc;
  if (L.hair === 'afro') { disc(0, hy - 5, R + 8); ctx.fill(); ol(); }
  if (L.hair === 'long') { rr(-R - 3, hy - 8, 2 * R + 6, R + 20, 11); ctx.fill(); ol(); }
  if (L.hair === 'pigtails') for (const s of [-1, 1]) { disc(s * (R + 5), hy + 5, 7.5); ctx.fill(); ol(); }
  if (L.hair === 'ponytail') { oval(R + 3, hy + 6, 6, 11, -.4); ctx.fill(); ol(); }
  ctx.fillStyle = L.skin; for (const s of [-1, 1]) { disc(s * (R - 1), hy + 3, 4.5); ctx.fill(); ol(2); }
  disc(0, hy, R); ctx.fill(); ol();
  // hair on top
  ctx.fillStyle = hc;
  const cap = () => { // hair cap with a little fringe
    ctx.beginPath(); ctx.arc(0, hy - 1, R + 1.5, Math.PI * .96, Math.PI * 2.04);
    ctx.quadraticCurveTo(R * .7, hy - 4, R * .35, hy - 8); ctx.quadraticCurveTo(R * .1, hy - 3, -R * .2, hy - 8);
    ctx.quadraticCurveTo(-R * .6, hy - 2, -R - 1.5, hy + 1); ctx.closePath(); ctx.fill(); ol();
  };
  if (['short', 'long', 'bun', 'spiky', 'pigtails', 'ponytail'].includes(L.hair) && !['tophat', 'wizard', 'viking', 'beanie'].includes(hat)) cap();
  if (L.hair === 'bun' && hat === 'none') { disc(0, hy - R - 5, 7.5); ctx.fill(); ol(); }
  if (L.hair === 'spiky' && hat === 'none') for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 6 - 5, hy - 12); ctx.lineTo(i * 6.5 + (i * 1.5), hy - 27 + Math.abs(i) * 3); ctx.lineTo(i * 6 + 5, hy - 12); ctx.closePath(); ctx.fill(); ol(2); }
  if (L.hair === 'spiky' && hat === 'none') cap();
  if ((L.hair === 'curly' || L.hair === 'afro') && !['tophat', 'wizard', 'viking', 'beanie'].includes(hat)) for (let i = 0; i < 7; i++) { const a = Math.PI * (1.05 + i * .15); disc(Math.cos(a) * (R - 1), hy - 2 + Math.sin(a) * (R - 1), 6); ctx.fill(); ol(2); }
  if ((L.hair === 'curly' || L.hair === 'afro') && !['tophat', 'wizard', 'viking', 'beanie'].includes(hat)) for (let i = 0; i < 7; i++) { const a = Math.PI * (1.05 + i * .15); disc(Math.cos(a) * (R - 1), hy - 2 + Math.sin(a) * (R - 1), 4.6); ctx.fill(); }
  if (L.hair === 'mohawk' && hat === 'none') { ctx.beginPath(); ctx.moveTo(-5, hy - R + 4); for (let i = 0; i < 5; i++) { ctx.lineTo(-6 + i * 3, hy - R - 12 - (i % 2) * 3); ctx.lineTo(-4.5 + i * 3, hy - R + 2); } ctx.lineTo(6, hy - R + 4); ctx.closePath(); ctx.fill(); ol(2); }
  if (L.hair === 'bald') { ctx.strokeStyle = '#ffffff90'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, hy, R - 4, Math.PI * 1.2, Math.PI * 1.45); ctx.stroke(); }
  // face
  const ey = hy + 3, blink = (t + seed * .37) % 4.2 < .13, sad = st === 'overdue';
  ctx.fillStyle = '#ff7aa255'; oval(-10, ey + 6, 3.5, 2.2); ctx.fill(); oval(10, ey + 6, 3.5, 2.2); ctx.fill();
  const eye = (ex, kind) => {
    ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = 2;
    if (blink || kind === 'happy') { ctx.beginPath(); kind === 'happy' && !blink ? ctx.arc(ex, ey + 1.5, 3, Math.PI * 1.15, Math.PI * 1.85) : (ctx.moveTo(ex - 3, ey), ctx.lineTo(ex + 3, ey)); ctx.stroke(); return; }
    if (kind === 'dot') { disc(ex, ey, 2.4); ctx.fill(); return; }
    ctx.fillStyle = '#fff'; oval(ex, ey, 3.8, 4.6); ctx.fill(); ol(1.6);
    ctx.fillStyle = INK; disc(ex + (dir || 1) * .8, ey + .6, 2.5); ctx.fill();
    ctx.fillStyle = '#fff'; disc(ex + (dir || 1) * .8 + 1, ey - .6, 1); ctx.fill();
  };
  eye(-6, L.eyes === 'wink' ? 'big' : L.eyes); eye(6, L.eyes === 'wink' ? 'happy' : L.eyes);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.beginPath(); // eyebrows: worried when overdue
  ctx.moveTo(-9, ey - 7 + (sad ? 1.5 : 0)); ctx.lineTo(-3.5, ey - 7.5 - (sad ? 1.5 : 0)); ctx.moveTo(9, ey - 7 + (sad ? 1.5 : 0)); ctx.lineTo(3.5, ey - 7.5 - (sad ? 1.5 : 0)); ctx.stroke();
  if (L.face === 'beard') { ctx.fillStyle = hc; ctx.beginPath(); ctx.arc(0, hy + 2, R - .5, Math.PI * .05, Math.PI * .95); ctx.quadraticCurveTo(0, hy + 9, R - 1, hy + 4); ctx.fill(); ol(2); }
  if (L.face === 'freckles') { ctx.fillStyle = '#b5653a90'; for (const s of [-1, 1]) for (const [fx, fy] of [[9, 4], [11.5, 6], [8, 7]]) { disc(s * fx, ey + fy, .9); ctx.fill(); } }
  const my = hy + 11;
  if (sad) { ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, my + 4, 3.5, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
  else if (st === 'soon') { ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-3, my); ctx.lineTo(3, my - .5); ctx.stroke(); }
  else if (seed % 3 === 0 || wave) { ctx.fillStyle = '#7a2a3a'; ctx.beginPath(); ctx.arc(0, my - 1, 4.5, 0, Math.PI); ctx.closePath(); ctx.fill(); ol(1.6); ctx.fillStyle = '#ff8fa3'; oval(0, my + 2, 2.4, 1.3); ctx.fill(); }
  else { ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, my - 2, 4, Math.PI * .15, Math.PI * .85); ctx.stroke(); }
  if (L.face === 'mustache') { ctx.fillStyle = hc; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 3.5, my - 3, 4, 2.2, s * .3, 0, 7); ctx.fill(); ol(1.5); } }
  if (L.glasses) { ctx.strokeStyle = INK; ctx.lineWidth = 2; disc(-6, ey, 5.2); ctx.stroke(); disc(6, ey, 5.2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-.8, ey); ctx.lineTo(.8, ey); ctx.stroke(); }
  // hats
  const top = hy - R, H = L.hatColor;
  if (hat === 'cap') { ctx.fillStyle = H; ctx.beginPath(); ctx.arc(0, hy - 4, R + 1, Math.PI, 0); ctx.closePath(); ctx.fill(); ol(); oval(dir * 14, hy - 4, 11, 3.5); ctx.fill(); ol(2); ctx.fillStyle = '#fff'; disc(0, top - 4, 2); ctx.fill(); }
  if (hat === 'beanie') { ctx.fillStyle = H; ctx.beginPath(); ctx.arc(0, hy - 3, R + 1.5, Math.PI, 0); ctx.closePath(); ctx.fill(); ol(); ctx.fillStyle = '#ffffff60'; rr(-R - 2, hy - 7, 2 * R + 4, 6, 3); ctx.fill(); ol(2); ctx.fillStyle = '#fff'; disc(0, top - 6, 5); ctx.fill(); ol(2); }
  if (hat === 'crown') { ctx.fillStyle = '#ffcc33'; ctx.beginPath(); ctx.moveTo(-11, top + 4); ctx.lineTo(-12, top - 10); ctx.lineTo(-6, top - 3); ctx.lineTo(0, top - 13); ctx.lineTo(6, top - 3); ctx.lineTo(12, top - 10); ctx.lineTo(11, top + 4); ctx.closePath(); ctx.fill(); ol(2); ctx.fillStyle = '#e23b5b'; disc(0, top - 1, 2); ctx.fill(); ctx.fillStyle = '#4f9dde'; disc(-7, top, 1.6); ctx.fill(); disc(7, top, 1.6); ctx.fill(); }
  if (hat === 'tophat') { ctx.fillStyle = '#26232b'; rr(-11, top - 18, 22, 22, 3); ctx.fill(); ol(); ctx.fillStyle = H; ctx.fillRect(-10, top - 2, 20, 4); oval(0, top + 4, R + 3, 4); ctx.fillStyle = '#26232b'; ctx.fill(); ol(2); }
  if (hat === 'propeller') {
    ctx.fillStyle = H; ctx.beginPath(); ctx.arc(0, hy - 4, R + 1, Math.PI, 0); ctx.closePath(); ctx.fill(); ol();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, top - 3); ctx.lineTo(0, top - 10); ctx.stroke();
    const w = Math.abs(Math.cos(t * 18 + seed)) * 13 + 2; ctx.fillStyle = '#ff5a5a'; oval(-w / 2, top - 11, w / 2, 2.5); ctx.fill(); ol(1.5); ctx.fillStyle = '#4f9dde'; oval(w / 2, top - 11, w / 2, 2.5); ctx.fill(); ol(1.5);
  }
  if (hat === 'wizard') {
    ctx.fillStyle = '#6a4bc4'; ctx.beginPath(); ctx.moveTo(-R + 1, top + 6); ctx.quadraticCurveTo(-4, top - 12, 4 + Math.sin(t * 2 + seed) * 2, top - 30); ctx.quadraticCurveTo(4, top - 10, R - 1, top + 6); ctx.closePath(); ctx.fill(); ol();
    oval(0, top + 6, R + 6, 4.5); ctx.fill(); ol(2); ctx.fillStyle = '#ffe066'; disc(-3, top - 4, 1.8); ctx.fill(); disc(3, top - 14, 1.3); ctx.fill();
  }
  if (hat === 'viking') {
    for (const s of [-1, 1]) { ctx.fillStyle = '#fff6dd'; ctx.beginPath(); ctx.moveTo(s * (R - 2), hy - 8); ctx.quadraticCurveTo(s * (R + 10), hy - 10, s * (R + 8), top - 12); ctx.quadraticCurveTo(s * (R + 4), hy - 14, s * (R - 6), hy - 12); ctx.closePath(); ctx.fill(); ol(2); }
    ctx.fillStyle = '#9aa3b5'; ctx.beginPath(); ctx.arc(0, hy - 3, R + 1.5, Math.PI, 0); ctx.closePath(); ctx.fill(); ol(); ctx.fillStyle = '#c9a227'; rr(-R - 2, hy - 7, 2 * R + 4, 5, 2); ctx.fill(); ol(2);
  }
  if (hat === 'catears') for (const s of [-1, 1]) { ctx.fillStyle = hc; ctx.beginPath(); ctx.moveTo(s * 5, top + 3); ctx.lineTo(s * 13, top - 10); ctx.lineTo(s * 15, top + 6); ctx.closePath(); ctx.fill(); ol(2); ctx.fillStyle = '#ff9ec0'; ctx.beginPath(); ctx.moveTo(s * 8, top + 3); ctx.lineTo(s * 12.5, top - 5); ctx.lineTo(s * 13.5, top + 4); ctx.fill(); }
  if (hat === 'party') {
    ctx.save(); ctx.translate(3, top + 2); ctx.rotate(.25);
    ctx.fillStyle = H; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(0, -22); ctx.lineTo(9, 0); ctx.closePath(); ctx.fill(); ol(2);
    ctx.fillStyle = '#fff9'; for (const k of [-6, -13]) { ctx.beginPath(); ctx.moveTo(k * .4, k); ctx.lineTo(-k * .4, k); ctx.lineTo(-k * .4 + 1.5, k + 2.5); ctx.lineTo(k * .4 - 1.5, k + 2.5); ctx.fill(); }
    ctx.fillStyle = '#ffe066'; disc(0, -23, 3.5); ctx.fill(); ol(1.5); ctx.restore();
  }
  if (hat === 'halo') { ctx.strokeStyle = '#ffd23b'; ctx.lineWidth = 3.5; ctx.shadowColor = '#fff3a0'; ctx.shadowBlur = 8; oval(0, top - 9 + Math.sin(t * 3 + seed) * 1.5, 11, 3.5); ctx.stroke(); ctx.shadowBlur = 0; }
  if (hat === 'headphones') { ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, hy, R + 2, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); ctx.strokeStyle = H; ctx.lineWidth = 2.5; ctx.stroke(); ctx.fillStyle = H; for (const s of [-1, 1]) { rr(s * (R + 1) - 4, hy - 3, 8, 12, 4); ctx.fill(); ol(2); } }
  const bd = daysToBirthday(p.birthday);
  if (bd !== null && bd <= 7) { // balloon on a string for a birthday this week; it bobs and gets a cake on the day
    const by = top - 22 + Math.sin(t * 2.5 + seed) * 2.5;
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-12, -20); ctx.quadraticCurveTo(-26, -40, -24, by + 10); ctx.stroke();
    ctx.fillStyle = bd === 0 ? '#ff4f9a' : '#ffb23e'; oval(-24, by, 8, 10); ctx.fill(); ol(2); ctx.fillStyle = '#fff8'; oval(-27, by - 4, 2, 3, .3); ctx.fill();
    if (bd === 0) { ctx.font = '18px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🎂', 22, -6); }
  }
  if (st !== 'ok') { // speech bubble: "!" overdue (it bounces), "…" due soon
    const bx = 19, byy = top - 10 + (sad ? -Math.abs(Math.sin(t * 4 + seed)) * 3 : 0);
    ctx.fillStyle = sad ? '#ff5a3c' : '#fff';
    ctx.beginPath(); ctx.arc(bx, byy, 10, 0, 7); ctx.moveTo(bx - 7, byy + 5); ctx.lineTo(bx - 11, byy + 13); ctx.lineTo(bx - 2, byy + 8); ctx.fill(); ol(2.2);
    ctx.fillStyle = sad ? '#ff5a3c' : '#fff'; disc(bx, byy, 8.8); ctx.fill();
    ctx.fillStyle = sad ? '#fff' : INK; ctx.font = '900 14px ui-rounded, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(sad ? '!' : '…', bx, byy + 1); ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

function draw() {
  const dpr = noGPU ? 1 : devicePixelRatio || 1;
  if (cv.width !== innerWidth * dpr) { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
  ctx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, -cam.x * cam.z * dpr, -cam.y * cam.z * dpr);
  ctx.clearRect(cam.x, cam.y, innerWidth / cam.z, innerHeight / cam.z);
  cv.style.backgroundSize = `${320 * cam.z}px`; cv.style.backgroundPosition = `${-cam.x * cam.z}px ${-cam.y * cam.z}px`;
  drawSets();
  const focus = selected || hover, near = selected && linked(selected);
  drawLinks(focus);
  const f = filter.toLowerCase(), names = state.people.length <= 60 || cam.z > 1.1;
  const vx = cam.x - 60, vy = cam.y - 40, vw = innerWidth / cam.z + 120, vh = innerHeight / cam.z + 140; // skip people off screen
  const list = state.people.filter(p => { const r = rt.get(p.id); return r && r.x > vx && r.x < vx + vw && r.y > vy && r.y < vy + vh; }).sort((a, b) => rt.get(a.id).y - rt.get(b.id).y);
  for (const p of list) {
    const r = rt.get(p.id), match = !f || [p.name, p.company, p.location, ...p.tags, ...p.groups].join(' ').toLowerCase().includes(f);
    ctx.globalAlpha = !match ? .2 : near && p !== selected && !near.has(p.id) ? .4 : 1; // opening someone fades people they aren't linked to
    if (picks.has(p.id)) { ctx.fillStyle = '#5bbf6a'; oval(r.x, r.y + 2, 24, 8); ctx.fill(); }
    if (p === selected) { ctx.strokeStyle = '#ff7a59'; ctx.lineWidth = 4; oval(r.x, r.y + 2, 22, 7.5); ctx.stroke(); }
    const hop = r.hopT > 0 ? Math.sin((1 - r.hopT / .5) * Math.PI) * 12 : 0;
    drawPerson(p, r.x, r.y, r.phase, !r.at && p !== selected, 1, hop, p === hover || p === selected, r.dir || 1);
  }
  for (const p of list) { // names in a second pass so a neighbor never covers them
    const r = rt.get(p.id), match = !f || [p.name, p.company, p.location, ...p.tags, ...p.groups].join(' ').toLowerCase().includes(f);
    ctx.globalAlpha = !match ? .2 : near && p !== selected && !near.has(p.id) ? .4 : 1;
    if (names || p === hover || p === selected || (f && match)) {
      ctx.font = '800 11px ui-rounded, "SF Pro Rounded", system-ui'; ctx.textAlign = 'center'; const w = ctx.measureText(p.name).width + 12;
      ctx.fillStyle = p === selected ? '#ff7a59' : '#fffdf7'; rr(r.x - w / 2, r.y + 8, w, 17, 8.5); ctx.fill(); ol(1.8);
      ctx.fillStyle = p === selected ? '#fff' : INK; ctx.fillText(p.name, r.x, r.y + 20.5);
    }
  }
  ctx.globalAlpha = 1;
  drawSigns();
}

let last = performance.now();
(function frame(t) { update(Math.min(.05, (t - last) / 1000)); last = t; draw(); portrait(); requestAnimationFrame(frame); })(last);

// ---------- input: pan, zoom, click ----------
const toWorld = (sx, sy) => ({ x: sx / cam.z + cam.x, y: sy / cam.z + cam.y });
function hit(sx, sy) {
  const w = toWorld(sx, sy);
  return state.people.filter(p => { const r = rt.get(p.id); return r && Math.abs(w.x - r.x) < 20 && w.y > r.y - 72 && w.y < r.y + 24; })
    .sort((a, b) => rt.get(b.id).y - rt.get(a.id).y)[0] || null;
}
let drag = null;
cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', e => {
  if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 5) drag.moved = true; cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; }
  hover = hit(e.clientX, e.clientY); cv.style.cursor = hover ? 'pointer' : drag?.moved ? 'grabbing' : 'grab';
});
cv.addEventListener('pointerup', e => {
  if (drag && !drag.moved) {
    const p = hit(e.clientX, e.clientY);
    if (picking || (e.shiftKey && p)) { if (p) togglePick(p); }
    else select(p);
  }
  drag = null;
});

// ---------- Link people: pick several, then link them all or put them in a circle ----------
let picking = false; const picks = new Set();
function togglePick(p) { picks.has(p.id) ? picks.delete(p.id) : picks.add(p.id); showPicks(); }
function showPicks() {
  picking = true; selected = null;
  const ps = [...picks].map(byId).filter(Boolean), n = ps.length;
  panel.innerHTML = `<button class="x" data-pick="done">×</button><h2>Link people</h2>
    <p class="muted">Click people in the park to pick them (or shift-click anytime), or type names below.</p>
    <div>${ps.map(q => `<span class="chip on">${esc(q.name)} <b data-unpick="${q.id}">×</b></span>`).join('') || '<span class="muted">Nobody picked yet</span>'}</div>
    <input id="pickName" list="pickNames" placeholder="+ Add by name (commas for several)" style="margin-top:6px">
    <datalist id="pickNames">${state.people.map(q => `<option value="${esc(q.name)}">`).join('')}</datalist>
    <div style="margin-top:12px;display:grid;gap:8px">
      <button class="hot" data-pick="all" ${n < 2 ? 'disabled' : ''}>Everyone knows each other${n > 1 ? ` (${n * (n - 1) / 2} links)` : ''}</button>
      <div class="row"><input id="pickCircle" list="circles" placeholder="Circle, e.g. UCSD Rowing"><button data-pick="circle" style="flex:0;white-space:nowrap" ${n ? '' : 'disabled'}>Add all to circle</button></div>
      <datalist id="circles">${allGroups().map(g => `<option value="${esc(g)}">`).join('')}</datalist>
      <button data-pick="unlink" ${n < 2 ? 'disabled' : ''}>Remove links between them</button>
      <button data-pick="clear">Clear picks</button>
    </div>`;
  panel.classList.add('open');
}
$('linkMode').onclick = () => picking ? endPicks() : showPicks();
function endPicks() { picking = false; picks.clear(); select(null); }
panel.addEventListener('change', e => {
  if (e.target.id !== 'pickName') return;
  e.target.value.split(',').forEach(v => { const q = resolveName(v); if (q) picks.add(q.id); });
  showPicks();
});
panel.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pickName') e.target.blur(); });
panel.addEventListener('click', e => {
  const a = e.target.dataset.pick, un = e.target.dataset.unpick;
  if (un) { picks.delete(un); return showPicks(); }
  if (!a) return;
  const ps = [...picks].map(byId).filter(Boolean);
  if (a === 'done') return endPicks();
  if (a === 'clear') { picks.clear(); return showPicks(); }
  if (a === 'all' || a === 'unlink') {
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) link(ps[i], ps[j], a === 'all');
    save(); toast(a === 'all' ? `Linked ${ps.length} people to each other` : `Removed links between ${ps.length} people`);
  }
  if (a === 'circle') {
    const g = panel.querySelector('#pickCircle').value.trim(); if (!g) return toast('Type a circle name first');
    ps.forEach(p => { if (!p.groups.includes(g)) p.groups = [...p.groups.filter(x => x !== 'Other'), g]; });
    save(); layout(); toast(`Added ${ps.length} people to ${g}`);
  }
  showPicks();
});
cv.addEventListener('wheel', e => {
  e.preventDefault(); const before = toWorld(e.clientX, e.clientY);
  cam.z = Math.min(4, Math.max(.15, cam.z * Math.exp(-e.deltaY * .0015)));
  cam.x = before.x - e.clientX / cam.z; cam.y = before.y - e.clientY / cam.z;
}, { passive: false });
addEventListener('resize', fit);

// ---------- person panel ----------
function focusOn(p) { const r = rt.get(p.id); if (r) { cam.z = Math.max(cam.z, 1.4); cam.x = r.x - (innerWidth - 360) / 2 / cam.z; cam.y = r.y - innerHeight / 2 / cam.z; } }

function ago(iso) { const d = daysSince(iso); return d === Infinity ? 'never logged' : d === 0 ? 'today' : `${d} day${d > 1 ? 's' : ''} ago`; }
const opts = (arr, v) => arr.map(a => `<option ${a === v ? 'selected' : ''}>${esc(a)}</option>`).join('');

function select(p) {
  picking = false; picks.clear(); // opening a card or closing the panel ends Link people
  selected = p;
  if (!p) { panel.classList.remove('open'); return; }
  const st = status(p), li = safeUrl(p.linkedin), L = lookOf(p);
  panel.innerHTML = `
    <button class="x" data-act="close">×</button>
    <canvas id="portrait" width="200" height="200" style="width:100px;height:100px;float:left;margin:-8px 8px 0 -8px"></canvas>
    <h2>${esc(p.name)}</h2>
    <div class="muted">${esc([p.title, p.company].filter(Boolean).join(' @ '))}</div>
    <div style="clear:both;margin:10px 0">
      <span class="badge ${st}">${st === 'overdue' ? 'Reach out!' : st === 'soon' ? 'Due soon' : 'All good'}</span>
      <span class="muted">Last reached out: ${ago(p.lastContact)}</span>
    </div>
    <div class="row">
      <button class="hot" data-act="reached">I reached out today</button>
      ${li ? `<a class="btn" href="${esc(li)}" target="_blank" rel="noopener" style="flex:0">LinkedIn</a>` : ''}
      ${p.email ? `<a class="btn" href="mailto:${esc(p.email)}" style="flex:0">Email</a>` : ''}
    </div>
    <label>Name</label><input data-f="name" value="${esc(p.name)}">
    <label>Birthday ${p.birthday ? `<span style="text-transform:none">· ${esc(bdayText(p.birthday))}</span>` : ''}</label>
    <div class="row"><select data-bday="m"><option value="">Month</option>${MONTHS.map((m, i) => `<option value="${String(i + 1).padStart(2, '0')}" ${p.birthday?.slice(0, 2) == String(i + 1).padStart(2, '0') ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <input data-bday="d" type="number" min="1" max="31" placeholder="Day" value="${p.birthday ? +p.birthday.slice(3) : ''}"></div>
    <label>Dates to remember</label>
    <div>${[...p.events].sort((a, b) => { const k = e => daysToEvent(e) >= 0 ? daysToEvent(e) : 1e6 - daysToEvent(e); return k(a) - k(b); }).map(e => `<div class="muted" style="${daysToEvent(e) < 0 ? 'opacity:.6' : ''}"><b style="color:var(--ink)">${esc(e.what || 'Date')}</b> · ${esc(evText(e))} <b data-unevent="${e.id}" style="cursor:pointer">×</b></div>`).join('') || '<span class="muted">None yet</span>'}</div>
    <div class="row" style="margin-top:4px"><input id="evWhat" placeholder="What, e.g. Final round at Clay"><input id="evDate" type="date" style="flex:0"></div>
    <div class="row" style="align-items:center"><label style="margin:0"><input type="checkbox" id="evYearly"> Every year</label><button data-act="addEvent" style="flex:0;white-space:nowrap">Add date</button></div>
    <label>Circles (how you know them — pick all that fit)</label>
    <div>${allGroups().map(g => `<span class="chip ${p.groups.includes(g) ? 'on' : ''}" data-group="${esc(g)}" style="--c:${colorOf(g)}">${esc(g)}</span>`).join('')}</div>
    <input id="newCircle" placeholder="+ New circle (e.g. UCSD Rowing), press Enter" style="margin-top:6px">
    <label>Knows</label>
    <div>${p.knows.map(byId).filter(Boolean).map(q => `<span class="chip on" data-go="${q.id}">${esc(q.name)} <b data-unknow="${q.id}">×</b></span>`).join('') || '<span class="muted">Nobody linked yet</span>'}</div>
    <input id="addKnows" list="names" placeholder="+ Add people they know (commas for several)">
    <label>Introduced to you by</label>
    ${p.introducedBy && byId(p.introducedBy) ? `<span class="chip on" data-go="${p.introducedBy}">${esc(byId(p.introducedBy).name)} <b data-unintro>×</b></span>` : `<input id="setIntro" list="names" placeholder="Who introduced you?">`}
    ${(() => { const kids = state.people.filter(q => q.introducedBy === p.id); return kids.length ? `<label>Introduced you to</label><div>${kids.map(q => `<span class="chip" data-go="${q.id}">${esc(q.name)}</span>`).join('')}</div>` : ''; })()}
    <datalist id="names">${state.people.filter(q => q !== p).map(q => `<option value="${esc(q.name)}">`).join('')}</datalist>
    <label>Story (how you met, what you share)</label><textarea data-f="howMet" rows="2">${esc(p.howMet)}</textarea>
    <label>Tags (comma separated)</label><input data-f="tags" value="${esc(p.tags.join(', '))}">
    <label>Check in every … days (0 = never)</label><input data-f="nudgeDays" type="number" min="0" value="${p.nudgeDays || 0}">
    <div class="row"><div><label>Title</label><input data-f="title" value="${esc(p.title)}"></div><div><label>Company</label><input data-f="company" value="${esc(p.company)}"></div></div>
    <label>LinkedIn URL</label><input data-f="linkedin" value="${esc(p.linkedin)}" placeholder="Paste https://www.linkedin.com/in/… to fill in the rest">
    ${li ? `<div class="row" style="margin-top:4px;align-items:center"><button data-act="lookup" style="flex:0;white-space:nowrap">Fill in title &amp; company</button><span id="liStatus" class="muted"></span></div>` : ''}
    <label>Location</label><div class="row"><input data-f="location" value="${esc(p.location || "")}" placeholder="City, e.g. New York, NY">${p.location ? `<a class="btn" href="https://www.google.com/maps/search/${encodeURIComponent(p.location)}" target="_blank" rel="noopener" style="flex:0">Map</a>` : ""}</div>
    <label>Email</label><input data-f="email" value="${esc(p.email)}">
    <label>Notes</label><textarea data-f="notes" rows="3">${esc(p.notes)}</textarea>
    <h3 style="margin:16px 0 0">Customize</h3>
    <div class="row">
      <div><label>Skin</label><input type="color" data-look="skin" value="${L.skin}"></div>
      <div><label>Hair color</label><input type="color" data-look="hairColor" value="${L.hairColor}"></div>
    </div>
    <div class="row">
      <div><label>Shirt</label><input type="color" data-look="shirt" value="${L.shirt}"></div>
      <div><label>Pants</label><input type="color" data-look="pants" value="${L.pants}"></div>
    </div>
    <div class="row">
      <div><label>Shoes</label><input type="color" data-look="shoes" value="${L.shoes}"></div>
      <div><label>Hat color</label><input type="color" data-look="hatColor" value="${L.hatColor}"></div>
    </div>
    <div class="row">
      <div><label>Hair</label><select data-look="hair">${opts(HAIRS, L.hair)}</select></div>
      <div><label>Hat</label><select data-look="hat">${opts(HATS, L.hat)}</select></div>
    </div>
    <div class="row">
      <div><label>Eyes</label><select data-look="eyes">${opts(EYES, L.eyes)}</select></div>
      <div><label>Face</label><select data-look="face">${opts(FACES, L.face)}</select></div>
    </div>
    <div class="row">
      <div><label>Top</label><select data-look="top">${opts(TOPS, L.top)}</select></div>
      <div><label>Sidekick</label><select data-look="pet">${opts(PETS, L.pet)}</select></div>
    </div>
    <label><input type="checkbox" data-look="glasses" ${L.glasses ? 'checked' : ''}> Glasses</label>
    <div class="row" style="margin-top:8px"><button data-act="random">Randomize look</button></div>
    ${p.log.length ? `<label>Reach-out history</label><div class="muted">${p.log.slice(-8).reverse().map(d => new Date(d).toLocaleDateString()).join(' · ')}</div>` : ''}
    <div style="margin-top:20px"><button data-act="delete">Remove from park</button></div>`;
  panel.classList.add('open');
  portrait();
}
function portrait() {
  const c = $('portrait'); if (!c || !selected) return;
  const pc = c.getContext('2d'), keep = ctx; pc.clearRect(0, 0, 200, 200);
  pc.save(); pc.scale(2, 2); ctx = pc; // reuse drawPerson on the portrait canvas
  try { drawPerson(selected, 60, 92, 0, false, .85, 0, false, 1); } finally { ctx = keep; pc.restore(); }
}

panel.addEventListener('input', e => {
  const p = selected, t = e.target; if (!p) return;
  if (t.dataset.f) {
    const f = t.dataset.f;
    p[f] = f === 'tags' ? t.value.split(',').map(s => s.trim()).filter(Boolean) : f === 'nudgeDays' ? Math.max(0, +t.value || 0) : t.value;
    if (f === 'nudgeDays') updateReach();
  }
  if (t.dataset.bday) {
    const m = panel.querySelector('[data-bday=m]').value, d = Math.min(31, Math.max(0, +panel.querySelector('[data-bday=d]').value || 0));
    p.birthday = m && d ? `${m}-${String(d).padStart(2, '0')}` : null; updateReach();
  }
  if (t.dataset.look) { p.look[t.dataset.look] = t.type === 'checkbox' ? t.checked : t.value; portrait(); }
  save();
});
// Exact name first, then a unique partial match ("jam" → Jamie Rivera). Returns a person, a list of matches, or null.
function findByName(v) {
  const s = v.trim().toLowerCase().replace(/\s+/g, ' '), others = state.people.filter(q => q !== selected);
  const exact = others.find(q => q.name.trim().toLowerCase().replace(/\s+/g, ' ') === s); if (exact) return exact;
  const words = others.filter(q => q.name.toLowerCase().split(/\s+/).some(w => w.startsWith(s)) || q.name.toLowerCase().startsWith(s));
  if (words.length) return words.length === 1 ? words[0] : words;
  const any = others.filter(q => q.name.toLowerCase().includes(s));
  return any.length === 1 ? any[0] : any.length ? any : null;
}
function link(a, b, on) { // "knows" is mutual
  a.knows = a.knows.filter(id => id !== b.id); b.knows = b.knows.filter(id => id !== a.id);
  if (on) { a.knows.push(b.id); b.knows.push(a.id); }
}
panel.addEventListener('change', e => {
  const p = selected, t = e.target; if (!p) return;
  if (t.dataset.f === 'linkedin' && /linkedin\.com\/in\//i.test(p.linkedin)) {
    if (!/^https?:\/\//i.test(p.linkedin)) p.linkedin = 'https://' + p.linkedin.replace(/^\/+/, '');
    const guess = nameFromLinkedIn(p.linkedin);
    if (guess && (!p.name || p.name === 'New friend')) p.name = guess;
    save(); select(p);
    if (state.settings.apiKey && (!p.title || !p.company)) lookupLinkedIn(p);
    else if (!state.settings.apiKey) toast('Add a Claude API key in Settings to fill in title & company automatically');
    return;
  }
  if (t.id === 'addKnows') { // "Jamie, Priya, Alex" links all three
    const qs = t.value.split(',').map(v => resolveName(v, p.name, p.groups)).filter(Boolean);
    qs.forEach(q => link(p, q, true)); save(); select(p);
  }
  if (t.id === 'setIntro') {
    const q = resolveName(t.value, p.name, p.groups); if (!q) return;
    p.introducedBy = q.id; link(p, q, true); save(); select(p);
  }
});
// A typed name → a person: partial matches work; offers to add someone who isn't in the park yet.
function resolveName(v, forName, groups = ['Other']) {
  v = v.trim(); if (!v) return null;
  const q = findByName(v);
  if (Array.isArray(q)) { toast(`${q.length} people match "${v}": ${q.slice(0, 4).map(x => x.name).join(', ')}. Type more of the name.`); return null; }
  if (q) return q;
  if (!confirm(`"${v}" isn't in your park yet. Add them${forName ? ` and link them to ${forName}` : ''}?`)) return null;
  const n = newPerson({ name: v, groups: [...groups] }); state.people.push(n); layout(); return n;
}
panel.addEventListener('keydown', e => { // Enter in a name box submits it
  if (e.key === 'Enter' && (e.target.id === 'addKnows' || e.target.id === 'setIntro')) e.target.blur();
});
panel.addEventListener('keydown', e => {
  if (e.target.id !== 'newCircle' || e.key !== 'Enter' || !selected) return;
  const g = e.target.value.trim(); if (!g) return;
  const p = selected; if (!p.groups.includes(g)) p.groups = [...p.groups.filter(x => x !== 'Other'), g];
  save(); layout(); select(p);
});
panel.addEventListener('click', e => {
  const t = e.target, p = selected; if (!p) return;
  const chip = t.closest('[data-group]');
  if (chip) {
    const g = chip.dataset.group, has = p.groups.includes(g);
    p.groups = has ? p.groups.filter(x => x !== g) : [...p.groups.filter(x => x !== 'Other'), g];
    if (!p.groups.length) p.groups = ['Other'];
    save(); layout(); return select(p);
  }
  if (t.dataset.unknow) { const q = byId(t.dataset.unknow); if (q) link(p, q, false); save(); return select(p); }
  if (t.dataset.unintro !== undefined) { p.introducedBy = null; save(); return select(p); }
  if (t.dataset.unevent) { p.events = p.events.filter(e => e.id !== t.dataset.unevent); save(); updateReach(); return select(p); }
  const go = t.closest('[data-go]'); if (go) { const q = byId(go.dataset.go); if (q) { focusOn(q); select(q); } }
});
panel.addEventListener('click', e => {
  const a = e.target.dataset.act, p = selected; if (!a) return;
  if (a === 'close') select(null);
  if (a === 'reached') { p.lastContact = new Date().toISOString(); p.log.push(p.lastContact); save(); updateReach(); select(p); toast(`Nice. Logged a reach-out to ${p.name}.`); }
  if (a === 'lookup') return lookupLinkedIn(p);
  if (a === 'addEvent') {
    const date = panel.querySelector('#evDate').value, what = panel.querySelector('#evWhat').value.trim();
    if (!date) return toast('Pick a date first');
    p.events.push({ id: uid(), date, what, yearly: panel.querySelector('#evYearly').checked }); save(); updateReach(); select(p);
  }
  if (a === 'random') { p.look = randomLook(uid()); save(); select(p); }
  if (a === 'delete' && confirm(`Remove ${p.name}?`)) { state.people = state.people.filter(x => x !== p); save(); select(null); layout(); }
});

// ---------- reach-out list ----------
function overdue() { return state.people.filter(p => status(p) === 'overdue').sort((a, b) => daysSince(b.lastContact) / b.nudgeDays - daysSince(a.lastContact) / a.nudgeDays); }
function updateReach() { const b = soonDates(7).length; $('reach').textContent = `Reach out (${overdue().length})${b ? ` · ${b} date${b > 1 ? 's' : ''} this week` : ''}`; }
setInterval(updateReach, 36e5); // a tab left open overnight still rolls over to the new day
// ---------- Everyone: the whole rolodex as a searchable list ----------
function showAll(q = '') {
  selected = null; picking = false; picks.clear();
  const s = q.toLowerCase(), list = [...state.people].sort((a, b) => a.name.localeCompare(b.name))
    .filter(p => !s || [p.name, p.company, p.title, p.location, p.email, ...p.tags, ...p.groups].join(' ').toLowerCase().includes(s));
  panel.innerHTML = `<button class="x" data-close>×</button><h2>Everyone (${state.people.length})</h2>
    <input id="allFilter" placeholder="Filter by name, company, city, circle, tag…" value="${esc(q)}">
    ${list.map(p => `<div class="item" data-id="${p.id}"><b>${esc(p.name)}</b> <span class="muted">${esc([p.title, p.company].filter(Boolean).join(' @ '))}</span>
      <div class="muted">${p.location ? `📍 ${esc(p.location)} · ` : ''}${esc(p.groups.join(' + '))} · last reached out ${ago(p.lastContact)}</div></div>`).join('') || '<p class="muted">Nobody matches.</p>'}`;
  panel.classList.add('open');
}
$('everyone').onclick = () => showAll();
panel.addEventListener('input', e => {
  if (e.target.id !== 'allFilter') return;
  const pos = e.target.selectionStart; showAll(e.target.value);
  const f = $('allFilter'); f.focus(); f.setSelectionRange(pos, pos);
});

// ---------- Map: everyone by city (Leaflet + OpenStreetMap, loaded on first open) ----------
const GEO_KEY = 'peoplepark-geo', geo = JSON.parse(localStorage.getItem(GEO_KEY) || '{}'); // city → [lat, lng] or null
let L_, map, mapLayer;
async function showMap() {
  select(null); $('mapView').hidden = false;
  if (!L_) {
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">');
    L_ = await import('https://unpkg.com/leaflet@1.9.4/dist/leaflet-src.esm.js');
    map = L_.map('mapEl', { worldCopyJump: true }).setView([30, -40], 2);
    L_.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
    mapLayer = L_.layerGroup().addTo(map);
  }
  map.invalidateSize();
  const byCity = new Map();
  for (const p of state.people) { const c = (p.location || '').trim(); if (c) byCity.set(c.toLowerCase(), [...(byCity.get(c.toLowerCase()) || []), p]); }
  const status = $('mapStatus'), todo = [...byCity.keys()].filter(c => !(c in geo));
  for (let i = 0; i < todo.length; i++) { // ponytail: Nominatim allows ~1 lookup/sec; fine for a personal rolodex, cached forever after
    status.textContent = `Finding cities ${i + 1}/${todo.length}…`;
    try { const r = await (await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(todo[i])}`)).json(); geo[todo[i]] = r[0] ? [+r[0].lat, +r[0].lon] : null; }
    catch { break; } // offline: show what we have
    localStorage.setItem(GEO_KEY, JSON.stringify(geo));
    if (i < todo.length - 1) await new Promise(r => setTimeout(r, 1100));
  }
  mapLayer.clearLayers();
  const pts = [], lost = [];
  for (const [c, ps] of byCity) {
    if (!geo[c]) { lost.push(ps[0].location); continue; }
    pts.push(geo[c]);
    L_.circleMarker(geo[c], { radius: 8 + Math.sqrt(ps.length) * 4, color: '#2d2a32', weight: 3, fillColor: '#ff7a59', fillOpacity: .9 })
      .bindTooltip(String(ps.length), { permanent: true, direction: 'center', className: 'mapCount' })
      .bindPopup(`<b>${esc(ps[0].location)}</b> (${ps.length})<br>${ps.map(p => `<a href="#" data-mapgo="${p.id}">${esc(p.name)}</a>`).join('<br>')}`)
      .addTo(mapLayer);
  }
  if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 10 });
  const none = state.people.length - [...byCity.values()].flat().length;
  status.textContent = [`${pts.length} ${pts.length === 1 ? 'city' : 'cities'}`, none && `${none} people without a location`, lost.length && `couldn't find: ${lost.join(', ')}`].filter(Boolean).join(' · ');
}
$('mapBtn').onclick = showMap;
$('mapView').addEventListener('click', e => {
  if (e.target.id === 'mapClose') $('mapView').hidden = true;
  const id = e.target.dataset.mapgo; if (!id) return;
  e.preventDefault(); $('mapView').hidden = true; const p = byId(id); if (p) { focusOn(p); select(p); }
});

let lastSuggest = [];
function showReach() {
  selected = null; picking = false; picks.clear();
  const item = (p, why) => `<div class="item" data-id="${p.id}"><b>${esc(p.name)}</b> <span class="muted">${esc(p.groups.join(' + '))} · ${ago(p.lastContact)}</span>${why ? `<div class="muted">${esc(why)}</div>` : ''}</div>`;
  const od = overdue();
  panel.innerHTML = `<button class="x" data-close>×</button><h2>Who to reach out to</h2>
    <button class="hot" id="suggestBtn">AI: suggest 5 for this week</button>
    <h3>Coming up in the next 30 days</h3>${soonDates().map(x => `<div class="item" data-id="${x.p.id}"><b>${esc(x.p.name)}</b> · ${esc(x.what)} <span class="muted">${esc(x.text)}</span></div>`).join('') || '<p class="muted">Nothing coming up. Add birthdays and dates on people\'s cards.</p>'}
    <button id="icsBtn">Add birthdays &amp; dates to my calendar</button>
    ${lastSuggest.length ? `<h3>AI picks</h3>${lastSuggest.map(s => item(s.p, s.why)).join('')}` : ''}
    <h3>Overdue (${od.length})</h3>${od.map(p => item(p)).join('') || '<p class="muted">Nobody is overdue. Set "check in every … days" on people you want nudges for.</p>'}`;
  panel.classList.add('open');
}
$('reach').onclick = showReach;
panel.addEventListener('click', async e => {
  if (e.target.dataset.close !== undefined) select(null);
  const it = e.target.closest('.item'); if (it) { const p = state.people.find(p => p.id === it.dataset.id); if (p) { focusOn(p); select(p); } }
  if (e.target.id === 'icsBtn') {
    if (!state.people.some(p => p.birthday || p.events.length)) return toast('Add a birthday or date to someone first');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([peopleICS(state.people)], { type: 'text/calendar' }));
    a.download = 'people-park-dates.ics'; a.click(); toast('Open the file to add them to your calendar, with a reminder the day before.');
  }
  if (e.target.id === 'suggestBtn') await aiSuggest(e.target);
});

// ---------- Claude ----------
async function claude(prompt, { model = state.settings.model || DEFAULT_MODEL, tools, effort } = {}) {
  const { apiKey } = state.settings;
  if (!apiKey) { $('settingsDlg').showModal(); throw new Error('Add your Claude API key in Settings first'); }
  const fallback = !model.startsWith('claude-haiku'); // Haiku has no server-side refusal fallback
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
      ...(fallback ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}) },
    body: JSON.stringify({ model, max_tokens: 16000, messages: [{ role: 'user', content: prompt }],
      ...(fallback ? { fallbacks: 'default' } : {}), ...(tools ? { tools } : {}), ...(effort ? { output_config: { effort } } : {}) }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || `Claude error ${r.status}`);
  if (j.stop_reason === 'refusal') throw new Error('Claude declined that request');
  return extractJSON(j.content.filter(c => c.type === 'text').map(c => c.text).join(''));
}

// LinkedIn blocks other sites from reading profiles, so look the person up on the web instead.
async function lookupLinkedIn(p) {
  const el = panel.querySelector('#liStatus'); if (el) el.textContent = 'Looking them up…';
  try {
    const x = await claude(`Find the current job title, company, and city of the person with this LinkedIn profile: ${p.linkedin}${p.name !== 'New friend' ? ` (name: ${p.name})` : ''}.
Search the web (LinkedIn's public profile, company pages, news). Only report what a source supports; use "" when unsure.
Reply with only JSON: {"name":"Full Name","title":"Job title","company":"Company","location":"City, State or Country"}`,
      { model: DEFAULT_MODEL, effort: 'low', tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }] });
    const filled = [];
    if (x.name && (!p.name || p.name === 'New friend' || p.name === nameFromLinkedIn(p.linkedin))) { p.name = x.name; filled.push('name'); }
    if (x.title && !p.title) { p.title = x.title; filled.push('title'); }
    if (x.company && !p.company) { p.company = x.company; filled.push('company'); }
    if (x.location && !p.location) { p.location = x.location; filled.push("location"); }
    save(); if (selected === p) select(p);
    toast(filled.length ? `Filled in ${filled.join(', ')} for ${p.name}` : `Couldn't find a current title for ${p.name}`);
  } catch (err) { toast(err.message); if (el) el.textContent = ''; }
}
const about = () => state.settings.about ? `About me: ${state.settings.about}\n` : '';

$('aiSort').onclick = async () => {
  const todo = state.people.filter(p => !p.aiSorted);
  if (!todo.length) return toast('Everyone is already sorted. Edit a person to change their group.');
  const btn = $('aiSort');
  try {
    for (let i = 0; i < todo.length; i += 80) { // ponytail: sequential batches of 80; parallelize if big imports feel slow
      btn.textContent = `Sorting ${i}/${todo.length}…`;
      const batch = todo.slice(i, i + 80);
      const lines = batch.map((p, j) => `${j}. ${p.name} | ${p.title} @ ${p.company} | how met: ${p.howMet} | notes: ${p.notes.slice(0, 200)}`).join('\n');
      const res = await claude(`${about()}Put each person in my network into one or more circles, like a Venn diagram of how I know them.
Base circles: ${GROUPS.join(', ')}. "Work" = professional contacts. "Friends from work" only if notes suggest a real friendship. Same last name as me likely means Family only if notes agree. When unsure, use "Other" alone.
Also add a specific shared-context circle when it clearly applies, such as a company or school we were both at according to "About me" (e.g. "AlphaSights", "UC San Diego"). Reuse these existing circle names when they fit: ${allGroups().join(', ')}.
Also give 1-3 short lowercase tags (industry, role type, e.g. "fintech", "founder", "investor") and a check-in cadence nudgeDays (14 for family/close friends, 30-60 for key work relationships, 90 for loose ties, 0 for people I probably don't need to keep up with).
Reply with only JSON: [{"i":0,"groups":["Work","AlphaSights"],"tags":["fintech"],"nudgeDays":90}, ...]

${lines}`);
      for (const x of res) {
        const p = batch[x.i]; if (!p) continue;
        const gs = (x.groups || []).filter(g => typeof g === 'string' && g.trim()).map(g => g.trim().slice(0, 40));
        if (gs.length) p.groups = [...new Set(gs.length > 1 ? gs.filter(g => g !== 'Other') : gs)];
        p.tags = [...new Set([...p.tags, ...(x.tags || [])])];
        if (!p.nudgeDays && x.nudgeDays) p.nudgeDays = x.nudgeDays;
        p.aiSorted = true;
      }
      save(); layout();
    }
    fit(); toast(`Sorted ${todo.length} people.`);
  } catch (err) { toast(err.message); } finally { btn.textContent = 'AI sort'; }
};

async function aiSuggest(btn) {
  btn.textContent = 'Thinking…'; btn.disabled = true;
  try {
    const pool = [...state.people].sort((a, b) => (status(b) === 'overdue') - (status(a) === 'overdue') || (b.nudgeDays ? 1 : 0) - (a.nudgeDays ? 1 : 0)).slice(0, 300);
    const lines = pool.map((p, i) => { const d = daysSince(p.lastContact); return `${i}. ${p.name} | ${p.groups.join('+')} | knows ${p.knows.length} others in my park${p.introducedBy ? `, introduced by ${byId(p.introducedBy)?.name}` : ''} | ${p.tags.join(',')} | ${p.title} @ ${p.company}${p.location ? ` in ${p.location}` : ''} | last contact: ${d === Infinity ? 'never' : d + 'd'} | goal: every ${p.nudgeDays || '-'}d${daysToBirthday(p.birthday) !== null ? ` | birthday in ${daysToBirthday(p.birthday)}d` : ''}${p.events.filter(e => daysToEvent(e) >= -7 && daysToEvent(e) <= 30).map(e => ` | ${e.what || "date"} ${inDays(daysToEvent(e))}`).join("")} | ${p.howMet} ${p.notes.slice(0, 150)}`; }).join('\n');
    const res = await claude(`${about()}Today is ${new Date().toDateString()}. Pick the 5 people I should reach out to this week, balancing how overdue they are, how close the relationship is, and how useful a catch-up would be right now. A birthday in the next 7 days, or a date coming up or just past (an interview, launch, anniversary), is a great reason to reach out: include those people and say so. Mix personal and professional.
Reply with only JSON: [{"i":0,"why":"one short sentence"}]

${lines}`);
    lastSuggest = res.map(x => ({ p: pool[x.i], why: x.why })).filter(x => x.p);
  } catch (err) { toast(err.message); }
  showReach();
}

// ---------- toolbar ----------
function addPerson() { const p = newPerson(); state.people.push(p); save(); layout(); if (sets.length === 1) fit(); focusOn(p); select(p); panel.querySelector('[data-f=name]').select(); }
$('add').onclick = $('emptyAdd').onclick = addPerson;
// Paste one or more linkedin.com/in/… links; each becomes a person, looked up when there's an API key.
$('importLi').onclick = $('emptyLi').onclick = () => {
  const urls = [...new Set(((prompt('Paste LinkedIn profile link(s):') || '').match(/(https?:\/\/)?([\w-]+\.)?linkedin\.com\/in\/[^\s,?#]+/gi) || [])
    .map(u => (/^https?:\/\//i.test(u) ? u : 'https://' + u).replace(/\/+$/, '')))];
  if (!urls.length) return;
  const have = new Set(state.people.map(p => p.linkedin.replace(/\/+$/, '').toLowerCase()));
  const fresh = urls.filter(u => !have.has(u.toLowerCase())).map(u => newPerson({ linkedin: u, name: nameFromLinkedIn(u) || 'New friend' }));
  if (!fresh.length) return toast('Already in your park');
  state.people.push(...fresh); save(); layout(); fit();
  if (fresh.length === 1) { focusOn(fresh[0]); select(fresh[0]); }
  else toast(`Added ${fresh.length} people`);
  if (state.settings.apiKey) fresh.forEach(lookupLinkedIn);
  else toast('Add a Claude API key in Settings to fill in title & company automatically');
};
$('sample').onclick = () => {
  const s = [['Mom', ['Family'], 14, 40], ['Cousin Riley', ['Family', 'Close friends'], 30, 12], ['Jamie Rivera', ['Close friends', 'School'], 30, 45], ['Sam Okafor', ['School'], 90, 20],
    ['Priya Shah', ['Work', 'Close friends'], 45, 10], ['Alex Chen', ['Work'], 60, 90], ['Taylor Brooks', ['Work'], 60, 5], ['Jordan Lee', ['Community'], 0, 200]];
  const ps = s.map(([name, groups, nudgeDays, d]) => newPerson({ name, groups, nudgeDays, lastContact: new Date(Date.now() - d * 864e5).toISOString(), tags: ['sample'] }));
  const [mom, riley, jamie, sam, priya, alex, taylor, jordan] = ps;
  link(mom, riley, true); link(jamie, sam, true); link(priya, alex, true); link(alex, taylor, true); link(jamie, priya, true);
  const mmdd = d => new Date(Date.now() + d * 864e5).toISOString().slice(5, 10);
  mom.birthday = mmdd(0); jamie.birthday = mmdd(3); alex.birthday = mmdd(20);
  sam.introducedBy = jamie.id; jordan.introducedBy = priya.id; link(priya, jordan, true);
  state.people.push(...ps); save(); layout(); fit();
};
$('search').oninput = e => { filter = e.target.value; const f = filter.toLowerCase(); const m = f && state.people.filter(p => p.name.toLowerCase().includes(f)); if (m?.length === 1) focusOn(m[0]); };

const dlg = $('settingsDlg');
$('settings').onclick = () => { $('sKey').value = state.settings.apiKey; $('sModel').value = state.settings.model; $('sAbout').value = state.settings.about; dlg.showModal(); };
dlg.addEventListener('close', () => { if (dlg.returnValue === 'ok') { Object.assign(state.settings, { apiKey: $('sKey').value.trim(), model: $('sModel').value.trim() || DEFAULT_MODEL, about: $('sAbout').value }); save(); } dlg.returnValue = ''; });
$('exportBtn').onclick = () => {
  const { apiKey, ...settings } = state.settings; // never put the key in a backup file
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...state, settings }, null, 1)], { type: 'application/json' }));
  a.download = `people-park-${new Date().toISOString().slice(0, 10)}.json`; a.click();
};
$('importBtn').onclick = () => $('jsonFile').click();
$('jsonFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.people)) throw new Error('Not a People Park backup');
    if (!confirm(`Replace your park with ${d.people.length} people from this backup?`)) return;
    state = { people: d.people.map(p => newPerson(migrate(p))), settings: { ...state.settings, ...d.settings, apiKey: state.settings.apiKey } }; save(); rt.clear(); select(null); layout(); fit(); dlg.close();
  } catch (err) { toast(err.message); }
};
$('wipe').onclick = () => { if (confirm('Delete everyone from your park? (Export a backup first if unsure.)')) { state.people = []; save(); select(null); layout(); dlg.close(); } };

let tt; function toast(m) { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(tt); tt = setTimeout(() => t.style.display = 'none', 4000); }

layout(); fit();
