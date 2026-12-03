import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChargingWindowForm } from '../src/features/charging-window/ChargingWindowForm';

function setup(isLoading = false) {
  const onSubmit = vi.fn();
  render(<ChargingWindowForm onSubmit={onSubmit} isLoading={isLoading} />);
  const slider = screen.getByLabelText(/Czas ładowania/);
  const submit = screen.getByRole('button', { name: 'Znajdź najlepsze okno' });
  return { onSubmit, slider, submit };
}

describe('ChargingWindowForm', () => {
  it('limits the charging time to 1-6 hours with a slider', () => {
    const { slider } = setup();

    expect(slider).toHaveAttribute('type', 'range');
    expect(slider).toHaveAttribute('min', '1');
    expect(slider).toHaveAttribute('max', '6');
    expect(slider).toHaveAttribute('step', '1');
  });

  it('starts at 3 hours', () => {
    const { slider } = setup();

    expect(slider).toHaveValue('3');
    expect(screen.getByText('3 h')).toBeInTheDocument();
  });

  it('shows the chosen number of hours', () => {
    const { slider } = setup();

    fireEvent.change(slider, { target: { value: '5' } });

    expect(screen.getByText('5 h')).toBeInTheDocument();
  });

  it('has every clean source selected by default', () => {
    setup();

    for (const name of ['Wiatr', 'Słońce', 'Woda', 'Atom', 'Biomasa']) {
      expect(screen.getByRole('checkbox', { name })).toBeChecked();
    }
  });

  it('submits the hours and all sources by default', async () => {
    const { onSubmit, submit } = setup();

    await userEvent.click(submit);

    expect(onSubmit).toHaveBeenCalledWith({
      hours: 3,
      sources: ['wind', 'solar', 'hydro', 'nuclear', 'biomass'],
    });
  });

  it('submits the chosen hours and only the selected sources', async () => {
    const { onSubmit, slider, submit } = setup();

    fireEvent.change(slider, { target: { value: '2' } });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Woda' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Atom' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Biomasa' }));
    await userEvent.click(submit);

    expect(onSubmit).toHaveBeenCalledWith({ hours: 2, sources: ['wind', 'solar'] });
  });

  it('keeps the sources in a stable order regardless of the click order', async () => {
    const { onSubmit, submit } = setup();

    for (const name of ['Wiatr', 'Słońce', 'Woda', 'Atom', 'Biomasa']) {
      await userEvent.click(screen.getByRole('checkbox', { name }));
    }
    await userEvent.click(screen.getByRole('checkbox', { name: 'Biomasa' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Wiatr' }));
    await userEvent.click(submit);

    expect(onSubmit).toHaveBeenCalledWith({ hours: 3, sources: ['wind', 'biomass'] });
  });

  it('lets the user select a source again after deselecting it', async () => {
    setup();
    const wind = screen.getByRole('checkbox', { name: 'Wiatr' });

    await userEvent.click(wind);
    expect(wind).not.toBeChecked();
    await userEvent.click(wind);

    expect(wind).toBeChecked();
  });

  it('blocks submitting when no source is selected and explains why', async () => {
    const { onSubmit, submit } = setup();

    for (const name of ['Wiatr', 'Słońce', 'Woda', 'Atom', 'Biomasa']) {
      await userEvent.click(screen.getByRole('checkbox', { name }));
    }

    expect(screen.getByRole('alert')).toHaveTextContent('Wybierz co najmniej jedno źródło');
    expect(submit).toBeDisabled();
    await userEvent.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('removes the warning once a source is selected again', async () => {
    setup();
    for (const name of ['Wiatr', 'Słońce', 'Woda', 'Atom', 'Biomasa']) {
      await userEvent.click(screen.getByRole('checkbox', { name }));
    }

    await userEvent.click(screen.getByRole('checkbox', { name: 'Słońce' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('disables the button while a search is running', () => {
    const { submit } = setup(true);

    expect(submit).toBeDisabled();
  });
});
