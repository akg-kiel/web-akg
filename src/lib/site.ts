export const siteName = 'Apostel-Kirchengemeinde Kiel';
export const siteOrigin = 'https://akg-kiel.de';

// A shared aspiration, not a formally adopted wording of the parish vision.
export const vision =
  'Wir wünschen uns eine Gemeinde, in der Menschen Jesus kennenlernen und im Glauben wachsen können.';

const youth = {
  href: '/angebote/kinder-jugend',
  label: 'Kinder & Jugend',
  detail: 'Konfi-Kurs & Freizeiten'
};
const lifeEvents = {
  href: '/kontakt#faqs',
  label: 'Kirche im Leben',
  detail: 'Taufe, Hochzeit & Trauer'
};
export const topicLinks = [youth, lifeEvents] as const;

export const places = [
  { href: '/kontakt#gemeindebuero', label: 'Gemeindebüro' },
  { href: '/kontakt#petruskirche', label: 'Petruskirche' },
  { href: '/kontakt#gemeindehaeuser', label: 'Gemeindehäuser' }
] as const;

// Confirmed by the parish. The forthcoming building website has no approved URL yet.
export const concertSite = {
  href: 'https://petruskirche.events/',
  label: 'Konzerte in der Petruskirche'
} as const;
export const cafeSite = { href: 'https://cafe-dreimaster.de/', label: 'Café Dreimaster' } as const;

export const youtubeChannel = 'https://www.youtube.com/channel/UCXlzBLKlUkgAXdd-gPjKZRw';
export const youtubeStreams = `${youtubeChannel}/streams`;

export const externalLinks = [
  concertSite,
  cafeSite,
  {
    href: youtubeChannel,
    label: 'YouTube-Kanal'
  },
  { href: 'https://akg-kiel.church.tools/?q=login#/', label: 'Intern (ChurchTools)' }
] as const;

export const navigation = [
  {
    href: '/gottesdienste',
    label: 'Gottesdienste',
    children: [
      { href: '/besuch', label: 'Dein erster Besuch' },
      { href: '/gottesdienste#formate', label: 'Gottesdienstformen' },
      { href: '/gottesdienste#kinder', label: 'Kindergottesdienst' },
      { href: youtubeStreams, label: 'Livestream auf YouTube' }
    ]
  },
  { href: '/aktuelles', label: 'Aktuelles', children: [] },
  {
    href: '/angebote',
    label: 'Angebote',
    children: [
      youth,
      { href: '/angebote?q=Hauskreise', label: 'Hauskreise' },
      { href: '/angebote#mitmachen', label: 'Mitmachen' }
    ]
  },
  {
    href: '/gemeinde',
    label: 'Gemeinde',
    children: [
      { href: '/gemeinde#kgr', label: 'Kirchengemeinderat' },
      { href: '/gemeinde#team', label: 'Hauptamtliches Team' },
      { href: '/gemeinde#leitbild', label: 'Unser Leitbild' },
      { href: '/gemeinde#kimosonu', label: 'Kiel und Kimosonu' }
    ]
  },
  {
    href: '/kontakt',
    label: 'Kontakt',
    children: [
      lifeEvents,
      { href: '/kontakt#gemeindebuero', label: 'Gemeindebüro' },
      { href: '/kontakt#orte', label: 'Kirche und Gemeindehäuser' },
      { href: '/kontakt#spenden', label: 'Spenden' }
    ]
  }
] as const;

export function currentPage(pathname: string, href: string) {
  if (pathname === href) return 'page' as const;
  if (pathname.startsWith(href + '/')) return 'location' as const;
  return undefined;
}

export function offerPath(id: string) {
  return `/angebote?angebot=${encodeURIComponent(id)}#angebot-${id}`;
}

export function servicePath(id: string) {
  const encoded = encodeURIComponent(id);
  return `/gottesdienste?termin=${encoded}#termin-${encoded}`;
}

export function detailPath(section: 'gottesdienste' | 'aktuelles', id: string) {
  return `/${section}/${encodeURIComponent(id)}`;
}

export function sourceIdFromPath(pathname: string) {
  try {
    return decodeURIComponent(pathname.replace(/\/+$/, '').split('/').at(-1) ?? '');
  } catch {
    return '';
  }
}

const timeZone = 'Europe/Berlin';
const dateFormat = new Intl.DateTimeFormat('de-DE', { timeZone, dateStyle: 'full' });
const longDateFormat = new Intl.DateTimeFormat('de-DE', { timeZone, dateStyle: 'long' });
const monthFormat = new Intl.DateTimeFormat('de-DE', { timeZone, month: 'long', year: 'numeric' });
const calendarFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone,
  day: 'numeric',
  month: 'short'
});
const timeFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone,
  timeStyle: 'short'
});

const timeWithOffsetFormat = new Intl.DateTimeFormat('de-DE', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'shortOffset'
});

export function formatMonth(value: string) {
  return monthFormat.format(new Date(value));
}

export function formatCalendarDay(value: string) {
  return calendarFormat
    .formatToParts(new Date(value))
    .filter((part) => part.type === 'day' || part.type === 'month')
    .map((part) => part.value);
}

export function formatNewsExcerpt(body: string, compact = false) {
  const characters = Array.from(body);
  // In lists only short notices fit in full; longer posts open via the headline.
  if (characters.length <= 220) return body;
  return compact ? '' : characters.slice(0, 220).join('') + '…';
}

export function formatDate(value: string, style: 'full' | 'long' = 'full') {
  const date = new Date(value);
  const format = style === 'long' ? longDateFormat : dateFormat;
  return Number.isFinite(date.getTime()) ? format.format(date) : 'Datum nicht verfügbar';
}

export function formatUpdated(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? `${dateFormat.format(date)}, ${timeFormat.format(date)} Uhr`
    : 'Zeitpunkt nicht verfügbar';
}

export function formatServiceTime(event: { start: string; end: string; allDay: boolean }) {
  const start = new Date(event.start);
  const end = new Date(event.end);
  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end < start ||
    (event.allDay && end.getTime() === start.getTime())
  ) {
    return 'Zeitangabe derzeit nicht verfügbar';
  }

  if (event.allDay) {
    // All-day ends are exclusive. Date-only values are calendar dates, not UTC instants.
    const lastDay = /^\d{4}-\d{2}-\d{2}$/.test(event.end)
      ? new Date(end.getTime() - 86_400_000)
      : new Date(end.getTime() - 1);
    const first = dateFormat.format(start);
    const last = dateFormat.format(lastDay);
    return `${first}${first === last ? '' : ` bis ${last}`} · ganztägig`;
  }

  const first = dateFormat.format(start);
  const last = dateFormat.format(end);
  if (first === last) {
    const startOffset = timeWithOffsetFormat
      .formatToParts(start)
      .find((part) => part.type === 'timeZoneName')?.value;
    const endOffset = timeWithOffsetFormat
      .formatToParts(end)
      .find((part) => part.type === 'timeZoneName')?.value;
    const format = startOffset === endOffset ? timeFormat : timeWithOffsetFormat;
    return `${first} · ${format.format(start)}–${format.format(end)} Uhr`;
  }
  return `${first}, ${timeFormat.format(start)} Uhr bis ${last}, ${timeFormat.format(end)} Uhr`;
}
