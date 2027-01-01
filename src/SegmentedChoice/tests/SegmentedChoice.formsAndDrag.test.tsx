import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { getDragProjection } from '../internal/getDragProjection';
import { SegmentedChoice } from '../SegmentedChoice';
import { baseOptions, getRadio } from './SegmentedChoice.test.shared';
import {
  setElementRect,
  setRectsForAxis,
  triggerResizeObservers,
} from './SegmentedChoice.testUtils';

function expectSelection(form: HTMLFormElement, value: string) {
  expect(form.querySelector('input:checked')?.getAttribute('value')).toBe(value);
  expect(form.querySelector('[data-selected="true"] input')?.getAttribute('value')).toBe(value);
  expect(new FormData(form).get('period')).toBe(value);
}

describe('SegmentedChoice form reset', () => {
  it.each(['button', 'programmatic', 'parent'])(
    'keeps the controlled value in sync with submitted data on %s reset',
    method => {
      const onChange = vi.fn();
      function ControlledForm() {
        const [value, setValue] = React.useState('week');
        return (
          <form onReset={method === 'parent' ? () => setValue('day') : undefined}>
            <SegmentedChoice
              ariaLabel="Range"
              options={baseOptions}
              name="period"
              value={value}
              onValueChange={next => {
                onChange(next);
                setValue(next);
              }}
            />
            <button type="reset">Reset</button>
          </form>
        );
      }

      const { container } = render(<ControlledForm />);
      const form = container.querySelector('form')!;
      fireEvent.click(getRadio('Month'));
      expectSelection(form, 'month');
      if (method === 'programmatic') {
        form.reset();
      } else {
        fireEvent.click(screen.getByRole('button'));
      }
      expectSelection(form, method === 'parent' ? 'day' : 'month');
      expect(onChange).toHaveBeenCalledTimes(1);
    }
  );

  it.each([false, true])(
    'handles a stopped reset only for its own form (cancel=%s)',
    async cancel => {
      const onChange = vi.fn();
      const { container } = render(
        <div
          onResetCapture={event => {
            event.stopPropagation();
            if (cancel) event.preventDefault();
          }}
        >
          <form>
            <SegmentedChoice
              ariaLabel="Range"
              options={baseOptions}
              name="period"
              defaultValue="week"
              onValueChange={onChange}
            />
          </form>
          <form />
        </div>
      );
      const [form, other] = Array.from(container.querySelectorAll('form'));
      fireEvent.click(getRadio('Month'));
      const reset = (target: HTMLFormElement) =>
        act(async () => {
          target.reset();
          await new Promise(resolve => setTimeout(resolve, 0));
        });
      await reset(other);
      expectSelection(form, 'month');
      await reset(form);
      expectSelection(form, cancel ? 'month' : 'week');
      expect(onChange).toHaveBeenCalledTimes(1);
    }
  );

  it.each(['form', 'ancestor'])('respects reset cancelled by the %s', async target => {
    const cancel = (event: React.FormEvent) => event.preventDefault();
    const onChange = vi.fn();
    const { container } = render(
      <div onReset={target === 'ancestor' ? cancel : undefined}>
        <form onReset={target === 'form' ? cancel : undefined}>
          <SegmentedChoice
            ariaLabel="Range"
            options={baseOptions}
            name="period"
            defaultValue="week"
            onValueChange={onChange}
          />
        </form>
      </div>
    );
    const form = container.querySelector('form')!;
    fireEvent.click(getRadio('Month'));
    await act(async () => {
      form.reset();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expectSelection(form, 'month');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Day', 'day', ['day']],
    ['Month', 'month', ['month']],
    ['Week', 'week', []],
  ] as const)('commits %s immediately after a native reset', async (label, value, changes) => {
    const onChange = vi.fn();
    const { container } = render(
      <form>
        <SegmentedChoice
          ariaLabel="Range"
          name="period"
          options={baseOptions}
          defaultValue="week"
          onValueChange={onChange}
        />
      </form>
    );
    const form = container.querySelector('form')!;
    fireEvent.click(getRadio('Month'));
    onChange.mockClear();
    form.reset();
    fireEvent.click(getRadio(label));
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expectSelection(form, value);
    expect(onChange.mock.calls.flat()).toEqual(changes);
  });

  it('keeps the reset value through a parent render before the next activation', async () => {
    const onChange = vi.fn();
    function Form() {
      const [count, setCount] = React.useState(0);
      return (
        <form onReset={() => setCount(n => n + 1)}>
          <output>{count}</output>
          <SegmentedChoice
            ariaLabel="Range"
            name="period"
            options={baseOptions}
            defaultValue="week"
            onValueChange={onChange}
          />
        </form>
      );
    }

    const { container } = render(<Form />);
    const form = container.querySelector('form')!;
    fireEvent.click(getRadio('Month'));
    onChange.mockClear();
    act(() => form.reset());
    expectSelection(form, 'week');
    fireEvent.click(getRadio('Month'));
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expectSelection(form, 'month');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('month');
  });

  it('preserves the keyboard focus ring when form.reset does not move focus', async () => {
    const { container } = render(
      <form>
        <SegmentedChoice
          ariaLabel="Range"
          name="period"
          options={baseOptions}
          defaultValue="week"
        />
      </form>
    );
    const form = container.querySelector('form')!;
    fireEvent.keyDown(getRadio('Week'), { key: 'ArrowRight' });
    const month = getRadio('Month');
    expect(document.activeElement).toBe(month);
    await act(async () => {
      form.reset();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expectSelection(form, 'week');
    expect(document.activeElement).toBe(month);
    expect(month.closest('[data-focus-visible="true"]')).not.toBeNull();
  });

  it('uses the current options and default after the parent handles a reset', async () => {
    const onChange = vi.fn();
    function UpdatedForm() {
      const [reset, setReset] = React.useState(false);
      return (
        <form onReset={() => setReset(true)}>
          <SegmentedChoice
            ariaLabel="Range"
            name="period"
            defaultValue={reset ? 'day' : 'week'}
            options={reset ? [...baseOptions].reverse() : baseOptions}
            onValueChange={onChange}
          />
        </form>
      );
    }

    const { container } = render(<UpdatedForm />);
    const form = container.querySelector('form')!;
    fireEvent.click(getRadio('Month'));
    act(() => form.reset());
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expectSelection(form, 'day');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('month');
  });

  it('keeps repeated native resets aligned after an uncontrolled default changes', async () => {
    const onChange = vi.fn();
    const formWithDefault = (defaultValue: string) => (
      <form>
        <SegmentedChoice
          ariaLabel="Range"
          name="period"
          options={baseOptions}
          defaultValue={defaultValue}
          onValueChange={onChange}
        />
      </form>
    );
    const { container, rerender } = render(formWithDefault('week'));
    const form = container.querySelector('form')!;
    fireEvent.click(getRadio('Month'));
    rerender(formWithDefault('day'));
    expectSelection(form, 'month');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await act(async () => {
        form.reset();
        await new Promise(resolve => setTimeout(resolve, 0));
      });
      expectSelection(form, 'day');
    }
    expect(onChange).toHaveBeenCalledExactlyOnceWith('month');
  });
});

function setupDrag() {
  const root = screen.getByRole('radiogroup');
  const list = root.querySelector('.rsc-list')!;
  const labels = Array.from(root.querySelectorAll('label'));
  setElementRect(list, { left: 0, top: 0, width: 260, height: 40 });
  setRectsForAxis(labels, 'horizontal', { gap: 10 });
  const event = { button: 0, clientX: 40, clientY: 20, pointerId: 1 };
  return {
    root,
    start: () => fireEvent.pointerDown(labels[0], event),
    move: () => fireEvent.pointerMove(list, { ...event, clientX: 220 }),
    end: () => fireEvent.pointerUp(list, { ...event, clientX: 220 }),
  };
}

describe('SegmentedChoice pointer commits', () => {
  it('keeps the indicator in bounds when no preview target is available', () => {
    const measurePreviewLayout = vi.fn(() => null);
    const result = getDragProjection({
      coordinate: 300,
      currentIndex: 0,
      enabledBounds: [],
      initialCoordinate: 40,
      initialLayout: { x: 0, y: 0, width: 80, height: 36 },
      startsFromListSurface: false,
      lastDirection: 1,
      listRect: new DOMRect(0, 0, 150, 36),
      measurePreviewLayout,
      orientation: 'horizontal',
      scrollLeft: 0,
      scrollTop: 0,
    });
    expect(measurePreviewLayout).not.toHaveBeenCalled();
    expect(result.resolvedIndex).toBe(-1);
    expect(result.layout.x).toBe(70);
  });

  it.each(['vertical', 'horizontal'] as const)(
    'reserves only a single-finger drag along a scrollable %s group',
    orientation => {
      render(<SegmentedChoice ariaLabel="Range" options={baseOptions} orientation={orientation} />);
      const list = screen.getByRole('radiogroup').querySelector<HTMLElement>('.rsc-list')!;
      const label = getRadio('Day').closest('label')!;
      const horizontal = orientation === 'horizontal';
      Object.defineProperties(list, {
        [horizontal ? 'clientWidth' : 'clientHeight']: { value: 150 },
        [horizontal ? 'scrollWidth' : 'scrollHeight']: { value: 224 },
      });
      list.style[horizontal ? 'overflowX' : 'overflowY'] = 'auto';
      const point = (main: number, cross: number) => ({
        clientX: horizontal ? main : cross,
        clientY: horizontal ? cross : main,
      });
      const start = () =>
        fireEvent.pointerDown(label, {
          ...point(20, 20),
          pointerId: 1,
          pointerType: 'touch',
          button: 0,
        });
      const move = (...touches: ReturnType<typeof point>[]) =>
        fireEvent.touchMove(list, { touches, cancelable: true });
      start();
      expect(move(point(21, 20))).toBe(true);
      expect(move(point(40, 22))).toBe(false);
      expect(move(point(50, 24), point(15, 12))).toBe(true);
      fireEvent.pointerCancel(list, { pointerId: 1 });
      expect(move(point(52, 25))).toBe(true);
      start();
      expect(move(point(22, 40))).toBe(true);
      expect(move(point(80, 45))).toBe(true);
      fireEvent.pointerCancel(list, { pointerId: 1 });

      start();
      fireEvent.pointerDown(label, { pointerId: 2, pointerType: 'mouse', button: 0 });
      expect(move(point(45, 22))).toBe(false);
      fireEvent.pointerDown(label, { pointerId: 3, pointerType: 'touch', button: 0 });
      expect(move(point(70, 22))).toBe(true);
      expect(screen.getByRole('radiogroup').dataset.dragging).toBe('false');
    }
  );

  it.each([
    ['horizontal', 'ltr', 0],
    ['horizontal', 'rtl', 0],
    ['horizontal', 'ltr', 80],
    ['horizontal', 'rtl', -80],
    ['vertical', 'ltr', 80],
  ] as const)(
    'drags between wide and narrow targets in %s %s at scroll %i',
    (orientation, dir, scroll) => {
      const change = vi.fn();
      const options = [
        ...(scroll ? [{ value: 'on', label: 'On' }] : []),
        { value: 'auto', label: 'Auto (recommended)' },
        { value: 'off', label: 'Off' },
      ];
      const { container } = render(
        <form dir={dir}>
          <SegmentedChoice
            ariaLabel="Mode"
            name="period"
            optionSizing="content"
            defaultValue="auto"
            options={options}
            orientation={orientation}
            onValueChange={change}
          />
        </form>
      );
      const form = container.querySelector('form')!;
      const list = form.querySelector('.rsc-list')!;
      const vertical = orientation === 'vertical';
      const axis = (offset: number) => (dir === 'rtl' ? 210 - offset : offset);
      const box = (start: number, size: number) =>
        vertical
          ? { left: 0, top: start, width: 40, height: size }
          : { left: Math.min(axis(start), axis(start + size)), top: 0, width: size, height: 40 };
      setElementRect(list, box(0, 210));
      if (vertical) list.scrollTop = scroll;
      else list.scrollLeft = scroll;
      if (scroll) setElementRect(getRadio('On').closest('label')!, box(-80, 80));
      const wide = getRadio('Auto (recommended)').closest('label')!;
      const narrow = getRadio('Off').closest('label')!;
      setElementRect(wide, box(0, 165));
      setElementRect(narrow, box(165, 45));
      const point = (center: number) => ({
        button: 0,
        pointerId: 1,
        pointerType: 'touch',
        clientX: vertical ? 20 : axis(center),
        clientY: vertical ? center : 20,
      });
      for (const [from, to, start, end, value] of [
        [wide, narrow, 82.5, 187.5, 'off'],
        [narrow, wide, 187.5, 82.5, 'auto'],
      ] as const) {
        fireEvent.pointerDown(from, point(start));
        fireEvent.pointerMove(list, point(end));
        expect(to.dataset.previewed).toBe('true');
        fireEvent.pointerUp(list, point(end));
        expectSelection(form, value);
      }
      expect(change.mock.calls).toEqual([['off'], ['auto']]);
    }
  );

  it.each(['ArrowLeft', 'ArrowUp'])('reveals keyboard focus at a non-looping edge on %s', key => {
    const onChange = vi.fn();
    render(
      <SegmentedChoice
        ariaLabel="Range"
        options={baseOptions}
        loop={false}
        onValueChange={onChange}
      />
    );
    const drag = setupDrag();
    const day = getRadio('Day');
    const label = day.closest('label')!;
    fireEvent.pointerDown(label, { button: 0, pointerId: 1, clientX: 40 });
    fireEvent.pointerUp(drag.root.querySelector('.rsc-list')!, { pointerId: 1, clientX: 40 });
    expect(document.activeElement).toBe(day);
    expect(label.dataset.focusVisible).toBe('false');
    fireEvent.keyDown(day, { key });
    expect(document.activeElement).toBe(day);
    expect(label.dataset.focusVisible).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(['observer', 'release'])('cancels a late resize detected by %s', detection => {
    const onChange = vi.fn();
    const choice = (description?: string) => (
      <SegmentedChoice
        ariaLabel="Range"
        options={[
          { ...baseOptions[0], label: description ? 'Day' : 'Daytime', description },
          ...baseOptions.slice(1),
        ]}
        defaultValue="week"
        onValueChange={onChange}
      />
    );
    const { rerender } = render(choice());
    const drag = setupDrag();
    drag.start();
    drag.move();
    // The same text in two rows can change layout after the initial render.
    rerender(choice('time'));
    expect(drag.root.dataset.dragging).toBe('true');
    Object.defineProperty(drag.root.querySelector('label')!, 'offsetWidth', { value: 140 });
    if (detection === 'observer') {
      act(() => triggerResizeObservers());
      expect(drag.root.dataset.dragging).toBe('false');
    }
    drag.end();
    expect(onChange).not.toHaveBeenCalled();
    expect((getRadio('Week') as HTMLInputElement).checked).toBe(true);
  });

  it.each(['width', 'position', 'unchanged'])(
    'checks the rendered option boxes when text changes mid-drag (%s)',
    change => {
      const onChange = vi.fn();
      const choice = (label: string) => (
        <form>
          <SegmentedChoice
            ariaLabel="Range"
            name="period"
            options={[{ ...baseOptions[0], label }, ...baseOptions.slice(1)]}
            defaultValue="week"
            optionSizing="content"
            onValueChange={onChange}
          />
        </form>
      );
      const { container, rerender } = render(choice('Day'));
      const drag = setupDrag();
      drag.start();
      drag.move();
      rerender(choice('Day'));
      expect(drag.root.dataset.dragging).toBe('true');
      const labels = drag.root.querySelectorAll('label');
      if (change === 'width') Object.defineProperty(labels[0], 'offsetWidth', { value: 220 });
      if (change === 'position') Object.defineProperty(labels[1], 'offsetLeft', { value: 100 });
      rerender(choice('Today'));
      const unchanged = change === 'unchanged';
      expect(drag.root.dataset.dragging).toBe(String(unchanged));
      if (!unchanged) expect(drag.root.querySelector('[data-previewed="true"]')).toBeNull();
      drag.end();
      expect(onChange.mock.calls).toEqual(unchanged ? [['month']] : []);
      expectSelection(container.querySelector('form')!, unchanged ? 'month' : 'week');
    }
  );

  it.each([
    ['horizontal', 'ltr', 66, 2],
    ['horizontal', 'rtl', -66, 2],
    ['vertical', 'ltr', 66, 2],
    ['horizontal', 'ltr', 45, 0],
    ['horizontal', 'rtl', -45, 0],
    ['vertical', 'ltr', 45, 0],
  ] as const)(
    'commits taps and drags in a scrolled %s %s list at %i',
    (orientation, dir, scroll, index) => {
      const onChange = vi.fn();
      const { container } = render(
        <form dir={dir}>
          <SegmentedChoice
            ariaLabel="Range"
            name="period"
            orientation={orientation}
            options={baseOptions}
            defaultValue="week"
            onValueChange={onChange}
          />
        </form>
      );
      const list = container.querySelector('.rsc-list')!;
      const labels = Array.from(list.querySelectorAll('label'));
      const horizontal = orientation === 'horizontal';
      setElementRect(list, {
        left: 0,
        top: 0,
        width: horizontal ? 150 : 40,
        height: horizontal ? 40 : 150,
      });
      if (horizontal) list.scrollLeft = scroll;
      else list.scrollTop = scroll;
      // The first option is clipped, with its center outside the 150px viewport.
      const rtl = dir === 'rtl';
      setRectsForAxis(rtl ? [...labels].reverse() : labels, orientation, {
        gap: 0,
        size: 72,
        start: rtl ? 150 - 3 * 72 - scroll : -scroll,
      });
      const coordinate = index === 0 ? 12 : 114;
      const point = {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        clientX: horizontal ? (rtl ? 150 - coordinate : coordinate) : 20,
        clientY: horizontal ? 20 : coordinate,
      };
      fireEvent.pointerDown(labels[index], point);
      fireEvent.pointerUp(list, point);
      const form = container.querySelector('form')!;
      expectSelection(form, baseOptions[index].value);
      expect(onChange).toHaveBeenCalledExactlyOnceWith(baseOptions[index].value);

      const delta = index === 0 ? 72 : -72;
      const moved = {
        ...point,
        clientX: horizontal ? point.clientX + (rtl ? -delta : delta) : point.clientX,
        clientY: horizontal ? point.clientY : point.clientY + delta,
      };
      fireEvent.pointerDown(labels[index], point);
      fireEvent.pointerMove(list, moved);
      fireEvent.pointerUp(list, moved);
      expectSelection(form, 'week');
      expect(onChange).toHaveBeenNthCalledWith(2, 'week');

      // A finger can shift slightly before release, including across the drag axis.
      const shifted = { ...point, clientX: point.clientX + 0.25, clientY: point.clientY + 1 };
      fireEvent.pointerDown(labels[index], point);
      fireEvent.pointerMove(list, shifted);
      expect(labels[index].getAttribute('data-previewed')).toBe('true');
      fireEvent.pointerUp(list, shifted);
      expectSelection(form, baseOptions[index].value);
      expect(onChange).toHaveBeenNthCalledWith(3, baseOptions[index].value);
    }
  );

  it('uses the tap position in a gap when the selected option is scrolled above the list', () => {
    const onChange = vi.fn();
    const { container } = render(
      <SegmentedChoice
        ariaLabel="Range"
        orientation="vertical"
        options={baseOptions}
        defaultValue="day"
        onValueChange={onChange}
      />
    );
    const list = container.querySelector('.rsc-list')!;
    setElementRect(list, { left: 0, top: 0, width: 40, height: 150 });
    list.scrollTop = 90;
    setRectsForAxis(Array.from(list.querySelectorAll('label')), 'vertical', {
      start: -90,
      size: 60,
      gap: 30,
    });
    // Week ends at 60px and Month begins at 90px.
    const point = { pointerId: 1, pointerType: 'touch', button: 0, clientX: 20, clientY: 85 };
    fireEvent.pointerDown(list, point);
    fireEvent.pointerUp(list, point);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('month');
  });

  it('does not move focus to an unselected option when a touch turns into scrolling', () => {
    render(<SegmentedChoice ariaLabel="Range" options={baseOptions} defaultValue="month" />);
    const { root } = setupDrag();
    const month = getRadio('Month');
    act(() => month.focus());
    const pointer = { pointerId: 2, pointerType: 'touch', button: 0, clientX: 40, clientY: 20 };
    fireEvent.pointerDown(getRadio('Day').closest('label')!, pointer);
    fireEvent.pointerCancel(root.querySelector('.rsc-list')!, pointer);
    expect(document.activeElement).toBe(month);
    expect((month as HTMLInputElement).checked).toBe(true);
  });

  it('cancels a drag on the first move after a fieldset becomes disabled', () => {
    const onChange = vi.fn();
    const { container } = render(
      <fieldset>
        <SegmentedChoice ariaLabel="Range" options={baseOptions} onValueChange={onChange} />
      </fieldset>
    );
    const fieldset = container.querySelector('fieldset')!;
    const drag = setupDrag();
    drag.start();
    fieldset.disabled = true;
    drag.move();
    expect(drag.root.dataset.dragging).toBe('false');
    fieldset.disabled = false;
    drag.end();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('respects fieldset disablement before and during a drag, then accepts input again', () => {
    const onChange = vi.fn();
    const { container } = render(
      <fieldset disabled>
        <SegmentedChoice ariaLabel="Range" options={baseOptions} onValueChange={onChange} />
      </fieldset>
    );
    const fieldset = container.querySelector('fieldset')!;
    const drag = setupDrag();
    drag.start();
    drag.move();
    expect(drag.root.dataset.dragging).toBe('false');
    drag.end();
    expect(onChange).not.toHaveBeenCalled();

    fieldset.disabled = false;
    drag.start();
    drag.move();
    expect(drag.root.dataset.dragging).toBe('true');
    fieldset.disabled = true;
    drag.end();
    expect(drag.root.dataset.dragging).toBe('false');
    expect(onChange).not.toHaveBeenCalled();
    expect((getRadio('Day') as HTMLInputElement).checked).toBe(true);

    fieldset.disabled = false;
    drag.start();
    drag.move();
    drag.end();
    expect(onChange).toHaveBeenCalledExactlyOnceWith('month');
  });

  it('keeps controls inside the first legend of a disabled fieldset interactive', () => {
    const onChange = vi.fn();
    render(
      <fieldset disabled>
        <legend>
          <SegmentedChoice ariaLabel="Range" options={baseOptions} onValueChange={onChange} />
        </legend>
      </fieldset>
    );
    const drag = setupDrag();
    drag.start();
    drag.move();
    drag.end();
    expect(onChange).toHaveBeenCalledExactlyOnceWith('month');
  });

  it.each(['underlay', 'overlay'] as const)(
    'moves focus with %s drag so the next arrow starts at the committed option',
    mode => {
      render(<SegmentedChoice ariaLabel="Range" options={baseOptions} geometry={{ mode }} />);
      const drag = setupDrag();
      drag.start();
      drag.move();
      drag.end();
      expect(document.activeElement).toBe(getRadio('Month'));
      expect(drag.root.querySelector('[data-focus-visible="true"]')).toBeNull();
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
      expect(document.activeElement).toBe(getRadio('Week'));
      expect((getRadio('Week') as HTMLInputElement).checked).toBe(true);
    }
  );

  it('cancels an active drag when the option size changes, preserving equivalent geometry', () => {
    const onChange = vi.fn();
    const choice = (optionSize: number) => (
      <SegmentedChoice
        ariaLabel="Range"
        options={baseOptions}
        geometry={{ optionSize }}
        onValueChange={onChange}
      />
    );
    const { rerender } = render(choice(54));
    const drag = setupDrag();
    drag.start();
    drag.move();
    rerender(choice(54));
    expect(drag.root.dataset.dragging).toBe('true');
    rerender(choice(86));
    expect(drag.root.dataset.dragging).toBe('false');
    expect(drag.root.querySelector('[data-previewed="true"]')).toBeNull();
    drag.end();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ignores the native label click after a cancelled touch but accepts the next tap', () => {
    const onChange = vi.fn();
    const choice = (optionSize: number) => (
      <form>
        <SegmentedChoice
          ariaLabel="Range"
          name="period"
          options={baseOptions}
          geometry={{ optionSize }}
          onValueChange={onChange}
        />
      </form>
    );
    const { container, rerender } = render(choice(64));
    const form = container.querySelector('form')!;
    const { root } = setupDrag();
    const list = root.querySelector('.rsc-list')!;
    const label = getRadio('Week').closest('label')!;
    const touch = { button: 0, pointerId: 2, pointerType: 'touch', clientX: 130, clientY: 20 };
    fireEvent.pointerDown(label, touch);
    fireEvent.pointerMove(list, { ...touch, clientX: 135 });
    expect(root.dataset.dragging).toBe('true');
    rerender(choice(72));
    expect(root.dataset.dragging).toBe('false');
    fireEvent.pointerUp(list, { ...touch, clientX: 135 });
    // Chromium can still dispatch this click even when the list captured pointerup.
    fireEvent(
      label,
      new PointerEvent('click', { ...touch, bubbles: true, cancelable: true, detail: 1 })
    );
    expect(onChange).not.toHaveBeenCalled();
    expectSelection(form, 'day');

    fireEvent.pointerDown(label, touch);
    fireEvent.pointerUp(list, touch);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('week');
    expectSelection(form, 'week');
  });

  it.each([true, false])(
    'reports one controlled change per tap before a parent update (draggable=%s)',
    draggable => {
      const onChange = vi.fn();
      render(
        <SegmentedChoice
          ariaLabel="Range"
          options={baseOptions}
          value="day"
          draggable={draggable}
          onValueChange={onChange}
        />
      );
      setupDrag();
      const label = getRadio('Week').closest('label')!;
      const touch = { button: 0, pointerId: 0, pointerType: 'touch', clientX: 130, clientY: 20 };
      fireEvent.pointerDown(label, touch);
      fireEvent.pointerUp(label, touch);
      // WebKit reports a compatibility mouse click with a different pointer ID.
      fireEvent(
        label,
        new PointerEvent('click', {
          bubbles: true,
          cancelable: true,
          detail: 1,
          pointerId: 1,
          pointerType: 'mouse',
        })
      );
      expect(onChange).toHaveBeenCalledExactlyOnceWith('week');
      expect((getRadio('Day') as HTMLInputElement).checked).toBe(true);
    }
  );

  it('accepts keyboard and new native clicks when a drag produced no click', () => {
    const onChange = vi.fn();
    const choice = (draggable: boolean) => (
      <SegmentedChoice
        ariaLabel="Range"
        options={baseOptions}
        draggable={draggable}
        onValueChange={onChange}
      />
    );
    const { rerender } = render(choice(true));
    const drag = setupDrag();
    drag.start();
    drag.move();
    rerender(choice(false));
    drag.end();
    fireEvent.click(getRadio('Week').closest('label')!, { detail: 0 });
    expect(onChange).toHaveBeenCalledExactlyOnceWith('week');

    const month = getRadio('Month').closest('label')!;
    fireEvent.pointerDown(month, { pointerId: 1, button: 0 });
    fireEvent.pointerUp(month, { pointerId: 1, button: 0 });
    fireEvent.click(month, { detail: 1 });
    expect(onChange).toHaveBeenNthCalledWith(2, 'month');
  });
});
