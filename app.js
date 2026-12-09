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
const GROUND = { 'Family': '#f6c6a8', 'Close friends': '#c9b6f2', 'Friends from work': '#a9dcf0', 'Work': '#c8d3dc', 'School': '#f2e19b', 'Community': '#b6e6b0', 'Other': '#d8e8c4' };
const SKINS = ['#ffe0bd', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e'];
const HAIRC = ['#2b1b0e', '#4a2c17', '#8b5a2b', '#d4a55a', '#f0d890', '#b23a2a', '#666', '#e8e8e8', '#6a4bc4'];
const CLOTHES = ['#ff7a59', '#4f9dde', '#5bbf6a', '#f2c230', '#b267d6', '#ef5d8f', '#38b2a8', '#3b3f5c', '#ffffff'];
const HAIRS = ['short', 'long', 'bun', 'spiky', 'curly', 'bald'];
const HATS = ['none', 'cap', 'beanie', 'crown', 'tophat'];

let state = JSON.parse(localStorage.getItem(KEY) || 'null') || { people: [], settings: { apiKey: '', model: DEFAULT_MODEL, about: '' } };
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const uid = () => Math.random().toString(36).slice(2, 10);

function randomLook(seed) {
  const h = hash(seed), pick = (a, n) => a[(h >>> n) % a.length];
  return { skin: pick(SKINS, 0), hair: pick(HAIRS, 3), hairColor: pick(HAIRC, 6), shirt: pick(CLOTHES, 9), pants: pick(['#3b3f5c', '#5a4632', '#2e5d8a', '#777'], 12), hat: (h >>> 15) % 5 === 0 ? pick(HATS.slice(1), 17) : 'none', glasses: (h >>> 20) % 4 === 0 };
}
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
const colorOf = g => GROUND[g] || `hsl(${hash(g) % 360} 70% 78%)`;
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
    if (r.at) { if ((r.wait -= dt) <= 0) { const s = spotIn(sets, p.groups); r.tx = s.x; r.ty = s.y; r.at = false; } continue; }
    const dx = r.tx - r.x, dy = r.ty - r.y, d = Math.hypot(dx, dy), v = 28 * dt;
    if (d < v) { r.at = true; r.wait = 1 + Math.random() * 4; } else { r.x += dx / d * v; r.y += dy / d * v; r.phase += dt * 10; r.dir = Math.sign(dx) || r.dir; }
  }
}

// ---------- drawing ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

function drawSets() {
  for (const s of sets) { // trees just outside each circle, unless another circle is there
    const h = hash(s.g);
    for (let i = 0; i < 5; i++) {
      const a = ((h >>> (i * 3)) % 628) / 100, tx = s.x + Math.cos(a) * (s.r + 30), ty = s.y + Math.sin(a) * (s.r + 30);
      if (sets.some(o => Math.hypot(tx - o.x, ty - o.y) < o.r + 20)) continue;
      ctx.fillStyle = '#7a5230'; ctx.fillRect(tx - 4, ty - 6, 8, 16);
      ctx.fillStyle = '#3f9b4b'; ctx.beginPath(); ctx.arc(tx, ty - 16, 18, 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 0.55; // translucent so overlaps show as darker Venn lenses
  for (const s of sets) { ctx.fillStyle = colorOf(s.g); ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1; ctx.lineWidth = 3; ctx.strokeStyle = '#2d2a3255';
  for (const s of sets) { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.stroke(); }
  ctx.font = 'bold 18px ui-rounded, system-ui'; ctx.textAlign = 'center';
  for (const s of sets) {
    const label = `${s.g} · ${s.n}`, w = ctx.measureText(label).width + 22, y = s.y - s.r - 16;
    ctx.fillStyle = colorOf(s.g); ctx.strokeStyle = '#2d2a32'; rr(s.x - w / 2, y - 14, w, 28, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2d2a32'; ctx.fillText(label, s.x, y + 6);
  }
}

// "knows" = soft line; "introduced by" = dashed gold line. Lines for the selected/hovered person stand out.
function drawLinks() {
  const focus = selected || hover, few = state.people.length < 150;
  const line = (a, b, intro) => {
    const ra = rt.get(a.id), rb = rt.get(b.id); if (!ra || !rb) return;
    const on = focus && (a === focus || b === focus);
    if (!on && !few) return;
    ctx.globalAlpha = on ? 0.9 : 0.25; ctx.lineWidth = on ? 3 : 2;
    ctx.strokeStyle = intro ? '#e0a100' : '#2d2a32'; ctx.setLineDash(intro ? [8, 6] : []);
    ctx.beginPath(); ctx.moveTo(ra.x, ra.y - 22); ctx.lineTo(rb.x, rb.y - 22); ctx.stroke();
  };
  for (const p of state.people) {
    for (const id of p.knows) { const q = byId(id); if (q && p.id < q.id) line(p, q, false); }
    const i = p.introducedBy && byId(p.introducedBy); if (i) line(i, p, true);
  }
  ctx.setLineDash([]); ctx.globalAlpha = 1;
}

function drawPerson(p, x, y, phase = 0, moving = false, big = 1) {
  const L = p.look, st = status(p), bob = moving ? Math.sin(phase) : 0;
  ctx.save(); ctx.translate(x, y); ctx.scale(big, big);
  ctx.fillStyle = '#0002'; ctx.beginPath(); ctx.ellipse(0, 2, 13, 4, 0, 0, 7); ctx.fill();
  ctx.fillStyle = L.pants; ctx.fillRect(-7, -12 + bob * 2, 5, 12 - bob * 2); ctx.fillRect(2, -12 - bob * 2, 5, 12 + bob * 2);
  ctx.fillStyle = L.shirt; rr(-10, -28, 20, 18, 6); ctx.fill();
  ctx.fillStyle = L.skin; ctx.beginPath(); ctx.arc(-12, -18 - bob, 3, 0, 7); ctx.arc(12, -18 + bob, 3, 0, 7); ctx.fill();
  const hy = -42;
  if (L.hair === 'long') { ctx.fillStyle = L.hairColor; rr(-14, hy - 10, 28, 28, 10); ctx.fill(); }
  ctx.fillStyle = L.skin; ctx.beginPath(); ctx.arc(0, hy, 13, 0, 7); ctx.fill();
  ctx.fillStyle = L.hairColor;
  if (L.hair !== 'bald') { ctx.beginPath(); ctx.arc(0, hy - 2, 13.5, Math.PI * 1.05, Math.PI * 1.95); ctx.fill(); }
  if (L.hair === 'bun') { ctx.beginPath(); ctx.arc(0, hy - 16, 6, 0, 7); ctx.fill(); }
  if (L.hair === 'spiky') for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 5 - 4, hy - 9); ctx.lineTo(i * 5, hy - 20); ctx.lineTo(i * 5 + 4, hy - 9); ctx.fill(); }
  if (L.hair === 'curly') for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(i * 5.5, hy - 11, 5, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#2d2a32';
  ctx.beginPath(); ctx.arc(-5, hy + 1, 1.8, 0, 7); ctx.arc(5, hy + 1, 1.8, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2d2a32'; ctx.lineWidth = 1.6; ctx.beginPath();
  st === 'overdue' ? ctx.arc(0, hy + 10, 4, Math.PI * 1.15, Math.PI * 1.85) : ctx.arc(0, hy + 5, 4, Math.PI * .15, Math.PI * .85); ctx.stroke();
  if (L.glasses) { ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(-5, hy + 1, 4, 0, 7); ctx.moveTo(9, hy + 1); ctx.arc(5, hy + 1, 4, 0, 7); ctx.moveTo(-1, hy + 1); ctx.lineTo(1, hy + 1); ctx.stroke(); }
  if (L.hat === 'cap') { ctx.fillStyle = L.shirt; ctx.beginPath(); ctx.arc(0, hy - 5, 13, Math.PI, 0); ctx.fill(); ctx.fillRect(0, hy - 7, 18, 4); }
  if (L.hat === 'beanie') { ctx.fillStyle = L.shirt; ctx.beginPath(); ctx.arc(0, hy - 4, 14, Math.PI, 0); ctx.fill(); ctx.beginPath(); ctx.arc(0, hy - 19, 4, 0, 7); ctx.fill(); }
  if (L.hat === 'crown') { ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.moveTo(-10, hy - 10); ctx.lineTo(-10, hy - 22); ctx.lineTo(-5, hy - 15); ctx.lineTo(0, hy - 24); ctx.lineTo(5, hy - 15); ctx.lineTo(10, hy - 22); ctx.lineTo(10, hy - 10); ctx.fill(); }
  if (L.hat === 'tophat') { ctx.fillStyle = '#222'; ctx.fillRect(-15, hy - 12, 30, 4); ctx.fillRect(-9, hy - 30, 18, 19); }
  const bd = daysToBirthday(p.birthday);
  if (bd !== null && bd <= 7) { // balloon on a string for a birthday this week; it bobs and gets a cake on the day
    const by = hy - 34 + Math.sin(performance.now() / 400 + x) * 2;
    ctx.strokeStyle = '#2d2a32'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-12, -18); ctx.lineTo(-20, by + 9); ctx.stroke();
    ctx.fillStyle = bd === 0 ? '#ff4f9a' : '#ffb23e'; ctx.beginPath(); ctx.ellipse(-20, by, 7, 9, 0, 0, 7); ctx.fill();
    if (bd === 0) { ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🎂', 0, hy - 18); }
  }
  if (st !== 'ok') { // speech bubble: "!" overdue, "…" due soon
    ctx.fillStyle = st === 'overdue' ? '#ff5a3c' : '#fff'; ctx.strokeStyle = '#2d2a32'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(16, hy - 22, 9, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = st === 'overdue' ? '#fff' : '#2d2a32'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText(st === 'overdue' ? '!' : '…', 16, hy - 17);
  }
  ctx.restore();
}

function draw() {
  const dpr = devicePixelRatio || 1;
  if (cv.width !== innerWidth * dpr) { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#8fd18b'; ctx.fillRect(0, 0, innerWidth, innerHeight);
  ctx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, -cam.x * cam.z * dpr, -cam.y * cam.z * dpr);
  drawSets(); drawLinks();
  const f = filter.toLowerCase();
  const list = state.people.filter(p => rt.get(p.id)).sort((a, b) => rt.get(a.id).y - rt.get(b.id).y);
  for (const p of list) {
    const r = rt.get(p.id), match = !f || [p.name, p.company, p.location, ...p.tags, ...p.groups].join(' ').toLowerCase().includes(f);
    ctx.globalAlpha = match ? 1 : .2;
    if (picks.has(p.id)) { ctx.fillStyle = '#5bbf6a88'; ctx.beginPath(); ctx.ellipse(r.x, r.y + 2, 22, 8, 0, 0, 7); ctx.fill(); }
    if (p === selected) { ctx.strokeStyle = '#ff7a59'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(r.x, r.y + 2, 20, 7, 0, 0, 7); ctx.stroke(); }
    drawPerson(p, r.x, r.y, r.phase, !r.at && p !== selected);
    if (p === hover || p === selected || (f && match) || cam.z > 1.1) {
      ctx.font = 'bold 12px ui-rounded, system-ui'; ctx.textAlign = 'center'; const w = ctx.measureText(p.name).width + 10;
      ctx.fillStyle = '#fffdf7e0'; rr(r.x - w / 2, r.y + 6, w, 17, 6); ctx.fill(); ctx.fillStyle = '#2d2a32'; ctx.fillText(p.name, r.x, r.y + 19);
    }
  }
  ctx.globalAlpha = 1;
}

let last = performance.now();
(function frame(t) { update(Math.min(.05, (t - last) / 1000)); last = t; draw(); requestAnimationFrame(frame); })(last);

// ---------- input: pan, zoom, click ----------
const toWorld = (sx, sy) => ({ x: sx / cam.z + cam.x, y: sy / cam.z + cam.y });
function hit(sx, sy) {
  const w = toWorld(sx, sy);
  return state.people.filter(p => { const r = rt.get(p.id); return r && Math.abs(w.x - r.x) < 16 && w.y > r.y - 58 && w.y < r.y + 6; })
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
  const st = status(p), li = safeUrl(p.linkedin), L = p.look;
  panel.innerHTML = `
    <button class="x" data-act="close">×</button>
    <canvas id="portrait" width="120" height="120" style="width:60px;height:60px;float:left;margin-right:10px"></canvas>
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
      <div><label>Hair</label><select data-look="hair">${opts(HAIRS, L.hair)}</select></div>
      <div><label>Hat</label><select data-look="hat">${opts(HATS, L.hat)}</select></div>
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
  const pc = c.getContext('2d'), keep = ctx; pc.clearRect(0, 0, 120, 120);
  pc.save(); pc.scale(2, 2); ctx = pc; // reuse drawPerson on the portrait canvas
  try { drawPerson(selected, 28, 52, 0, false, 0.75); } finally { ctx = keep; pc.restore(); }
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
