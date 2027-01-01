import { expect, test } from 'playwright/test';

import { setStoryArgs, setStoryGeometry } from './setStoryGeometry';

test.beforeEach(async ({ page }) => {
  await page.goto('/iframe.html?id=basics-variants--text-only-horizontal&viewMode=story');
  await expect(page.locator('.rsc-indicator')).toHaveCSS('opacity', '1');
  await expect(page.locator('.rsc-root')).not.toHaveAttribute(
    'data-rsc-indicator-motion',
    'initial'
  );
});

test('a press keeps a scrolled list in place and selects the visible option', async ({ page }) => {
  await setStoryGeometry(page, { optionSize: 72 });
  await page.addStyleTag({ content: '.rsc-list { width: 150px; overflow: auto; }' });
  const list = page.locator('.rsc-list');
  const last = page.locator('.rsc-option').last();
  await expect(last).toHaveCSS('width', '72px');
  await expect(page.locator('.rsc-indicator')).toHaveCSS('opacity', '1');
  const offset = await list.evaluate(element => {
    element.scrollLeft = element.scrollWidth;
    return element.scrollLeft;
  });
  expect(offset).toBeGreaterThan(0);
  await last.click();
  await expect(last.locator('input')).toBeChecked();
  await expect(list).toHaveJSProperty('scrollLeft', offset);
});

for (const mode of ['ltr', 'rtl', 'vertical'] as const) {
  test(`the container surface covers the visible list after scrolling in ${mode}`, async ({
    page,
  }) => {
    const vertical = mode === 'vertical';
    const root = page.getByRole('radiogroup');
    await root.evaluate((el, rtl) => el.setAttribute('dir', rtl ? 'rtl' : 'ltr'), mode === 'rtl');
    await setStoryArgs(page, {
      orientation: vertical ? 'vertical' : 'horizontal',
      geometry: { optionSize: 72 },
    });
    const list = root.locator('.rsc-list');
    const track = root.locator('.rsc-track');
    await expect(root.locator('label').first()).toHaveCSS('width', '72px');
    await expect(root).toHaveAttribute('data-orientation', vertical ? 'vertical' : 'horizontal');
    const surface = 'rgb(12, 87, 91)';
    const axis = vertical ? 'height' : 'width';
    await page.addStyleTag({
      content: `.rsc-root[data-size] { --rsc-surface: ${surface}; --rsc-border-radius: 14px; }
      .rsc-list { ${axis}: 150px; overflow: auto; }`,
    });
    const offset = await list.evaluate((el, mode) => {
      if (mode === 'vertical') el.scrollTop = el.scrollHeight;
      else el.scrollLeft = mode === 'rtl' ? -el.scrollWidth : el.scrollWidth;
      return el.scrollLeft || el.scrollTop;
    }, mode);
    expect(Math.abs(offset)).toBeGreaterThan(0);
    await expect(list).toHaveCSS('background-color', surface);
    await expect(list).toHaveCSS('border-radius', '14px');
    await expect(list).toHaveCSS('box-shadow', /inset/);
    await expect(track).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(track).toHaveCSS('box-shadow', 'none');
    await page.addStyleTag({ content: `.rsc-list { ${axis}: 400px; }` });
    await expect(list).toHaveJSProperty(vertical ? 'scrollTop' : 'scrollLeft', 0);
    await expect(track).toHaveCSS('background-color', surface);
    await expect(list).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });
}

test.describe('touch selection at the scroll boundary', () => {
  test.use({ hasTouch: true });

  test('a tap selects the partly visible option under the finger', async ({ page }) => {
    await setStoryGeometry(page, { optionSize: 72 });
    await page.addStyleTag({ content: '.rsc-list { width: 150px; overflow: auto; }' });
    const first = page.locator('.rsc-option').first();
    await expect(first).toHaveCSS('width', '72px');
    await first.locator('input').press('End');
    await expect(page.getByRole('radio').last()).toBeChecked();
    const point = await page.locator('.rsc-list').evaluate(list => {
      list.scrollLeft = 45;
      const rect = list.getBoundingClientRect();
      const x = rect.left + 5;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y)?.closest('label');
      return { x, y, first: hit === list.querySelector('.rsc-option') };
    });
    expect(point.first).toBe(true);
    await page.touchscreen.tap(point.x, point.y);
    await expect(first.locator('input')).toBeChecked();
    await expect(first.locator('input')).toBeFocused();
  });
});

for (const optionSizing of ['equal', 'content'] as const) {
  test(`a short label and its focus outline fill a mixed-height row with ${optionSizing} sizing`, async ({
    page,
  }) => {
    await setStoryArgs(page, {
      optionSizing,
      options: [
        { value: 'list', label: 'Day' },
        { value: 'board', label: 'Week', description: 'Seven days' },
        { value: 'timeline', label: 'Month' },
      ],
    });
    await expect(page.getByText('Seven days')).toBeVisible();
    const month = page.getByRole('radio', { name: 'Month' });
    await month.press('End');
    await expect(month).toBeFocused();
    await expect(month).toBeChecked();
    const option = page.locator('.rsc-option[data-focus-visible="true"]');
    await expect(option.locator('.rsc-option-content')).toHaveCSS('outline-style', 'solid');
    await expect
      .poll(() =>
        option.evaluate(el => {
          const box = el.getBoundingClientRect();
          const ring = el.querySelector('.rsc-option-content')!.getBoundingClientRect();
          const label = el.querySelector('.rsc-option-label')!.getBoundingClientRect();
          const indicator = el
            .parentElement!.querySelector('.rsc-indicator')!
            .getBoundingClientRect();
          return Math.max(
            Math.abs(ring.top - box.top),
            Math.abs(ring.bottom - box.bottom),
            Math.abs(indicator.top - ring.top),
            Math.abs(indicator.bottom - ring.bottom),
            Math.abs(label.top + label.height / 2 - (box.top + box.height / 2))
          );
        })
      )
      .toBeLessThan(1);
  });
}

test('hover preserves the outline of the keyboard-focused option', async ({ page }) => {
  await page.getByRole('radio').first().press('ArrowRight');
  const option = page.locator('.rsc-option[data-focus-visible="true"] .rsc-option-content');
  await expect(option).toHaveCSS('outline-width', '2px');
  await option.hover();
  await expect(option).toHaveCSS('outline-width', '2px');
});

for (const { size, offset } of [
  { size: undefined, offset: '-2px' },
  { size: 48, offset: '-2px' },
  { size: 12, offset: '2px' },
]) {
  test(`overlay focus stays visible on a ${size ?? 'full'} anchor when selection differs`, async ({
    page,
  }) => {
    await setStoryGeometry(page, {
      mode: 'overlay',
      indicator: { content: 'clone-active' },
      optionSize: 48,
      anchor: { size },
    });
    await expect(page.locator('.rsc-option').first()).toHaveCSS('width', '48px');
    const radios = page.getByRole('radio');
    const indicator = page.locator('.rsc-indicator');
    await expect(indicator).toHaveCSS('opacity', '1');
    await radios.first().press('Home');
    await expect(indicator).toHaveCSS('outline-width', '2px');
    await expect(indicator).toHaveCSS('outline-offset', '2px');

    // A reset can leave keyboard focus on a different radio from the checked one.
    await radios.nth(1).focus();
    await expect(radios.first()).toBeChecked();
    await expect(radios.nth(1)).toBeFocused();
    await expect(indicator).toHaveCSS('outline-style', 'none');
    const anchor = page.locator('.rsc-option').nth(1).locator('.rsc-option-anchor');
    await expect(anchor).toHaveCSS('width', `${size ?? 48}px`);
    await expect(anchor).toHaveCSS('outline-width', '2px');
    await expect(anchor).toHaveCSS('outline-offset', offset);
  });
}

for (const dir of ['ltr', 'rtl']) {
  test(`a scrolled ${dir} drag reaches the narrow edge option and returns`, async ({ page }) => {
    const root = page.getByRole('radiogroup');
    await root.evaluate((el, dir) => el.setAttribute('dir', dir), dir);
    await setStoryArgs(page, {
      optionSizing: 'content',
      options: [
        { value: 'list', label: 'Another mode' },
        { value: 'board', label: 'Auto (recommended)' },
        { value: 'timeline', label: 'Off' },
      ],
    });
    await expect(root).toHaveAttribute('data-rsc-option-sizing', 'content');
    const wide = root.locator('label').nth(1);
    const short = root.locator('label').last();
    await expect(short).toHaveText('Off');
    // Keep both targets visible with one additional option scrolled out of view.
    const width = await wide.evaluate(
      el =>
        el.parentElement!.getBoundingClientRect().width -
        el.previousElementSibling!.getBoundingClientRect().width
    );
    await page.addStyleTag({ content: `.rsc-list { width: ${width}px; overflow: auto; }` });
    const list = root.locator('.rsc-list');
    const scroll = await list.evaluate(
      (el, sign) => {
        el.scrollLeft = sign * el.scrollWidth;
        return el.scrollLeft;
      },
      dir === 'rtl' ? -1 : 1
    );
    expect(Math.abs(scroll)).toBeGreaterThan(0);
    for (const [source, target] of [
      [wide, short],
      [short, wide],
    ]) {
      await source.hover();
      await page.mouse.down();
      await target.hover();
      await expect(target).toHaveAttribute('data-previewed', 'true');
      await page.mouse.up();
      await expect(target.locator('input')).toBeChecked();
    }
  });
}

test('visual feedback on press and preview preserves selection gestures', async ({ page }) => {
  await page.addStyleTag({
    content: `
      .rsc-option:active { transform: scale(.94); border: 1px solid; }
      .rsc-option[data-previewed="true"] { transform: translateY(-1px); padding-left: 4px; }
    `,
  });
  const labels = page.locator('.rsc-option');
  await labels.last().click();
  await expect(labels.last().locator('input')).toBeChecked();
  await labels.first().hover();
  await page.mouse.down();
  await labels.nth(1).hover();
  await expect(labels.nth(1)).toHaveAttribute('data-previewed', 'true');
  await page.mouse.up();
  await expect(labels.nth(1).locator('input')).toBeChecked();
});

test('instant drag follows unequal widths and cancels on a text reflow', async ({ page }) => {
  const root = page.getByRole('radiogroup');
  const options = [
    { value: 'board', label: 'Board' },
    { value: 'list', label: 'A much longer list' },
    { value: 'timeline', label: 'Timeline' },
  ];
  await setStoryArgs(page, {
    options,
    optionSizing: 'content',
    geometry: { indicator: { transition: 'instant' } },
  });
  await expect(root).toHaveAttribute('data-rsc-indicator-transition', 'instant');
  const labels = root.locator('.rsc-option');
  const indicator = root.locator('.rsc-indicator');
  const first = (await labels.first().boundingBox())!;
  const second = (await labels.nth(1).boundingBox())!;
  expect(second.width).toBeGreaterThan(first.width);
  await labels.last().click();
  await expect(labels.last().locator('input')).toBeChecked();
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2);
  await expect(labels.nth(1)).toHaveAttribute('data-previewed', 'true');
  const geometryTransition = /(?:^|,\s*)(?:width|height|transform)(?:,|$)/;
  await expect(indicator).not.toHaveCSS('transition-property', geometryTransition);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(indicator).toHaveCSS('transition-property', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(indicator).toHaveCSS('transition-property', /opacity/);
  await expect(indicator).not.toHaveCSS('transition-property', geometryTransition);

  await setStoryArgs(page, {
    options: [{ ...options[0], label: 'An expanded board description' }, ...options.slice(1)],
  });
  await expect(labels.first()).toContainText('An expanded board description');
  await expect(root).toHaveAttribute('data-dragging', 'false');
  await page.mouse.up();
  await expect(labels.last().locator('input')).toBeChecked();
  await labels.first().click();
  await expect(labels.first().locator('input')).toBeChecked();
});

test('reduced motion removes indicator travel and resizing', async ({ page }) => {
  const indicator = page.locator('.rsc-indicator');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(indicator).not.toHaveCSS(
    'transition-property',
    /(^|, )(transform|width|height|all)(,|$)/
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(indicator).toHaveCSS('transition-property', /transform/);
});

test('forced colors distinguish selection from keyboard focus', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Forced colors emulation requires Chromium');
  await page.emulateMedia({ forcedColors: 'active' });
  await page.getByRole('radio').first().press('ArrowRight');
  const selected = page.locator('.rsc-option[data-selected="true"]');
  await expect(selected).toHaveCSS('outline-style', 'solid');
  await expect(selected.locator('.rsc-option-content')).toHaveCSS('outline-style', 'solid');
  await expect(page.locator('.rsc-option').first()).toHaveCSS('outline-style', 'none');

  await page.goto(
    '/iframe.html?id=customization-examples--camera-modes-clone-active&viewMode=story'
  );
  const overlay = page.locator('.rsc-indicator');
  await expect(overlay).toHaveCSS('opacity', '1');
  // The clone paints above the option, so the label outline alone can be obscured.
  expect(await overlay.evaluate(node => getComputedStyle(node, '::after').borderTopWidth)).toBe(
    '2px'
  );
});

test('releasing a cancelled drag over its original label does not select it', async ({ page }) => {
  const root = page.getByRole('radiogroup');
  const radios = page.getByRole('radio');
  const middle = page.locator('.rsc-option').nth(1);
  const { x, y } = await middle.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 5, y);
  await expect(root).toHaveAttribute('data-dragging', 'true');

  // Reversing the layout cancels the drag but leaves the middle label under the pointer.
  await root.evaluate(element => {
    element.setAttribute('dir', 'rtl');
  });
  await expect(root).toHaveAttribute('data-dragging', 'false');
  await page.mouse.up();
  await expect(radios.first()).toBeChecked();

  await middle.click();
  await expect(radios.nth(1)).toBeChecked();
});

test('an inherited RTL switch keeps the indicator, arrow keys and drag aligned', async ({
  page,
}) => {
  const radios = page.getByRole('radio');
  const options = page.locator('.rsc-option');
  const center = (index: number) =>
    options.nth(index).evaluate(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    });
  const expectSelection = async (index: number) => {
    await expect(radios.nth(index)).toBeChecked();
    const target = await center(index);
    await expect
      .poll(() =>
        page.locator('.rsc-indicator').evaluate(element => {
          const { x, width } = element.getBoundingClientRect();
          return x + width / 2;
        })
      )
      .toBeCloseTo(target.x, 0);
  };

  await expectSelection(0);
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
  });
  await expectSelection(0);
  const right = await center(0);
  const left = await center(2);
  expect(right.x).toBeGreaterThan(left.x);
  await radios.first().press('ArrowLeft');
  await expectSelection(1);
  await page.keyboard.press('ArrowRight');
  await expectSelection(0);

  await page.mouse.move(right.x, right.y);
  await page.mouse.down();
  await page.mouse.move(left.x, left.y, { steps: 8 });
  await page.mouse.up();
  await expectSelection(2);
  await page.evaluate(() => {
    document.documentElement.dir = 'ltr';
  });
  await expectSelection(2);
});
