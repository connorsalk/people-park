// Run: node test.mjs
import assert from 'node:assert';
import { parseLinkedIn, status, daysSince, extractJSON, safeUrl, DAY, vennLayout, spotIn, daysToBirthday, daysToEvent, peopleICS, nameFromLinkedIn } from './lib.js';

const csv = `Notes:\r\n"When exporting your connection data, you may notice that some, of the email addresses are missing."\r\n\r\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\r\nAda,Lovelace,https://www.linkedin.com/in/ada,,"Analytical Engines, Inc",Engineer,01 Jan 2024\r\nBob,"O""Neil",https://www.linkedin.com/in/bob,b@x.com,Acme,CEO,02 Feb 2023\r\n`;
const ppl = parseLinkedIn(csv);
assert.equal(ppl.length, 2);
assert.equal(ppl[0].company, 'Analytical Engines, Inc');
assert.equal(ppl[1].name, `Bob O"Neil`);
assert.throws(() => parseLinkedIn('a,b\n1,2'));

const now = Date.parse('2026-12-09');
const ago = d => new Date(now - d * DAY).toISOString();
assert.equal(status({ nudgeDays: 0 }, now), 'ok');
assert.equal(status({ nudgeDays: 30 }, now), 'overdue');
assert.equal(status({ nudgeDays: 30, lastContact: ago(31) }, now), 'overdue');
assert.equal(status({ nudgeDays: 30, lastContact: ago(25) }, now), 'soon');
assert.equal(status({ nudgeDays: 30, lastContact: ago(2) }, now), 'ok');
assert.equal(daysSince(null), Infinity);
assert.deepEqual(extractJSON('Sure!\n```json\n[{"i":1}]\n```'), [{ i: 1 }]);
assert.equal(safeUrl('javascript:alert(1)'), '');

// Venn: Work & School share Ann → overlap; Family shares nobody → separate.
const ppl2 = [{ groups: ['Work', 'School'] }, { groups: ['Work'] }, { groups: ['School'] }, { groups: ['Family'] }, { groups: ['Family'] }];
const sets = vennLayout(ppl2);
const S = g => sets.find(s => s.g === g), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
assert.ok(dist(S('Work'), S('School')) < S('Work').r + S('School').r, 'shared circles overlap');
assert.ok(dist(S('Work'), S('Family')) > S('Work').r + S('Family').r, 'unrelated circles apart');
const ann = spotIn(sets, ['Work', 'School']);
assert.ok(dist(ann, S('Work')) < S('Work').r && dist(ann, S('School')) < S('School').r, 'Ann stands in the overlap');
const bob = spotIn(sets, ['Work']);
assert.ok(dist(bob, S('School')) > S('School').r, 'Work-only person stays out of School');

const dec9 = new Date(2026, 11, 9).getTime();
assert.equal(daysToBirthday('12-09', dec9), 0);
assert.equal(daysToBirthday('12-16', dec9), 7);
assert.equal(daysToBirthday('12-08', dec9), 364);
assert.equal(daysToBirthday('01-01', dec9), 23);
assert.equal(daysToBirthday('', dec9), null);
const ics = peopleICS([{ id: 'a', name: 'Ann, Jr', birthday: '02-29' }, { id: 'b', name: 'No bday' },
  { id: 'c', name: 'Cy', events: [{ id: 'e1', date: '2026-12-20', what: 'Demo day' }, { id: 'e2', date: '2026-01-02', what: 'Old coffee' }, { id: 'e3', date: '2019-06-01', what: 'Work anniversary', yearly: true }] }], dec9);
assert.ok(ics.includes('DTSTART;VALUE=DATE:20000229') && ics.includes('Ann\\, Jr') && !ics.includes('No bday'));
assert.ok(ics.includes('Cy: Demo day') && !ics.includes('Old coffee') && ics.includes('DTSTART;VALUE=DATE:20190601'));
assert.equal(daysToEvent({ date: '2026-12-20' }, dec9), 11);
assert.equal(daysToEvent({ date: '2026-12-01' }, dec9), -8);
assert.equal(daysToEvent({ date: '2019-12-16', yearly: true }, dec9), 7);
assert.equal(daysToEvent({ date: '' }, dec9), null);
assert.equal(nameFromLinkedIn('https://www.linkedin.com/in/jane-doe-1a2b3c4d/'), 'Jane Doe');
assert.equal(nameFromLinkedIn('linkedin.com/in/connorsalk'), 'Connorsalk');
assert.equal(nameFromLinkedIn('https://example.com'), '');
console.log('ok');
