import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Button } from '../Button';
import { Field } from '../Field';
import { Input } from '../Input';
import { Select } from '../Select';
import { SegmentedControl } from '../SegmentedControl';
import { Tabs } from '../Tabs';
import { Toast } from '../Toast';

afterEach(cleanup);

describe('Primitive interaction contracts', () => {
  it('preserves native form submission and disabled button behaviour', () => {
    const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const click = vi.fn();
    const ref = React.createRef<HTMLButtonElement>();
    render(<form onSubmit={submit}><Button ref={ref}>Save</Button><Button disabled onClick={click}>Unavailable</Button></form>);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unavailable' }));
    expect(click).not.toHaveBeenCalled();
  });

  it('associates the input label, helper and error without changing its value', () => {
    const change = vi.fn();
    render(<Field label="Device name" hint="Use a room name." error="A name is required.">
      {(props) => <Input {...props} value="" onChange={change} />}
    </Field>);
    const input = screen.getByRole('textbox', { name: 'Device name' });
    expect(input).toHaveAccessibleDescription('Use a room name. A name is required.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(input, { target: { value: 'Lab' } });
    expect(change).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue('');
  });

  it('preserves native select values and change events', () => {
    const change = vi.fn();
    render(<Field label="Time range">{(props) => <Select {...props} defaultValue="today" onChange={change}>
      <option value="today">Today</option><option value="week">This week</option>
    </Select>}</Field>);
    const select = screen.getByRole('combobox', { name: 'Time range' });
    fireEvent.change(select, { target: { value: 'week' } });
    expect(change).toHaveBeenCalledTimes(1);
    expect(select).toHaveValue('week');
  });

  it('keeps segmented selection controlled and skips disabled actions', () => {
    const change = vi.fn();
    render(<SegmentedControl label="Period" value="today" onChange={change} options={[
      { value: 'today', label: 'Today' }, { value: 'week', label: 'This week' }, { value: 'month', label: 'This month', disabled: true },
    ]} />);
    fireEvent.click(screen.getByRole('button', { name: 'This week' }));
    expect(change).toHaveBeenCalledWith('week');
    expect(screen.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'This week' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'This month' }));
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('supports tab arrows, Home and End, skips disabled tabs and labels the active panel', () => {
    function Example() {
      const [value, setValue] = useState('readings');
      return <Tabs label="Details" value={value} onChange={setValue} items={[
        { value: 'readings', label: 'Readings', content: <p>Readings content</p> },
        { value: 'disabled', label: 'Unavailable', content: <p>Unavailable content</p>, disabled: true },
        { value: 'notes', label: 'Notes', content: <p>Notes content</p> },
      ]} />;
    }
    render(<Example />);
    const readings = screen.getByRole('tab', { name: 'Readings' });
    const notes = screen.getByRole('tab', { name: 'Notes' });
    fireEvent.keyDown(readings, { key: 'ArrowRight' });
    expect(notes).toHaveFocus();
    expect(notes).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Notes' })).toHaveTextContent('Notes content');
    fireEvent.keyDown(notes, { key: 'Home' });
    expect(readings).toHaveFocus();
    fireEvent.keyDown(readings, { key: 'End' });
    expect(notes).toHaveFocus();
    fireEvent.keyDown(notes, { key: 'ArrowRight' });
    expect(readings).toHaveFocus();
  });

  it('announces a toast and delegates dismissal to its owner', () => {
    const dismiss = vi.fn();
    render(<Toast title="Saved" tone="success" onDismiss={dismiss}>Your changes were saved.</Toast>);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
