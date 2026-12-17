import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);

export async function checkAdmin(origin, password) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL: origin, reducedMotion: 'reduce' });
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
    const response = await page.goto('/admin');
    assert.match(response.headers()['cache-control'], /no-store/);
    assert.equal(response.headers()['referrer-policy'], 'same-origin');
    assert.equal(await post({}), 401);
    assert.doesNotMatch(await page.content(), /Synthetic Alpha|astro-island/);
    const field = page.getByLabel('Vorschau-Passwort');
    await field.fill('x'.repeat(32));
    await field.press('Enter');
    assert.match(await page.getByRole('alert').innerText(), /stimmt nicht/);
    assert.equal(await post({}), 401);
    await field.fill(password);
    await button('Anmelden').click();
    const search = page.getByRole('searchbox', { name: 'Gruppen suchen' });
    await search.waitFor();
    await page.locator('astro-island:not([ssr])').first().waitFor();
    assert.ok(!(await page.content()).includes(password));
    const cookies = await page.context().cookies();
    const session = cookies.find((c) => c.name === '__Host-akg-editor');
    assert.ok(session?.secure && session.httpOnly && session.sameSite === 'Strict');
    const invalid = {
      version: 0,
      selection: { mode: 'manual', ids: ['not-public'], pinnedId: null }
    };
    const foreign = await page.request.post('/admin/selection', {
      data: invalid,
      headers: { Origin: 'https://other.invalid', Cookie: session.name + '=' + session.value }
    });
    assert.equal(foreign.status(), 403);
    assert.equal(await post(invalid), 409);
    assert.equal(await post({}), 400);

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
        path: '/tmp/akg-130-fixture-qa/admin-' + width + '.png',
        fullPage: true
      });
    }
    await button('Synthetic Gamma entfernen').focus();
    await page.keyboard.press('Enter');
    await search.fill('Delta');
    await button('Synthetic Delta hinzufügen').click();
    await button('Synthetic Delta nach oben').click();
    await page.route('**/admin/selection', (route) => route.fulfill({ status: 503 }), { times: 1 });
    await button('Veröffentlichen').click();
    assert.match(await page.getByRole('alert').innerText(), /nicht bestätigt/);
    await button('Veröffentlichen').click();
    await page.getByText('Änderungen veröffentlicht.').waitFor();
    const old = { version: 0, selection: { mode: 'manual', ids: [], pinnedId: null } };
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
    await page.getByText('Wöchentlicher Wechsel', { exact: true }).click();
    await button('Synthetic Gamma hinzufügen').click();
    await button('Synthetic Beta anheften').click();
    const week = page.getByLabel('Woche der Vorschau');
    await week.selectOption('next');
    await week.selectOption('current');
    await button('Veröffentlichen').click();
    await page.getByText('Änderungen veröffentlicht.').waitFor();
    await home.reload();
    assert.equal(await links.count(), 3);
    assert.ok((await links.first().getAttribute('href')).endsWith('#angebot-synthetic-beta'));
    await button('Abmelden').click();
    await field.waitFor();
    await page.context().addCookies([session]);
    assert.equal(await post(old), 401, 'Revoked session cannot be reused');
    console.log('Preview sign-in, accessibility, editing, D1 publication and logout passed.');
  } finally {
    await browser.close();
  }
}
