import { expect, test, type Page } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/iframe.html?id=basics-variants--text-only-horizontal&viewMode=story');
  await expect(page.locator('.rsc-indicator')).toHaveCSS('opacity', '1');
  await expect(page.locator('.rsc-root')).not.toHaveAttribute(
    'data-rsc-indicator-motion',
    'initial'
  );
});

async function checkDirection(page: Page, direction: 'ltr' | 'rtl') {
  const radios = page.getByRole('radio');
  const list = page.locator('.rsc-list');
  await expect(list).toHaveCSS('direction', direction);
  await expect(radios.first()).toBeChecked();
  await expect
    .poll(() =>
      list.evaluate(element => {
        const center = (selector: string) => {
          const { x, width } = element.querySelector(selector)!.getBoundingClientRect();
          return x + width / 2;
        };
        return center('.rsc-indicator') - center('.rsc-option');
      })
    )
    .toBeCloseTo(0, 0);
  await radios.first().press(direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
  await expect(radios.nth(1)).toBeChecked();
  await page.keyboard.press('Home');
  await expect(radios.first()).toBeChecked();
}

test('follows changes to a direction class on an ancestor', async ({ page }) => {
  await page.addStyleTag({ content: '.right-to-left { direction: rtl }' });
  const host = page.locator('#storybook-root');
  await host.evaluate(element => element.classList.add('right-to-left'));
  await checkDirection(page, 'rtl');
  await host.evaluate(element => element.classList.remove('right-to-left'));
  await checkDirection(page, 'ltr');
});

test('uses the new direction even for an arrow key in the same task', async ({ page }) => {
  const radios = page.getByRole('radio');
  await radios.first().focus();
  await radios.first().evaluate(radio => {
    document.documentElement.dir = 'rtl';
    radio.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  });
  await expect(radios.nth(1)).toBeChecked();
  await expect(radios.nth(1)).toBeFocused();
});

test('follows text edits and replacements under a live dir="auto" ancestor', async ({ page }) => {
  const host = page.locator('#storybook-root');
  await host.evaluate(element => {
    const text = document.createElement('span');
    text.textContent = 'English';
    element.prepend(text);
    element.setAttribute('dir', 'auto');
  });
  await expect(page.locator('.rsc-list')).toHaveCSS('direction', 'ltr');
  await host.evaluate(element => {
    element.firstChild!.firstChild!.nodeValue = 'עברית';
  });
  await checkDirection(page, 'rtl');
  await host.evaluate(element => {
    element.firstChild!.textContent = 'English';
  });
  await checkDirection(page, 'ltr');
});
