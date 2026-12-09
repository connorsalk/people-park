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

export const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
