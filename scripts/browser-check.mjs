import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { photos, publishedPhotos } from '../src/lib/photos.mjs';

const require = createRequire(import.meta.url);
assert.equal(
  require('playwright-core/package.json').version,
  process.env.PLAYWRIGHT_VERSION,
  'Run browser checks inside devenv; the Playwright client and Nix browsers must match'
);
const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:8787');
const fixtures = process.env.EXPECT_OFFER_FIXTURES === '1';
const live = process.env.EXPECT_LIVE_CHURCHTOOLS === '1';
// Inspect live pixels in memory, not in the shared fixture evidence directory.
const evidence = fixtures ? '/tmp/akg-130-fixture-qa' : '/tmp/akg-130-qa';
if (!live) await mkdir(evidence, { recursive: true });
const primaryPaths = ['/gottesdienste', '/aktuelles', '/angebote', '/gemeinde', '/kontakt'];
const topicPaths = ['/angebote/kinder-jugend', '/kontakt#faqs'];
const placePaths = ['/kontakt#gemeindebuero', '/kontakt#petruskirche', '/kontakt#gemeindehaeuser'];
const routes = [
  '/',
  '/besuch',
  ...primaryPaths,
  '/angebote/kinder-jugend',
  '/impressum',
  '/datenschutz',
  '/bildnachweise',
  ...(fixtures ? ['/aktuelles/synthetic-news-b'] : [])
];
const cafe = 'https://cafe-dreimaster.de/';
const concerts = 'https://petruskirche.events/';
const churchTools = 'https://akg-kiel.church.tools/?q=login#/';
const youtube = 'https://www.youtube.com/channel/UCXlzBLKlUkgAXdd-gPjKZRw';
const widths = [320, 390, 768, 1024, 1440];
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const violations = [];
const errors = [];
const assetFailures = [];
const thirdPartyRequests = new Set();
const screenshots = [];
const report = { routes: routes.length, widths, violations, errors, assetFailures, screenshots };
const hero = (page) => page.locator('main section.welcome');
const heroActions = (page) => hero(page).getByRole('link');
const homeOffers = (page) => page.locator('main a[href^="/angebote?angebot="]');
const offerDetails = (page) => page.locator('main details[id^="angebot-"]');
async function goto(page, path) {
  const response = await page.goto(new URL(path, origin).href);
  assert.equal(response?.status(), 200, `${path}: expected a rendered page`);
}

async function observedContext(options) {
  const context = await browser.newContext(options);
  context.on('weberror', (event) => errors.push(String(event.error())));
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin.origin)
      thirdPartyRequests.add(url.href);
  });
  const isAsset = (request) =>
    ['image', 'font', 'script', 'stylesheet'].includes(request.resourceType());
  context.on('response', (response) => {
    if (isAsset(response.request()) && response.status() >= 400)
      assetFailures.push(`${response.status()} ${response.url()}`);
  });
  context.on('requestfailed', (request) => {
    // Browser-cancelled loads when navigating away (and our deliberate image abort) are not bad assets.
    const reason = request.failure()?.errorText;
    if (isAsset(request) && reason !== 'net::ERR_ABORTED')
      assetFailures.push(`${reason} ${request.url()}`);
  });
  return context;
}

async function readyForInspection(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.locator('img').evaluateAll((images) =>
    Promise.all(
      images.map((image) => {
        image.loading = 'eager';
        return image.decode().catch(() => {
          throw new Error(
            `Image did not decode on ${location.pathname}: ${image.src.startsWith('data:') ? 'inline' : image.currentSrc || image.src}`
          );
        });
      })
    )
  );
}

async function capture(page, name, { fullPage = true } = {}) {
  if (!fixtures && (await page.locator('.portraits').count())) return;
  // decode() can finish before Chromium paints an async image. Do not archive a
  // flat placeholder as photographic evidence. Ignore deliberate failed-image cases.
  const regions = fullPage
    ? await page.locator('main figure img').evaluateAll((images) =>
        images
          .filter((im) => im.naturalWidth > 0)
          .map((im) => {
            const r = im.getBoundingClientRect();
            return {
              left: Math.floor(scrollX + r.left + r.width / 4),
              // The welcome headline can overlap the bottom of the photograph.
              top: Math.floor(scrollY + r.top + r.height / 8),
              width: Math.max(1, Math.floor(r.width / 2)),
              height: Math.max(1, Math.floor(r.height / 4))
            };
          })
      )
    : [];
  // Each screenshot waits for another paint. An in-page animation frame won't
  // run with JavaScript disabled, including in the failed-photo check.
  for (let attempt = 0; attempt < 5; attempt++) {
    const png = await page.screenshot({
      path: live ? undefined : `${evidence}/${name}.png`,
      fullPage
    });
    const painted = await Promise.all(
      regions.map(async (region) => {
        const pixels = await sharp(png).extract(region).resize(8, 8).greyscale().raw().toBuffer();
        return Math.max(...pixels) - Math.min(...pixels) > 3;
      })
    );
    if (painted.every(Boolean)) {
      screenshots.push(`${name}.png`);
      return;
    }
  }
  assert.fail(`${name}: photograph missing from the painted screenshot`);
}

async function checkReflow(page, label) {
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
    false,
    label
  );
}

async function checkAxe(page, route, width) {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const findings = await page.evaluate(
    async () =>
      (
        await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
        })
      ).violations
  );
  violations.push(
    ...findings.map(({ id, impact, nodes }) => ({
      route,
      width,
      id,
      impact,
      targets: nodes.map((node) => node.target)
    }))
  );
}

async function checkLinks(scope, paths, label) {
  const available = await scope
    .getByRole('link', { name: /\S/ })
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  for (const path of paths)
    assert.ok(available.includes(path), `${label}: missing accessible link to ${path}`);
}

async function checkPrimaryNavigation(header, path) {
  const nav = header.getByRole('navigation', { name: /hauptnavigation/i });
  await checkLinks(nav, primaryPaths, 'Primary navigation');
  assert.equal(await nav.getByRole('link').count(), primaryPaths.length);
  const active = primaryPaths.find((href) => path === href || path.startsWith(href + '/'));
  const marked = nav.locator('.primary-link[aria-current]:not([aria-current="false"])');
  assert.equal(await marked.count(), active ? 1 : 0, `${path}: active primary destination`);
  if (active) {
    assert.equal(await marked.getAttribute('href'), active);
    assert.equal(await marked.getAttribute('aria-current'), active === path ? 'page' : 'location');
  }
}

async function checkImages(page, label) {
  assert.equal(
    await page.locator('header a[href="/"] img').getAttribute('src'),
    '/images/apostel-logo.png',
    `${label}: original logo`
  );
  const distorted = await page.locator('img').evaluateAll((images) =>
    images
      .filter((image) => {
        const box = image.getBoundingClientRect();
        const ratio = image.naturalWidth / image.naturalHeight;
        return (
          !image.naturalWidth ||
          (box.width > 20 &&
            getComputedStyle(image).objectFit === 'fill' &&
            Math.abs(box.width / box.height - ratio) / ratio > 0.05)
        );
      })
      .map((image) => (image.src.startsWith('data:') ? 'inline' : image.currentSrc))
  );
  assert.deepEqual(distorted, [], `${label}: broken or distorted images`);
  assert.equal(
    await page
      .locator('main img:not(figure img, :is(#team, #kgr, #gemeindebuero) .portraits img)')
      .count(),
    0,
    `${label}: photo outside its figure`
  );
  for (const figure of await page.locator('main figure:has(img)').all()) {
    const img = figure.locator('img');
    const filename = await img.evaluate((image) => new URL(image.currentSrc).pathname);
    const basename = filename.match(/^\/images\/(.+)-\d+\.webp$/)?.[1];
    const photo = Object.values(photos).find((candidate) => candidate.name === basename);
    assert.ok(photo?.publicApproved, `${label}: unapproved photograph ${filename}`);
    assert.ok(photo.generatedWith, `${label}: real photograph in the draft ${filename}`);
    assert.equal(await img.getAttribute('alt'), photo.alt, `${label}: missing image description`);
    assert.equal((await figure.innerText()).trim(), '', `${label}: no inline photo credits`);
  }
  await checkLinks(page.getByRole('contentinfo'), ['/bildnachweise'], label);
  assert.equal(
    await page
      .locator('main figure:has(img)')
      .locator('a,button,summary,[role="link"],[role="button"],[tabindex]:not([tabindex^="-"])')
      .count(),
    0,
    `${label}: interactive photo`
  );
  assert.equal(
    await page
      .locator('main figure img')
      .evaluateAll((images) =>
        images.some(
          (image) => image.closest('a,button,summary,[role="button"],[role="link"]') !== null
        )
      ),
    false,
    `${label}: photo inside a control`
  );
}

async function checkCredits(page) {
  const credits = page.getByRole('main').getByRole('listitem');
  assert.equal(await credits.count(), publishedPhotos.length);
  for (const photo of publishedPhotos) {
    const entry = credits.filter({ hasText: photo.caption });
    assert.ok(await entry.isVisible(), `Visible credit for ${photo.name}`);
    const credit = await entry.innerText();
    if (photo.generatedWith) {
      const section = await entry.locator('xpath=ancestor::section[1]').innerText();
      assert.match(section, /KI-Symbolbilder/);
      assert.ok(section.includes(photo.generatedWith));
      assert.equal(await entry.getByRole('link').count(), 0, 'No private generation link');
      continue;
    }
    if (photo.author) assert.ok(credit.includes(photo.author), `Photographer for ${photo.name}`);
    const links = [photo.source];
    if (photo.license) {
      links.push(`https://creativecommons.org/licenses/by-sa/${photo.license}/`);
      assert.match(credit, /Ausschnitt, komprimiert/);
    }
    await checkLinks(entry, links, photo.name);
  }
}

async function checkHome(page) {
  assert.equal(await hero(page).count(), 1, 'One welcome hero');
  const title = hero(page).getByRole('heading', { level: 1 });
  assert.ok(await title.isVisible(), 'Visible homepage title');
  assert.equal(await hero(page).locator('p').count(), 0, 'No additional introductory paragraph');
  const statements = title.locator('span');
  assert.deepEqual(await statements.allInnerTexts(), [
    'Wir sind Gemeinde Jesu.',
    'Wir sind ein Ort der Gnade.'
  ]);
  await title.evaluate((el) =>
    Promise.all(el.getAnimations().map((animation) => animation.finished))
  );
  const [first, second] = await statements.evaluateAll((lines) =>
    lines.map((line) => {
      const { fontSize, fontWeight, lineHeight, color } = getComputedStyle(line);
      const range = document.createRange();
      range.selectNodeContents(line);
      return {
        box: line.getBoundingClientRect().toJSON(),
        textWidth: range.getBoundingClientRect().width,
        lines: range.getClientRects().length,
        style: { fontSize, fontWeight, lineHeight, color }
      };
    })
  );
  assert.deepEqual([first.lines, second.lines], [1, 1], 'One line each at normal text size');
  assert.deepEqual(first.style, second.style, 'Equal emphasis for both statements');
  const sectionSizes = await page
    .locator('main h2')
    .evaluateAll((headings) =>
      headings.map((heading) => parseFloat(getComputedStyle(heading).fontSize))
    );
  assert.ok(Math.max(...sectionSizes) < parseFloat(first.style.fontSize), 'Welcome title leads');
  assert.ok(second.textWidth > 0.9 * second.box.width, 'Text fills the raised area');
  const actions = heroActions(page);
  // These are the agreed UI colors, not samples from the original logo artwork.
  const color = (locator, property) =>
    locator.evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property);
  const people = page.getByRole('region', { name: /Menschen/ });
  for (const [locator, property, expected] of [
    [hero(page), 'background-color', 'rgb(234, 243, 247)'],
    [title, 'color', 'rgb(23, 59, 80)'],
    [actions.first(), 'background-color', 'rgb(0, 108, 158)'],
    [actions.first(), 'color', 'rgb(255, 255, 255)'],
    [people, 'background-color', 'rgb(232, 241, 239)'],
    [people.getByRole('heading', { level: 2 }), 'color', 'rgb(26, 118, 99)']
  ]) {
    assert.equal(await color(locator, property), expected, `${locator}: brand role ${property}`);
  }
  for (const [index, path] of ['/besuch', '/gemeinde'].entries()) {
    const action = actions.nth(index);
    assert.ok(await action.isVisible(), `Visible hero action to ${path}`);
    assert.equal(await action.getAttribute('href'), path, `Hero action ${index + 1}`);
  }
  const main = page.getByRole('main');
  await checkLinks(
    main,
    [
      '/gottesdienste',
      '/angebote',
      '/aktuelles',
      '/kontakt',
      '/gemeinde#leitbild',
      '/kontakt#petruskirche'
    ],
    'Full listings, contact and the main church'
  );
  await checkLinks(hero(page), topicPaths, 'Direct access to both topics without the menu');
  const footer = page.getByRole('contentinfo');
  await checkLinks(
    footer.getByRole('navigation', { name: 'Zum Einstieg im Footer' }),
    ['/besuch', ...topicPaths],
    'First-visit links grouped together'
  );
  await checkLinks(footer, [...primaryPaths, ...placePaths], 'Footer destinations');
  assert.equal(await main.locator('a[href="/kontakt#gemeindehaeuser"]').count(), 0);
  assert.ok(await main.getByRole('link', { name: 'Alle Beiträge' }).isVisible());
  const figure = hero(page).locator('figure:has(img)');
  assert.equal(
    await hero(page).locator('img').count(),
    1,
    'One service illustration, not a gallery'
  );
  assert.equal(await figure.count(), 1, 'A single hero figure');
  const photo = await figure.boundingBox();
  const panel = await title.boundingBox();
  assert.ok(first.box.bottom <= second.box.top, 'Each statement starts on its own line');
  assert.ok(
    Math.abs(second.box.bottom - (photo.y + photo.height)) < 1,
    'Both lines fit the raised photo edge'
  );
  assert.ok(
    panel.width < photo.width * (photo.width >= 1024 ? 0.8 : 0.9),
    'Keep the right side of the panorama open'
  );
  const alt = await figure.locator('img').getAttribute('alt');
  assert.equal(alt, photos.worship.alt);
  assert.match(alt, /KI-Symbolbild/, 'Distinguish the illustration from a real event');
  await checkLinks(
    page.locator('main, footer'),
    [
      '/besuch',
      ...primaryPaths,
      '/kontakt#spenden',
      '/impressum',
      '/datenschutz',
      cafe,
      concerts,
      churchTools,
      youtube
    ],
    'Homepage visitor destinations in the content or footer'
  );
}

async function checkVisit(page) {
  const main = page.getByRole('main');
  const preview =
    origin.hostname.endsWith('.workers.dev') ||
    ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  const currentSite = preview
    ? ['https://akg-kiel.de/gottesdienste', 'https://akg-kiel.de/angebote-und-gruppen/neu-hier']
    : [];
  await checkLinks(
    main,
    [
      '/gottesdienste',
      '/kontakt',
      '/angebote',
      '/angebote/kinder-jugend',
      '/gemeinde',
      youtube,
      ...currentSite
    ],
    'Practical first-visit handoffs'
  );
  // No approved building website, contact details, map, office hours or address yet (AKG-79).
  const destinations = await main
    .locator('a[href]')
    .evaluateAll((links) => links.map((link) => link.href));
  for (const href of destinations)
    assert.ok(
      new URL(href).origin === origin.origin ||
        [concerts, cafe, youtube, churchTools, ...currentSite].includes(href),
      `Unapproved first-visit destination: ${href}`
    );
  assert.equal(await main.locator('form, iframe').count(), 0, 'No contact, booking or map embed');
  const copy = await main.innerText();
  assert.match(copy, /Petruskirche in Kiel-Wik/, 'Usual venue on the first-visit page');
  assert.doesNotMatch(
    copy,
    /\b24\d{3}\s+Kiel\b|\b\d{1,2}(?:[:.]\d{2})?\s*Uhr\b/iu,
    'Unconfirmed address or scheduled time'
  );
  assert.doesNotMatch(
    copy,
    /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+49|\b0431)[\d ()/-]{4,}\d/iu,
    'Unconfirmed contact details'
  );
  assert.doesNotMatch(
    copy,
    /\b(?:ist|sind)\s+(?:vollständig\s+)?(?:barrierefrei|stufenlos)\b/iu,
    'Unconfirmed accessibility claim'
  );
}

async function checkHomePreviews(page, populated) {
  for (const [prefix, fixtureIds] of [
    ['/gottesdienste?termin=', ['synthetic-service']],
    ['/angebote?angebot=', ['synthetic-alpha', 'synthetic-beta', 'synthetic-gamma']],
    ['/aktuelles/', ['synthetic-news-a', 'synthetic-news-b', 'synthetic-news-c']]
  ]) {
    const links = page.locator(`main a[href^="${prefix}"]`);
    const count = await links.count();
    assert.ok(count <= fixtureIds.length, `${prefix}: too many homepage previews`);
    const named = links.and(page.getByRole('link', { name: /\S/ }));
    assert.equal(await named.count(), count, `${prefix}: every preview needs a named link`);
    // Keep a navigable section/item heading outline without prescribing cards, lists or wrappers.
    const invalidHeadings = await named.evaluateAll((nodes) =>
      nodes
        .filter((link) => {
          const headings = 'h1,h2,h3,h4,h5,h6';
          const title = link.closest(headings) ?? link.querySelector(headings);
          const sectionTitle = link.closest('section')?.querySelector(headings);
          return (
            !sectionTitle?.textContent.trim() ||
            Number(title?.tagName.slice(1)) !== Number(sectionTitle.tagName.slice(1)) + 1
          );
        })
        .map((link) => link.href)
    );
    assert.deepEqual(invalidHeadings, [], `${prefix}: invalid section/item outline`);
    if (live) assert.ok(count > 0, `${prefix}: expected a live homepage preview`);
    if (!fixtures) continue;
    const destinations = await named.evaluateAll((nodes) =>
      nodes.map((link) => {
        const url = new URL(link.href);
        return (
          url.searchParams.get('angebot') ??
          url.searchParams.get('termin') ??
          url.pathname.split('/').at(-1)
        );
      })
    );
    assert.deepEqual(destinations, populated ? fixtureIds : [], `${prefix}: homepage destinations`);
  }
  if (!fixtures) return;
  if (populated) {
    assert.ok(
      await page.locator('main time[datetime="2099-01-25T09:00:00Z"]').isVisible(),
      'Date of the next service'
    );
    assert.ok(await page.getByRole('link', { name: 'Alle 4 Angebote und Gruppen' }).isVisible());
    assert.ok(await page.getByText('Beitrag vom 4. Januar 2026', { exact: true }).isVisible());
    assert.equal(
      await page.getByText(/Synthetic text for layout testing only/).count(),
      0,
      'Long posts are linked by title rather than cut off on the homepage'
    );
    assert.ok(
      await page.getByText('<script>not executable</script>', { exact: true }).isVisible(),
      'Render the news excerpt as text'
    );
  } else
    assert.doesNotMatch(
      await page.getByRole('main').innerText(),
      /synthetic/i,
      'Do not display fixture items when the source has no publishable data'
    );
}

async function checkStaticPhotos(page) {
  const before = page.url();
  const openPages = page.context().pages().length;
  for (const photo of await page.locator('main figure img').all()) {
    await photo.click();
    assert.equal(page.url(), before, 'A photo click must not navigate');
    assert.equal(page.context().pages().length, openPages, 'A photo click must not open a tab');
    assert.equal(await page.getByRole('dialog').count(), 0, 'A photo click must not open a viewer');
  }
}

async function indicator(control) {
  return control.evaluate((el) => {
    const css = getComputedStyle(el);
    return { outline: css.outline, width: parseFloat(css.outlineWidth), shadow: css.boxShadow };
  });
}

async function tabTo(page, control, maxTabs = 12) {
  const resting = await indicator(control);
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    if (await control.evaluate((el) => el === document.activeElement)) {
      const focused = await indicator(control);
      assert.ok(
        (focused.width > 0 && focused.outline !== resting.outline) ||
          (focused.shadow !== 'none' && focused.shadow !== resting.shadow),
        'Focus must add a visible indicator'
      );
      return;
    }
  }
  assert.fail(`Control not reached by Tab: ${control}`);
}

async function checkKeyboard(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await goto(page, '/');
  await page.evaluate(() => document.fonts.ready);
  await capture(page, 'home-first-viewport-390', { fullPage: false });
  for (const link of await heroActions(page).all()) {
    const box = await link.boundingBox();
    assert.ok(
      box && box.y >= 0 && box.y + box.height <= 844,
      `Visible before scrolling on mobile: ${await link.getAttribute('href')}`
    );
  }
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').getAttribute('href'), '#inhalt');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'inhalt');
  for (const link of await hero(page).getByRole('link').all()) {
    await tabTo(page, link, 1);
  }
  await checkStaticPhotos(page);
  await goto(page, '/gottesdienste');
  const menu = page.locator('[data-menu]');
  const summary = menu.locator(':scope > summary');
  await tabTo(page, summary);
  await page.keyboard.press('Enter');
  await tabTo(page, menu.locator('a[href="/gottesdienste"][aria-current="page"]'), 1);
  await checkPrimaryNavigation(menu, '/gottesdienste');
  const offers = menu.locator('summary[aria-label="Unterseiten: Angebote"]');
  await tabTo(page, offers);
  await page.keyboard.press('Enter');
  await tabTo(page, menu.locator('a[href="/angebote/kinder-jugend"]'), 1);
  await capture(page, 'menu-open-390', { fullPage: false });
  await checkAxe(page, '/gottesdienste (open menu)', 390);
  await page.keyboard.press('Escape');
  assert.ok(await offers.evaluate((el) => el === document.activeElement));
  assert.equal(await menu.locator('.flydown[open]').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('open'), null);
  assert.ok(await summary.evaluate((el) => el === document.activeElement));
  await page.setViewportSize({ width: 1023, height: 900 });
  assert.ok(await summary.isVisible(), 'Mobile menu below 64rem');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.waitForFunction(() => document.activeElement?.matches('header a[href="/"]'));
  assert.equal(await menu.getAttribute('open'), null);
  assert.equal(await summary.isVisible(), false, 'Desktop navigation at 64rem');
  await checkPrimaryNavigation(page.getByRole('banner'), '/gottesdienste');
  await checkLinks(page.getByRole('banner'), [churchTools], 'Desktop header utility');

  const wide = page.locator('.wide-nav');
  await wide.locator('.primary-link[href="/angebote"]').hover();
  const panel = wide.locator('.flydown[open] .flydown-links');
  await panel.getByRole('link', { name: /Kinder & Jugend/ }).hover();
  await checkLinks(panel, ['/angebote?q=Hauskreise', '/angebote#mitmachen'], 'Offers flydown');
  await checkAxe(page, '/gottesdienste (open flydown)', 1024);
  await page.keyboard.press('Escape');
  assert.equal(await panel.count(), 0);
  const contact = wide.locator('summary[aria-label="Unterseiten: Kontakt"]');
  await tabTo(page, contact);
  await page.keyboard.press('Space');
  await tabTo(page, wide.locator('a[href="/kontakt#faqs"]'), 1);
  await page.keyboard.press('Escape');
  assert.ok(await contact.evaluate((el) => el === document.activeElement));
}

async function checkNoScriptOffers(offerCount) {
  const context = await observedContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 }
  });
  const page = await context.newPage();
  const details = offerDetails(page);
  const selected = details.and(page.locator('[open]'));
  for (let index = 0; index < Math.min(3, offerCount); index++) {
    await goto(page, '/');
    assert.equal(await homeOffers(page).count(), Math.min(3, offerCount));
    const teaser = homeOffers(page).nth(index);
    const id = new URL(await teaser.getAttribute('href'), origin).searchParams.get('angebot');
    await teaser.focus();
    await Promise.all([
      page.waitForURL((url) => url.searchParams.get('angebot') === id),
      page.keyboard.press('Enter')
    ]);
    assert.equal(await selected.count(), 1);
    assert.equal(
      await selected.getAttribute('id'),
      `angebot-${id}`,
      'Each teaser opens its own disclosure without JavaScript'
    );
    assert.ok(await selected.isVisible(), 'The parent category must open with its offer');
    const body = selected.locator(':scope > :not(summary)');
    if (fixtures)
      await checkLinks(body, ['/kontakt#gemeindebuero'], 'Office for groups without a website');
    assert.ok(
      (await body.allInnerTexts()).join('').trim(),
      'Show useful disclosure text even when the optional fields are absent'
    );
  }
  await goto(page, '/');
  await homeOffers(page).first().click();
  const selectedId = await selected.getAttribute('id');
  const summary = selected.locator('summary');
  const name = await summary.locator('.offer-name').textContent();
  const nameQuery = name.replace(/\s+/gu, ' ').trim().slice(0, 100);
  assert.ok(nameQuery, 'A searchable offer title');
  const description = (await selected.locator('.offer-description').allTextContents()).join(' ');
  const descriptionWord = fixtures
    ? 'quasaronly'
    : description
        .match(/[\p{L}\p{N}]{5,}/gu)
        ?.find((word) => !name.toLocaleLowerCase('de').includes(word.toLocaleLowerCase('de')));
  if (fixtures)
    assert.ok(
      (await selected.innerText()).includes(descriptionWord),
      'Render the source description'
    );
  await capture(page, 'offer-selected-no-js-390');
  await summary.focus();
  await page.keyboard.press('Enter');
  assert.equal(await selected.count(), 0);
  await page.keyboard.press('Enter');
  assert.equal(await selected.count(), 1);
  const input = page.getByRole('searchbox', { name: /\S/ });
  async function search(term) {
    await input.fill(term);
    const submitted = await input.inputValue();
    await Promise.all([
      page.waitForURL((url) => url.searchParams.get('q') === submitted),
      input.press('Enter')
    ]);
  }
  await search(nameQuery);
  const containsSelected = () =>
    details.evaluateAll((offers, id) => offers.some((offer) => offer.id === id), selectedId);
  assert.ok(await containsSelected(), 'A name search finds the selected offer');
  assert.ok(
    await page.locator('#' + selectedId).isVisible(),
    'Show matches inside open categories'
  );
  if (fixtures) assert.equal(await details.count(), 1, 'The fixture name identifies one offer');
  if (descriptionWord) {
    await search(descriptionWord);
    assert.ok(await containsSelected(), 'Description-only matches survive the SSR search');
    if (fixtures) assert.equal(await details.count(), 1, 'Unrelated offers must be filtered out');
  }
  await search('zzzz-no-matching-offer-0000');
  assert.equal(await details.count(), 0);
  assert.match(
    await page.getByRole('main').innerText(),
    /kein\w*\s+[^.\n]*(angebot|treffer)|\b0\s+(angebote|treffer)/i,
    'Announce no matches'
  );
  await capture(page, 'offer-search-empty-no-js-390');
  await page.getByRole('main').locator('a[href="/angebote"]').first().click();
  assert.equal(new URL(page.url()).search, '');
  assert.equal(await details.count(), offerCount);
  if (fixtures) {
    const category = page.locator('.offer-set > summary').filter({ hasText: 'Hauskreise' });
    assert.ok(
      !(await details.first().isVisible()),
      'Start with categories, not the full directory'
    );
    await category.press('Enter');
    assert.ok(await page.locator('#angebot-synthetic-gamma').isVisible());
    await search('Hauskreise');
    assert.equal(await details.count(), 1);
    assert.ok(await page.locator('#angebot-synthetic-gamma').isVisible());
    await goto(page, '/gottesdienste');
    await page.locator('.month > summary').filter({ hasText: 'März 2099' }).press('Enter');
    const service = page.locator('#termin-synthetic-third-service');
    assert.ok(
      await service.getByRole('heading', { name: 'Testgottesdienst am Strand' }).isVisible()
    );
    await page.locator('.agenda-footer a').press('Enter');
    assert.ok(await page.locator('#gemeindebuero:target').isVisible());
    await goto(page, '/gottesdienste/synthetic-third-service');
    assert.ok(
      await page.locator('#termin-synthetic-third-service:target time').isVisible(),
      'Legacy service link targets the correct row and month without JS'
    );
    await goto(page, '/aktuelles');
    await page.locator('.archive > summary').press('Enter');
    await checkLinks(page, ['/aktuelles/synthetic-news-f'], 'Archive without JS');
  }
  await context.close();
}

async function checkNoScriptFallback() {
  const context = await observedContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 844 }
  });
  const page = await context.newPage();
  await goto(page, '/');
  const img = hero(page).locator('figure img');
  const asset = await img.evaluate((image) => image.currentSrc);
  let blocked = false;
  await page.route(asset, (route) => {
    blocked = true;
    return route.abort('aborted');
  });
  await page.reload();
  assert.ok(
    blocked && (await img.evaluate((image) => image.complete && image.naturalWidth === 0)),
    'Exercise an actual failed hero image request'
  );
  assert.ok(
    await img.evaluate((image) => {
      const box = image.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height >= 100 &&
        image.hasAttribute('width') &&
        image.hasAttribute('height') &&
        image.alt.trim()
      );
    }),
    'Preserve the photo slot and alternative when the asset cannot load'
  );
  await checkReflow(page, 'Failed photo should not cause overflow');
  await capture(page, 'home-failed-photo-no-js-320');
  await checkStaticPhotos(page);
  const menu = page.locator('[data-menu]');
  await menu.locator(':scope > summary').click();
  await checkPrimaryNavigation(menu, '/');
  await menu.locator('summary[aria-label="Unterseiten: Angebote"]').click();
  await checkLinks(menu, ['/angebote/kinder-jugend'], 'No-JS youth link');
  await menu.locator('summary[aria-label="Unterseiten: Gemeinde"]').press('Enter');
  await checkLinks(menu, ['/gemeinde#kgr', '/gemeinde#team'], 'No-JS people links');
  await menu.locator('summary[aria-label="Unterseiten: Kontakt"]').click();
  assert.equal(await menu.locator('.flydown[open]').count(), 1);
  await checkLinks(
    menu,
    [cafe, concerts, youtube, churchTools, '/kontakt#spenden', '/kontakt#faqs'],
    'No-JS mobile utilities'
  );
  await menu
    .getByRole('navigation', { name: 'Hauptnavigation mobil' })
    .getByRole('link', { name: 'Gottesdienste', exact: true })
    .click();
  assert.equal(
    new URL(page.url()).pathname,
    '/gottesdienste',
    'A mobile menu link navigates without JavaScript'
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await tabTo(page, menu.locator(':scope > summary'));
  await page.keyboard.press('Enter');
  const links = menu.getByRole('link');
  await tabTo(page, links.last(), (await links.count()) + (await menu.locator('.flydown').count()));
  const firstAction = page
    .getByRole('main')
    .getByRole('link', { name: 'Wie wir Gottesdienst feiern' });
  await tabTo(page, firstAction, 1);
  assert.ok(
    await firstAction.evaluate((link) => {
      const r = link.getBoundingClientRect();
      return link.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }),
    'Tabbing past the open menu must leave the first page action visibly focused without JS'
  );
  await goto(page, '/');
  const toTop = page.getByRole('contentinfo').locator('a[href^="#"]');
  await toTop.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.scrollY <= 1);
  // With scripts disabled, a click retried during the entrance animation can time out.
  const waitForWelcomeLinks = () =>
    hero(page)
      .locator('.welcome-links')
      .evaluate((links) =>
        Promise.all(links.getAnimations().map((animation) => animation.finished))
      );
  await waitForWelcomeLinks();
  await heroActions(page).first().click();
  assert.equal(new URL(page.url()).pathname, '/besuch', 'Primary journey works without JavaScript');
  await checkVisit(page);

  await goto(page, '/');
  await waitForWelcomeLinks();
  await hero(page)
    .getByRole('link', { name: /Kinder & Jugend/ })
    .click();
  assert.equal(new URL(page.url()).pathname, '/angebote/kinder-jugend');
  await checkLinks(page.locator('main .in-trail'), ['/angebote'], 'Back to all offers');
  await goto(page, '/kontakt');
  const office = page.locator('#gemeindebuero');
  await checkLinks(
    office,
    ['tel:+4943116456', 'mailto:kontakt@akg-kiel.de'],
    'Direct office contacts'
  );
  assert.deepEqual(await office.locator('dt').allTextContents(), [
    'Montag bis Donnerstag',
    'Freitag'
  ]);
  assert.deepEqual(await office.locator('dd').allTextContents(), [
    '8:30–17:00\u00a0Uhr',
    '8:30–16:00\u00a0Uhr'
  ]);
  assert.match(await office.locator('address').innerText(), /Adalbertstr\. 10, 24106 Kiel/);
  await page.locator('main a[href="/gemeinde#menschen"]').press('Enter');
  assert.ok(await page.locator('#menschen:target').isVisible());
  await page.locator('main a[href="#kgr"]').press('Enter');
  assert.ok(await page.locator('#kgr:target').isVisible());
  if (fixtures) {
    await page.locator('#team .portraits').getByText('Synthetic Gamma').waitFor();
    await page.locator('#kgr .portraits').getByText('Synthetic Alpha').waitFor();
  }
  await page.locator('#gemeindebuero a').press('Enter');
  assert.ok(await page.locator('#gemeindebuero:target').isVisible());
  await page.locator('main a[href="#faqs"]').click();
  assert.ok(await page.locator('#faqs:target').isVisible());
  const topics = page.locator('#faqs details');
  assert.equal(await topics.count(), 5);
  assert.equal(await page.locator('main details[open]').count(), 0);
  for (const summary of await topics.locator('summary').all()) {
    await summary.focus();
    await page.keyboard.press('Enter');
    assert.ok(await summary.evaluate((el) => el.parentElement.open));
  }
  await checkReflow(page, 'Open life events without JS');
  await page.locator('a[href="/angebote/kinder-jugend#konfi"]').click();
  assert.ok(await page.locator('#konfi:target').isVisible());
  if (fixtures) {
    const picks = page.locator('.youth-chapter ul a');
    assert.equal(await picks.count(), 1);
    assert.equal(
      await picks.getAttribute('href'),
      '/angebote?angebot=synthetic-alpha#angebot-synthetic-alpha'
    );
  }
  await page.locator('main a[href="/gottesdienste#kinder"]').click();
  assert.ok(await page.locator('#kinder:target').isVisible(), 'Open linked service format');
  await checkLinks(
    page.getByRole('main'),
    [youtube + '/streams', '/kontakt#gemeindebuero'],
    'Worship'
  );
  await page.goto(new URL('/gottesdienste#Dreiklang', origin).href);
  assert.ok(await page.locator('#Dreiklang:target').isVisible(), 'Legacy worship link');
  await context.close();
}

async function checkReducedMotion(page) {
  await page.locator('footer').scrollIntoViewIfNeeded();
  assert.equal(
    await page.evaluate(
      () => document.getAnimations().filter((animation) => animation.playState === 'running').length
    ),
    0
  );
  assert.equal(
    await page
      .getByRole('heading', { level: 1 })
      .evaluate((heading) => getComputedStyle(heading).opacity),
    '1'
  );
}

try {
  const context = await observedContext();
  const page = await context.newPage();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      await goto(page, route);
      await readyForInspection(page);
      await checkImages(page, `${route} at ${width}px`);
      await checkReflow(page, `${route}: overflow at ${width}px`);
      if (width === 1440) await checkPrimaryNavigation(page.getByRole('banner'), route);
      if (route === '/') {
        await checkHome(page);
        await checkHomePreviews(page, true);
      }
      if (route === '/besuch') await checkVisit(page);
      if (route === '/bildnachweise') await checkCredits(page);
      if (fixtures && route === '/gottesdienste') {
        const services = page.locator('li.in-service');
        assert.equal(await services.count(), 3);
        assert.equal(await services.locator('details, summary, a, button, .in-plus').count(), 0);
        assert.equal(await page.locator('.browse a[href="/kontakt#gemeindebuero"]').count(), 1);
        assert.doesNotMatch(
          (await services.allTextContents()).join(' '),
          /Petruskirche|kein Ort angegeben/i,
          'No default venue or missing-place notice on individual services'
        );
        assert.ok(await page.locator('#termin-synthetic-second-service h3').isVisible());
      }
      if (fixtures && route === '/aktuelles')
        await checkLinks(
          page.getByRole('main'),
          ['/aktuelles/synthetic-news-d'],
          'Full news listing'
        );
      if (route === '/aktuelles/synthetic-news-b')
        assert.ok(
          await page.getByText('<script>not executable</script>', { exact: true }).isVisible(),
          'Render source markup as text at the actual news destination'
        );
      if (route === '/angebote')
        await checkLinks(
          page.getByRole('main'),
          ['/angebote/kinder-jugend', '#mitmachen', cafe],
          'Offer shortcuts'
        );
      if (route === '/gemeinde') {
        await checkLinks(
          page.getByRole('main'),
          ['/kontakt#orte', '/angebote?q=Kimosonu', '#kgr', '#team'],
          'Community destinations'
        );
        const vision = await page.locator('#vision').innerText();
        assert.match(vision, /Jesus kennenlernen/);
        assert.match(vision, /im Glauben wachsen/);
        const statement = page.locator('#leitbild blockquote');
        assert.equal(await statement.locator('p').count(), 6);
        assert.match(
          await statement.innerText(),
          /^Wir sind Gemeinde Jesu\.[\s\S]*Unsere Gemeinde ist ein Ort der Gnade\.$/
        );
        assert.ok(await page.locator('#LEITBILD').isVisible(), 'Legacy fragment');
        const chapters = page.getByRole('navigation', { name: 'Auf dieser Seite' });
        for (const link of await chapters.getByRole('link').all()) {
          const fragment = await link.getAttribute('href');
          assert.ok(await page.locator(fragment + ' h2').isVisible(), fragment);
        }
        const main = page.getByRole('main');
        await checkLinks(
          main,
          [
            '/kontakt#gemeindebuero',
            '/kontakt#faqs',
            '/angebote',
            '/angebote/kinder-jugend#konfi',
            '#leitbild'
          ],
          'People destinations'
        );
        assert.equal(
          await main.locator('a[href^="mailto:"], a[href^="tel:"], a[href^="/admin"]').count(),
          0
        );
        assert.ok(
          !/Gruppe 564|Einzelfreigabe|Rollenfreigabe|Interne Vorschau|@/.test(
            await main.innerText()
          ),
          'Internal content on public team page'
        );
        assert.equal(await main.locator('[data-private-portraits], .portraits button').count(), 0);
        assert.equal(await main.locator('#kgr + #team').count(), 1, 'KGR before the team');
        const portraits = main.locator('.portraits img');
        if (fixtures) {
          assert.equal(await portraits.count(), 2);
          const layouts = await portraits.evaluateAll((images) =>
            images.map((img) => {
              const row = getComputedStyle(img.closest('li'));
              return [img.clientWidth, row.flexDirection, row.textAlign];
            })
          );
          assert.deepEqual(
            layouts[0],
            layouts[1],
            'KGR uses the same photo size and alignment as the team'
          );
          assert.equal(layouts[0][1], width <= 390 ? 'row' : 'column');
        } else if (!live) assert.equal(await main.locator('.portraits').count(), 0);
        assert.ok(
          await portraits.evaluateAll((images) =>
            images.every((img) => img.alt === '' && /^data:image\/(png|jpeg);base64,/.test(img.src))
          )
        );
      }
      if (route === '/kontakt') {
        await checkLinks(
          page.getByRole('main'),
          ['/gottesdienste', concerts, '#faqs', '#spenden', '#orte'],
          'Contact chapters and destinations'
        );
        for (const target of placePaths)
          assert.ok(await page.locator(target.slice('/kontakt'.length)).isVisible());
      }
      if (route === '/' || width === 390 || width === 1440)
        await capture(page, `${route.slice(1).replaceAll('/', '-') || 'home'}-${width}`);
      if (width === 390 || width === 1440) await checkAxe(page, route, width);
    }
  }

  if (fixtures) {
    await goto(page, '/gottesdienste');
    const months = page.getByRole('combobox', { name: 'Monat auswählen' });
    assert.equal(await months.inputValue(), 'Februar 2099');
    await page.getByRole('button', { name: 'Nächster Monat mit Terminen' }).press('Enter');
    assert.equal(await months.inputValue(), 'März 2099');
    const march = page.locator('#termin-synthetic-third-service');
    const february = page.locator('#termin-synthetic-second-service');
    assert.ok(await march.locator('time').isVisible());
    assert.ok(await march.locator('h3').isVisible());
    assert.ok(!(await february.isVisible()));
    await months.selectOption('Februar 2099');
    assert.ok(await february.isVisible());
    await goto(page, '/gottesdienste/synthetic-third-service');
    assert.equal(await months.inputValue(), 'März 2099');
    assert.ok(await page.locator('#termin-synthetic-third-service:target h3').isVisible());
    await goto(page, '/');
    await page.locator('.next-service .in-entry-link').press('Enter');
    assert.ok(await page.locator('#termin-synthetic-service:target').isVisible());
    await goto(page, '/aktuelles');
    assert.equal(await page.getByRole('article').count(), 5);
    await page.locator('.archive > summary').press('Space');
    await checkLinks(page, ['/aktuelles/synthetic-news-f'], 'Archive');

    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const state of ['empty', 'unavailable', 'disabled', 'stale']) {
        const route = `/?__sourceState=${state}`;
        await goto(page, route);
        await readyForInspection(page);
        const messages = page.locator(`main [data-source-state="${state}"]`);
        assert.equal(await messages.count(), 3);
        for (const message of await messages.all()) {
          assert.ok(
            (await message.isVisible()) && (await message.innerText()).trim(),
            `Explain the ${state} source state`
          );
          const timestamp = message.locator('time[datetime]');
          assert.equal(await timestamp.count(), state === 'stale' ? 1 : 0);
          if (state === 'stale') {
            assert.equal(await timestamp.getAttribute('datetime'), '2026-01-04T10:00:00Z');
            assert.ok((await timestamp.isVisible()) && (await timestamp.innerText()).trim());
          }
        }
        await checkHomePreviews(page, state === 'stale');
        await checkReflow(page, `${state}: overflow at ${width}px`);
        await capture(page, `${state}-${width}`);
        await checkAxe(page, route, width);
        for (const [path, controls] of [
          ['/angebote', '.in-search, .offer-set'],
          ['/angebote/kinder-jugend', '.youth-chapter ul'],
          ['/gottesdienste', '.agenda, .calendar-leaf'],
          ['/aktuelles', '.bulletin-board article, .archive']
        ]) {
          await goto(page, path + route.slice(1));
          assert.ok(await page.locator(`main [data-source-state="${state}"]`).isVisible());
          assert.equal((await page.locator(controls).count()) > 0, state === 'stale', path);
          await checkReflow(page, `${path}: ${state} overflow at ${width}px`);
        }
      }
    }
  }
  await goto(page, '/angebote');
  const details = offerDetails(page);
  const offerCount = await details.count();
  assert.ok(
    await details.evaluateAll((entries) =>
      entries.every((entry) =>
        [...entry.children].some((child) => child.tagName !== 'SUMMARY' && child.textContent.trim())
      )
    ),
    'Offers without optional source fields still need useful disclosure text'
  );
  if (fixtures) assert.ok(offerCount > 3, 'Exercise the three-offer homepage cap');
  if (live) {
    assert.ok(offerCount > 0, 'Live offers must reach SSR');
    await goto(page, '/gottesdienste');
    const service = page.locator('.nearest-service .in-service');
    assert.ok(await service.locator('time').isVisible());
    assert.ok(await service.locator('h3').isVisible());
    await checkLinks(
      page.locator('.agenda-footer'),
      ['/kontakt#gemeindebuero'],
      'Calendar contact'
    );
    await goto(page, '/aktuelles');
    await page.locator('main a[href^="/aktuelles/"]').first().click();
    assert.ok(await page.locator('main article time[datetime]').first().isVisible());
  }
  if (offerCount) await checkNoScriptOffers(offerCount);
  report.offerInteractions = offerCount ? 'passed' : 'no published offers';
  await checkKeyboard(page);
  await page.setViewportSize({ width: 320, height: 900 });
  for (const route of routes) {
    await goto(page, route);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await readyForInspection(page);
    await checkReflow(page, `${route}: 200% text resize overflow`);
    if (route === '/') {
      // Hit-test the controls themselves: enlarged text must not cover either click target.
      await capture(page, 'home-text-200-320');
      for (const control of [
        page.locator('header a[href="/"]'),
        page.locator('[data-menu] > summary')
      ]) {
        await tabTo(page, control);
        await control.click({ trial: true, timeout: 3000 });
      }
    }
  }
  await checkNoScriptFallback();
  const reduced = await observedContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce'
  });
  const reducedPage = await reduced.newPage();
  await goto(reducedPage, '/');
  await checkReducedMotion(reducedPage);
  await reduced.close();
  await goto(page, '/');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await checkReducedMotion(page);
  assert.deepEqual(violations, [], 'axe accessibility violations');
  assert.deepEqual(errors, [], 'Client exceptions');
  assert.deepEqual(assetFailures, [], 'Failed static assets');
  assert.equal(thirdPartyRequests.size, 0, 'Unexpected third-party resources');
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = String(error);
  throw error;
} finally {
  report.thirdPartyRequests = [...thirdPartyRequests];
  if (!live) await writeFile(`${evidence}/report.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(
  `Browser checks passed for ${routes.length} routes at ${widths.join(', ')}px.${live ? '' : ' Evidence: ' + evidence}`
);
