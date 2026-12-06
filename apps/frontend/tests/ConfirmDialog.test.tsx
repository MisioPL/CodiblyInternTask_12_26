import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../src/components/ConfirmDialog';
import { renderWithProviders } from './renderWithProviders';

function setup() {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  renderWithProviders(
    <>
      <button type="button">before</button>
      <ConfirmDialog title="Pytanie" confirmLabel="Tak, rób" onConfirm={onConfirm} onCancel={onCancel}>
        <p>Na pewno?</p>
      </ConfirmDialog>
    </>,
  );
  return { onConfirm, onCancel };
}

describe('ConfirmDialog', () => {
  it('is a modal alert dialog named and described by its title and text', () => {
    setup();

    const dialog = screen.getByRole('alertdialog', { name: 'Pytanie' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Na pewno?');
  });

  it('puts the focus on the safe answer', () => {
    setup();

    expect(screen.getByRole('button', { name: 'Nie, wróć' })).toHaveFocus();
  });

  it('confirms only with the confirm button', async () => {
    const { onConfirm, onCancel } = setup();

    await userEvent.click(screen.getByRole('button', { name: 'Tak, rób' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('says no with the button, with Escape and with a click outside the box', async () => {
    const { onConfirm, onCancel } = setup();

    await userEvent.click(screen.getByRole('button', { name: 'Nie, wróć' }));
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('alertdialog').parentElement!);

    expect(onCancel).toHaveBeenCalledTimes(3);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('does not close on a click inside the box', async () => {
    const { onCancel } = setup();

    await userEvent.click(screen.getByText('Na pewno?'));

    expect(onCancel).not.toHaveBeenCalled();
  });

  it('keeps Tab inside the dialog, in both directions', async () => {
    setup();
    const decline = screen.getByRole('button', { name: 'Nie, wróć' });
    const confirm = screen.getByRole('button', { name: 'Tak, rób' });

    await userEvent.tab();
    expect(confirm).toHaveFocus();
    await userEvent.tab();
    expect(decline).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(confirm).toHaveFocus();
  });

  it('keeps Tab inside the dialog through a field or a link in it, not only the buttons', async () => {
    renderWithProviders(
      <>
        <button type="button">before</button>
        <ConfirmDialog title="Pytanie" confirmLabel="Tak, rób" onConfirm={vi.fn()} onCancel={vi.fn()}>
          <label>
            Powód <input />
          </label>
          <a href="#info">Więcej</a>
        </ConfirmDialog>
      </>,
    );

    // The focus starts on "Nie, wróć"; after "Tak, rób", the last stop, Tab goes back to the first.
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Tak, rób' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('textbox', { name: 'Powód' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('link', { name: 'Więcej' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Nie, wróć' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('link', { name: 'Więcej' })).toHaveFocus();
  });

  it('gives the focus back to where it was when it goes away', () => {
    const { unmount } = renderWithProviders(<button type="button">opener</button>);
    const opener = screen.getByRole('button', { name: 'opener' });
    opener.focus();
    const dialog = renderWithProviders(
      <ConfirmDialog title="t" confirmLabel="ok" onConfirm={vi.fn()} onCancel={vi.fn()}>
        x
      </ConfirmDialog>,
    );
    expect(opener).not.toHaveFocus();

    dialog.unmount();

    expect(opener).toHaveFocus();
    unmount();
  });
});
