import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { SegmentedChoice } from '../SegmentedChoice';
import { baseOptions, getRadio } from './SegmentedChoice.test.shared';
import { setElementRect, setRectsForAxis } from './SegmentedChoice.testUtils';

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

  it('preserves a new selection made immediately after a form reset', async () => {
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
    fireEvent.click(getRadio('Month'));
    form.reset();
    fireEvent.click(getRadio('Day'));
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expectSelection(form, 'day');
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
});
