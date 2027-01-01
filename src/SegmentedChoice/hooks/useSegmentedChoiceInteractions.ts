import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  getFirstEnabledIndex,
  getLastEnabledIndex,
  getNextEnabledIndex,
  getPreviousEnabledIndex,
} from '../internal/keyboard';
import type { SegmentedChoiceOption, SegmentedChoiceValue } from '../SegmentedChoice.types';
import { useInputModality } from './useInputModality';

function hasCompletedReset(pending: Set<Event> | null) {
  return (
    pending !== null &&
    Array.from(pending).some(event => event.eventPhase === Event.NONE && !event.defaultPrevented)
  );
}

export function useSegmentedChoiceInteractions<T extends SegmentedChoiceValue>({
  commitValue,
  committedIndex,
  isControlled,
  loop,
  optionRefs,
  options,
  resetTarget,
  resetValue,
  rtl,
}: {
  commitValue: (value: T, afterReset?: boolean) => void;
  committedIndex: number;
  isControlled: boolean;
  loop: boolean;
  optionRefs: React.RefObject<Array<HTMLLabelElement | null>>;
  options: readonly SegmentedChoiceOption<T>[];
  resetTarget: T | undefined;
  resetValue: () => void;
  rtl: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const resetValueRef = useRef(resetValue);
  const pendingResets = useRef<Set<Event> | null>(null);
  const {
    keyboardModalityRef,
    markKeyboardInteraction,
    markPointerInteraction,
    suppressFocusVisibleRef,
  } = useInputModality();
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [focusVisibleIndex, setFocusVisibleIndex] = useState<number | null>(null);

  // Rows are keyed by value. Removing a sibling can move the focused radio to
  // another index without firing focus or blur on the retained DOM node.
  useLayoutEffect(() => {
    if (focusVisibleIndex === null || inputRefs.current[focusVisibleIndex]?.matches(':focus')) {
      return;
    }
    const active = inputRefs.current.findIndex(input => input?.matches(':focus'));
    setFocusVisibleIndex(active < 0 ? null : active);
    setFocusedIndex(active < 0 ? null : active);
  }, [focusVisibleIndex, options]);

  // :disabled also covers an inherited fieldset lock and its first-legend exception.
  const isInputDisabled = useCallback((index: number) => {
    return inputRefs.current[index]?.matches(':disabled') ?? true;
  }, []);

  const commitIndex = useCallback(
    (index: number, { focus = false }: { focus?: boolean } = {}) => {
      const nextValue = options[index]?.value;
      if (nextValue === undefined || isInputDisabled(index)) {
        return;
      }

      const afterReset = hasCompletedReset(pendingResets.current);
      pendingResets.current = null;
      setFocusedIndex(index);
      if (focus) {
        setFocusVisibleIndex(index);
      }

      commitValue(nextValue, afterReset);

      if (focus) {
        inputRefs.current[index]?.focus();
      }
    },
    [commitValue, isInputDisabled, options]
  );

  const commitPointerIndex = useCallback(
    (index: number) => {
      markPointerInteraction();
      inputRefs.current[index]?.focus();
      commitIndex(index);
    },
    [commitIndex, markPointerInteraction]
  );

  const handleListPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      markPointerInteraction();
      setFocusVisibleIndex(null);

      // A touch can turn into native scrolling. Wait for a commit to move focus.
      if (event.pointerType === 'touch') {
        return;
      }

      const target = event.target as HTMLElement | null;
      const optionElement = target?.closest<HTMLLabelElement>('.rsc-option');
      const indicatorElement = target?.closest<HTMLElement>('.rsc-indicator');
      const targetIndex = optionElement
        ? optionRefs.current.findIndex(optionRef => optionRef === optionElement)
        : indicatorElement
          ? committedIndex
          : -1;

      if (!isInputDisabled(targetIndex)) {
        inputRefs.current[targetIndex]?.focus();
      }
    },
    [committedIndex, isInputDisabled, markPointerInteraction, optionRefs]
  );

  const createInputBlurHandler = useCallback(
    (index: number) => (event: React.FocusEvent<HTMLInputElement>) => {
      const nextFocused = event.relatedTarget;
      if (nextFocused instanceof HTMLElement && rootRef.current?.contains(nextFocused)) {
        return;
      }

      setFocusedIndex(current => (current === index ? null : current));
      setFocusVisibleIndex(current => (current === index ? null : current));
    },
    []
  );

  const createInputFocusHandler = useCallback(
    (index: number) => (event: React.FocusEvent<HTMLInputElement>) => {
      const focusVisible =
        (!suppressFocusVisibleRef.current && keyboardModalityRef.current) ||
        (typeof event.currentTarget.matches === 'function' &&
          !suppressFocusVisibleRef.current &&
          event.currentTarget.matches(':focus-visible'));
      suppressFocusVisibleRef.current = false;
      setFocusedIndex(current => (current === index ? current : index));
      setFocusVisibleIndex(current =>
        focusVisible ? (current === index ? current : index) : current === index ? null : current
      );
    },
    [keyboardModalityRef, suppressFocusVisibleRef]
  );

  const createInputKeyDownHandler = useCallback(
    (index: number) => (event: React.KeyboardEvent<HTMLInputElement>) => {
      markKeyboardInteraction();
      // A horizontal key can arrive before the direction observer has rendered.
      const list =
        event.key === 'ArrowLeft' || event.key === 'ArrowRight'
          ? optionRefs.current[index]?.parentElement
          : null;
      const rightToLeft = list ? getComputedStyle(list).direction === 'rtl' : rtl;
      let nextIndex = -1;

      if (event.key === 'Home') {
        nextIndex = getFirstEnabledIndex(options);
      } else if (event.key === 'End') {
        nextIndex = getLastEnabledIndex(options);
      } else if (
        event.key === 'ArrowDown' ||
        event.key === (rightToLeft ? 'ArrowLeft' : 'ArrowRight')
      ) {
        nextIndex = getNextEnabledIndex({ options, startIndex: index, loop });
      } else if (
        event.key === 'ArrowUp' ||
        event.key === (rightToLeft ? 'ArrowRight' : 'ArrowLeft')
      ) {
        nextIndex = getPreviousEnabledIndex({ options, startIndex: index, loop });
      } else {
        return;
      }

      // Native radio navigation may otherwise wrap on the secondary axis.
      event.preventDefault();
      if (nextIndex >= 0) {
        commitIndex(nextIndex, { focus: true });
      } else {
        // At a non-looping edge no focus event follows the switch from pointer to keyboard.
        setFocusVisibleIndex(index);
      }
    },
    [commitIndex, loop, markKeyboardInteraction, optionRefs, options, rtl]
  );

  useLayoutEffect(() => {
    // A parent's onReset can replace the options or default before the task runs.
    resetValueRef.current = resetValue;
    // Native reset restores defaultChecked synchronously, even on controlled radios.
    inputRefs.current.forEach((input, index) => {
      const selected = isControlled
        ? index === committedIndex
        : options[index]?.value === resetTarget;
      if (input && input.defaultChecked !== selected) {
        input.defaultChecked = selected;
      }
    });
  }, [committedIndex, isControlled, options, resetTarget, resetValue]);

  // A parent render between native reset and the timer writes the old checked
  // prop back, even when none of our props changed. Reconcile before paint.
  useLayoutEffect(() => {
    if (hasCompletedReset(pendingResets.current)) {
      pendingResets.current = null;
      resetValue();
    }
  });

  useEffect(() => {
    if (isControlled) {
      return;
    }

    const form = inputRefs.current.find(Boolean)?.form;
    if (!form) {
      return;
    }

    // React capture handlers can stop propagation before reset reaches the form.
    // Listen in the form's own tree, including when mounted in a shadow root.
    const resetRoot = form.getRootNode();
    const handleReset = (event: Event) => {
      if (event.target !== form) return;
      // A trusted reset can run microtasks before ancestor listeners cancel it.
      pendingResets.current ??= new Set();
      pendingResets.current.add(event);
      window.setTimeout(() => {
        if (!pendingResets.current?.delete(event) || event.defaultPrevented || !rootRef.current) {
          return;
        }
        resetValueRef.current();
      }, 0);
    };

    // Re-selecting the previous radio immediately after reset can skip React's
    // onChange because its last tracked value is still checked. The native
    // input event follows the click and is only needed if no commit ran.
    const handleInput = (event: Event) => {
      if (!pendingResets.current?.size) return;
      const index = inputRefs.current.findIndex(input => input === event.target);
      if (inputRefs.current[index]?.checked) commitIndex(index);
    };

    const root = rootRef.current;
    resetRoot.addEventListener('reset', handleReset, true);
    root?.addEventListener('input', handleInput);
    return () => {
      resetRoot.removeEventListener('reset', handleReset, true);
      root?.removeEventListener('input', handleInput);
    };
  }, [commitIndex, isControlled, options]);

  return {
    commitIndex,
    commitPointerIndex,
    createInputBlurHandler,
    createInputFocusHandler,
    createInputKeyDownHandler,
    focusVisibleIndex,
    focusedIndex,
    handleListPointerDown,
    inputRefs,
    isInputDisabled,
    rootRef,
  };
}
