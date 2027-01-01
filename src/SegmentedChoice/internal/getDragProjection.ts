import {
  clamp,
  resolveCommitIndex,
  type AxisOrientation,
  type IndexedAxisBounds,
  type RelativeBoxLayout,
} from './geometry';

function getProjectedCenterCoordinate({
  layout,
  listRect,
  orientation,
  scrollLeft,
  scrollTop,
}: {
  layout: RelativeBoxLayout;
  listRect: DOMRect;
  orientation: AxisOrientation;
  scrollLeft: number;
  scrollTop: number;
}) {
  return orientation === 'horizontal'
    ? listRect.left - scrollLeft + layout.x + layout.width / 2
    : listRect.top - scrollTop + layout.y + layout.height / 2;
}

export function getDragProjection({
  coordinate,
  currentIndex,
  enabledBounds,
  initialCoordinate,
  initialLayout,
  startsFromListSurface,
  lastDirection,
  listRect,
  measurePreviewLayout,
  orientation,
  scrollLeft,
  scrollTop,
}: {
  coordinate: number;
  currentIndex: number;
  enabledBounds: readonly IndexedAxisBounds[];
  initialCoordinate: number;
  initialLayout: RelativeBoxLayout;
  startsFromListSurface: boolean;
  lastDirection: -1 | 0 | 1;
  listRect: DOMRect;
  measurePreviewLayout?: (resolvedIndex: number) => RelativeBoxLayout | null;
  orientation: AxisOrientation;
  scrollLeft: number;
  scrollTop: number;
}) {
  const delta = coordinate - initialCoordinate;
  const initialPrimarySize =
    orientation === 'horizontal' ? initialLayout.width : initialLayout.height;
  const initialOffset = orientation === 'horizontal' ? initialLayout.x : initialLayout.y;
  const projectedCenter = initialOffset + initialPrimarySize / 2 + delta;
  // Layout offsets are in scroll content coordinates. In RTL the visible
  // horizontal range can start at a negative scrollLeft.
  const start = orientation === 'horizontal' ? scrollLeft : scrollTop;
  const extent = orientation === 'horizontal' ? listRect.width : listRect.height;
  // A drag on a clipped option can return to its original position. Otherwise
  // even a tiny move can force the indicator fully into view over its neighbor.
  const min = startsFromListSurface ? start : Math.min(start, initialOffset);
  const end = startsFromListSurface
    ? start + extent
    : Math.max(start + extent, initialOffset + initialPrimarySize);
  const projectedOffset = (size: number) =>
    clamp(projectedCenter - size / 2, min, Math.max(min, end - size));
  const initialPrimaryOffset = projectedOffset(initialPrimarySize);

  let layout = {
    ...initialLayout,
    x: orientation === 'horizontal' ? initialPrimaryOffset : initialLayout.x,
    y: orientation === 'vertical' ? initialPrimaryOffset : initialLayout.y,
  } satisfies RelativeBoxLayout;
  if (measurePreviewLayout) {
    // Pick the target before fitting the indicator. A wide starting box cannot
    // reach a narrow edge option if its own half-width limits the travel.
    const viewportStart = orientation === 'horizontal' ? listRect.left : listRect.top;
    const previewIndex = resolveCommitIndex(
      viewportStart + clamp(projectedCenter, min, end) - start,
      enabledBounds,
      { currentIndex, lastDirection }
    );
    const previewLayout = previewIndex >= 0 ? measurePreviewLayout(previewIndex) : null;

    if (previewLayout) {
      const previewPrimarySize =
        orientation === 'horizontal' ? previewLayout.width : previewLayout.height;
      const previewPrimaryOffset = projectedOffset(previewPrimarySize);

      layout = {
        ...previewLayout,
        x: orientation === 'horizontal' ? previewPrimaryOffset : previewLayout.x,
        y: orientation === 'vertical' ? previewPrimaryOffset : previewLayout.y,
      };
    }
  }

  return {
    layout,
    resolvedIndex: resolveCommitIndex(
      getProjectedCenterCoordinate({
        layout,
        listRect,
        orientation,
        scrollLeft,
        scrollTop,
      }),
      enabledBounds,
      {
        currentIndex,
        lastDirection,
      }
    ),
  };
}
