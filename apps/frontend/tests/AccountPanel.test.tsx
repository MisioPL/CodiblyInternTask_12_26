import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountPanel } from '../src/features/account/AccountPanel';
import { getSession, resetSessionCache, setSession } from '../src/lib/session';
import { getAnonymousToken } from '../src/lib/anonymousSession';
import { jsonResponse } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  resetSessionCache();
});

function stub(answer: (url: string) => Response = () => jsonResponse({ login: 'janek', token: 'tok' })) {
  const fetchMock = vi.fn(async (...args: [string, RequestInit?]) => answer(args[0]));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function fill(login: string, password: string) {
  await userEvent.type(screen.getByLabelText('Login'), login);
  await userEvent.type(screen.getByLabelText('Hasło'), password);
}

describe('AccountPanel, signed out', () => {
  it('explains what anonymous booking means and what an account gives', () => {
    renderWithProviders(<AccountPanel />);

    expect(screen.getByText(/Rezerwujesz anonimowo/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Załóż konto', pressed: true })).toBeVisible();
  });

  it('tells how to choose the password: at least 8 characters, no personal data', () => {
    renderWithProviders(<AccountPanel />);

    expect(screen.getByText(/co najmniej 8 znaków/)).toBeVisible();
    expect(screen.getByText(/Nie używaj danych osobowych/)).toBeVisible();
  });

  it('creates an account as this browser, stays signed in and says so', async () => {
    const fetchMock = stub();
    renderWithProviders(<AccountPanel />);

    await fill('janek', '12345678');
    await userEvent.click(screen.getAllByRole('button', { name: 'Załóż konto' }).at(-1)!);

    expect(await screen.findByText(/Zalogowano jako janek/)).toBeVisible();
    expect(screen.getByText(/Konto założone/)).toBeVisible();
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('http://localhost:3001/api/accounts');
    expect((init!.headers as Record<string, string>)['Authorization']).toBe('Bearer test-anonymous-token');
    expect(JSON.parse(init!.body as string)).toEqual({ login: 'janek', password: '12345678' });
    expect(getSession()).toEqual({ login: 'janek', token: 'tok' });
  });

  it('signs in to an existing account', async () => {
    const fetchMock = stub();
    renderWithProviders(<AccountPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Mam konto' }));

    await fill('janek', '12345678');
    await userEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    expect(await screen.findByText(/Zalogowano jako janek/)).toBeVisible();
    expect(fetchMock.mock.calls[0]![0]).toBe('http://localhost:3001/api/accounts/login');
    expect(screen.queryByText(/Konto założone/)).not.toBeInTheDocument();
  });

  it('shows a message for a login that is taken and stays signed out', async () => {
    stub(() => jsonResponse({ code: 'LOGIN_TAKEN', message: 'x' }, 409));
    renderWithProviders(<AccountPanel />);

    await fill('janek', '12345678');
    await userEvent.click(screen.getAllByRole('button', { name: 'Załóż konto' }).at(-1)!);

    expect(await screen.findByRole('alert')).toHaveTextContent('Ten login jest już zajęty.');
    expect(getSession()).toBeNull();
  });

  it('says when the login is closed for an hour', async () => {
    stub(() => jsonResponse({ code: 'LOGIN_LOCKED', message: 'x' }, 429));
    renderWithProviders(<AccountPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Mam konto' }));

    await fill('janek', '00000000');
    await userEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Spróbuj ponownie za godzinę.');
  });

  it('shows a message for wrong credentials', async () => {
    stub(() => jsonResponse({ code: 'INVALID_CREDENTIALS', message: 'x' }, 401));
    renderWithProviders(<AccountPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Mam konto' }));

    await fill('janek', '00000000');
    await userEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Zły login lub hasło.');
  });

  it('clears the message when the other form is chosen', async () => {
    stub(() => jsonResponse({ code: 'INVALID_CREDENTIALS', message: 'x' }, 401));
    renderWithProviders(<AccountPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Mam konto' }));
    await fill('janek', '00000000');
    await userEvent.click(screen.getByRole('button', { name: 'Zaloguj się' }));
    await screen.findByRole('alert');

    await userEvent.click(screen.getByRole('button', { name: 'Załóż konto' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('AccountPanel, signed in', () => {
  it('shows the account and signs out only after a confirmation, with a new anonymous identity', async () => {
    setSession({ login: 'janek', token: 'tok' });
    stub();
    renderWithProviders(<AccountPanel />);

    await userEvent.click(screen.getByRole('button', { name: 'Wyloguj' }));
    expect(screen.getByRole('alertdialog', { name: 'Potwierdź wylogowanie' })).toBeVisible();
    expect(getSession()).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Tak, wyloguj' }));

    await waitFor(() => expect(getSession()).toBeNull());
    expect(getAnonymousToken()).not.toBe('test-anonymous-token');
    expect(await screen.findByText(/Rezerwujesz anonimowo/)).toBeVisible();
  });

  it('stays signed in when the question is answered with no', async () => {
    setSession({ login: 'janek', token: 'tok' });
    renderWithProviders(<AccountPanel />);

    await userEvent.click(screen.getByRole('button', { name: 'Wyloguj' }));
    await userEvent.click(screen.getByRole('button', { name: 'Nie, wróć' }));

    expect(getSession()).not.toBeNull();
    expect(screen.getByText(/Zalogowano jako janek/)).toBeVisible();
  });
});
