import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Collapsible } from '../src/components/Collapsible';

describe('Collapsible', () => {
  it('is open at first, with the title as a button in a heading', () => {
    render(
      <Collapsible level={2} title="Statystyki">
        <p>Treść</p>
      </Collapsible>,
    );

    const button = screen.getByRole('button', { name: 'Statystyki' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { level: 2 })).toContainElement(button);
    expect(screen.getByText('Treść')).toBeVisible();
  });

  it('folds the content away and brings it back', async () => {
    render(
      <Collapsible level={3} title="Kalendarz">
        <p>Treść</p>
      </Collapsible>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Kalendarz' }));
    expect(screen.getByText('Treść')).not.toBeVisible();
    expect(screen.getByRole('button', { name: 'Kalendarz' })).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(screen.getByRole('button', { name: 'Kalendarz' }));
    expect(screen.getByText('Treść')).toBeVisible();
  });

  it('keeps what was typed in the content while it is folded', async () => {
    render(
      <Collapsible level={3} title="Formularz">
        <input aria-label="Pole" />
      </Collapsible>,
    );
    await userEvent.type(screen.getByLabelText('Pole'), 'abc');

    await userEvent.click(screen.getByRole('button', { name: 'Formularz' }));
    await userEvent.click(screen.getByRole('button', { name: 'Formularz' }));

    expect(screen.getByLabelText('Pole')).toHaveValue('abc');
  });

  it('does not draw the content while it is folded when it must not be kept', async () => {
    render(
      <Collapsible level={3} title="Kalendarz" defaultOpen={false} keepMounted={false}>
        <p>Treść</p>
      </Collapsible>,
    );
    expect(screen.queryByText('Treść')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Kalendarz' }));

    expect(screen.getByText('Treść')).toBeVisible();
  });
});
