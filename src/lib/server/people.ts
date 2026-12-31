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
type PeopleOptions = Options & { groupsApproved?: boolean; previewPortraitGrants?: string };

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

  // Only the specifically reviewed deputy on the preview branch may use role 17
  // outside CT's website permissions. Never widen the general website grant.
  const councilPermissions = allowed.get(council);
  const deputyException =
    includeDeputy &&
    !!councilPermissions &&
    !councilPermissions.has('17') &&
    names.get('17') === 'Co-Leitungsmitglied';
  if (deputyException) councilPermissions.add('17');
  const rolesFor = (id: string) => allowed.get(id) ?? new Set<string>();
  const [kgr, team, markers] = await Promise.all([
    members(council, rolesFor(council), options, signal),
    members(employees, rolesFor(employees), options, signal),
    allowed.has(council) || allowed.has(employees)
      ? members(marker, new Set(), options, signal)
      : new Map<string, Membership>()
  ]);
  return { kgr, team, markers, staff, rolesFor, names, deputyException };
}

function checkAccess(options: PeopleOptions) {
  if (!options.token?.trim() || options.groupsApproved !== true) throw new Error('Check disabled');
}

// The normal dashboard request still returns counts only, never individual records.
export async function getPeopleCheck(options: PeopleOptions) {
  checkAccess(options);
  const groupIds = new Map<string, string>();
  const [{ kgr, team, markers, staff, rolesFor, names }, offers] = await Promise.all([
    readTeams(options, AbortSignal.timeout(10_000), !!branchGrants(options)?.deputy),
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

// AKG-140: the public branch was approved for the reviewed portraits, not
// future members or replacement images. Neither names nor images live in the binding.
type PortraitGrants = {
  photos: Record<string, string>;
  withoutMarker: Set<string>;
  deputy?: string;
};

function branchGrants(options: PeopleOptions): PortraitGrants | null {
  if (!options.previewPortraitGrants) return null;
  const data = JSON.parse(options.previewPortraitGrants);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  // The original AKG-140 snapshot was a flat photo map with no exceptions.
  if (!data.photos) return { photos: data, withoutMarker: new Set() };
  if (typeof data.photos !== 'object' || !Array.isArray(data.withoutMarker)) return null;
  return { photos: data.photos, withoutMarker: new Set(data.withoutMarker), deputy: data.deputy };
}

const fingerprint = (value: string) => createHash('sha256').update(value).digest('hex');

export function portraitKey(group: string, id: string, role: string, name: string) {
  return fingerprint(JSON.stringify([group, id, role, name]));
}

export function getPublicPortraits(
  url: URL,
  options: PeopleOptions & { approvedPortraitsOrigin?: string }
) {
  if (url.protocol !== 'https:' || url.origin !== options.approvedPortraitsOrigin) return null;
  if (url.hostname.endsWith('.workers.dev')) {
    const grants = branchGrants(options);
    return grants ? getPortraits(options, grants) : null;
  }
  // The separate staff requirement for the parish domain is unchanged.
  return getPortraits(options, 'staff');
}

export function getPreviewPortraits(options: PeopleOptions) {
  return getPortraits(options, 'preview');
}

async function getPortraits(
  options: PeopleOptions,
  audience: 'staff' | 'preview' | PortraitGrants
) {
  checkAccess(options);
  const signal = AbortSignal.timeout(15_000);
  const grants = typeof audience === 'object' ? audience : null;
  const { kgr, team, markers, staff, deputyException } = await readTeams(
    options,
    signal,
    !!grants?.deputy
  );
  const photos = new Map<string, Promise<string | null>>();

  async function portraits(group: Team, memberships: Map<string, Membership>) {
    const people = [];
    for (const [id, membership] of memberships) {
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
      )
        continue;
      const name = firstName.trim() + ' ' + lastName.trim();
      const approval = portraitKey(group, id, membership.role, name);
      if (!markers.has(id) && !grants?.withoutMarker.has(approval)) continue;
      if (
        deputyException &&
        group === council &&
        membership.role === '17' &&
        grants?.deputy !== approval
      )
        continue;
      let approvedPhoto: string | undefined;
      if (grants) {
        approvedPhoto = grants.photos[approval];
        if (typeof approvedPhoto !== 'string' || !/^[a-f0-9]{64}$/.test(approvedPhoto)) continue;
      }
      let photo = photos.get(id);
      if (!photo) {
        if (photos.size >= 30) throw new Error('Portrait limit exceeded');
        photo = thumbnail(person.imageUrl, options, signal);
        photos.set(id, photo);
      }
      // The per-assignment editor key is not a grant. Neither it nor a CT ID
      // belongs in public markup. The same person can be edited in both lists.
      const key = fingerprint('editor:' + approval);
      const task = group === council ? (councilRoles.get(membership.role) ?? '') : '';
      const rank = group === council ? [...councilRoles.keys()].indexOf(membership.role) : 0;
      people.push({ key, name, photo, approvedPhoto, task, rank });
    }
    people.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'de'));
    return Promise.all(
      people.map(async ({ key, name, photo, approvedPhoto, task }) => {
        const image = await photo;
        if (image && approvedPhoto && fingerprint(image) !== approvedPhoto)
          return { key, name, photo: null, task, photoChanged: true };
        return { key, name, photo: image, task };
      })
    );
  }

  const [councilProfiles, teamProfiles] = await Promise.all([
    portraits(council, kgr),
    portraits(employees, team)
  ]);
  // Report only counts for excluded assignments, never names, keys or pictures.
  const unlisted = {
    council: kgr.size - councilProfiles.length,
    employees: team.size - teamProfiles.length
  };
  return { council: councilProfiles, employees: teamProfiles, ...(grants && { unlisted }) };
}

export type Portraits = Awaited<ReturnType<typeof getPortraits>>;
