import { fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import React, { act } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useListDirection } from '../hooks/useObservedMeasurement';
import { SegmentedChoice } from '../SegmentedChoice';
import { baseOptions, getCssVar, getRadio } from './SegmentedChoice.test.shared';
import { setElementRect, triggerResizeObservers } from './SegmentedChoice.testUtils';

const track = { layout: 'center-span' } as const;
function measure(container: HTMLElement, centers: number[], width = 48, height = 48) {
  const list = container.querySelector('.rsc-list')!;
  setElementRect(list, { left: 0, top: 0, width: 300, height: 64 });
  container.querySelectorAll('.rsc-option').forEach((option, index) => {
    setElementRect(option, { left: centers[index] - 24, top: 8, width: 48, height: 48 });
    setElementRect(option.querySelector('.rsc-option-anchor')!, {
      left: centers[index] - width / 2,
      top: 32 - height / 2,
      width,
      height,
    });
  });
}

describe('SegmentedChoice layout changes', () => {
  it.each(['vertical', 'horizontal'] as const)(
    'keeps a center-span rail separate from a scrollable %s surface',
    async orientation => {
      const props = { ariaLabel: 'Range', options: baseOptions, orientation };
      const { container, rerender } = render(<SegmentedChoice {...props} />);
      const list = container.querySelector<HTMLElement>('.rsc-list')!;
      const root = container.querySelector<HTMLElement>('.rsc-root')!;
      const horizontal = orientation === 'horizontal';
      const overflow = horizontal ? 'overflowX' : 'overflowY';
      Object.defineProperties(list, {
        [horizontal ? 'clientWidth' : 'clientHeight']: { value: 150 },
        [horizontal ? 'scrollWidth' : 'scrollHeight']: { value: 224 },
      });
      list.style[overflow] = 'auto';
      triggerResizeObservers();
      await waitFor(() => expect(root.dataset.rscScrollableTrack).toBe('true'));

      rerender(<SegmentedChoice {...props} geometry={{ track }} />);
      expect(root.dataset.rscScrollableTrack).toBeUndefined();
      rerender(<SegmentedChoice {...props} />);
      await waitFor(() => expect(root.dataset.rscScrollableTrack).toBe('true'));

      list.style[overflow] = 'visible';
      triggerResizeObservers();
      await waitFor(() => expect(root.dataset.rscScrollableTrack).toBeUndefined());
    }
  );

  it('shares an auto-direction ancestor until the last list unmounts', async () => {
    const first = React.createRef<HTMLDivElement>();
    const second = React.createRef<HTMLDivElement>();
    const { container } = render(
      <div dir="auto">
        <span>English</span>
        <div ref={first} />
        <div ref={second} />
      </div>
    );
    const host = container.firstElementChild!;
    const text = host.querySelector('span')!.firstChild!;
    const firstDirection = renderHook(() => useListDirection(first, true));
    const secondDirection = renderHook(() => useListDirection(second, true));
    const matches = vi.spyOn(host, 'matches');
    const readStyle = vi.spyOn(window, 'getComputedStyle');
    const changeText = (value: string) =>
      act(async () => {
        text.nodeValue = value;
      });

    await changeText('English again');
    expect(matches).toHaveBeenCalledTimes(1);
    expect(readStyle).not.toHaveBeenCalled();
    await changeText('שלום');
    expect(firstDirection.result.current).toBe(true);
    expect(secondDirection.result.current).toBe(true);
    firstDirection.unmount();
    await changeText('English');
    expect(secondDirection.result.current).toBe(false);
    secondDirection.unmount();
    matches.mockClear();
    await changeText('שלום');
    expect(matches).not.toHaveBeenCalled();
  });

  it('reads the initial inherited direction even without live mutation tracking', () => {
    const list = React.createRef<HTMLDivElement>();
    render(
      <div dir="rtl">
        <div ref={list} />
      </div>
    );
    vi.stubGlobal('MutationObserver', undefined);
    const { result } = renderHook(() => useListDirection(list, true));
    expect(result.current).toBe(true);
  });

  it('batches direction class changes and cancels a pending read on unmount', async () => {
    const list = React.createRef<HTMLDivElement>();
    const { container } = render(
      <div>
        <div ref={list} />
      </div>
    );
    const host = container.firstElementChild!;
    const style = document.createElement('style');
    style.textContent = '.rtl-list > div { direction: rtl; }';
    container.append(style);
    vi.useFakeTimers();
    try {
      const { result, unmount } = renderHook(() => useListDirection(list, true));
      const readStyle = vi.spyOn(window, 'getComputedStyle');
      await act(async () => {
        host.className = 'pending';
        await Promise.resolve();
        host.className = 'rtl-list';
      });
      act(() => vi.advanceTimersToNextFrame());
      expect(result.current).toBe(true);
      expect(readStyle).toHaveBeenCalledTimes(1);

      await act(async () => {
        host.className = '';
      });
      unmount();
      vi.advanceTimersToNextFrame();
      expect(readStyle).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('remeasures a selected option when its siblings change order but its index stays the same', async () => {
    const options = [
      { value: 'a', label: 'A' },
      { value: 'mid', label: 'Middle' },
      { value: 'long', label: 'A much longer label' },
    ];
    const props = { ariaLabel: 'Range', defaultValue: 'mid', optionSizing: 'content' } as const;
    const { container, rerender } = render(<SegmentedChoice {...props} options={options} />);
    const root = container.querySelector<HTMLElement>('.rsc-root')!;
    const middle = getRadio('Middle');
    const option = middle.closest('.rsc-option')!;
    setElementRect(container.querySelector('.rsc-list')!, {
      left: 0,
      top: 0,
      width: 300,
      height: 48,
    });
    setElementRect(option, { left: 40, top: 0, width: 80, height: 48 });
    triggerResizeObservers();
    await waitFor(() => expect(root.dataset.rscIndicatorMotion).toBeUndefined());
    expect(getCssVar(root, '--_rsc-indicator-transform')).toContain('40px,0px');

    // The keyed DOM elements keep their sizes, so no ResizeObserver fires.
    setElementRect(option, { left: 180, top: 0, width: 80, height: 48 });
    rerender(<SegmentedChoice {...props} options={[...options].reverse()} />);
    expect(container.querySelector('input:checked')).toBe(middle);
    expect(getCssVar(root, '--_rsc-indicator-transform')).toContain('180px,0px');
  });

  it('keeps the keyboard outline on the same radio when its index changes', () => {
    const props = { ariaLabel: 'Range', defaultValue: 'week' } as const;
    const { container, rerender } = render(<SegmentedChoice {...props} options={baseOptions} />);
    const week = getRadio('Week');
    fireEvent.keyDown(window, { key: 'Tab' });
    act(() => week.focus());

    rerender(<SegmentedChoice {...props} options={baseOptions.slice(1)} />);
    expect(document.activeElement).toBe(week);
    expect(container.querySelector('[data-focus-visible="true"] input')).toBe(week);

    act(() => week.blur());
    rerender(<SegmentedChoice {...props} options={baseOptions} />);
    expect(container.querySelector('[data-focus-visible="true"]')).toBeNull();
  });

  it('does not restore a stale keyboard outline after removing a focused option', () => {
    const props = { ariaLabel: 'Range', defaultValue: 'day' } as const;
    const { container, rerender } = render(<SegmentedChoice {...props} options={baseOptions} />);
    fireEvent.keyDown(window, { key: 'Tab' });
    act(() => getRadio('Week').focus());
    rerender(<SegmentedChoice {...props} options={[baseOptions[0], baseOptions[2]]} />);
    expect(container.querySelector('[data-focus-visible="true"]')).toBeNull();
    rerender(<SegmentedChoice {...props} options={baseOptions} />);
    expect(container.querySelector('[data-focus-visible="true"]')).toBeNull();
  });

  it.each([
    { mode: 'overlay', indicator: { style: 'ring', borderWidth: 2 }, width: 36, height: 28 },
    { mode: 'underlay', indicator: { inset: 2 }, width: 28, height: 20 },
  ] as const)(
    'settles a fixed option with a smaller $mode anchor',
    async ({ mode, indicator, width, height }) => {
      const { container } = render(
        <SegmentedChoice
          ariaLabel="Range"
          options={baseOptions}
          defaultValue="week"
          geometry={{ mode, indicator, optionSize: 48, anchor: { width: 32, height: 24 }, track }}
        />
      );
      const root = container.querySelector<HTMLElement>('.rsc-root')!;
      measure(container, [24, 150, 276], 32, 24);
      triggerResizeObservers();
      await waitFor(() => {
        expect(getCssVar(root, '--_rsc-indicator-width')).toBe(width + 'px');
        expect(getCssVar(root, '--_rsc-indicator-height')).toBe(height + 'px');
        expect(getCssVar(root, '--_rsc-indicator-opacity')).toBe('1');
        expect(root.dataset.rscIndicatorMotion).toBeUndefined();
      });
    }
  );

  it('remeasures position-only distribution changes with a stable options array', async () => {
    const props = { ariaLabel: 'Range', options: baseOptions, geometry: { track } };
    const { container, rerender } = render(<SegmentedChoice {...props} />);
    const root = container.querySelector<HTMLElement>('.rsc-root')!;
    measure(container, [24, 150, 276]);
    triggerResizeObservers();
    await waitFor(() => expect(root.dataset.rscIndicatorMotion).toBeUndefined());
    expect(getCssVar(root, '--_rsc-track-width')).toBe('252px');
    measure(container, [50, 150, 250]);
    rerender(<SegmentedChoice {...props} optionDistribution="space-around" />);
    expect(getCssVar(root, '--_rsc-track-x')).toBe('50px');
    expect(getCssVar(root, '--_rsc-track-width')).toBe('200px');
    expect(getCssVar(root, '--_rsc-indicator-transform')).toContain('26px,8px');
  });

  it.each([
    [0, 0],
    [0, 20],
    [30, 0],
  ])('settles an explicit %dx%d target without overriding CSS sizing', async (width, height) => {
    const { container } = render(
      <SegmentedChoice
        ariaLabel="Range"
        options={baseOptions}
        defaultValue="week"
        geometry={{ mode: 'overlay', indicator: { width, height } }}
      />
    );
    const root = container.querySelector<HTMLElement>('.rsc-root')!;
    measure(container, [24, 150, 276]);
    triggerResizeObservers();
    await waitFor(() => expect(root.dataset.rscIndicatorMotion).toBeUndefined());
    expect(getCssVar(root, '--_rsc-indicator-opacity')).toBe('1');
    expect(getCssVar(root, '--_rsc-indicator-width')).toBe(width + 'px');
    expect(getCssVar(root, '--_rsc-indicator-height')).toBe(height + 'px');
  });

  it('centers the new explicit size even while the rendered indicator has its previous size', async () => {
    const control = (size: number) => (
      <SegmentedChoice
        ariaLabel="Range"
        options={baseOptions}
        defaultValue="week"
        geometry={{ track, indicator: { size } }}
      />
    );
    const { container, rerender } = render(control(36));
    const root = container.querySelector<HTMLElement>('.rsc-root')!;
    const indicator = container.querySelector('.rsc-indicator')!;
    Object.defineProperties(indicator, { offsetWidth: { value: 36 }, offsetHeight: { value: 36 } });
    measure(container, [24, 150, 276]);
    triggerResizeObservers();
    await waitFor(() => expect(root.dataset.rscIndicatorMotion).toBeUndefined());
    expect(getCssVar(root, '--_rsc-indicator-transform')).toContain('132px,14px');
    rerender(control(52));
    expect(getCssVar(root, '--_rsc-indicator-transform')).toContain('124px,6px');
  });

  it('tracks a live inherited dir flip without resizing and follows physical arrow directions', async () => {
    const { container } = render(
      <div dir="ltr">
        <SegmentedChoice ariaLabel="Range" options={baseOptions} geometry={{ track }} />
      </div>
    );
    const root = container.querySelector<HTMLElement>('.rsc-root')!;
    measure(container, [24, 150, 276]);
    triggerResizeObservers();
    await waitFor(() => expect(root.dataset.rscIndicatorMotion).toBeUndefined());
    measure(container, [276, 150, 24]);
    await act(async () => {
      container.firstElementChild!.setAttribute('dir', 'rtl');
    });
    await waitFor(() =>
      expect(getCssVar(root, '--_rsc-indicator-transform')).toContain('252px,8px')
    );
    expect(getCssVar(root, '--_rsc-track-x')).toBe('24px');
    expect(getCssVar(root, '--_rsc-track-width')).toBe('252px');
    fireEvent.keyDown(getRadio('Day'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(getRadio('Week'));
    fireEvent.keyDown(getRadio('Week'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getRadio('Day'));
    fireEvent.keyDown(getRadio('Day'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getRadio('Month'));
    fireEvent.keyDown(getRadio('Month'), { key: 'Home' });
    expect(document.activeElement).toBe(getRadio('Day'));
    fireEvent.keyDown(getRadio('Day'), { key: 'End' });
    expect(document.activeElement).toBe(getRadio('Month'));
  });

  it.each(['horizontal', 'vertical'] as const)(
    'owns all arrow keys in %s mode with loop disabled',
    orientation => {
      const change = vi.fn();
      render(
        <SegmentedChoice
          ariaLabel="Range"
          orientation={orientation}
          loop={false}
          onValueChange={change}
          options={[baseOptions[0], { ...baseOptions[1], disabled: true }, baseOptions[2]]}
        />
      );
      const day = getRadio('Day');
      const month = getRadio('Month');
      expect(fireEvent.keyDown(day, { key: 'ArrowLeft' })).toBe(false);
      expect(fireEvent.keyDown(day, { key: 'ArrowUp' })).toBe(false);
      expect(change).not.toHaveBeenCalled();
      fireEvent.keyDown(day, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(month);
      expect(fireEvent.keyDown(month, { key: 'ArrowRight' })).toBe(false);
      expect(fireEvent.keyDown(month, { key: 'ArrowDown' })).toBe(false);
      expect(change.mock.calls).toEqual([['month']]);
      expect(fireEvent.keyDown(month, { key: 'Tab' })).toBe(true);
    }
  );
});
