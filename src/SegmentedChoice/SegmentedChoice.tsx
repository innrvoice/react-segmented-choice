import React, {
  forwardRef,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { SegmentedChoiceOptionRow } from './components/SegmentedChoiceOption';
import { SegmentedChoiceOptionText } from './components/SegmentedChoiceOptionText';
import { useControllableValue } from './hooks/useControllableValue';
import { useDragSelection } from './hooks/useDragSelection';
import { useEqualDistributionLayout } from './hooks/useEqualDistributionLayout';
import {
  measureIndicatorLayout,
  useIndicatorLayout,
  type IndicatorLayout,
} from './hooks/useIndicatorLayout';
import { useListDirection } from './hooks/useObservedMeasurement';
import { useSegmentedChoiceInteractions } from './hooks/useSegmentedChoiceInteractions';
import { useTrackLayout } from './hooks/useTrackLayout';
import { buildSegmentedChoiceRuntimeRule } from './internal/buildSegmentedChoiceRuntimeRule';
import { joinClassNames } from './internal/classNames';
import { getFirstEnabledIndex } from './internal/keyboard';
import { resolveDragScale, resolveGeometryConfig } from './internal/resolveGeometry';
import { sanitizeAccentColor, toInstanceId, useRuntimeStyleRule } from './internal/runtimeStyles';
import { normalizeSlotProps } from './internal/slotProps';
import {
  getNonTextOptionsMissingAriaLabel,
  isSelectableValue,
  stringifyValue,
  validateOptionsStructure,
} from './internal/validation';
import type {
  SegmentedChoiceOptionSizing,
  SegmentedChoiceProps,
  SegmentedChoiceValue,
} from './SegmentedChoice.types';
import {
  warnDuplicateValues,
  warnInvalidControlledValue,
  warnInvalidAccentColor,
  warnInvalidDefaultValue,
  warnMissingAriaLabel,
  warnMissingGroupLabel,
  warnNonStringOptionValues,
  warnTooFewOptions,
} from './SegmentedChoice.warnings';

function callAll<Args extends unknown[]>(
  ...callbacks: Array<((...args: Args) => void) | undefined>
) {
  return (...args: Args) => {
    for (const callback of callbacks) {
      callback?.(...args);
    }
  };
}

function setForwardedRef<T>(ref: React.ForwardedRef<T>, value: T) {
  if (typeof ref === 'function') {
    ref(value);
    return;
  }

  if (ref) {
    ref.current = value;
  }
}

function resolveShouldRenderAnchor({
  anchorHeight,
  anchorWidth,
  hasExplicitAnchorSlot,
  indicatorStyle,
  selectionMode,
  trackLayout,
}: {
  anchorHeight: number | undefined;
  anchorWidth: number | undefined;
  hasExplicitAnchorSlot: boolean;
  indicatorStyle: string;
  selectionMode: string;
  trackLayout: string;
}) {
  return (
    hasExplicitAnchorSlot ||
    anchorWidth !== undefined ||
    anchorHeight !== undefined ||
    selectionMode === 'overlay' ||
    trackLayout === 'center-span' ||
    indicatorStyle === 'ring'
  );
}

function hasFixedOptionSize(element: HTMLElement | null, size: number) {
  const rect = element?.getBoundingClientRect();
  return !!rect && Math.abs(rect.width - size) < 0.5 && Math.abs(rect.height - size) < 0.5;
}

function getIndicatorLayoutSignature(
  layout: Pick<IndicatorLayout, 'height' | 'width' | 'x' | 'y'>
) {
  return [layout.x, layout.y, layout.width, layout.height].join('|');
}

function InnerSegmentedChoice<T extends SegmentedChoiceValue>(
  {
    ariaDescribedby,
    ariaLabel,
    ariaLabelledby,
    className,
    defaultValue,
    disabled = false,
    draggable = true,
    loop = true,
    name,
    onValueChange,
    optionDistribution = 'space-between',
    optionSizing = 'equal',
    options,
    orientation = 'horizontal',
    required = false,
    size = 'md',
    slotProps,
    styleNonce,
    unstyled = false,
    value,
    geometry,
  }: SegmentedChoiceProps<T>,
  forwardedRef: React.ForwardedRef<HTMLDivElement>
) {
  // Validate the public contract early so the rest of the component can assume
  // options are structurally usable.
  const structuralValidation = useMemo(() => validateOptionsStructure(options), [options]);

  useEffect(() => {
    if (structuralValidation.valid) {
      return;
    }

    if (structuralValidation.optionCount < 2) {
      warnTooFewOptions(structuralValidation.optionCount);
    }

    if (structuralValidation.invalidValueIndexes.length > 0) {
      warnNonStringOptionValues(structuralValidation.invalidValueIndexes);
    }

    if (structuralValidation.duplicateValues.length > 0) {
      warnDuplicateValues(structuralValidation.duplicateValues);
    }
  }, [structuralValidation]);

  useEffect(() => {
    if (!ariaLabel && !ariaLabelledby) {
      warnMissingGroupLabel();
    }
  }, [ariaLabel, ariaLabelledby]);

  useEffect(() => {
    for (const optionValue of getNonTextOptionsMissingAriaLabel(options)) {
      warnMissingAriaLabel(stringifyValue(optionValue));
    }
  }, [options]);

  useEffect(() => {
    for (const option of options) {
      if (option.accentColor && sanitizeAccentColor(option.accentColor) === undefined) {
        warnInvalidAccentColor(option.accentColor);
      }
    }
  }, [options]);

  const isValueSelectable = useMemo(
    () =>
      (candidate: T | undefined): candidate is T =>
        isSelectableValue(options, candidate),
    [options]
  );

  useEffect(() => {
    if (value !== undefined && !isValueSelectable(value)) {
      warnInvalidControlledValue(stringifyValue(value));
    }
  }, [isValueSelectable, value]);

  useEffect(() => {
    if (defaultValue !== undefined && !isValueSelectable(defaultValue)) {
      warnInvalidDefaultValue(stringifyValue(defaultValue));
    }
  }, [defaultValue, isValueSelectable]);

  // Static configuration shared by layout, interaction and accessibility
  const generatedId = useId();
  const instanceId = useMemo(() => toInstanceId(generatedId), [generatedId]);
  const resolvedName = name ?? instanceId;
  const descriptionBaseId = `${instanceId}-description`;
  const resolvedGeometry = useMemo(() => resolveGeometryConfig(geometry), [geometry]);
  const normalizedSlotProps = useMemo(() => normalizeSlotProps(slotProps), [slotProps]);
  const selectionMode = resolvedGeometry.mode;
  const trackConfig = {
    layout: resolvedGeometry.trackLayout,
    style: resolvedGeometry.trackStyle,
  };
  const anchorConfig = {
    width: resolvedGeometry.anchorWidth,
    height: resolvedGeometry.anchorHeight,
  };
  const indicatorConfig = {
    borderWidth: resolvedGeometry.indicatorBorderWidth,
    contentMode: resolvedGeometry.indicatorContentMode,
    height: resolvedGeometry.indicatorHeight,
    inset: resolvedGeometry.indicatorInset,
    style: resolvedGeometry.indicatorStyle,
    transition: resolvedGeometry.indicatorTransition,
    width: resolvedGeometry.indicatorWidth,
  };
  const optionLayoutSizing: SegmentedChoiceOptionSizing | 'fixed' =
    resolvedGeometry.optionSize !== undefined ? 'fixed' : optionSizing;
  const optionLayoutConfig = {
    distribution: optionDistribution,
    size: resolvedGeometry.optionSize,
    sizing: optionLayoutSizing,
  };
  const dragScale = resolvedGeometry.dragScale ?? false;

  // Current selection state, including uncontrolled fallback behavior.
  const { currentValue, commitValue, isControlled, resetTarget, resetValue } = useControllableValue(
    {
      value,
      defaultValue,
      fallbackValue: structuralValidation.valid
        ? structuralValidation.firstEnabledValue
        : undefined,
      isValueSelectable,
      onValueChange,
    }
  );

  const selectedIndex = useMemo(
    () => options.findIndex(option => option.value === currentValue),
    [currentValue, options]
  );
  const enabledFallbackIndex = useMemo(() => getFirstEnabledIndex(options), [options]);
  const committedIndex =
    selectedIndex >= 0 ? selectedIndex : isControlled ? -1 : enabledFallbackIndex;

  // DOM refs and interaction state power the keyboard/drag behavior.
  const listRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const optionRefs = useRef<Array<HTMLLabelElement | null>>([]);
  const optionContentRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const anchorRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const rtl = useListDirection(listRef, structuralValidation.valid);

  // Layout flags keep the later hooks/render logic readable without changing behavior.
  const indicatorBorderWidthPx = indicatorConfig.borderWidth ?? 0;
  const indicatorInsetPx = indicatorConfig.inset ?? 0;
  const indicatorSizeAdjustment =
    indicatorInsetPx * 2 + (indicatorConfig.style === 'ring' ? indicatorBorderWidthPx * 2 : 0);
  const hasExplicitIndicatorSize =
    indicatorConfig.width !== undefined || indicatorConfig.height !== undefined;
  const indicatorCentersOnOption = selectionMode === 'overlay' || hasExplicitIndicatorSize;
  const shouldRenderAnchor = resolveShouldRenderAnchor({
    anchorHeight: anchorConfig.height,
    anchorWidth: anchorConfig.width,
    hasExplicitAnchorSlot: slotProps?.optionAnchor !== undefined,
    indicatorStyle: indicatorConfig.style,
    selectionMode,
    trackLayout: trackConfig.layout,
  });
  // Reordering differently sized siblings can move the same selected index
  // without resizing any DOM node. Equivalent inline options must stay stable.
  const optionsSignature = useMemo(
    () =>
      JSON.stringify(
        options.map(option => [stringifyValue(option.value), Boolean(option.disabled)])
      ),
    [options]
  );
  const layoutKey = [
    rtl,
    orientation,
    size,
    unstyled,
    optionDistribution,
    optionLayoutSizing,
    shouldRenderAnchor,
    ...Object.values(resolvedGeometry),
    optionsSignature,
  ].join('|');
  const expectedFixedOptionSize =
    !hasExplicitIndicatorSize &&
    anchorConfig.width === undefined &&
    anchorConfig.height === undefined &&
    slotProps?.optionAnchor === undefined
      ? optionLayoutConfig.size
      : undefined;

  const {
    commitIndex,
    commitPointerIndex,
    createInputBlurHandler,
    createInputFocusHandler,
    createInputKeyDownHandler,
    focusVisibleIndex,
    handleListPointerDown,
    inputRefs,
    isInputDisabled,
    rootRef,
  } = useSegmentedChoiceInteractions({
    commitValue,
    committedIndex,
    isControlled,
    loop,
    optionRefs,
    options,
    resetTarget,
    resetValue,
    rtl,
  });

  const {
    dragLayout,
    dragReleased,
    dragPreviewing,
    dragging,
    previewIndex,
    handlePointerCancel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  } = useDragSelection({
    centerToOption: indicatorCentersOnOption,
    disabled,
    draggable,
    indicatorRef,
    inset: indicatorCentersOnOption ? 0 : indicatorInsetPx,
    isInputDisabled,
    layoutKey,
    listRef,
    measureRefs: anchorRefs,
    onCommitIndex: commitPointerIndex,
    optionRefs,
    options,
    orientation,
    selectionMode,
    selectedIndex,
    sizeAdjustment: indicatorSizeAdjustment,
    useRenderedIndicatorSize: hasExplicitIndicatorSize,
  });

  const activeIndex =
    selectionMode === 'underlay' ? (previewIndex ?? committedIndex) : committedIndex;
  const indicatorLayout = useIndicatorLayout({
    activeIndex,
    centerToOption: indicatorCentersOnOption,
    indicatorHeight: indicatorConfig.height,
    indicatorWidth: indicatorConfig.width,
    inset: indicatorCentersOnOption ? 0 : indicatorInsetPx,
    layoutKey,
    listRef,
    measureRefs: anchorRefs,
    optionCount: options.length,
    optionRefs,
    overrideLayout: dragLayout,
    sizeAdjustment: indicatorSizeAdjustment,
  });
  const [indicatorMotionState, setIndicatorMotionState] = useState<'initial' | 'settled' | 'ready'>(
    'initial'
  );
  const latestInitialIndicatorLayoutSignatureRef = useRef('');
  const stableInitialIndicatorLayoutRef = useRef<{
    frameCount: number;
    signature: string;
  } | null>(null);
  const trackLayout = useTrackLayout({
    layoutKey,
    listRef,
    measureRefs: anchorRefs,
    optionCount: options.length,
    optionRefs,
    options,
    orientation,
    trackLayout: trackConfig.layout,
  });
  const equalDistributionMeasurementKey = useMemo(
    () =>
      [
        optionLayoutConfig.sizing,
        size,
        orientation,
        unstyled ? 'unstyled' : 'styled',
        options
          .map(
            option =>
              `${option.value}:${typeof option.label === 'string' ? option.label : ''}:${
                option.description ? 'description' : ''
              }`
          )
          .join('|'),
      ].join('|'),
    [optionLayoutConfig.sizing, options, orientation, size, unstyled]
  );
  const equalDistributionLayout = useEqualDistributionLayout({
    measurementKey: equalDistributionMeasurementKey,
    optionSizing: optionLayoutConfig.sizing,
    optionContentRefs,
    optionCount: options.length,
  });
  const activeOption = activeIndex >= 0 ? options[activeIndex] : undefined;
  const dragActive = dragging && dragPreviewing;
  const indicatorOption =
    selectionMode === 'overlay' && dragActive
      ? options[previewIndex ?? committedIndex]
      : activeOption;
  const dragScaleValue = resolveDragScale(dragScale);
  const indicatorScale = dragActive ? dragScaleValue : 1;
  const shouldCloneIndicatorContent =
    selectionMode === 'overlay' &&
    indicatorConfig.contentMode === 'clone-active' &&
    indicatorOption !== undefined;
  const interactiveCursor = disabled
    ? undefined
    : dragActive && draggable
      ? 'grabbing'
      : draggable
        ? 'grab'
        : 'pointer';
  const listTouchAction =
    disabled || !draggable
      ? 'auto'
      : orientation === 'horizontal'
        ? 'pan-y pinch-zoom'
        : 'pan-x pinch-zoom';
  const indicatorLayoutSignature = getIndicatorLayoutSignature(indicatorLayout);

  latestInitialIndicatorLayoutSignatureRef.current = indicatorLayoutSignature;

  useLayoutEffect(() => {
    optionRefs.current.length = options.length;
    optionContentRefs.current.length = options.length;
    anchorRefs.current.length = options.length;
    inputRefs.current.length = options.length;
  }, [inputRefs, options.length]);

  useEffect(() => {
    // An explicit zero is a valid CSS target. Borders or min-size can still give it a box.
    const hasMeasuredIndicatorLayout =
      indicatorLayout.isVisible &&
      (indicatorLayout.width > 0 || indicatorConfig.width === 0) &&
      (indicatorLayout.height > 0 || indicatorConfig.height === 0);
    if (indicatorMotionState === 'settled') {
      let frame = 0;
      frame = window.requestAnimationFrame(() => {
        setIndicatorMotionState('ready');
      });

      return () => {
        window.cancelAnimationFrame(frame);
      };
    }

    if (
      indicatorMotionState !== 'initial' ||
      !hasMeasuredIndicatorLayout ||
      typeof window === 'undefined'
    ) {
      if (indicatorMotionState !== 'ready') {
        stableInitialIndicatorLayoutRef.current = null;
      }
      return;
    }

    // CSS can constrain the anchor independently of the fixed option. A border
    // on the label can also leave only its content at the configured size.
    if (
      expectedFixedOptionSize !== undefined &&
      !hasFixedOptionSize(optionRefs.current[activeIndex], expectedFixedOptionSize) &&
      !hasFixedOptionSize(optionContentRefs.current[activeIndex], expectedFixedOptionSize)
    ) {
      stableInitialIndicatorLayoutRef.current = null;
      return;
    }

    let frame = 0;
    const releaseWhenLayoutIsStable = () => {
      frame = window.requestAnimationFrame(() => {
        const measuredIndicatorLayout = measureIndicatorLayout({
          activeIndex,
          centerToOption: indicatorCentersOnOption,
          indicatorHeight: indicatorConfig.height,
          indicatorWidth: indicatorConfig.width,
          inset: indicatorCentersOnOption ? 0 : indicatorInsetPx,
          listRef,
          measureRefs: anchorRefs,
          optionRefs,
          sizeAdjustment: indicatorSizeAdjustment,
        });

        if (!measuredIndicatorLayout) {
          stableInitialIndicatorLayoutRef.current = null;
          releaseWhenLayoutIsStable();
          return;
        }

        const measuredIndicatorLayoutSignature =
          getIndicatorLayoutSignature(measuredIndicatorLayout);

        if (
          measuredIndicatorLayoutSignature !== indicatorLayoutSignature ||
          latestInitialIndicatorLayoutSignatureRef.current !== indicatorLayoutSignature
        ) {
          stableInitialIndicatorLayoutRef.current = null;
          releaseWhenLayoutIsStable();
          return;
        }

        const currentStableLayout = stableInitialIndicatorLayoutRef.current;
        const nextStableLayout =
          currentStableLayout?.signature === indicatorLayoutSignature
            ? {
                frameCount: currentStableLayout.frameCount + 1,
                signature: indicatorLayoutSignature,
              }
            : {
                frameCount: 1,
                signature: indicatorLayoutSignature,
              };

        stableInitialIndicatorLayoutRef.current = nextStableLayout;

        if (nextStableLayout.frameCount >= 2) {
          setIndicatorMotionState('settled');
          return;
        }

        releaseWhenLayoutIsStable();
      });
    };

    releaseWhenLayoutIsStable();

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [
    activeIndex,
    anchorRefs,
    expectedFixedOptionSize,
    indicatorCentersOnOption,
    indicatorConfig.height,
    indicatorConfig.width,
    indicatorInsetPx,
    indicatorLayout,
    indicatorLayoutSignature,
    indicatorMotionState,
    indicatorSizeAdjustment,
    listRef,
    optionContentRefs,
    optionRefs,
  ]);

  const optionRowRefs = {
    anchorRefs,
    inputRefs,
    optionContentRefs,
    optionRefs,
  };
  const optionRowHandlers = {
    createInputBlurHandler,
    createInputFocusHandler,
    createInputKeyDownHandler,
    onCommitIndex: commitIndex,
  };
  const optionRowState = {
    currentValue,
    disabled,
    dragging: dragActive,
    focusVisibleIndex,
    previewIndex,
    required,
    resolvedName,
    shouldRenderAnchor,
  };
  const renderedIndicatorLayout = {
    ...indicatorLayout,
    isVisible: indicatorMotionState !== 'initial' && indicatorLayout.isVisible,
  };

  const instanceStyleText = buildSegmentedChoiceRuntimeRule({
    anchorHeight: anchorConfig.height,
    anchorWidth: anchorConfig.width,
    equalDistributionLayout,
    indicatorBorderWidth: indicatorConfig.borderWidth,
    indicatorColor: indicatorOption?.accentColor,
    indicatorCursor: interactiveCursor,
    // Apply new dimensions and their measured position together. During drag,
    // the layout describes the rendered box, so retain any explicit CSS targets.
    indicatorHeight: dragLayout ? indicatorConfig.height : undefined,
    indicatorLayout: renderedIndicatorLayout,
    indicatorScale,
    indicatorWidth: dragLayout ? indicatorConfig.width : undefined,
    instanceId,
    listCursor: interactiveCursor,
    listTouchAction,
    optionSize: optionLayoutConfig.size,
    resolvedOptionSizing: optionLayoutConfig.sizing,
    resolvedTrackLayout: trackConfig.layout,
    trackLayout,
  });

  useRuntimeStyleRule({
    instanceId,
    ownerDocument: typeof document === 'undefined' ? null : document,
    ruleText: instanceStyleText,
    styleNonce,
  });

  if (!structuralValidation.valid) {
    return null;
  }

  return (
    <div
      {...normalizedSlotProps.root.props}
      ref={node => {
        rootRef.current = node;
        setForwardedRef(forwardedRef, node);
      }}
      role="radiogroup"
      aria-describedby={ariaDescribedby}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
      aria-orientation={orientation}
      className={joinClassNames('rsc-root', className, normalizedSlotProps.root.className)}
      data-disabled={disabled ? 'true' : 'false'}
      data-drag-released={dragReleased ? 'true' : 'false'}
      data-dragging={dragActive ? 'true' : 'false'}
      data-orientation={orientation}
      data-rsc-anchor-sizing={
        anchorConfig.width !== undefined || anchorConfig.height !== undefined ? 'explicit' : 'fill'
      }
      data-rsc-drag-previewing={dragPreviewing ? 'true' : 'false'}
      data-rsc-indicator-content-mode={indicatorConfig.contentMode}
      data-rsc-indicator-motion={indicatorMotionState !== 'ready' ? 'initial' : undefined}
      data-rsc-indicator-style={indicatorConfig.style}
      data-rsc-indicator-transition={indicatorConfig.transition}
      data-rsc-instance={instanceId}
      data-rsc-option-distribution={optionLayoutConfig.distribution}
      data-rsc-option-sizing={optionLayoutConfig.sizing}
      data-rsc-selection-mode={selectionMode}
      data-rsc-scrollable-track={
        trackConfig.layout === 'container' && !trackLayout.visible && trackLayout.scrollable
          ? 'true'
          : undefined
      }
      data-rsc-track-layout={trackConfig.layout}
      data-rsc-track-style={trackConfig.style}
      data-size={size}
      data-unstyled={unstyled ? 'true' : 'false'}
    >
      <div
        {...normalizedSlotProps.list.props}
        ref={listRef}
        className={joinClassNames('rsc-list', normalizedSlotProps.list.className)}
        onPointerCancel={callAll(
          handlePointerCancel,
          normalizedSlotProps.list.props.onPointerCancel
        )}
        onPointerDown={callAll(
          handleListPointerDown,
          handlePointerDown,
          normalizedSlotProps.list.props.onPointerDown
        )}
        onPointerMove={callAll(handlePointerMove, normalizedSlotProps.list.props.onPointerMove)}
        onPointerUp={callAll(handlePointerUp, normalizedSlotProps.list.props.onPointerUp)}
      >
        <span
          {...normalizedSlotProps.track.props}
          aria-hidden="true"
          className={joinClassNames('rsc-track', normalizedSlotProps.track.className)}
        />
        <span
          {...normalizedSlotProps.indicator.props}
          aria-hidden="true"
          className={joinClassNames('rsc-indicator', normalizedSlotProps.indicator.className)}
          data-rsc-focused={
            selectionMode === 'overlay' &&
            focusVisibleIndex !== null &&
            focusVisibleIndex === committedIndex
              ? 'true'
              : 'false'
          }
          ref={indicatorRef}
        >
          {shouldCloneIndicatorContent ? (
            <span
              {...normalizedSlotProps.indicatorContent.props}
              className={joinClassNames(
                'rsc-indicator-content',
                normalizedSlotProps.indicatorContent.className
              )}
            >
              <SegmentedChoiceOptionText
                description={indicatorOption.description}
                label={indicatorOption.label}
                slots={normalizedSlotProps}
              />
            </span>
          ) : null}
        </span>

        {options.map((option, index) => (
          <SegmentedChoiceOptionRow
            key={option.value}
            descriptionBaseId={descriptionBaseId}
            handlers={optionRowHandlers}
            index={index}
            option={option}
            refs={optionRowRefs}
            slots={normalizedSlotProps}
            state={optionRowState}
          />
        ))}
      </div>
    </div>
  );
}

export const SegmentedChoice = forwardRef(InnerSegmentedChoice) as <
  T extends SegmentedChoiceValue = string,
>(
  props: SegmentedChoiceProps<T> & { ref?: React.ForwardedRef<HTMLDivElement> }
) => React.ReactElement;
