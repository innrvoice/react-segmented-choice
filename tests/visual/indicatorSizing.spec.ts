import { expect, test } from 'playwright/test';

test('an explicit overlay follows the rendered border box when CSS limits its size', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/iframe.html?id=customization-examples--emoji-ring&viewMode=story');
  const indicator = page.locator('.rsc-indicator');
  await expect(indicator).toHaveCSS('opacity', '1');

  const readBox = (element: Element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { centerX: x + width / 2, centerY: y + height / 2, width, height };
  };
  const expectCentered = async (width: number, height: number) => {
    const box = await indicator.evaluate(readBox);
    const option = await page.locator('.rsc-option[data-selected="true"]').evaluate(readBox);

    expect(box.width).toBe(width);
    expect(box.height).toBe(height);
    expect(box.centerX).toBeCloseTo(option.centerX, 1);
    expect(box.centerY).toBeCloseTo(option.centerY, 1);
  };

  // The story requests a 46px square ring with a 5px border.
  await expectCentered(46, 46);
  const constraints = await page.addStyleTag({
    content: '.rsc-indicator { max-width: 32px; max-height: 24px; }',
  });
  await expectCentered(32, 24);
  const selected = page.getByRole('radio', { checked: true });
  const previous = await selected.inputValue();
  await selected.press('ArrowRight');
  await expect(selected).not.toHaveValue(previous);
  await expectCentered(32, 24);

  await constraints.evaluate(style => {
    style.textContent = '.rsc-indicator { min-width: 52px; min-height: 58px; }';
  });
  await expectCentered(52, 58);

  await constraints.evaluate(style => {
    style.textContent = '.rsc-indicator { width: 8px; height: 28px; }';
  });
  await expectCentered(10, 28);
});

test('switching between automatic and explicit sizes animates around the option center', async ({
  page,
}) => {
  const storyId = 'basics-variants--text-only-horizontal';
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`/iframe.html?id=${storyId}&viewMode=story`);
  const indicator = page.locator('.rsc-indicator');
  await expect(indicator).toHaveCSS('opacity', '1');
  await expect(page.locator('.rsc-root')).not.toHaveAttribute(
    'data-rsc-indicator-motion',
    'initial'
  );

  // Leave time to seek the actual CSS transitions, including on a busy CI worker.
  await page.addStyleTag({ content: '.rsc-indicator { transition-duration: 30s; }' });
  const initialWidth = await indicator.evaluate(element => element.getBoundingClientRect().width);
  for (const size of [24, undefined]) {
    await page.evaluate(
      ({ storyId, size }) => {
        const channel = (
          window as typeof window & {
            __STORYBOOK_ADDONS_CHANNEL__: { emit(event: string, args: object): void };
          }
        ).__STORYBOOK_ADDONS_CHANNEL__;
        channel.emit('updateStoryArgs', {
          storyId,
          updatedArgs: { geometry: { indicator: { size } } },
        });
      },
      { storyId, size }
    );
    await page.waitForFunction(() =>
      document
        .querySelector('.rsc-indicator')
        ?.getAnimations()
        .some(
          transition =>
            transition instanceof CSSTransition && transition.transitionProperty === 'width'
        )
    );
    const result = await indicator.evaluate(element => {
      const transitions = element.getAnimations();
      for (const animation of transitions) {
        animation.pause();
        animation.currentTime = 3000;
      }
      const box = element.getBoundingClientRect();
      const option = element.parentElement!.querySelector('.rsc-option')!.getBoundingClientRect();
      for (const animation of transitions) animation.finish();
      return {
        width: box.width,
        offsetX: box.x + box.width / 2 - option.x - option.width / 2,
        offsetY: box.y + box.height / 2 - option.y - option.height / 2,
      };
    });
    expect(result.width).toBeGreaterThan(24);
    expect(result.width).toBeLessThan(initialWidth);
    expect(result.offsetX).toBeCloseTo(0, 0);
    expect(result.offsetY).toBeCloseTo(0, 0);
    await expect
      .poll(() => indicator.evaluate(element => element.getBoundingClientRect().width))
      .toBeCloseTo(size ?? initialWidth, 1);
  }
});
