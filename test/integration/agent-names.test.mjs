import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const emoji = '\u{1F469}\u200d\u{1F4BB} dev';

async function open(t, names) {
  const page = await chrome.page(t);
  await page.goto('/ui/?delay=5&color=light');
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.evaluate((names) => {
    const { agent } = window.model;
    const list = agent.list.bind(agent);
    agent.list = () =>
      list().map((item) => (names[item.id] ? { ...item, name: names[item.id] } : item));
    window.dropped = [];
    agent.drop = async (id) => {
      window.dropped.push(id);
      throw new Error('The scoop is busy');
    };
    window.agents = () => window.$('slicc-app', 'slicc-dock', 'slicc-agents');
    window.row = (id) => window.agents()?.shadowRoot.querySelector(`li[data-id="${id}"]`);
    window.picker = () => window.$('slicc-app', 'header sp-picker');
    window.shownCone = () => window.picker().shadowRoot.querySelector('#label')?.textContent.trim();
    window.question = () => window.$('slicc-app', 'slicc-confirm')?.shadowRoot;
    window.agents().requestUpdate();
    window.app.requestUpdate();
    agent.select('scoop-otter');
    return true;
  }, names);
  await page.until(() => !!window.row('scoop-otter'));
  await page.evaluate(() =>
    Promise.all([window.agents().updateComplete, window.app.updateComplete]).then(() => true)
  );
  return page;
}

async function spoken(page) {
  const { nodes } = await page.send('Accessibility.getFullAXTree');
  return nodes
    .filter((node) => !node.ignored)
    .map((node) => [node.role?.value, node.name?.value ?? '']);
}

for (const [title, scoop, cone, shownScoop, shownCone] of [
  [
    'hidden characters in names are marked',
    'quiet\u00a0ot\u200bter',
    'har\u200dbor',
    'quietU+00A0otU+200Bter',
    'harU+200Dbor',
  ],
  ['ordinary names look the same', 'quiet-otter', 'harbor', 'quiet-otter', 'harbor'],
  ['an emoji stays whole', emoji, emoji, emoji, emoji],
]) {
  test(`${title} in the agent list and when a scoop is dropped`, async (t) => {
    const page = await open(t, { 'scoop-otter': scoop, 'cone-harbor': cone });
    const read = (id) =>
      page.evaluate((id) => {
        const row = window.row(id);
        const button = row.querySelector('.drop');
        return {
          name: row.querySelector('.name').textContent,
          label: row.getAttribute('aria-label').split(':')[0],
          title: row.title.split(':')[0],
          button: button.getAttribute('accessible-label'),
          tooltip: row.querySelector('swc-tooltip').textContent,
        };
      }, id);
    const expected = (name, action) => ({
      name,
      label: name,
      title: name,
      button: `${action} ${name}`,
      tooltip: `${action} ${name}`,
    });
    assert.deepEqual(await read('scoop-otter'), expected(shownScoop, 'Drop scoop'));
    assert.deepEqual(await read('cone-harbor'), expected(shownCone, 'Delete cone'));
    assert.ok(
      (await spoken(page)).some(
        ([role, name]) => role === 'treeitem' && name.startsWith(`${shownScoop}: `)
      )
    );
    await page.evaluate(() =>
      window.row('scoop-otter').querySelector('[data-action=drop]').click()
    );
    await page.until(() => window.question()?.querySelector('dialog')?.open);
    assert.equal(
      await page.evaluate(() => window.question().querySelector('h2').textContent),
      `Drop scoop ${shownScoop}?`
    );
    assert.ok(
      (await spoken(page)).some(
        ([role, name]) => role === 'alertdialog' && name === `Drop scoop ${shownScoop}?`
      )
    );
    await page.evaluate(() => window.question().querySelector('[data-action]').click());
    await page.until(() => !!window.row('scoop-otter')?.querySelector('.error'));
    const failed = `Couldn’t drop ${shownScoop}: The scoop is busy`;
    assert.deepEqual(
      await page.evaluate(() => [
        window.row('scoop-otter').querySelector('.error').textContent,
        window.agents().shadowRoot.querySelector('[role=status]').textContent,
        window.dropped,
      ]),
      [failed, failed, ['scoop-otter']]
    );
    assert.deepEqual(page.errors, []);
  });

  test(`${title} in the cone picker, open and closed`, async (t) => {
    const page = await open(t, { 'cone-harbor': cone });
    await page.evaluate(() => {
      window.model.agent.select('cone-sliccy');
      return true;
    });
    await page.until(() => window.shownCone() === 'sliccy');
    await page.evaluate(() => {
      window.picker().open = true;
      return true;
    });
    await page.until(() => window.picker().open);
    assert.equal(
      await page.evaluate(() =>
        window
          .$('slicc-app')
          .shadowRoot.querySelector('sp-menu-item[value=cone-harbor]')
          .itemText.trim()
      ),
      shownCone
    );
    await page.evaluate(() => {
      const picker = window.picker();
      picker.open = false;
      picker.value = 'cone-harbor';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    });
    await page.until((name) => window.shownCone() === name, shownCone);
    assert.equal(await page.evaluate(() => window.model.agent.active()), 'cone-harbor');
    const names = await spoken(page);
    assert.ok(
      names.some(([role, name]) => role === 'button' && name.startsWith(shownCone)),
      JSON.stringify(names)
    );
    assert.deepEqual(page.errors, []);
  });
}

test('cones that share a marked name keep their titles, and only the name is marked', async (t) => {
  const page = await open(t, { 'cone-sliccy': 'har\u200bbor', 'cone-harbor': 'har\u200bbor' });
  const labels = await page.evaluate(() =>
    ['cone-sliccy', 'cone-harbor'].map((id) => window.row(id).getAttribute('aria-label'))
  );
  for (const label of labels) assert.match(label, /^harU\+200Bbor \(.+\): /);
  assert.notEqual(labels[0].split('): ')[0], labels[1].split('): ')[0]);
  assert.deepEqual(page.errors, []);
});
