// Pure helpers (no DOM) so test.mjs can run them in node.
export const DAY = 864e5;

export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// LinkedIn's Connections.csv starts with a "Notes:" preamble before the header row.
export function parseLinkedIn(text) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  const h = rows.findIndex(r => r[0]?.trim() === 'First Name');
  if (h < 0) throw new Error("That doesn't look like LinkedIn's Connections.csv");
  const head = rows[h].map(s => s.trim());
  const get = (r, n) => (r[head.indexOf(n)] || '').trim();
  return rows.slice(h + 1)
    .filter(r => get(r, 'First Name') || get(r, 'Last Name'))
    .map(r => ({
      name: `${get(r, 'First Name')} ${get(r, 'Last Name')}`.trim(),
      linkedin: get(r, 'URL'), email: get(r, 'Email Address'),
      company: get(r, 'Company'), title: get(r, 'Position'), connectedOn: get(r, 'Connected On'),
    }));
}

export function daysSince(iso, now = Date.now()) {
  return iso ? Math.floor((now - Date.parse(iso)) / DAY) : Infinity;
}

// nudgeDays 0 = never nudge. Never contacted + a nudge goal = overdue.
export function status(p, now = Date.now()) {
  if (!p.nudgeDays) return 'ok';
  const d = daysSince(p.lastContact, now);
  return d >= p.nudgeDays ? 'overdue' : d >= p.nudgeDays * 0.8 ? 'soon' : 'ok';
}

export function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Models sometimes wrap JSON in prose or ```json fences.
export function extractJSON(text) {
  const m = text.match(/[\[{][\s\S]*[\]}]/);
  if (!m) throw new Error('AI reply had no JSON');
  return JSON.parse(m[0]);
}

// Venn layout: one circle per group, sized by members. Circles that share people are
// pulled into overlap (more shared = deeper overlap); unrelated circles are pushed apart.
// ponytail: O(groups² × 400) springs, fine for dozens of groups; use a real force lib past ~200.
export function vennLayout(people, order = [], prev = []) {
  const names = [...new Set(people.flatMap(p => p.groups))]
    .sort((a, b) => ((order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)) || a.localeCompare(b));
  const n = {}, shared = {};
  for (const p of people) {
    for (const g of p.groups) n[g] = (n[g] || 0) + 1;
    for (const a of p.groups) for (const b of p.groups) if (a < b) shared[a + '|' + b] = (shared[a + '|' + b] || 0) + 1;
  }
  const old = new Map(prev.map(s => [s.g, s])), R = 60 + names.length * 70;
  const sets = names.map((g, i) => {
    const a = i / names.length * Math.PI * 2, o = old.get(g);
    return { g, n: n[g], r: 80 + Math.sqrt(n[g]) * 32, x: o?.x ?? Math.cos(a) * R, y: o?.y ?? Math.sin(a) * R };
  });
  for (let it = 0; it < 400; it++) {
    const k = 0.2 * (1 - it / 400) + 0.02;
    for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
      const A = sets[i], B = sets[j], s = shared[[A.g, B.g].sort().join('|')] || 0;
      const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 0.01;
      const want = s ? Math.max(Math.abs(A.r - B.r) + 30, (A.r + B.r) * (0.8 - Math.min(0.4, s / Math.min(A.n, B.n) * 0.6))) : A.r + B.r + 50;
      if (!s && d > want) continue;
      const f = (d - want) / d * k * 0.5;
      A.x += dx * f; A.y += dy * f; B.x -= dx * f; B.y -= dy * f;
    }
    for (const S of sets) { S.x *= 0.998; S.y *= 0.998; } // gentle gravity keeps islands close
  }
  return sets;
}

// A random spot inside all of this person's circles and outside every other circle.
export function spotIn(sets, groups, rand = Math.random) {
  const mine = sets.filter(s => groups.includes(s.g)), others = sets.filter(s => !groups.includes(s.g));
  if (!mine.length) return { x: 0, y: 0 };
  const ax = mine.reduce((t, s) => t + s.x, 0) / mine.length, ay = mine.reduce((t, s) => t + s.y, 0) / mine.length;
  const reach = Math.min(...mine.map(s => s.r));
  for (let i = 0; i < 40; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * reach, x = ax + Math.cos(a) * d, y = ay + Math.sin(a) * d;
    if (mine.every(s => Math.hypot(x - s.x, y - s.y) < s.r - 16 && Math.hypot(x - s.x, y - 50 - s.y) < s.r - 6) && others.every(s => Math.hypot(x - s.x, y - s.y) > s.r + 8)) return { x, y };
  }
  return { x: ax, y: ay };
}

// birthday is "MM-DD" (year optional on purpose). Returns days until the next one, 0 = today.
export function daysToBirthday(bday, now = Date.now()) {
  if (!/^\d{2}-\d{2}$/.test(bday || '')) return null;
  const [m, d] = bday.split('-').map(Number), t = new Date(now), today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  let next = new Date(today.getFullYear(), m - 1, d);
  if (next < today) next = new Date(today.getFullYear() + 1, m - 1, d);
  return Math.round((next - today) / DAY);
}

// A person's dated event {date: "YYYY-MM-DD", what, yearly}. Days until it (negative = past); yearly ones roll forward like birthdays.
export function daysToEvent(ev, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ev?.date || '')) return null;
  if (ev.yearly) return daysToBirthday(ev.date.slice(5), now);
  const [y, m, d] = ev.date.split('-').map(Number), t = new Date(now);
  return Math.round((new Date(y, m - 1, d) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / DAY);
}

// All-day events (birthdays and dates on people's cards) so they show up in any calendar app, each with a reminder the day before.
export function peopleICS(people, now = Date.now()) {
  const esc = s => s.replace(/[\\;,]/g, c => '\\' + c).replace(/\n/g, ' ');
  const vevent = (uid, ymd, yearly, title) => ['BEGIN:VEVENT', `UID:${uid}@peoplepark`, 'DTSTAMP:20260101T000000Z',
    `DTSTART;VALUE=DATE:${ymd.replace(/-/g, '')}`, ...(yearly ? ['RRULE:FREQ=YEARLY'] : []),
    `SUMMARY:${esc(title)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT'];
  const ev = people.flatMap(p => [
    ...(daysToBirthday(p.birthday) !== null ? [vevent(`${p.id}-bday`, `2000-${p.birthday}`, true, `${p.name}'s birthday`)] : []),
    ...(p.events || []).filter(e => daysToEvent(e, now) !== null && (e.yearly || daysToEvent(e, now) >= 0))
      .map(e => vevent(`${p.id}-${e.id}`, e.date, e.yearly, `${p.name}: ${e.what || 'date'}`)),
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//People Park//EN', ...ev.flat(), 'END:VCALENDAR'].join('\r\n');
}

// linkedin.com/in/jane-doe-1a2b3c → "Jane Doe" (drops LinkedIn's trailing id chunk)
export function nameFromLinkedIn(url) {
  const m = (url || '').match(/linkedin\.com\/in\/([^/?#]+)/i); if (!m) return '';
  const parts = decodeURIComponent(m[1]).split('-').filter(w => w && !/\d/.test(w));
  return parts.map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

export const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
