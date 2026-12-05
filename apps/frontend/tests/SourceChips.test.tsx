import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Fuel } from '../src/api/types';
import { SourceChips } from '../src/components/SourceChips';

const OPTIONS: Fuel[] = ['wind', 'solar', 'gas'];

function Harness({
  initial,
  allowEmpty,
  onChange,
}: {
  initial: Fuel[];
  allowEmpty?: boolean;
  onChange: (selected: Fuel[]) => void;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <SourceChips
      legend="Źródła"
      options={OPTIONS}
      selected={selected}
      allowEmpty={allowEmpty}
      hint="podpowiedź"
      onChange={(next) => {
        setSelected(next);
        onChange(next);
      }}
    />
  );
}

const ticked = () => screen.queryAllByRole('checkbox', { checked: true });

describe('SourceChips', () => {
  it('shows the hint and a checkbox for every option', () => {
    render(<Harness initial={['wind']} onChange={vi.fn()} />);

    expect(screen.getByText('podpowiedź')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('puts the buttons for all and for one above the sources', () => {
    render(<Harness initial={['wind']} onChange={vi.fn()} />);

    const all = screen.getByRole('button', { name: 'Zaznacz wszystkie' });
    const first = screen.getAllByRole('checkbox')[0]!;

    expect(all.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('hands the sources over in the order of the options', async () => {
    const onChange = vi.fn();
    render(<Harness initial={['gas']} onChange={onChange} />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Wiatr' }));

    expect(onChange).toHaveBeenLastCalledWith(['wind', 'gas']);
  });

  it('does not untick the last source unless an empty choice is allowed', async () => {
    const onChange = vi.fn();
    render(<Harness initial={['wind']} onChange={onChange} />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Wiatr' }));

    expect(onChange).not.toHaveBeenCalled();
    expect(ticked()).toHaveLength(1);
  });

  it('lets the last source go where an empty choice is allowed', async () => {
    const onChange = vi.fn();
    render(<Harness initial={['wind']} allowEmpty onChange={onChange} />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Wiatr' }));

    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('selects all, and the button is off once all are selected', async () => {
    render(<Harness initial={['wind']} onChange={vi.fn()} />);
    const all = screen.getByRole('button', { name: 'Zaznacz wszystkie' });

    await userEvent.click(all);

    expect(ticked()).toHaveLength(3);
    expect(all).toBeDisabled();
  });

  it('clears down to the first source in the list', async () => {
    const onChange = vi.fn();
    render(<Harness initial={['gas', 'solar']} onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: /Wyczyść/ }));

    expect(onChange).toHaveBeenLastCalledWith(['solar']);
  });

  it('has nothing to clear when one source or none is selected', () => {
    render(<Harness initial={['wind']} onChange={vi.fn()} />);

    expect(screen.getByRole('button', { name: /Wyczyść/ })).toBeDisabled();
  });
});
