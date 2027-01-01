import type { Page } from 'playwright/test';

import type {
  SegmentedChoiceGeometry,
  SegmentedChoiceProps,
} from '../../src/SegmentedChoice/SegmentedChoice.types';

// Storybook 11 ignores nested geometry fields in the iframe URL.
export async function setStoryArgs(page: Page, args: Partial<SegmentedChoiceProps>) {
  await page.evaluate(updatedArgs => {
    const channel = (
      window as typeof window & {
        __STORYBOOK_ADDONS_CHANNEL__: { emit(event: string, args: object): void };
      }
    ).__STORYBOOK_ADDONS_CHANNEL__;
    channel.emit('updateStoryArgs', {
      storyId: new URL(location.href).searchParams.get('id'),
      updatedArgs,
    });
  }, args);
}

export function setStoryGeometry(page: Page, geometry: SegmentedChoiceGeometry) {
  return setStoryArgs(page, { geometry });
}
