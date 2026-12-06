import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DateField } from '../src/components/DateField';
import { LANGUAGE_STORAGE_KEY } from '../src/i18n/I18nContext';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => localStorage.clear());

function Harness({
  initial = '2026-12-05',
  min,
  max,
  onChange,
}: {
  initial?: string;
  min?: string;
  max?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="d">Dzień</label>
      <DateField
        id="d"
        value={value}
        min={min}
        max={max}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
      <p data-testid="value">{value}</p>
      <button type="button">elsewhere</button>
      <button type="button" onClick={() => setValue('2026-12-24')}>
        jump
      </button>
    </>
  );
}

const field = () => screen.getByLabelText('Dzień');

describe('DateField', () => {
  it('shows the date as dd.mm.rr', () => {
    renderWithProviders(<Harness />);

    expect(field()).toHaveValue('05.12.26');
  });

  it('has a placeholder that shows the order of the date', () => {
    renderWithProviders(<Harness initial="" />);
    expect(field()).toHaveAttribute('placeholder', 'dd.mm.rr');
  });

  it('writes the placeholder in English too', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    renderWithProviders(<Harness initial="" />, { i18nProvider: true });

    expect(field()).toHaveAttribute('placeholder', 'dd.mm.yy');
  });

  it('turns digits into a date with dots and hands over the calendar date', async () => {
    const onChange = vi.fn();
    renderWithProviders(<Harness initial="" onChange={onChange} />);

    await userEvent.type(field(), '091226');

    expect(field()).toHaveValue('09.12.26');
    expect(onChange).toHaveBeenLastCalledWith('2026-12-09');
    expect(screen.getByTestId('value')).toHaveTextContent('2026-12-09');
  });

  it('understands a four digit year', async () => {
    renderWithProviders(<Harness initial="" />);

    await userEvent.type(field(), '09122027');

    expect(field()).toHaveValue('09.12.2027');
    expect(screen.getByTestId('value')).toHaveTextContent('2027-12-09');
  });

  it('does not hand over anything while the date is incomplete', async () => {
    const onChange = vi.fn();
    renderWithProviders(<Harness initial="" onChange={onChange} />);

    await userEvent.type(field(), '0912');

    expect(onChange).not.toHaveBeenCalled();
  });

  it('can be deleted back over a dot', async () => {
    renderWithProviders(<Harness initial="" />);
    await userEvent.type(field(), '0912');
    expect(field()).toHaveValue('09.12');

    await userEvent.type(field(), '{Backspace}{Backspace}');

    expect(field()).toHaveValue('09');
  });

  it('refuses a date that does not exist, says so and keeps the old one', async () => {
    renderWithProviders(<Harness />);

    await userEvent.clear(field());
    await userEvent.type(field(), '310226');

    expect(screen.getByText('Wpisz datę w formacie dd.mm.rr.')).toBeVisible();
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('value')).toHaveTextContent('2026-12-05');
  });

  it('shows the saved date again when the field is left half typed', async () => {
    renderWithProviders(<Harness />);

    await userEvent.clear(field());
    await userEvent.type(field(), '0912');
    await userEvent.click(screen.getByRole('button', { name: 'elsewhere' }));

    expect(field()).toHaveValue('05.12.26');
  });

  it('points out a date outside the range, but still passes it on', async () => {
    const onChange = vi.fn();
    renderWithProviders(<Harness min="2026-12-01" max="2027-01-01" onChange={onChange} />);

    await userEvent.clear(field());
    await userEvent.type(field(), '050227');

    expect(screen.getByText('Data poza zakresem: od 01.12.26 do 01.01.27.')).toBeVisible();
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(onChange).toHaveBeenLastCalledWith('2027-02-05');
  });

  it('says nothing about a date inside the range', async () => {
    renderWithProviders(<Harness min="2026-12-01" max="2027-01-01" />);

    await userEvent.clear(field());
    await userEvent.type(field(), '151226');

    expect(screen.queryByText(/poza zakresem/)).not.toBeInTheDocument();
    expect(field()).toHaveAttribute('aria-invalid', 'false');
  });

  it('follows a value that changes from outside', async () => {
    renderWithProviders(<Harness />);

    await userEvent.click(screen.getByRole('button', { name: 'jump' }));

    expect(field()).toHaveValue('24.12.26');
  });

  it('takes a date from the calendar of the browser and passes the range to it', () => {
    const { container } = renderWithProviders(<Harness min="2026-12-01" max="2027-01-01" />);
    const picker = container.querySelector('input[type="date"]')!;

    expect(picker).toHaveAttribute('min', '2026-12-01');
    expect(picker).toHaveAttribute('max', '2027-01-01');

    fireEvent.change(picker, { target: { value: '2026-12-24' } });

    expect(field()).toHaveValue('24.12.26');
    expect(screen.getByTestId('value')).toHaveTextContent('2026-12-24');
  });

  it('opens the calendar of the browser from its button, where it can', async () => {
    const showPicker = vi.fn();
    HTMLInputElement.prototype.showPicker = showPicker;
    renderWithProviders(<Harness />);

    await userEvent.click(screen.getByRole('button', { name: 'Wybierz z kalendarza' }));

    expect(showPicker).toHaveBeenCalledTimes(1);
    Reflect.deleteProperty(HTMLInputElement.prototype, 'showPicker');
  });

  it('does not break where the browser has no calendar to open', async () => {
    renderWithProviders(<Harness />);

    await userEvent.click(screen.getByRole('button', { name: 'Wybierz z kalendarza' }));

    expect(field()).toHaveValue('05.12.26');
  });

  it('draws the calendar button as an icon that a screen reader skips, named by the button itself', () => {
    renderWithProviders(<DateField id="d" value="2026-12-05" onChange={() => undefined} />);

    const button = screen.getByRole('button', { name: 'Wybierz z kalendarza' });

    expect(button).toHaveTextContent('');
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
