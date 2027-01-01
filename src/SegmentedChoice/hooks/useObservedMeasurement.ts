import { useLayoutEffect, useState } from 'react';

// A page can have many controls under the same dir="auto" container. Observe its
// content once and only check each list's CSS when the HTML direction changes.
const autoDirections = new WeakMap<
  Element,
  { observer: MutationObserver; listeners: Set<() => void> }
>();

function observeAutoDirection(list: HTMLElement, update: () => void) {
  const host = list.closest<HTMLElement>('[dir="ltr"], [dir="rtl"], [dir="auto"]');
  if (host?.dir !== 'auto') {
    return;
  }

  let entry = autoDirections.get(host);
  if (!entry) {
    const listeners = new Set<() => void>();
    let rtl = host.matches(':dir(rtl)');
    const observer = new MutationObserver(() => {
      const next = host.matches(':dir(rtl)');
      if (next !== rtl) {
        rtl = next;
        listeners.forEach(listener => listener());
      }
    });
    observer.observe(host, {
      subtree: true,
      characterData: true,
      childList: true,
      attributeFilter: ['dir'],
    });
    entry = { listeners, observer };
    autoDirections.set(host, entry);
  }

  entry.listeners.add(update);
  return () => {
    entry.listeners.delete(update);
    if (!entry.listeners.size) {
      entry.observer.disconnect();
      autoDirections.delete(host);
    }
  };
}

// Changing an inherited dir can move every option without resizing a single box.
export function useListDirection(listRef: React.RefObject<HTMLDivElement | null>, valid: boolean) {
  const [rtl, setRtl] = useState(false);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!valid || !list) {
      return;
    }

    let current: boolean | undefined;
    const update = () => {
      const next = getComputedStyle(list).direction === 'rtl';
      if (current !== next) {
        current = next;
        setRtl(next);
      }
    };
    update();
    if (typeof MutationObserver === 'undefined') {
      return;
    }

    let frame = 0;
    let stopAuto = observeAutoDirection(list, update);
    const observer = new MutationObserver(records => {
      if (records.some(record => record.attributeName === 'dir')) {
        stopAuto?.();
        stopAuto = observeAutoDirection(list, update);
        update();
      } else if (!frame) {
        // Class changes often come in bursts unrelated to direction.
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          update();
        });
      }
    });
    for (let element: HTMLElement | null = list; element; element = element.parentElement) {
      observer.observe(element, { attributeFilter: ['dir', 'class'] });
    }
    return () => {
      observer.disconnect();
      stopAuto?.();
      if (frame) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, [listRef, valid]);

  return rtl;
}

export function useObservedMeasurement({
  layoutKey,
  measure,
  observeElements,
}: {
  layoutKey?: string;
  measure: () => void;
  observeElements: () => Array<Element | null>;
}) {
  useLayoutEffect(() => {
    measure();
  }, [layoutKey, measure]);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    let frame = 0;
    const scheduleMeasure = () => {
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
      }

      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };

    scheduleMeasure();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        scheduleMeasure();
      });

      for (const element of observeElements()) {
        if (element) {
          observer.observe(element);
        }
      }

      return () => {
        observer.disconnect();
        if (frame !== 0) {
          window.cancelAnimationFrame(frame);
        }
      };
    }

    window.addEventListener('resize', scheduleMeasure);
    return () => {
      window.removeEventListener('resize', scheduleMeasure);
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, [layoutKey, measure, observeElements]);
}
