import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLayout, readRoster, saveRoster } from '../src/lib/server/roster.ts';

const person = { key: 'a'.repeat(64), name: 'Synthetic Alpha', photo: 'private', task: '' };
const other = { ...person, key: 'b'.repeat(64), name: 'Synthetic Beta' };
const member = { ...person, key: 'c'.repeat(64), task: 'Vorsitz' };
const current = { employees: [person, other], council: [member] };

const layout = {
  employees: [
    { key: other.key, task: 'Jugendarbeit', hidden: false },
    { key: person.key, task: '', hidden: true }
  ],
  council: [{ key: member.key, hidden: false }]
};
const database = (version, value) => ({
  prepare: () => ({ first: async () => ({ version, layout: JSON.stringify(value) }) })
});

test('roster settings are separate per assignment and never supply a name, image or KGR duty', async () => {
  assert.deepEqual(
    parseLayout({
      ...layout,
      employees: [{ ...other, ...layout.employees[0] }, layout.employees[1]]
    }),
    layout
  );
  const roster = await readRoster(database(1, layout), current);
  assert.deepEqual(roster.employees, [
    { ...other, hidden: false, task: 'Jugendarbeit' },
    { ...person, hidden: true }
  ]);
  assert.deepEqual(roster.council, [{ ...member, hidden: false }]);
  for (const task of [
    '<script>',
    'x@example.org',
    'www.example.org',
    'https://example.org',
    '0431 123456',
    'x'.repeat(101)
  ]) {
    assert.equal(parseLayout({ ...layout, employees: [{ ...layout.employees[0], task }] }), null);
  }
  assert.equal(
    parseLayout({ ...layout, council: [{ ...layout.council[0], task: 'Mitglied' }] }),
    null
  );
  assert.equal(
    parseLayout({ ...layout, employees: layout.employees.concat(layout.employees) }),
    null
  );
  assert.equal(
    await saveRoster(
      null,
      1,
      { ...layout, council: [{ key: person.key, hidden: false }] },
      current
    ),
    false
  );
  assert.equal(await saveRoster(null, 1, { ...layout, employees: [] }, current), false);
});

test('absent or invalid settings never restore profiles outside the published selection', async () => {
  const available = { ...current, employees: [person] };
  assert.equal((await readRoster(database(0, null), available)).employees[0].hidden, false);
  const edited = await readRoster(database(1, layout), available);
  assert.equal(edited.employees.length, 1);
  assert.equal(edited.employees[0].hidden, true);
  const later = await readRoster(database(2, { ...layout, employees: [] }), current);
  assert.ok(later.employees.every((entry) => entry.hidden));
  await assert.rejects(readRoster(database(2, null), current));
});
