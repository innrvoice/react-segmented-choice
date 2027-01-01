import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  findNearestEnabledIndex,
  getAxisBounds,
  getAxisCoordinate,
  isListScrollable,
  type AxisOrientation,
  type IndexedAxisBounds,
  type RelativeBoxLayout,
} from '../internal/geometry';
import { getDragProjection } from '../internal/getDragProjection';
import { measureOptionRect } from '../internal/measureOptionRect';
import type { SegmentedChoiceOption, SegmentedChoiceValue } from '../SegmentedChoice.types';
import { measureIndicatorLayout } from './useIndicatorLayout';

const DRAG_RELEASED_DURATION_MS = 320;

// In a nested scroller Safari can cancel a mostly horizontal drag after a
// small vertical drift (and vice versa). Decide the axis once, before native
// panning takes over. Keep the non-passive listener local to this touch.
function guardTouchDrag(
  { currentTarget: list, clientX, clientY }: React.PointerEvent<HTMLDivElement>,
  orientation: AxisOrientation
) {
  let alongAxis: boolean | undefined;
  const move = (event: TouchEvent) => {
    if (event.touches.length !== 1 || !event.cancelable) return;
    if (alongAxis === undefined) {
      const dx = Math.abs(event.touches[0].clientX - clientX);
      const dy = Math.abs(event.touches[0].clientY - clientY);
      if (Math.max(dx, dy) < 4) return;
      alongAxis = orientation === 'horizontal' ? dx > dy : dy > dx;
    }
    if (alongAxis) event.preventDefault();
  };
  list.addEventListener('touchmove', move, { passive: false });
  return () => list.removeEventListener('touchmove', move);
}

function optionText(option: HTMLElement | null) {
  // Moving part of a label into its description can leave the combined text unchanged.
  return {
    label: option?.querySelector('.rsc-option-label')?.textContent,
    description: option?.querySelector('.rsc-option-description')?.textContent,
  };
}

// Layout offsets ignore scrolling and visual transforms on :active or preview.
function optionBox(option: HTMLElement | null) {
  return {
    x: option?.offsetLeft,
    y: option?.offsetTop,
    width: option?.offsetWidth,
    height: option?.offsetHeight,
  };
}

function preventNativeLabelActivation(list: HTMLDivElement) {
  // The drag handler owns this press, even if the drag is later cancelled.
  // WebKit can report a tap's click as a mouse event with a different pointer
  // ID, so scope it to the press and leave keyboard clicks (detail 0) alone.
  const clear = () => {
    list.removeEventListener('click', handleClick, true);
    list.removeEventListener('pointercancel', clear, true);
    list.removeEventListener('pointerdown', clear, true);
  };
  const handleClick = (event: MouseEvent) => {
    if (event.detail === 0) {
      return;
    }

    clear();
    if ((event.target as Element | null)?.closest('.rsc-option')) {
      event.preventDefault();
    }
  };

  list.addEventListener('click', handleClick, true);
  list.addEventListener('pointercancel', clear, true);
  list.addEventListener('pointerdown', clear, true);
}

function getLayoutCenterCoordinate({
  layout,
  listElement,
  orientation,
}: {
  layout: RelativeBoxLayout;
  listElement: HTMLDivElement;
  orientation: 'horizontal' | 'vertical';
}) {
  const listRect = listElement.getBoundingClientRect();

  return orientation === 'horizontal'
    ? listRect.left - listElement.scrollLeft + layout.x + layout.width / 2
    : listRect.top - listElement.scrollTop + layout.y + layout.height / 2;
}

export function useDragSelection<T extends SegmentedChoiceValue>({
  centerToOption,
  disabled,
  draggable,
  indicatorRef,
  inset,
  isInputDisabled,
  layoutKey,
  listRef,
  measureRefs,
  onCommitIndex,
  optionRefs,
  options,
  orientation,
  selectionMode,
  selectedIndex,
  sizeAdjustment,
  useRenderedIndicatorSize,
}: {
  centerToOption: boolean;
  disabled: boolean;
  draggable: boolean;
  indicatorRef: React.RefObject<HTMLElement | null>;
  inset: number;
  isInputDisabled: (index: number) => boolean;
  layoutKey: string;
  listRef: React.RefObject<HTMLDivElement | null>;
  measureRefs: React.RefObject<Array<HTMLElement | null>>;
  onCommitIndex: (index: number) => void;
  optionRefs: React.RefObject<Array<HTMLLabelElement | null>>;
  options: readonly SegmentedChoiceOption<T>[];
  orientation: 'horizontal' | 'vertical';
  selectionMode: 'underlay' | 'overlay';
  selectedIndex: number;
  sizeAdjustment: number;
  useRenderedIndicatorSize: boolean;
}) {
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragPreviewing, setDragPreviewing] = useState(false);
  const [dragReleased, setDragReleased] = useState(false);
  const [dragLayout, setDragLayout] = useState<{
    height: number;
    width: number;
    x: number;
    y: number;
  } | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activePointerElementRef = useRef<HTMLDivElement | null>(null);
  const dragReleasedTimeoutRef = useRef<number | null>(null);
  const dragPreviewingRef = useRef(false);
  const initialIndexRef = useRef<number>(-1);
  const initialCoordinateRef = useRef<number | null>(null);
  const lastCoordinateRef = useRef<number | null>(null);
  const lastDirectionRef = useRef<-1 | 0 | 1>(0);
  const dragOriginRef = useRef<{
    releaseTouchGuard?: () => void;
    layout: RelativeBoxLayout;
    boxes: ReturnType<typeof optionBox>[];
    texts: ReturnType<typeof optionText>[];
    startsFromListSurface: boolean;
  } | null>(null);

  const clearDragReleasedTimeout = useCallback(() => {
    if (dragReleasedTimeoutRef.current === null) {
      return;
    }

    window.clearTimeout(dragReleasedTimeoutRef.current);
    dragReleasedTimeoutRef.current = null;
  }, []);

  const startDragReleased = useCallback(() => {
    clearDragReleasedTimeout();
    setDragReleased(true);
    dragReleasedTimeoutRef.current = window.setTimeout(() => {
      dragReleasedTimeoutRef.current = null;
      setDragReleased(false);
    }, DRAG_RELEASED_DURATION_MS);
  }, [clearDragReleasedTimeout]);

  const getEnabledBounds = useCallback(() => {
    const bounds: IndexedAxisBounds[] = [];

    for (const [index, option] of options.entries()) {
      if (option.disabled) {
        continue;
      }

      const rect = measureOptionRect({
        index,
        measureRefs,
        optionRefs,
      });
      if (!rect) {
        continue;
      }

      bounds.push({
        ...getAxisBounds(orientation, rect),
        index,
      });
    }

    return bounds;
  }, [measureRefs, optionRefs, options, orientation]);

  const getProjection = useCallback(
    (coordinate: number) => {
      const listElement = listRef.current;
      const origin = dragOriginRef.current;
      const initialCoordinate = initialCoordinateRef.current;

      if (!listElement || !origin || initialCoordinate === null) {
        return null;
      }

      return getDragProjection({
        coordinate,
        currentIndex: initialIndexRef.current,
        enabledBounds: getEnabledBounds(),
        initialCoordinate,
        initialLayout: origin.layout,
        startsFromListSurface: origin.startsFromListSurface,
        lastDirection: lastDirectionRef.current,
        listRect: listElement.getBoundingClientRect(),
        measurePreviewLayout: useRenderedIndicatorSize
          ? undefined
          : resolvedIndex =>
              measureIndicatorLayout({
                activeIndex: resolvedIndex,
                centerToOption,
                indicatorRef,
                inset,
                listRef,
                measureRefs,
                optionRefs,
                sizeAdjustment,
                useRenderedIndicatorSize,
              }),
        orientation,
        scrollLeft: listElement.scrollLeft,
        scrollTop: listElement.scrollTop,
      });
    },
    [
      centerToOption,
      getEnabledBounds,
      indicatorRef,
      inset,
      listRef,
      measureRefs,
      optionRefs,
      options.length,
      orientation,
      sizeAdjustment,
      useRenderedIndicatorSize,
    ]
  );

  const reset = useCallback(({ preserveLayout = false }: { preserveLayout?: boolean } = {}) => {
    activePointerIdRef.current = null;
    initialCoordinateRef.current = null;
    initialIndexRef.current = -1;
    dragOriginRef.current?.releaseTouchGuard?.();
    dragOriginRef.current = null;
    lastCoordinateRef.current = null;
    lastDirectionRef.current = 0;
    activePointerElementRef.current = null;
    setDragging(false);
    dragPreviewingRef.current = false;
    setDragPreviewing(false);
    if (!preserveLayout) {
      setDragLayout(null);
    }
    setPreviewIndex(null);
  }, []);

  const releaseActivePointerCapture = useCallback(
    (pointerId: number | null) => {
      if (pointerId === null) {
        return;
      }

      const listElement = activePointerElementRef.current ?? listRef.current;
      if (!listElement || typeof listElement.releasePointerCapture !== 'function') {
        return;
      }

      try {
        listElement.releasePointerCapture(pointerId);
      } catch {
        // releasePointerCapture may throw when the pointer was already released.
      }
    },
    [listRef]
  );

  const cancelDrag = useCallback(() => {
    if (activePointerIdRef.current === null) {
      return;
    }

    releaseActivePointerCapture(activePointerIdRef.current);
    reset();
  }, [releaseActivePointerCapture, reset]);

  const textChangedLayout = useCallback(() => {
    const origin = dragOriginRef.current;
    if (!origin) return false;
    const labels = optionRefs.current;
    // A theme may change the size of the pressed or previewed label itself.
    const changed = origin.texts.some((start, index) => {
      const text = optionText(labels[index]);
      return text.label !== start.label || text.description !== start.description;
    });
    if (!changed) return false;
    return origin.boxes.some((start, index) => {
      const box = optionBox(labels[index]);
      return (
        box.x !== start.x ||
        box.y !== start.y ||
        box.width !== start.width ||
        box.height !== start.height
      );
    });
  }, [optionRefs]);

  useLayoutEffect(() => {
    if (!dragging) return;
    const check = () => {
      if (textChangedLayout()) cancelDrag();
    };
    check();
    // Equal sizing can settle after the render that changed the text.
    if (!dragOriginRef.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(check);
    for (const option of optionRefs.current) {
      if (option) observer.observe(option);
    }
    return () => observer.disconnect();
  }, [cancelDrag, dragging, optionRefs, options, textChangedLayout]);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (disabled || !draggable || event.button !== 0) {
        return;
      }
      if (activePointerIdRef.current !== null) {
        if (event.pointerType === 'touch') cancelDrag();
        return;
      }

      const target = event.target as HTMLElement | null;
      const optionElement = target?.closest<HTMLLabelElement>('.rsc-option');
      const indicatorElement = target?.closest<HTMLElement>('.rsc-indicator');
      const startsFromListSurface = !optionElement && !indicatorElement;
      const pointerCoordinate = getAxisCoordinate(orientation, event.nativeEvent);

      const clickedIndex = (() => {
        if (optionElement) {
          return optionRefs.current.findIndex(optionRef => optionRef === optionElement);
        }

        if (selectionMode === 'overlay' && indicatorElement) {
          return selectedIndex;
        }

        return findNearestEnabledIndex(pointerCoordinate, getEnabledBounds());
      })();

      if (isInputDisabled(clickedIndex)) {
        return;
      }

      if (
        selectionMode === 'overlay' &&
        optionElement &&
        !indicatorElement &&
        clickedIndex !== (selectedIndex >= 0 ? selectedIndex : clickedIndex)
      ) {
        return;
      }

      const dragOriginIndex =
        (selectionMode === 'overlay' || startsFromListSurface) && selectedIndex >= 0
          ? selectedIndex
          : clickedIndex;
      const initialLayout = measureIndicatorLayout({
        activeIndex: dragOriginIndex,
        centerToOption,
        indicatorRef,
        inset,
        listRef,
        measureRefs,
        optionRefs,
        sizeAdjustment,
        useRenderedIndicatorSize,
      });

      if (!initialLayout) {
        return;
      }

      clearDragReleasedTimeout();
      setDragReleased(false);
      event.preventDefault();
      preventNativeLabelActivation(event.currentTarget);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic browser-test pointer events may not register as capturable pointers.
      }
      activePointerIdRef.current = event.pointerId;
      activePointerElementRef.current = event.currentTarget;
      initialIndexRef.current = dragOriginIndex;
      initialCoordinateRef.current = startsFromListSurface
        ? getLayoutCenterCoordinate({
            layout: initialLayout,
            listElement: event.currentTarget,
            orientation,
          })
        : pointerCoordinate;
      lastCoordinateRef.current = initialCoordinateRef.current;
      dragOriginRef.current = {
        releaseTouchGuard:
          event.pointerType === 'touch' && isListScrollable(event.currentTarget, orientation)
            ? guardTouchDrag(event, orientation)
            : undefined,
        layout: initialLayout,
        boxes: optionRefs.current.map(optionBox),
        texts: optionRefs.current.map(optionText),
        startsFromListSurface,
      };
      const initialProjection = startsFromListSurface ? getProjection(pointerCoordinate) : null;
      const initialDragPreviewing = initialProjection !== null;

      setDragLayout(initialProjection?.layout ?? initialLayout);
      setDragging(true);
      dragPreviewingRef.current = initialDragPreviewing;
      setDragPreviewing(initialDragPreviewing);
      setPreviewIndex(
        initialProjection?.resolvedIndex !== undefined && initialProjection.resolvedIndex >= 0
          ? initialProjection.resolvedIndex
          : clickedIndex
      );
    },
    [
      centerToOption,
      cancelDrag,
      clearDragReleasedTimeout,
      disabled,
      draggable,
      getEnabledBounds,
      getProjection,
      indicatorRef,
      inset,
      isInputDisabled,
      listRef,
      measureRefs,
      optionRefs,
      orientation,
      selectedIndex,
      selectionMode,
      sizeAdjustment,
      useRenderedIndicatorSize,
    ]
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== event.pointerId) {
        return;
      }

      if (isInputDisabled(initialIndexRef.current)) {
        cancelDrag();
        return;
      }

      if (event.cancelable) {
        event.preventDefault();
      }

      const coordinate = getAxisCoordinate(orientation, event.nativeEvent);
      const previousCoordinate = lastCoordinateRef.current;
      if (previousCoordinate !== null) {
        const delta = coordinate - previousCoordinate;
        if (Math.abs(delta) >= 2) {
          lastDirectionRef.current = delta > 0 ? 1 : -1;
        }
      }
      lastCoordinateRef.current = coordinate;

      const projection = getProjection(coordinate);
      if (projection) {
        dragPreviewingRef.current = true;
        setDragPreviewing(true);
        setDragLayout(projection.layout);
        if (projection.resolvedIndex >= 0) {
          setPreviewIndex(projection.resolvedIndex);
        }
      }
    },
    [cancelDrag, getProjection, isInputDisabled, orientation]
  );

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== event.pointerId) {
        return;
      }

      // A release can precede the next ResizeObserver delivery.
      if (isInputDisabled(initialIndexRef.current) || textChangedLayout()) {
        cancelDrag();
        return;
      }

      const wasDragPreviewing = dragPreviewingRef.current;
      const coordinate = getAxisCoordinate(orientation, event.nativeEvent);
      // A direct tap already has a target. Clamping a partly visible option's
      // indicator to the viewport can move its center over a neighbor.
      const isTap = !wasDragPreviewing && coordinate === initialCoordinateRef.current;
      const projection = isTap ? null : getProjection(coordinate);
      if (isTap) {
        onCommitIndex(initialIndexRef.current);
      } else if (projection && projection.resolvedIndex >= 0) {
        setDragLayout(projection.layout);
        onCommitIndex(projection.resolvedIndex);
      }

      releaseActivePointerCapture(activePointerIdRef.current);
      reset({ preserveLayout: projection !== null });
      if (wasDragPreviewing) {
        startDragReleased();
      }
    },
    [
      cancelDrag,
      getProjection,
      isInputDisabled,
      onCommitIndex,
      orientation,
      releaseActivePointerCapture,
      reset,
      startDragReleased,
      textChangedLayout,
    ]
  );

  const handlePointerCancel = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerIdRef.current !== event.pointerId) {
        return;
      }

      const wasDragPreviewing = dragPreviewingRef.current;
      cancelDrag();
      if (wasDragPreviewing) {
        startDragReleased();
      }
    },
    [cancelDrag, startDragReleased]
  );

  useEffect(
    () => () => {
      clearDragReleasedTimeout();
      cancelDrag();
    },
    [cancelDrag, clearDragReleasedTimeout]
  );

  useEffect(() => {
    if (dragging || dragLayout === null) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      setDragLayout(null);
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [dragLayout, dragging]);

  useEffect(() => {
    const handleWindowBlur = () => {
      cancelDrag();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        cancelDrag();
      }
    };

    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [cancelDrag]);

  useEffect(() => {
    cancelDrag();
  }, [cancelDrag, disabled, draggable, layoutKey]);

  return {
    dragLayout,
    dragReleased,
    dragPreviewing,
    dragging,
    previewIndex,
    handlePointerCancel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}
