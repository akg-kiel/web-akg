import { createHash } from 'node:crypto';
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
type PeopleOptions = Options & {
  groupsApproved?: boolean;
  previewPortraitGroup?: string;
  approvedPortraitsOrigin?: string;
  officeKeys?: ReadonlySet<string>;
};

const councilRoles = new Map([
  ['13', 'Vorsitz'],
  ['17', 'Stellvertretender Vorsitz'],
  ['25', ''], // Keep the position between chairs and assessors, without a generic title.
  ['21', 'Ständiger Beisitz']
]);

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
async function readTeams(options: PeopleOptions, signal: AbortSignal, includeDeputy = false) {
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

  // On the consent-enabled branch, the parish also approved the KGR deputy
  // role, which CT omits from website/data. It still requires group 564.
  if (includeDeputy && names.get('17') === 'Co-Leitungsmitglied') allowed.get(council)?.add('17');
  if (options.officeKeys) allowed.delete(council);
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
    readTeams(options, AbortSignal.timeout(10_000), options.previewPortraitGroup === marker),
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

// Editorial preferences belong to the person in this team even when name,
// office or photo changes. This key is never proof of consent.
export function portraitKey(group: Team, person: string) {
  return createHash('sha256')
    .update(JSON.stringify([group, person]))
    .digest('hex');
}

function configuredPortraits(url: URL, options: PeopleOptions, branchView: 'branch' | 'editor') {
  if (url.protocol !== 'https:' || url.origin !== options.approvedPortraitsOrigin) return null;
  if (url.hostname.endsWith('.workers.dev')) {
    return options.previewPortraitGroup === marker ? getPortraits(options, branchView) : null;
  }
  // The separate staff requirement for the parish domain is unchanged.
  return getPortraits(options, 'staff');
}

export function getPublicPortraits(url: URL, options: PeopleOptions) {
  return configuredPortraits(url, options, 'branch');
}

export function getPreviewPortraits(options: PeopleOptions) {
  return getPortraits(options, 'preview');
}

// Only the authenticated POST may ask for names outside the public selection.
// A preview session on the website itself must never widen its response.
export function getEditorPortraits(url: URL, options: PeopleOptions) {
  if (!options.approvedPortraitsOrigin) return getPreviewPortraits(options);
  return configuredPortraits(url, options, 'editor');
}

async function getPortraits(
  options: PeopleOptions,
  audience: 'staff' | 'preview' | 'branch' | 'editor'
) {
  checkAccess(options);
  const signal = AbortSignal.timeout(15_000);
  const branch = audience === 'branch' || audience === 'editor';
  const { kgr, team, markers, staff } = await readTeams(options, signal, branch);
  const photos = new Map<string, Promise<string | null>>();

  async function portraits(group: Team, memberships: Map<string, Membership>) {
    const people = [];
    const withheld = new Set<string>();
    const missingConsent: string[] = [];
    for (const [id, membership] of memberships) {
      const key = portraitKey(group, id);
      if (options.officeKeys && !options.officeKeys.has(key)) continue;
      const marked = markers.has(id);
      if (!marked && branch) withheld.add(key);
      if (!marked && audience !== 'editor') continue;
      if (audience === 'staff' && !staff.has(id)) continue;
      const person = object(membership.person);
      const { firstName, lastName, isArchived, dateOfDeath } = object(person.domainAttributes);
      if (
        person.domainType !== 'person' ||
        numericId(person.domainIdentifier) !== id ||
        isArchived !== false ||
        dateOfDeath !== null ||
        !namePart(firstName) ||
        !namePart(lastName)
      ) {
        if (branch) withheld.add(key);
        continue;
      }
      const name = firstName.trim() + ' ' + lastName.trim();
      if (!marked) {
        missingConsent.push(name);
        continue;
      }
      let photo = photos.get(id);
      if (!photo) {
        if (photos.size >= 30) throw new Error('Portrait limit exceeded');
        photo = thumbnail(person.imageUrl, options, signal);
        photos.set(id, photo);
      }
      const task = group === council ? (councilRoles.get(membership.role) ?? '') : '';
      const rank = group === council ? [...councilRoles.keys()].indexOf(membership.role) : 0;
      people.push({ key, name, photo, task, rank });
    }
    people.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'de'));
    const entries = await Promise.all(
      people.map(async ({ key, name, photo, task }) => ({ key, name, photo: await photo, task }))
    );
    return {
      entries,
      withheld,
      unlisted: {
        missingConsent: missingConsent.sort((a, b) => a.localeCompare(b, 'de')),
        incomplete: withheld.size - missingConsent.length
      }
    };
  }

  const [board, employeesList] = await Promise.all([
    portraits(council, kgr),
    portraits(employees, team)
  ]);
  return {
    council: board.entries,
    employees: employeesList.entries,
    ...(branch && { withheld: { council: board.withheld, employees: employeesList.withheld } }),
    ...(audience === 'editor' && {
      unlisted: { council: board.unlisted, employees: employeesList.unlisted }
    })
  };
}

export type Portraits = Awaited<ReturnType<typeof getPortraits>>;
