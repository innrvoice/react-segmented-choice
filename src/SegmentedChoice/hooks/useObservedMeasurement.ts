import { useLayoutEffect, useState } from 'react';

// Changing an inherited dir can move every option without resizing a single box.
export function useListDirection(listRef: React.RefObject<HTMLDivElement | null>, valid: boolean) {
  const [rtl, setRtl] = useState(false);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!valid || !list) {
      return;
    }

    const update = () => setRtl(getComputedStyle(list).direction === 'rtl');
    update();
    if (typeof MutationObserver === 'undefined') {
      return;
    }

    const observer = new MutationObserver(update);
    for (let element: HTMLElement | null = list; element; element = element.parentElement) {
      observer.observe(element, { attributeFilter: ['dir'] });
    }
    return () => observer.disconnect();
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
