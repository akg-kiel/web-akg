import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  currentPage,
  detailPath,
  servicePath,
  sourceIdFromPath,
  formatCalendarDay,
  formatMonth,
  formatDate,
  formatNewsExcerpt,
  formatServiceTime,
  externalLinks
} from '../src/lib/site.ts';

test('the original Apostel logo is preserved byte-for-byte', async () => {
  const logo = await readFile(new URL('../public/images/apostel-logo.png', import.meta.url));
  assert.equal(
    createHash('sha256').update(logo).digest('hex'),
    'f876966571e2cf45b5c444047eadf9fef1ecafce4ffe43471bb87dfb79e3fec9'
  );
});

test('navigation and stable source identifiers do not depend on titles', () => {
  assert.equal(currentPage('/aktuelles', '/aktuelles'), 'page');
  assert.equal(currentPage('/aktuelles/example', '/aktuelles'), 'location');
  assert.equal(currentPage('/aktuelles-alt', '/aktuelles'), undefined);
  for (const id of ['2:901:2026-10-27T10:00:00.000Z', 'synthetic-post-1']) {
    const service = new URL(servicePath(id), 'https://example.test');
    assert.equal(service.pathname, '/gottesdienste');
    assert.equal(service.searchParams.get('termin'), id);
    assert.equal(decodeURIComponent(service.hash), '#termin-' + id);
    const path = detailPath('gottesdienste', id);
    assert.equal(sourceIdFromPath(path), id);
    assert.equal(sourceIdFromPath(path + '/'), id);
  }
  assert.equal(sourceIdFromPath('/aktuelles/%broken'), '');
  assert.equal(detailPath('aktuelles', 'a/b').split('/').length, 3);
  for (const link of externalLinks) {
    const url = new URL(link.href);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.username + url.password, '');
  }
});

test('the robots endpoint allows crawlers to reach page-level noindex instructions', async () => {
  const { GET } = await import('../src/pages/robots.txt.ts');
  const robots = await GET({});
  assert.match(robots.headers.get('content-type'), /^text\/plain\b/);
  // smoke.mjs checks the complementary noindex instructions on the actual served pages.
  assert.equal(await robots.text(), 'User-agent: *\nDisallow:\n');
});

test('news excerpts count Unicode code points without splitting supplementary characters', () => {
  for (const body of ['', 'Kurz', 'a'.repeat(220), '😀'.repeat(220), 'a'.repeat(219) + '😀']) {
    assert.equal(formatNewsExcerpt(body), body);
  }
  assert.equal(formatNewsExcerpt('a'.repeat(219) + '😀 Ende'), 'a'.repeat(219) + '😀…');
  assert.equal(formatNewsExcerpt('😀'.repeat(221)), '😀'.repeat(220) + '…');
});

test('homepage dates and calendar leaves use the same local day as the service listing', () => {
  const start = '2026-04-30T22:30:00Z';
  assert.deepEqual(formatCalendarDay(start), ['1', 'Mai']);
  assert.equal(formatMonth(start), 'Mai 2026');
  assert.equal(formatMonth('2026-12-31T23:15:00Z'), 'Januar 2027');
  assert.equal(formatDate(start, 'long'), '1. Mai 2026');
  assert.equal(formatDate(start), 'Freitag, 1. Mai 2026');
});

test('German service times follow Berlin DST and all-day exclusive end semantics', () => {
  assert.match(formatDate('2026-10-26T23:30:00Z'), /Dienstag, 27\. Oktober 2026/);
  assert.equal(
    formatServiceTime({
      start: '2026-01-25T09:00:00Z',
      end: '2026-01-25T10:00:00Z',
      allDay: false
    }),
    'Sonntag, 25. Januar 2026 · 10:00–11:00 Uhr'
  );
  assert.equal(
    formatServiceTime({
      start: '2026-07-26T08:00:00Z',
      end: '2026-07-26T09:00:00Z',
      allDay: false
    }),
    'Sonntag, 26. Juli 2026 · 10:00–11:00 Uhr'
  );
  assert.equal(
    formatServiceTime({
      start: '2026-10-25T00:50:00Z',
      end: '2026-10-25T01:10:00Z',
      allDay: false
    }),
    'Sonntag, 25. Oktober 2026 · 02:50 GMT+2–02:10 GMT+1 Uhr'
  );
  assert.equal(
    formatServiceTime({
      start: '2026-03-29T00:50:00Z',
      end: '2026-03-29T01:10:00Z',
      allDay: false
    }),
    'Sonntag, 29. März 2026 · 01:50 GMT+1–03:10 GMT+2 Uhr'
  );
  assert.equal(
    formatServiceTime({ start: '2026-03-28T23:00:00Z', end: '2026-03-29T22:00:00Z', allDay: true }),
    'Sonntag, 29. März 2026 · ganztägig'
  );
  assert.equal(
    formatServiceTime({ start: '2026-10-24T22:00:00Z', end: '2026-10-25T23:00:00Z', allDay: true }),
    'Sonntag, 25. Oktober 2026 · ganztägig'
  );
  assert.match(
    formatServiceTime({
      start: '2026-10-26T22:30:00Z',
      end: '2026-10-27T00:30:00Z',
      allDay: false
    }),
    /Montag.*23:30 Uhr bis Dienstag.*01:30 Uhr/
  );
  assert.equal(
    formatServiceTime({ start: 'invalid', end: 'invalid', allDay: false }),
    'Zeitangabe derzeit nicht verfügbar'
  );
  assert.equal(
    formatServiceTime({
      start: '2026-10-26T11:00:00Z',
      end: '2026-10-26T10:00:00Z',
      allDay: false
    }),
    'Zeitangabe derzeit nicht verfügbar'
  );
});
