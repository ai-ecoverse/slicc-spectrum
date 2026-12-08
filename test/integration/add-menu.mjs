function install() {
  const composer = () => window.$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-composer');
  window.spot = (element) => {
    if (!element) return null;
    const { left, top, width, height } = element.getBoundingClientRect();
    if (!width || !height) return null;
    const x = left + width / 2;
    const y = top + height / 2;
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    for (let node = hit; node; node = node.parentNode ?? node.host)
      if (node === element) return { x, y };
    return null;
  };
  window.addSpot = () =>
    window.spot(
      composer()
        ?.shadowRoot.querySelector('swc-prompt-field')
        ?.shadowRoot?.querySelector('.swc-PromptField-upload')
    );
  window.menuSpot = (value) => {
    const menu = composer()?.shadowRoot.querySelector('swc-popover');
    const item = composer()?.shadowRoot.querySelector(`sp-menu-item[value=${value}]`);
    const surface = menu?.shadowRoot?.querySelector('.swc-Popover');
    const shown =
      menu?.open &&
      menu.hasAttribute('actual-placement') &&
      surface?.getAnimations({ subtree: true }).length === 0 &&
      item?.getAttribute('role') === 'menuitem';
    return shown ? window.spot(item) : null;
  };
}

export async function click(page, where, ...args) {
  const { x, y } = await page.until(where, ...args);
  for (const type of ['mousePressed', 'mouseReleased'])
    await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}

export async function openAddMenu(page) {
  await page.evaluate(install);
  await click(page, () => window.addSpot());
  await page.until(() => window.menuSpot('upload') !== null);
}

export async function chooseAdd(page, value) {
  await openAddMenu(page);
  await click(page, (value) => window.menuSpot(value), value);
}
