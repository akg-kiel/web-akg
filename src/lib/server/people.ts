import {
  fetchPages,
  fetchRows,
  getGroups,
  numericId,
  object,
  type Options
} from './churchtools.ts';

// Only these three group IDs may trigger membership reads. Never take them from a request.
const council = '23';
const employees = '115';
const marker = '564';
type Team = typeof council | typeof employees;

function requiredId(value: unknown) {
  const id = numericId(value);
  if (!id) throw new Error('Invalid ChurchTools reference');
  return id;
}

async function members(
  group: Team | typeof marker,
  roles: Set<string>,
  options: Options,
  signal: AbortSignal
) {
  const people = new Map<string, string>();
  if (group !== marker && !roles.size) return people;

  const filter = new URLSearchParams({ 'group_member_statuses[]': 'active' });
  for (const role of roles) filter.append('role_ids[]', role);
  for await (const rows of fetchPages(`/groups/${group}/members`, filter, options, signal)) {
    for (const row of rows) {
      const member = object(row);
      const ref = object(member.group);
      const role = requiredId(member.groupTypeRoleId);
      const person = requiredId(member.personId);
      if (
        ref.domainType !== 'group' ||
        requiredId(ref.domainIdentifier) !== group ||
        member.groupMemberStatus !== 'active' ||
        (group !== marker && !roles.has(role)) ||
        people.has(person)
      ) {
        throw new Error('Unexpected ChurchTools membership');
      }
      people.set(person, role);
    }
  }
  return people;
}

// Preview diagnostics only. A matching marker is not consent for this website (AKG-78).
// Project to counts here: even the authenticated client must not receive person identifiers.
export async function getPeopleCheck(options: Options & { groupsApproved?: boolean }) {
  if (!options.token?.trim() || options.groupsApproved !== true) throw new Error('Check disabled');
  const signal = AbortSignal.timeout(10_000);
  const groupIds = new Map<string, string>();
  const [grants, catalog, offers] = await Promise.all([
    fetchRows('/website/data', options, signal),
    fetchRows('/group/roles', options, signal),
    getGroups(options, groupIds)
  ]);
  if (offers.status !== 'ready' && offers.status !== 'empty') throw new Error('Groups unavailable');

  const names = new Map<string, string>();
  for (const row of catalog) {
    const role = object(row);
    if (typeof role.name !== 'string' || !role.name.trim()) throw new Error('Invalid role');
    names.set(requiredId(role.id), role.name);
  }

  const staff = new Set<string>();
  const allowed = new Map<string, Set<string>>();
  for (const row of grants) {
    const rule = object(row);
    const id = requiredId(rule.domainId);
    if (typeof rule.domainType !== 'string') throw new Error('Invalid website grant');
    if (rule.domainType === 'staff') staff.add(id);
    if (rule.domainType !== 'person') continue;
    const role = requiredId(rule.additionalId);
    if (!names.has(role)) throw new Error('Unknown role');
    const roles = allowed.get(id) ?? new Set<string>();
    roles.add(role);
    allowed.set(id, roles);
  }

  const rolesFor = (id: string) => allowed.get(id) ?? new Set<string>();
  const [kgr, team, markers] = await Promise.all([
    members(council, rolesFor(council), options, signal),
    members(employees, rolesFor(employees), options, signal),
    allowed.has(council) || allowed.has(employees)
      ? members(marker, new Set(), options, signal)
      : new Map<string, string>()
  ]);

  function totals(group: Team, people: Map<string, string>) {
    const ids = [...people.keys()];
    const roles = Array.from(rolesFor(group), (role) => ({
      name: names.get(role)!,
      count: ids.filter((id) => people.get(id) === role).length
    }));
    return {
      total: ids.length,
      individual: ids.filter((id) => staff.has(id)).length,
      marked: ids.filter((id) => markers.has(id)).length,
      both: ids.filter((id) => staff.has(id) && markers.has(id)).length,
      roles
    };
  }
  return {
    council: totals(council, kgr),
    employees: totals(employees, team),
    offers: offers.items.map(({ id, name }) => ({
      name,
      roles: Array.from(rolesFor(groupIds.get(id)!), (role) => names.get(role)!)
    }))
  };
}

export type PeopleCheck = Awaited<ReturnType<typeof getPeopleCheck>>;
