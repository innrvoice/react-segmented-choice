import type { Page } from 'playwright/test';

import type { SegmentedChoiceGeometry } from '../../src/SegmentedChoice/SegmentedChoice.types';

// Storybook 11 ignores nested geometry fields in the iframe URL.
export async function setStoryGeometry(page: Page, geometry: SegmentedChoiceGeometry) {
  await page.evaluate(geometry => {
    const channel = (
      window as typeof window & {
        __STORYBOOK_ADDONS_CHANNEL__: { emit(event: string, args: object): void };
      }
    ).__STORYBOOK_ADDONS_CHANNEL__;
    channel.emit('updateStoryArgs', {
      storyId: new URL(location.href).searchParams.get('id'),
      updatedArgs: { geometry },
    });
  }, geometry);
}
