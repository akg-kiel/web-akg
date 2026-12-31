import { thumbnail } from './portraits.ts';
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
type Membership = { role: string; person?: unknown };
type PeopleOptions = Options & { groupsApproved?: boolean };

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
  const people = new Map<string, Membership>();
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
      people.set(person, { role, person: group === marker ? undefined : member.person });
    }
  }
  return people;
}

// Always read grants, roles and memberships together. Nothing here is cached or client-facing.
async function readTeams(options: PeopleOptions, signal: AbortSignal) {
  const [grants, catalog] = await Promise.all([
    fetchRows('/website/data', options, signal),
    fetchRows('/group/roles', options, signal)
  ]);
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
      : new Map<string, Membership>()
  ]);
  return { kgr, team, markers, staff, rolesFor, names };
}

function checkAccess(options: PeopleOptions) {
  if (!options.token?.trim() || options.groupsApproved !== true) throw new Error('Check disabled');
}

// The normal dashboard request still returns counts only, never individual records.
export async function getPeopleCheck(options: PeopleOptions) {
  checkAccess(options);
  const groupIds = new Map<string, string>();
  const [{ kgr, team, markers, staff, rolesFor, names }, offers] = await Promise.all([
    readTeams(options, AbortSignal.timeout(10_000)),
    getGroups(options, groupIds)
  ]);
  if (offers.status !== 'ready' && offers.status !== 'empty') throw new Error('Groups unavailable');

  function totals(group: Team, people: Map<string, Membership>) {
    const ids = [...people.keys()];
    const roles = Array.from(rolesFor(group), (role) => ({
      name: names.get(role)!,
      count: ids.filter((id) => people.get(id)?.role === role).length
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

function namePart(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 120 &&
    !/[@<>:\d\r\n]/.test(value)
  );
}

// Public approval is scoped to one website, not to all aliases of a Worker.
// Leave the binding absent until the field and role approvals in AKG-78 are documented.
export function getPublicPortraits(
  url: URL,
  options: PeopleOptions & { approvedPortraitsOrigin?: string }
) {
  if (url.protocol !== 'https:' || url.origin !== options.approvedPortraitsOrigin) return null;
  return getPortraits(options, 'public');
}

export function getPreviewPortraits(options: PeopleOptions) {
  return getPortraits(options, 'preview');
}

async function getPortraits(options: PeopleOptions, audience: 'public' | 'preview') {
  checkAccess(options);
  const signal = AbortSignal.timeout(15_000);
  const { kgr, team, markers, staff } = await readTeams(options, signal);
  const photos = new Map<string, Promise<string | null>>();

  async function portraits(memberships: Map<string, Membership>) {
    const people = [];
    for (const [id, membership] of memberships) {
      if (!markers.has(id) || (audience === 'public' && !staff.has(id))) continue;
      const person = object(membership.person);
      const { firstName, lastName, isArchived, dateOfDeath } = object(person.domainAttributes);
      if (
        person.domainType !== 'person' ||
        numericId(person.domainIdentifier) !== id ||
        isArchived !== false ||
        dateOfDeath !== null ||
        !namePart(firstName) ||
        !namePart(lastName)
      )
        continue;
      const name = firstName.trim() + ' ' + lastName.trim();
      let photo = photos.get(id);
      if (!photo) {
        if (photos.size >= 30) throw new Error('Portrait limit exceeded');
        photo = thumbnail(person.imageUrl, options, signal);
        photos.set(id, photo);
      }
      people.push({ name, photo });
    }
    people.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return Promise.all(people.map(async ({ name, photo }) => ({ name, photo: await photo })));
  }

  const [council, employees] = await Promise.all([portraits(kgr), portraits(team)]);
  return { council, employees };
}

export type Portraits = Awaited<ReturnType<typeof getPortraits>>;
