import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLayout, readOffice, readRoster, saveRoster } from '../src/lib/server/roster.ts';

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
  prepare: () => ({
    first: async () => ({ version, layout: JSON.stringify(value && { keyVersion: 2, ...value }) })
  })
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
  await assert.rejects(readRoster(database(2, { ...layout, keyVersion: 1 }), current));
});

test('only visible, selected and currently public employees appear on Contact in roster order', async () => {
  const withOffice = {
    ...layout,
    employees: layout.employees.map((entry) => ({ ...entry, office: true }))
  };
  assert.equal(parseLayout({ ...layout, council: [{ ...layout.council[0], office: true }] }), null);
  assert.equal(
    parseLayout({ ...layout, employees: [{ ...layout.employees[0], office: 'true' }] }),
    null
  );
  assert.deepEqual(await readOffice(database(1, layout), () => assert.fail('No selection')), []);
  const db = database(1, withOffice);
  assert.deepEqual(
    await readOffice(db, async (keys) => {
      assert.deepEqual([...keys], [other.key]);
      return current;
    }),
    [{ ...other, task: 'Jugendarbeit' }]
  );
  assert.deepEqual(await readOffice(db, async () => ({ ...current, employees: [person] })), []);
  assert.deepEqual(await readOffice(db, () => null), []);
  withOffice.employees[1].hidden = false;
  const office = await readOffice(database(2, withOffice), async () => current);
  assert.deepEqual(
    office.map((p) => p.key),
    [other.key, person.key]
  );
});

test('consent adds new people but an unrelated edit preserves hidden settings and duties during withdrawal', async () => {
  const withheld = { employees: new Set([person.key]), council: new Set() };
  const later = { ...person, key: 'd'.repeat(64), name: 'Synthetic Delta' };
  const available = { ...current, employees: [other, later], withheld };
  const original = {
    ...layout,
    employees: [layout.employees[0], { ...layout.employees[1], task: 'Büro', office: true }]
  };
  const db = database(1, original);
  const roster = await readRoster(db, available);
  assert.deepEqual(
    roster.employees.map((p) => [p.key, p.hidden]),
    [
      [other.key, false],
      [later.key, false]
    ]
  );
  assert.ok(!JSON.stringify(roster).includes(person.key));
  assert.equal(await saveRoster(db, 1, original, available), false);
  let stored;
  const target = {
    prepare: (sql) =>
      sql.startsWith('SELECT')
        ? db.prepare()
        : {
            bind: (json, version) => ({
              run: async () => {
                assert.equal(version, 1);
                stored = JSON.parse(json);
                return { meta: { changes: 1 } };
              }
            })
          }
  };
  const moved = parseLayout({ council: layout.council, employees: roster.employees.toReversed() });
  assert.equal(await saveRoster(target, 1, moved, available), true);
  assert.equal(stored.keyVersion, 2);
  assert.equal(JSON.stringify(stored).includes('Synthetic'), false);
  const restored = await readRoster(database(2, stored), {
    ...current,
    employees: [later, person, other]
  });
  assert.equal(restored.employees[1].office, true);
  assert.deepEqual(
    restored.employees.map((p) => [p.key, p.hidden, p.task]),
    [
      [later.key, false, ''],
      [person.key, true, 'Büro'],
      [other.key, false, 'Jugendarbeit']
    ]
  );
});
