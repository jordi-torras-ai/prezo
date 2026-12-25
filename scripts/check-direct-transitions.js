async (page) => {
  page.setDefaultTimeout(10000);
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const settled = () => page.waitForFunction(() => document.body.dataset.ready === 'true' && document.body.dataset.animating === 'false');
  await page.goto('http://127.0.0.1:4175');
  await settled();
  assert(await page.evaluate(() => JSON.parse(document.getElementById('prezo-data').textContent).transition.betweenDetails === 'direct'), 'Expected direct mode');
  const check = async (selector, key, expectedSlide, expectedFocus, crossing) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator(selector).dispatchEvent('click');
    await settled();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => {
      window.transitionSamples = [];
      const record = () => {
        const m = new DOMMatrix(getComputedStyle(document.getElementById('world')).transform);
        window.transitionSamples.push(Math.hypot(m.a, m.b));
        if (document.body.dataset.animating === 'true') requestAnimationFrame(record);
      };
      document.addEventListener('keydown', record, { once: true });
    });
    await page.keyboard.press(key);
    await settled();
    const result = await page.evaluate(() => ({
      samples: window.transitionSamples,
      slide: document.body.dataset.slide,
      focus: document.querySelector('.is-focused')?.dataset.attention ?? null,
    }));
    assert(result.slide === expectedSlide && result.focus === expectedFocus, 'Wrong destination: ' + JSON.stringify(result));
    const first = result.samples[0], last = result.samples.at(-1), minimum = Math.min(...result.samples);
    if (crossing) {
      assert(minimum < first * .6, 'Leaving a slide must pull back to its overview');
    } else {
      assert(minimum >= Math.min(first, last) - .005, 'Direct detail transition pulled back before reaching its target');
    }
    return { selector, key, first, last, minimum, crossing };
  };
  const results = [];
  results.push(await check('#slide-earlier-work [data-attention="main-1:typewriter"]', 'ArrowRight', 'earlier-work', 'main-1:desktop-right', false));
  results.push(await check('#slide-earlier-work [data-attention="main-1:desktop-right"]', 'ArrowLeft', 'earlier-work', 'main-1:typewriter', false));
  results.push(await check('#slide-fight-ai-slop [data-attention="main-1"]', 'ArrowRight', 'fight-ai-slop', 'main-2', false));
  await page.getByRole('button', { name: 'Show whole slide', exact: true }).click();
  await settled();
  assert(await page.evaluate(() => document.body.dataset.view === 'slide' && document.body.dataset.slide === 'fight-ai-slop'), 'Manual overview failed');
  results.push(await check('#slide-earlier-work [data-attention="main-1:desktop-right"]', 'ArrowRight', 'vat', null, true));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.keyboard.press('End');
  await settled();
  await page.keyboard.press('ArrowRight');
  await settled();
  assert(await page.evaluate(() => document.body.dataset.view === 'home'), 'Final Next must return home');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  return { results, manualOverview: true, finalHome: true };
}
