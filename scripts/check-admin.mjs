import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);

async function checkLayout(page, section) {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const failures = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
          }
        })
      ).violations.map(({ id, nodes }) => [id, nodes.map((n) => n.target)])
    );
    assert.deepEqual(
      failures,
      [],
      'Admin accessibility at ' + width + 'px: ' + JSON.stringify(failures)
    );
    await page.screenshot({
      path: '/tmp/akg-130-fixture-qa/admin-' + section + '-' + width + '.png',
      fullPage: true
    });
  }
}

export async function checkAdmin(origin, password) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      baseURL: origin,
      reducedMotion: 'reduce',
      hasTouch: true
    });
    page.setDefaultTimeout(7500);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const post = (data) =>
      page.evaluate(async (payload) => {
        const response = await fetch('/admin/selection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        return response.status;
      }, data);
    const navigate = async (name) => {
      await page.getByRole('link', { name, exact: true }).press('Enter');
      assert.equal(
        await page.getByRole('link', { name, exact: true }).getAttribute('aria-current'),
        'page'
      );
    };
    const people = '/admin/people';
    const portraits = '/admin/portraits';
    const requestPortraits = (source = origin) =>
      page.request.post(portraits, { headers: { Origin: source } });
    // Use the browser for the secure loopback session, as with /admin/selection.
    const savePortraits = (data) =>
      page.evaluate(
        async (body) =>
          (
            await fetch('/admin/portraits', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body)
            })
          ).status,
        data
      );
    const readRoster = () =>
      page.evaluate(async () => (await fetch('/admin/portraits', { method: 'POST' })).json());
    let portraitRequests = 0;
    let checks = 0;
    page.on('request', (request) => {
      if (request.url() === origin + people) checks++;
      if (request.url() === origin + portraits && request.method() === 'POST') portraitRequests++;
    });
    const response = await page.goto('/admin?bereich=beitraege');
    assert.match(response.headers()['cache-control'], /no-store/);
    assert.equal(response.headers()['referrer-policy'], 'same-origin');
    assert.equal(await post({}), 401);
    assert.doesNotMatch(await page.content(), /Synthetic|astro-island/);
    const field = page.getByLabel('Vorschau-Passwort');
    await field.fill('x'.repeat(32));
    await field.press('Enter');
    assert.match(await page.getByRole('alert').innerText(), /stimmt nicht/);
    assert.equal(await post({}), 401);
    const groupsData = '/admin/selection?section=groups';
    assert.equal((await page.request.get(people)).status(), 401);
    assert.equal((await requestPortraits()).status(), 401);
    assert.equal(await savePortraits({}), 401);
    const denied = await page.request.get(groupsData);
    assert.equal(denied.status(), 401);
    assert.match(denied.headers()['cache-control'], /no-store/);

    // Block the first background request to exercise slow and failed loads deterministically.
    let pending;
    await page.route(
      '**/admin/selection?section=groups',
      (route) => {
        pending = route;
      },
      { times: 1 }
    );
    const preload = page.waitForRequest((request) => request.url() === origin + groupsData);
    await field.fill(password);
    await button('Anmelden').click();
    const newsSearch = page.getByRole('searchbox', { name: 'Beiträge suchen' });
    await newsSearch.waitFor();
    await preload;
    assert.doesNotMatch(await page.content(), /Synthetic Alpha|not executable/);
    await newsSearch.fill('fourth');
    await navigate('Gruppen');
    await page.getByText('Gruppen werden geladen …').waitFor();
    await navigate('Beiträge');
    assert.equal(await newsSearch.inputValue(), 'fourth');
    await newsSearch.fill('');
    await pending.fulfill({ status: 503 });
    await navigate('Gruppen');
    // Wait until the intercepted 503 was consumed, so it cannot be mistaken for the retry.
    await button('Erneut versuchen').waitFor();
    const retry = page.waitForResponse((response) => response.url() === origin + groupsData);
    await button('Erneut versuchen').click();
    assert.match((await retry).headers()['cache-control'], /no-store/);
    const search = page.getByRole('searchbox', { name: 'Gruppen suchen' });
    await search.waitFor();
    await page.locator('astro-island:not([ssr])').first().waitFor();
    assert.ok(!(await page.content()).includes(password));
    const cookies = await page.context().cookies();
    const session = cookies.find((c) => c.name === '__Host-akg-editor');
    assert.ok(session?.secure && session.httpOnly && session.sameSite === 'Strict');
    const invalid = {
      section: 'groups',
      version: 0,
      selection: { ids: ['not-public'], pinnedIds: [] }
    };
    const foreign = await page.request.post('/admin/selection', {
      data: invalid,
      headers: { Origin: 'https://other.invalid', Cookie: session.name + '=' + session.value }
    });
    assert.equal(foreign.status(), 403);
    assert.equal(await post(invalid), 409);
    assert.equal(await post({}), 400);
    assert.equal(await post({ version: 0, selection: { ids: [], pinnedIds: [] } }), 400);
    const all = ['synthetic-alpha', 'synthetic-beta', 'synthetic-gamma', 'synthetic-delta'];
    assert.equal(
      await post({ section: 'groups', version: 0, selection: { ids: all, pinnedIds: all } }),
      400
    );
    assert.equal(
      await post({ section: 'other', version: 0, selection: { ids: [], pinnedIds: [] } }),
      400
    );
    assert.equal(
      await post({ section: 'news', version: 0, selection: { ids: all, pinnedIds: [] } }),
      409
    );
    assert.equal(await page.getByRole('radio').count(), 0);

    await checkLayout(page, 'groups');
    await button('Synthetic Gamma entfernen').focus();
    await page.keyboard.press('Enter');
    await search.fill('Delta');
    await button('Synthetic Delta hinzufügen').click();
    await button('Synthetic Delta nach oben').click();

    // Switching in either direction and browser history must keep the original document
    // and both drafts, without a new fetch or the leave-page prompt.
    const requests = [];
    const record = (request) => requests.push(request.resourceType());
    page.on('request', record);
    await navigate('Beiträge');
    await newsSearch.fill('second');
    await button('Synthetic second news item anheften').click();
    await page.goBack();
    await search.waitFor();
    assert.equal(await search.inputValue(), 'Delta');
    assert.ok(await button('Veröffentlichen').isEnabled());
    await page.goForward();
    await newsSearch.waitFor();
    assert.equal(await newsSearch.inputValue(), 'second');
    assert.equal(
      await button('Synthetic second news item anheften').getAttribute('aria-pressed'),
      'true'
    );
    await button('Verwerfen').click();
    await navigate('Gruppen');
    page.off('request', record);
    assert.deepEqual(requests, []);
    assert.equal(new URL(page.url()).search, '');
    assert.match(await page.title(), /^Gruppen/);
    assert.equal(checks, 0, 'No membership check when editing the homepage');
    await navigate('Menschen');
    const offerSearch = page.getByRole('searchbox', { name: 'Gruppe suchen' });
    const shortcuts = page.getByRole('region', { name: 'Personen bearbeiten' });
    const openPortraits = shortcuts.getByRole('button', { name: /^Hauptamtliche/ });
    await openPortraits.waitFor();
    assert.match(await shortcuts.getByRole('button').first().innerText(), /^Kirchengemeinderat/);
    assert.equal(new URL(page.url()).search, '?bereich=menschen');
    assert.equal(checks, 0, 'Portrait editing should not depend on diagnostics');
    assert.ok(!(await offerSearch.isVisible()));
    assert.equal(await button('Veröffentlichen').count(), 0);
    await checkLayout(page, 'people');
    assert.equal(portraitRequests, 0, 'Membership checks must not preload portraits');
    assert.equal((await requestPortraits('https://other.invalid')).status(), 403);
    assert.equal(
      (
        await page.request.put(portraits, {
          data: {},
          headers: { Origin: 'https://other.invalid' }
        })
      ).status(),
      403
    );
    const dialog = page.getByRole('dialog', { name: 'Menschen bei Apostel' });
    const portraitResponse = page.waitForResponse(origin + portraits);
    await openPortraits.press('Enter');
    const result = await portraitResponse;
    assert.equal(result.status(), 200);
    assert.match(result.headers()['cache-control'], /private, no-store/);
    const roster = await result.json();
    const settings = {
      version: roster.version,
      council: roster.council.map(({ key, hidden }) => ({ key, hidden })),
      employees: roster.employees.map(({ key, hidden, task }) => ({ key, hidden, task }))
    };
    assert.equal(await savePortraits({ ...settings, council: [] }), 409);
    assert.equal(await savePortraits({ ...settings, council: roster.council }), 400);
    await dialog.getByText('Synthetic Verylonghyphenatedname-X', { exact: true }).waitFor();
    assert.deepEqual(roster.unlisted, {
      employees: { missingConsent: ['Synthetic Pending'], incomplete: 0 },
      council: { missingConsent: [], incomplete: 1 }
    });
    assert.doesNotMatch(JSON.stringify(roster), /e{64}|f{64}/, 'No withheld keys in the editor');
    const locked = dialog.getByRole('switch', { name: 'Synthetic Pending Ohne Freigabe' });
    assert.equal(await locked.locator('img').count(), 0);
    assert.equal(
      await dialog.getByRole('button', { name: /Aufgabe für Synthetic Pending/ }).count(),
      0
    );
    assert.equal(
      await savePortraits({
        ...settings,
        employees: [...settings.employees, { key: 'e'.repeat(64), task: '', hidden: false }]
      }),
      409
    );
    const hint = dialog.getByRole('tooltip');
    assert.ok(await locked.isDisabled());
    assert.equal(await locked.getAttribute('aria-checked'), 'false');
    await locked.hover({ position: { x: 16, y: 22 } });
    await hint.waitFor();
    assert.match(await hint.innerText(), /Freigabe fehlt.*Gruppe 564/);
    assert.equal(await locked.getAttribute('aria-describedby'), await hint.getAttribute('id'));
    await page.keyboard.press('Escape');
    await hint.waitFor({ state: 'hidden' });
    assert.ok(await dialog.isVisible());
    await page.mouse.move(0, 0);
    await dialog.getByRole('button', { name: /^1 ohne Freigabe/ }).press('Enter');
    assert.ok(await locked.evaluate((el) => el === document.activeElement));
    await hint.waitFor();
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await hint.waitFor({ state: 'hidden' });
    assert.ok(await dialog.getByRole('button', { name: 'Veröffentlichen' }).isDisabled());
    assert.equal(await dialog.getByRole('listitem').count(), 3);
    assert.equal(await dialog.getByRole('textbox').count(), 0);
    assert.equal(await dialog.getByRole('switch').count(), 3);
    assert.equal(await dialog.getByRole('combobox').count(), 0);
    await checkLayout(page, 'portraits');
    // Tap the actual disabled control at phone width, not an enabled test proxy.
    const box = await locked.boundingBox();
    await page.touchscreen.tap(box.x + box.width - 22, box.y + box.height / 2);
    await hint.waitFor();
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.equal(await locked.getAttribute('aria-checked'), 'false');
    await page.keyboard.press('Escape');
    await hint.waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    // With large text even the two fixture rows need more height than the dialog.
    assert.ok(
      await dialog.evaluate(
        (el) =>
          el.querySelector('ol').getBoundingClientRect().bottom <=
          el.lastElementChild.getBoundingClientRect().top + 1
      ),
      'The publish bar must not cover the roster'
    );
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
    const editTask = dialog.getByRole('button', {
      name: /^Aufgabe für Synthetic Gamma bearbeiten/
    });
    await editTask.press('Enter');
    const task = dialog.getByLabel('Aufgabenbereich für Synthetic Gamma');
    const publish = dialog.getByRole('button', { name: 'Veröffentlichen' });
    await task.fill('private@example.org');
    assert.ok(await publish.isDisabled());
    await task.fill('Kinder und Jugend');
    await task.press('Enter');
    // The editor restores focus on the next animation frame.
    await editTask.and(page.locator(':focus')).waitFor();
    const officeEntry = dialog.getByRole('checkbox', { name: 'Synthetic Gamma im Büroteam' });
    await button('Büroteam (0)').press('Enter');
    assert.equal(await dialog.getByRole('checkbox').count(), 2);
    await page.keyboard.press('Tab');
    assert.ok(await officeEntry.evaluate((el) => el === document.activeElement));
    await officeEntry.press('Space');
    assert.ok(await officeEntry.isChecked());
    await checkLayout(page, 'office-picker');
    await button('Fertig').press('Enter');
    await button('Büroteam (1)').waitFor();
    await button('Sortieren').press('Enter');
    const rows = dialog.getByRole('listitem');
    assert.equal(await rows.count(), 2);
    assert.equal(await dialog.getByRole('combobox').count(), 0);
    const up = button('Synthetic Gamma nach oben');
    const down = button('Synthetic Gamma nach unten');
    assert.ok(await up.isDisabled());
    await down.press('Enter');
    await down.and(page.locator(':focus')).waitFor();
    assert.ok(await down.isDisabled());
    assert.match(await rows.last().innerText(), /Synthetic Gamma/);
    await up.press('Space');
    assert.match(await rows.first().innerText(), /Synthetic Gamma/);
    const handle = rows.first().locator('[data-drag-handle]');
    // Cross the grip's movement threshold before dropping on the next row.
    await handle.dragTo(rows.last(), { steps: 12 });
    await dialog.getByText('Synthetic Gamma auf Platz 2 von 2.').waitFor();
    assert.match(await rows.last().innerText(), /Synthetic Gamma/);
    // Escape only cancels the drag; keep the reordered draft and the dialog open.
    const grip = await handle.boundingBox();
    await page.mouse.move(grip.x + 20, grip.y + 20);
    await page.mouse.down();
    await page.mouse.move(grip.x + 20, grip.y + 96, { steps: 8 });
    await rows.first().and(dialog.locator('[data-dragging]')).waitFor();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.ok(await dialog.isVisible());
    assert.match(await rows.last().innerText(), /Synthetic Gamma/);
    await checkLayout(page, 'portrait-order');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
    await button('Fertig').click();
    await locked.waitFor();
    const councilTab = dialog.getByRole('button', { name: /^(KGR|Kirchengemeinderat)$/ });
    await councilTab.press('Enter');
    assert.equal(await locked.count(), 0);
    await dialog.getByText(/1 Profil ist unvollständig/).waitFor();
    assert.equal(await dialog.getByRole('listitem').count(), 2);
    assert.ok(!(await editTask.isVisible()));
    assert.equal(await dialog.getByRole('button', { name: /^Büroteam/ }).count(), 0);
    assert.equal(portraitRequests, 1);
    assert.equal(await dialog.getByText('Mitglied', { exact: true }).count(), 0);
    assert.equal(await dialog.getByText('Keine Aufgabe hinterlegt').count(), 0);
    const visible = dialog.getByRole('switch', {
      name: 'Synthetic Alpha auf der Website sichtbar'
    });
    await visible.press('Space');
    await dialog.getByText('Ausgeblendet', { exact: true }).waitFor();
    await dialog.getByText('Geändert: beide Bereiche').waitFor();
    await page.route('**/admin/portraits', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await publish.press('Enter');
    await dialog.getByRole('alert').waitFor();
    assert.equal(await visible.getAttribute('aria-checked'), 'false');
    await button('Hauptamtliche').click();
    assert.equal((await editTask.innerText()).trim(), 'Kinder und Jugend');
    await councilTab.click();
    const submitted = page.waitForRequest(origin + portraits);
    await publish.press('Enter');
    assert.doesNotMatch((await submitted).postData(), /Synthetic|photo|unlisted|Vorsitz/);
    await dialog.getByText('Änderungen veröffentlicht.').waitFor();
    assert.equal(await savePortraits(settings), 409);
    const reloaded = await readRoster();
    assert.equal(reloaded.employees[1].task, 'Kinder und Jugend');
    assert.equal(reloaded.employees[1].office, true);
    assert.equal(reloaded.council[0].hidden, true);
    const anonymousPage = await browser.newContext({ javaScriptEnabled: false });
    try {
      const publicTeam = await anonymousPage.request.get(origin + '/gemeinde/menschen');
      const html = await publicTeam.text();
      assert.match(html, /Synthetic Gamma/);
      assert.match(html, /<small[^>]*>Kinder und Jugend<\/small>/);
      assert.doesNotMatch(
        html,
        /Synthetic Alpha|Synthetic Beta|Verylonghyphenatedname|Synthetic Pending|Interne Vorschau/
      );
      assert.ok(!html.includes(settings.employees[0].key));
      const officePage = await anonymousPage.newPage();
      const contact = await officePage.goto(origin + '/kontakt#gemeindebuero');
      assert.match(contact.headers()['cache-control'], /no-store/);
      const office = officePage.getByRole('list', { name: 'Büroteam' });
      assert.equal(await office.locator('li').count(), 1);
      assert.equal(await office.locator('strong').innerText(), 'Synthetic Gamma');
      assert.equal(await office.locator('small').innerText(), 'Kinder und Jugend');
      assert.equal(await office.locator('img').count(), 1);
      assert.doesNotMatch(
        await officePage.content(),
        /Verylonghyphenatedname|Synthetic Pending|Interne Vorschau/
      );
    } finally {
      await anonymousPage.close();
    }
    assert.ok(await visible.isEnabled(), 'Editors can still undo a manual hide');
    await visible.press('Enter');
    await publish.press('Enter');
    await dialog.getByText('Änderungen veröffentlicht.').waitFor();
    assert.equal((await readRoster()).council[0].hidden, false);
    await button('Hauptamtliche').click();
    await button('Büroteam (1)').click();
    await officeEntry.uncheck();
    await publish.press('Enter');
    await dialog.getByText('Änderungen veröffentlicht.').waitFor();
    assert.doesNotMatch(
      await (await page.request.get('/kontakt')).text(),
      /Synthetic Gamma|class="portraits"/
    );
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.ok(await openPortraits.evaluate((el) => el === document.activeElement));
    assert.doesNotMatch(await page.content(), /Verylonghyphenatedname|Synthetic Pending/);
    const openCouncil = shortcuts.getByRole('button', { name: /^Kirchengemeinderat/ });
    await openCouncil.press('Enter');
    await visible.waitFor();
    await visible.press('Space');
    assert.equal(await visible.getAttribute('aria-checked'), 'false');
    assert.ok(await publish.isEnabled());
    page.once('dialog', async (prompt) => {
      assert.equal(prompt.type(), 'confirm');
      await prompt.dismiss();
    });
    await page.keyboard.press('Escape');
    assert.equal(await visible.getAttribute('aria-checked'), 'false');
    await button('Verwerfen').press('Enter');
    assert.equal(await visible.getAttribute('aria-checked'), 'true');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await dialog.waitFor({ state: 'detached' });
    assert.doesNotMatch(await page.content(), /Verylonghyphenatedname/);
    await page.route('**/admin/portraits', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await openPortraits.click();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await dialog.getByRole('listitem').count(), 0);
    await button('Bearbeitung schließen').click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(checks, 0);
    await page.getByText('Rollen und Freigaben in ChurchTools prüfen').press('Enter');
    await offerSearch.waitFor();
    assert.equal(checks, 1);
    const signup = page.getByRole('link', { name: 'Selbstanmeldung für Gruppe 564' });
    assert.equal(
      await signup.getAttribute('href'),
      'https://akg-kiel.church.tools/publicgroup/564'
    );
    await page.getByText('Welche Rollen zählen?').press('Enter');
    await page.getByText('KGR (23):').waitFor();
    await page.getByText('Teammitglied (3)').waitFor();
    // checkLayout leaves the viewport at 320 px. Test large type with both retry buttons.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await page.getByLabel('Rollenfreigabe').selectOption('missing');
    assert.equal(await page.getByRole('status').innerText(), '1 Treffer');
    await offerSearch.fill('Beta');
    await page.getByText('Keine Gruppe passt zu deiner Suche.').waitFor();
    await page.route('**/admin/people', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await button('Erneut prüfen').press('Enter');
    await page.getByText(/lassen sich gerade nicht prüfen/).waitFor();
    assert.ok(await openPortraits.isEnabled());
    assert.equal(await page.getByRole('table').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });
    const peopleRetry = page.waitForResponse(origin + people);
    await button('Erneut versuchen').press('Enter');
    assert.match((await peopleRetry).headers()['cache-control'], /no-store/);
    await offerSearch.waitFor();
    await page.goBack();
    await search.waitFor();
    assert.equal(await search.inputValue(), 'Delta');
    assert.ok(await button('Veröffentlichen').isEnabled());
    await page.route('**/admin/selection', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await button('Veröffentlichen').click();
    assert.match(await page.getByRole('alert').innerText(), /nicht bestätigt/);
    await button('Veröffentlichen').click();
    await page.getByText('Änderungen veröffentlicht.').waitFor();
    const old = { section: 'groups', version: 0, selection: { ids: [], pinnedIds: [] } };
    assert.equal(await post(old), 409);
    const home = await browser.newPage();
    await home.goto(origin);
    const links = home.locator('.group-samples a');
    assert.deepEqual(await links.evaluateAll((items) => items.map((a) => a.hash)), [
      '#angebot-synthetic-alpha',
      '#angebot-synthetic-delta',
      '#angebot-synthetic-beta'
    ]);
    await page.reload();
    await page.locator('astro-island:not([ssr])').first().waitFor();
    await button('Synthetic Gamma hinzufügen').click();
    const beta = button('Synthetic Beta anheften');
    const delta = button('Synthetic Delta anheften');
    const gamma = button('Synthetic Gamma anheften');
    await beta.click();
    await delta.press('Space');
    const week = page.getByRole('combobox', { name: 'Woche der Vorschau' });
    const preview = () =>
      page
        .locator('section[aria-labelledby=groups-preview] a[href*="angebot="]')
        .evaluateAll((items) => items.map((a) => a.hash));
    const current = await preview();
    assert.deepEqual(current.slice(0, 2), ['#angebot-synthetic-delta', '#angebot-synthetic-beta']);
    await week.selectOption('next');
    const next = await preview();
    assert.deepEqual(next.slice(0, 2), current.slice(0, 2));
    assert.notEqual(next[2], current[2]);
    await week.selectOption('current');
    await gamma.click();
    assert.equal(await week.count(), 0);
    assert.ok(await button('Synthetic Alpha Chor anheften').isDisabled());
    assert.deepEqual(await preview(), [...current.slice(0, 2), '#angebot-synthetic-gamma']);
    await gamma.click();
    assert.deepEqual(await preview(), current);
    await button('Veröffentlichen').click();
    await page.getByText('Änderungen veröffentlicht.').waitFor();
    await home.reload();
    assert.deepEqual(await links.evaluateAll((items) => items.map((a) => a.hash)), current);
    await page.reload();
    await page.locator('astro-island:not([ssr])').first().waitFor();
    assert.equal(await beta.getAttribute('aria-pressed'), 'true');
    assert.equal(await delta.getAttribute('aria-pressed'), 'true');
    await button('Synthetic Beta entfernen').click();
    await page.getByText('1 von 3 angeheftet').waitFor();
    await button('Verwerfen').click();
    assert.equal(await beta.getAttribute('aria-pressed'), 'true');
    const posts = home.locator('.dispatches article a');
    const postPaths = () => posts.evaluateAll((items) => items.map((a) => a.pathname));
    const paths = ['a', 'b', 'c', 'd', 'e', 'f'].map(
      (suffix) => '/aktuelles/synthetic-news-' + suffix
    );
    assert.deepEqual(await postPaths(), paths.slice(0, 3));
    await navigate('Beiträge');
    await newsSearch.waitFor();
    await checkLayout(page, 'news');
    await newsSearch.fill('1. Januar 2026');
    assert.equal(await page.locator('section[aria-labelledby=news-available] li').count(), 1);
    await newsSearch.fill('fourth');
    await button('Synthetic fourth news item hinzufügen').press('Enter');
    await button('Synthetic fourth news item nach oben').click();
    await button('Synthetic fourth news item anheften').press('Space');
    await button('Synthetic second news item anheften').click();
    const newsPreview = () =>
      page
        .locator('[aria-labelledby=news-preview] a[href^="/aktuelles/"]')
        .evaluateAll((items) => items.map((a) => a.pathname));
    const featured = await newsPreview();
    assert.deepEqual(featured.slice(0, 2), [paths[1], paths[3]]);
    await week.selectOption('next');
    const following = await newsPreview();
    assert.deepEqual(following.slice(0, 2), featured.slice(0, 2));
    assert.notEqual(following[2], featured[2]);
    await week.selectOption('current');
    await button('Veröffentlichen').click();
    await page.getByText('Änderungen veröffentlicht.').waitFor();
    assert.equal(await post({ ...old, section: 'news' }), 409);
    await home.reload();
    assert.deepEqual(await postPaths(), featured);
    assert.deepEqual(await links.evaluateAll((items) => items.map((a) => a.hash)), current);
    await home.goto(origin + '/aktuelles');
    assert.deepEqual(
      await home.locator('article a').evaluateAll((items) => items.map((a) => a.pathname)),
      paths
    );
    await page.reload();
    await page.locator('astro-island:not([ssr])').first().waitFor();
    assert.deepEqual(await newsPreview(), featured);
    await navigate('Gruppen');
    await search.waitFor();
    assert.equal(await beta.getAttribute('aria-pressed'), 'true');
    await button('Abmelden').click();
    await field.waitFor();
    await page.context().addCookies([session]);
    assert.equal(await post(old), 401, 'Revoked session cannot be reused');
    assert.equal((await page.request.get(groupsData)).status(), 401);
    assert.equal((await page.request.get(people)).status(), 401);
    assert.equal((await requestPortraits()).status(), 401, 'Revoked session cannot read portraits');
    assert.equal(await savePortraits(settings), 401);
    // A deep link into the website must not bypass login, even with a revoked cookie.
    const teamPath = '/gemeinde/menschen';
    const privateLists = page.locator('[data-private-portraits] ul');
    const anonymous = await page.goto(teamPath + '?ziel=menschen');
    assert.match(anonymous.headers()['cache-control'], /private, no-store/);
    const publicHtml = await anonymous.text();
    assert.match(publicHtml, /Synthetic Alpha/);
    assert.match(publicHtml, /Synthetic Gamma/);
    assert.doesNotMatch(publicHtml, /Verylonghyphenatedname|Synthetic Beta|Interne Vorschau/);
    assert.equal(await privateLists.count(), 0);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.equal(await page.locator('.portraits img').count(), 2);
    await page.goto('/admin?ziel=menschen');
    await field.fill(password);
    const teamResponse = page.waitForResponse(origin + teamPath);
    await button('Anmelden').click();
    await privateLists.first().waitFor();
    assert.equal(page.url(), origin + teamPath + '#kgr');
    assert.equal(await privateLists.count(), 2);
    await page.locator('#team').getByText('Synthetic Verylonghyphenatedname-X').waitFor();
    assert.doesNotMatch(await page.content(), /Synthetic Pending/);
    await page.locator('#kgr').getByText('Synthetic Beta').waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
    const signedIn = await teamResponse;
    assert.match(signedIn.headers()['cache-control'], /private, no-store/);
    assert.match(signedIn.headers().vary, /cookie/i);
    assert.equal(signedIn.status(), 200);
    // At 450px the old grid squeezed two horizontal photo/text pairs into one row.
    await page.setViewportSize({ width: 450, height: 900 });
    for (const list of await privateLists.all()) {
      assert.ok(
        await list.evaluate((ul) =>
          [...ul.children].every((row) => row.clientWidth === ul.clientWidth)
        ),
        'Each mobile portrait needs its own row'
      );
    }
    await checkLayout(page, 'website-people');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.equal(await privateLists.count(), 0);
    await page.locator('#team').getByText('Porträts erneut laden').press('Enter');
    await privateLists.first().waitFor();
    await button('Abmelden').press('Enter');
    await field.waitFor();
    assert.doesNotMatch(
      await (await page.request.get(teamPath)).text(),
      /Verylonghyphenatedname|Synthetic Beta/
    );
    await page.goto('/admin?bereich=menschen');
    await field.fill(password);
    await button('Anmelden').click();
    await openPortraits.waitFor();
    assert.ok(!(await offerSearch.isVisible()));
    assert.equal(new URL(page.url()).search, '?bereich=menschen');
    await button('Abmelden').click();
    await field.waitFor();
    console.log(
      'Preview sign-in, accessibility, independent D1 group/news/portrait publication and logout passed.'
    );
  } finally {
    await browser.close();
  }
}
