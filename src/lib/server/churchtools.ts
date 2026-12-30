import { Buffer } from 'node:buffer';

export interface EventItem {
  id: string;
  kind: 'service';
  title: string;
  start: string;
  end: string;
  allDay: boolean;
}

export interface NewsItem {
  id: string;
  title: string;
  body?: string;
  publishedAt: string;
  expiresAt?: string;
  updatedAt?: string;
}

export interface GroupOffer {
  id: string;
  name: string;
  type: string;
  description?: string;
  meetingTime?: string;
  weekday?: number;
  contactUrl?: string;
  endDate?: string;
}

export interface ContentResult<T> {
  status: 'ready' | 'empty' | 'stale' | 'unavailable' | 'disabled';
  items: T[];
  updatedAt?: string;
}

export type Options = {
  token?: string;
  /** Legacy caller option, deliberately ignored: mutable publication snapshots are not cached. */
  cache?: Cache;
  /** Test seams; production callers use native fetch and the system clock. */
  fetch?: typeof fetch;
  now?: () => number;
};
type ObjectData = Record<string, unknown>;
type Project<T> = (value: unknown, now: number) => T | undefined;

const API = 'https://akg-kiel.church.tools/api';
const MAX_BYTES = 1024 * 1024;
const MAX_ITEMS = 1000;
const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const INVALID_SOURCE = new Error('Invalid public source');
const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

export function object(value: unknown): ObjectData {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as ObjectData)
    : {};
}

export function numericId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === 'string' && /^[1-9]\d{0,14}$/.test(value)) return value;
  return undefined;
}

function postId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function timestamp(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match =
    /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
      value
    );
  if (!match || !Number.isFinite(Date.parse(value))) return undefined;
  const day = new Date(`${match[1]}T00:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== match[1])
    return undefined;
  return new Date(value).toISOString();
}

function serviceWindow(now: number) {
  const from = localDay.format(now);
  const until = new Date(`${from}T00:00:00Z`);
  const month = until.getUTCMonth();
  until.setUTCFullYear(until.getUTCFullYear() + 1);
  if (until.getUTCMonth() !== month) until.setUTCDate(0);
  return { from, to: until.toISOString().slice(0, 10) };
}

function publicEvent(value: unknown, now: number): EventItem | undefined {
  const item = object(value);
  const start = timestamp(item.start);
  const end = timestamp(item.end);
  const { to } = serviceWindow(now);
  if (
    typeof item.id !== 'string' ||
    !/^2:[1-9]\d{0,14}:/.test(item.id) ||
    item.kind !== 'service' ||
    !text(item.title, 255) ||
    !start ||
    !end ||
    item.id.split(':').slice(2).join(':') !== start ||
    typeof item.allDay !== 'boolean' ||
    end < start ||
    Date.parse(end) < now ||
    localDay.format(Date.parse(start)) >= to
  )
    return undefined;
  return { id: item.id, kind: 'service', title: item.title, start, end, allDay: item.allDay };
}

function publicNews(value: unknown, now: number): NewsItem | undefined {
  const item = object(value);
  const publishedAt = timestamp(item.publishedAt);
  const expiresAt = item.expiresAt === undefined ? undefined : timestamp(item.expiresAt);
  const updatedAt = item.updatedAt === undefined ? undefined : timestamp(item.updatedAt);
  if (
    !postId(item.id) ||
    !text(item.title, 1000) ||
    !publishedAt ||
    Date.parse(publishedAt) > now ||
    (item.expiresAt !== undefined && (!expiresAt || Date.parse(expiresAt) <= now)) ||
    (item.updatedAt !== undefined && !updatedAt) ||
    (item.body !== undefined && (typeof item.body !== 'string' || item.body.length > 100_000))
  )
    return undefined;
  return {
    id: item.id,
    title: item.title,
    publishedAt,
    ...(typeof item.body === 'string' && item.body.trim() ? { body: item.body } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(updatedAt ? { updatedAt } : {})
  };
}

function mapService(value: unknown, now: number): EventItem | undefined {
  const appointment = object(object(value).appointment);
  const base = object(appointment.base);
  const calendar = object(base.calendar);
  const calculated = object(appointment.calculated);
  const id = numericId(base.id);
  const start = timestamp(calculated.startDate);
  if (
    numericId(calendar.id) !== '2' ||
    calendar.isPublic !== true ||
    base.isInternal !== false ||
    !id ||
    !start
  )
    return undefined;
  return publicEvent(
    {
      id: `2:${id}:${start}`,
      kind: 'service',
      title: base.title,
      start,
      end: calculated.endDate,
      allDay: base.allDay
    },
    now
  );
}

function mapNews(value: unknown, groups: Set<string>, now: number): NewsItem | undefined {
  const post = object(value);
  const group = object(post.group);
  const groupId = numericId(group.domainIdentifier);
  const scheduled = post.publicationDate == null ? undefined : timestamp(post.publicationDate);
  if (
    !groupId ||
    !groups.has(groupId) ||
    group.domainType !== 'group' ||
    post.groupVisibility !== 'public' ||
    post.visibility !== 'group_visible' ||
    post.isBanned !== false ||
    !('expirationDate' in post) ||
    (post.expirationDate !== null && !timestamp(post.expirationDate)) ||
    (post.publicationDate != null && (!scheduled || Date.parse(scheduled) > now)) ||
    (post.content != null && typeof post.content !== 'string')
  )
    return undefined;
  return publicNews(
    {
      id: post.guid,
      title: post.title,
      body: post.content ?? undefined,
      publishedAt: post.publishedDate,
      expiresAt: post.expirationDate ?? undefined,
      updatedAt: post.lastEditedDate ?? undefined
    },
    now
  );
}

export async function readBytes(response: Response, maxBytes: number) {
  const length = response.headers.get('content-length');
  if ((length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) || !response.body) {
    await response.body?.cancel();
    throw INVALID_SOURCE;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw INVALID_SOURCE;
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function readJson(response: Response): Promise<unknown> {
  const bytes = await readBytes(response, MAX_BYTES);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw INVALID_SOURCE;
  }
}

async function fetchEnvelope(
  path: string,
  options: Options,
  signal: AbortSignal
): Promise<ObjectData> {
  // Public content must be visible without any privileges of the technical account.
  const needsLogin =
    path === '/website/data' ||
    path === '/group/grouptypes' ||
    path === '/group/roles' ||
    /^\/groups\/\d+\/members\?/.test(path);
  const response = await (options.fetch ?? fetch)(`${API}${path}`, {
    headers: {
      Accept: 'application/json',
      ...(needsLogin ? { Authorization: `Login ${options.token}` } : {})
    },
    // Workers has no redirect:error mode. Inspect responses without following them.
    redirect: 'manual',
    signal,
    cache: 'no-store',
    credentials: 'omit'
  });
  if (response.status !== 200 || response.redirected) {
    await response.body?.cancel();
    if (response.status >= 400 && response.status < 500 && response.status !== 429)
      throw INVALID_SOURCE;
    throw new Error('Public source unavailable');
  }
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel();
    throw INVALID_SOURCE;
  }
  const envelope = object(await readJson(response));
  if (
    !Array.isArray(envelope.data) ||
    envelope.data.length > MAX_ITEMS ||
    object(envelope.meta).count !== envelope.data.length
  )
    throw INVALID_SOURCE;
  return envelope;
}

export async function* fetchPages(
  path: string,
  query: URLSearchParams,
  options: Options,
  signal: AbortSignal
) {
  let total: number | undefined;
  query.set('limit', String(PAGE_SIZE));
  for (let page = 1; page <= MAX_PAGES; page++) {
    query.set('page', String(page));
    const envelope = await fetchEnvelope(`${path}?${query}`, options, signal);
    const rows = envelope.data as unknown[];
    const pagination = object(object(envelope.meta).pagination);
    if (
      typeof pagination.total !== 'number' ||
      !Number.isSafeInteger(pagination.total) ||
      pagination.total < 0 ||
      pagination.total > MAX_ITEMS ||
      pagination.current !== page ||
      pagination.limit !== PAGE_SIZE ||
      pagination.lastPage !== Math.max(1, Math.ceil(pagination.total / PAGE_SIZE)) ||
      (total !== undefined && total !== pagination.total) ||
      rows.length !== Math.min(PAGE_SIZE, Math.max(0, pagination.total - (page - 1) * PAGE_SIZE))
    )
      throw INVALID_SOURCE;
    total = pagination.total;
    yield rows;
    if (page === pagination.lastPage) return;
  }
  throw INVALID_SOURCE;
}

export async function fetchRows(path: string, options: Options, signal: AbortSignal) {
  return (await fetchEnvelope(path, options, signal)).data as unknown[];
}

async function readGrants(options: Options, signal: AbortSignal) {
  // No domainData include: avoid retrieving staff names or other unused resource fields.
  const rows = await fetchRows('/website/data', options, signal);
  const calendars = new Set<string>();
  const postGroups = new Set<string>();
  for (const row of rows) {
    const item = object(row);
    const id = numericId(item.domainId);
    if (typeof item.domainType !== 'string' || !id) throw INVALID_SOURCE;
    if (item.domainType === 'calendar') calendars.add(id);
    if (item.domainType === 'posts-in-group') postGroups.add(id);
  }
  return { calendars, postGroups };
}

function projectItems<T extends { id: string }>(
  rows: unknown[],
  project: Project<T>,
  now: number
): T[] {
  const items = new Map<string, T>();
  let discarded = 0;
  for (const row of rows) {
    const item = project(row, now);
    if (item) items.set(item.id, item);
    else discarded++;
  }
  // Counts only: never log source rows, IDs, tokens, titles, or exception messages.
  if (discarded) console.warn(`ChurchTools: ${discarded} records excluded by public mapping.`);
  return [...items.values()];
}

async function content<T extends { id: string }>(
  options: Options,
  project: Project<T>,
  load: (signal: AbortSignal, now: number) => Promise<T[]>
): Promise<ContentResult<T>> {
  if (!options.token?.trim()) return { status: 'unavailable', items: [] };
  // ponytail: publication grants have no source revision and Cache API has no atomic writes.
  // Ignore legacy snapshots; restore caching only with source-backed revision/ordering.
  const now = options.now ?? Date.now;
  const started = now();
  try {
    const items = await load(AbortSignal.timeout(10_000), started);
    const current = now();
    const visible = items.flatMap((item) => {
      const mapped = project(item, current);
      return mapped ? [mapped] : [];
    });
    return {
      status: visible.length ? 'ready' : 'empty',
      items: visible,
      updatedAt: new Date(started).toISOString()
    };
  } catch {
    return { status: 'unavailable', items: [] };
  }
}

function httpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function publicGroup(value: unknown, now: number): GroupOffer | undefined {
  const item = object(value);
  if (!postId(item.id) || !text(item.name, 255) || !text(item.type, 255)) return undefined;
  if (
    item.endDate !== undefined &&
    (typeof item.endDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(item.endDate) ||
      !timestamp(`${item.endDate}T00:00:00Z`) ||
      item.endDate < localDay.format(now))
  )
    return undefined;
  const contactUrl = httpsUrl(item.contactUrl);
  return {
    id: item.id,
    name: item.name,
    type: item.type,
    ...(text(item.description, 10000) ? { description: item.description } : {}),
    ...(text(item.meetingTime, 100) ? { meetingTime: item.meetingTime } : {}),
    ...(typeof item.weekday === 'number' &&
    Number.isInteger(item.weekday) &&
    item.weekday >= 0 &&
    item.weekday <= 6
      ? { weekday: item.weekday }
      : {}),
    ...(contactUrl ? { contactUrl } : {}),
    ...(typeof item.endDate === 'string' ? { endDate: item.endDate } : {})
  };
}

export async function getGroups(
  options: Options & { groupsApproved?: boolean },
  // Optional join for the admin check only. Never add numeric CT IDs to GroupOffer.
  groupIds?: Map<string, string>
): Promise<ContentResult<GroupOffer>> {
  if (options.groupsApproved !== true) return { status: 'disabled', items: [] };
  return content(options, publicGroup, async (signal, now) => {
    const types = new Map<string, string>();
    for (const row of await fetchRows('/group/grouptypes', options, signal)) {
      const type = object(row);
      const id = numericId(type.id);
      if (id && ['1', '2', '3', '5'].includes(id) && text(type.name, 255)) types.set(id, type.name);
    }
    if (!types.size) throw INVALID_SOURCE;
    const items: GroupOffer[] = [];
    const seen = new Set<string>();
    const guids = new Set<string>();
    // Anonymous reads prove public visibility independently of the token's permissions.
    const query = new URLSearchParams({ visibility: 'public' });
    for await (const rows of fetchPages('/groups', query, options, signal)) {
      for (const row of rows) {
        const id = numericId(object(row).id);
        if (!id || seen.has(id)) throw INVALID_SOURCE;
        seen.add(id);
        const guid = object(row).guid;
        if (postId(guid)) {
          if (guids.has(guid)) throw INVALID_SOURCE;
          guids.add(guid);
          groupIds?.set(guid, id);
        }
      }
      items.push(
        ...projectItems(
          rows,
          (row, current) => {
            const group = object(row);
            const info = object(group.information);
            const settings = object(group.settings);
            const type = types.get(numericId(info.groupTypeId) ?? '');
            if (
              !type ||
              settings.visibility !== 'public' ||
              settings.isHidden !== false ||
              numericId(info.groupStatusId) !== '1'
            )
              return undefined;
            return publicGroup(
              {
                id: group.guid,
                name: group.name,
                type,
                description: info.note,
                meetingTime: info.meetingTime,
                weekday: info.weekday,
                contactUrl: info.groupHomepageUrl,
                endDate: info.endDate ?? undefined
              },
              current
            );
          },
          now
        )
      );
    }
    return items.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  });
}

type ServiceOptions = Options & { servicesApproved?: boolean };

export function getServices(options: ServiceOptions) {
  return serviceFeed(options, readGrants);
}

export function getNews(options: Options) {
  return newsFeed(options, readGrants);
}

export async function getHomeContent(options: ServiceOptions & { groupsApproved?: boolean }) {
  // Share one in-flight grant check for this render only, never across requests.
  let pending: ReturnType<typeof readGrants> | undefined;
  const grants: typeof readGrants = (opts, signal) => (pending ??= readGrants(opts, signal));
  const [services, news, groups] = await Promise.all([
    serviceFeed(options, grants),
    newsFeed(options, grants),
    getGroups(options)
  ]);
  return { services, news, groups };
}

async function serviceFeed(
  options: ServiceOptions,
  grants: typeof readGrants
): Promise<ContentResult<EventItem>> {
  if (options.servicesApproved !== true) return { status: 'disabled', items: [] };
  return content(options, publicEvent, async (signal, now) => {
    const { calendars } = await grants(options, signal);
    if (!calendars.has('2')) return [];
    const query = new URLSearchParams(serviceWindow(now));
    // isPublic is a legacy category flag, not a permission check. An anonymous
    // request also proves public access; a token must not grant extra calendar data.
    const rows = await fetchRows(`/calendars/2/appointments?${query}`, options, signal);
    return projectItems(rows, mapService, now).sort((a, b) => a.start.localeCompare(b.start));
  });
}

function newsFeed(options: Options, grants: typeof readGrants): Promise<ContentResult<NewsItem>> {
  return content(options, publicNews, async (signal, now) => {
    const { postGroups: groups } = await grants(options, signal);
    if (!groups.size) return [];
    const query = new URLSearchParams({
      group_visibility: 'public',
      post_visibility: 'group_visible',
      limit: String(PAGE_SIZE)
    });
    for (const group of groups) query.append('group_ids[]', group);
    const items: NewsItem[] = [];
    let previousCursor = '';
    for (let page = 0; page < MAX_PAGES; page++) {
      const rows = await fetchRows(`/posts?${query}`, options, signal);
      if (rows.length > PAGE_SIZE) throw INVALID_SOURCE;
      items.push(...projectItems(rows, (row, current) => mapNews(row, groups, current), now));
      if (rows.length < PAGE_SIZE)
        return [...new Map(items.map((item) => [item.id, item])).values()].sort((a, b) =>
          b.publishedAt.localeCompare(a.publishedAt)
        );
      const last = object(rows.at(-1));
      const before = timestamp(last.publishedDate);
      if (!before || !postId(last.guid)) throw INVALID_SOURCE;
      const cursor = `${before}/${last.guid}`;
      if (previousCursor && cursor >= previousCursor) throw INVALID_SOURCE;
      previousCursor = cursor;
      query.set('before', before);
      query.set('last_post_identifier', last.guid);
    }
    // Never publish a silently truncated feed or cache a partial refresh.
    throw INVALID_SOURCE;
  });
}
