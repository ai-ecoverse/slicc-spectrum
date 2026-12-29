const span = 30000;

export async function click(page, spot) {
  for (const type of ['mousePressed', 'mouseReleased'])
    await page.send('Input.dispatchMouseEvent', {
      type,
      x: spot.x,
      y: spot.y,
      button: 'left',
      clickCount: 1,
    });
}

export async function reach(page, spot, seen) {
  const deadline = Date.now() + span;
  for (let at = 1; Date.now() < deadline; at++) {
    await page.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: spot.x + (at % 2),
      y: spot.y,
    });
    if (await seen()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`No mouse move at ${spot.x}, ${spot.y} reached the frame in ${span} ms`);
}

export async function reachPastPage(page, spot) {
  await page.evaluate(() => {
    window.pageMoves = 0;
    if (!window.countsMoves) addEventListener('mousemove', () => window.pageMoves++, true);
    window.countsMoves = true;
    return true;
  });
  await reach(page, spot, () =>
    page.evaluate(() => {
      const past = window.pageMoves === 0;
      window.pageMoves = 0;
      return past;
    })
  );
}
