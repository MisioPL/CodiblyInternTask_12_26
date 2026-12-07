import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChargingPlanResult, PlanVariant } from '../src/api/types';
import { PlanPanel } from '../src/features/charging-window/PlanPanel';
import { jsonResponse, makePlan } from './fixtures';
import { renderWithProviders } from './renderWithProviders';

const PARAMS = { hours: 3, sources: ['wind', 'solar', 'hydro', 'nuclear', 'biomass'] as never[] };

const CHARGERS = [
  { id: 'c1', code: 'EV-01', name: 'Jeden', location: 'Londyn', city: 'Londyn' },
  { id: 'c2', code: 'EV-02', name: 'Dwa', location: 'Londyn', city: 'Londyn' },
];

const part = (start: string, hours: number, chargerId = 'c1', cleanShare = 70) => ({
  start,
  end: new Date(Date.parse(start) + hours * 3_600_000).toISOString(),
  hours,
  chargerId,
  cleanShare,
});

const CONTINUOUS: PlanVariant = {
  kind: 'CONTINUOUS',
  cleanShare: 60,
  city: 'Londyn',
  parts: [part('2026-12-06T10:00:00.000Z', 3, 'c1', 60)],
};
const WITH_BREAKS: PlanVariant = {
  kind: 'WITH_BREAKS',
  cleanShare: 66.5,
  city: 'Londyn',
  parts: [part('2026-12-06T02:00:00.000Z', 2, 'c1'), part('2026-12-06T12:00:00.000Z', 1, 'c1')],
};
const WITH_CHANGE: PlanVariant = {
  kind: 'WITH_CHARGER_CHANGE',
  cleanShare: 70,
  city: 'Londyn',
  parts: [part('2026-12-06T02:00:00.000Z', 2, 'c1'), part('2026-12-06T12:00:00.000Z', 1, 'c2')],
};

interface Setup {
  plan?: ChargingPlanResult;
  planResponse?: () => Response;
  bookResponse?: () => Response;
  // Reservations that are already there, as the calendar reports them.
  busy?: { chargerId: string; start: string; end: string; mine: boolean }[];
}

function stub({
  plan = makePlan({ variants: [CONTINUOUS, WITH_BREAKS, WITH_CHANGE] }),
  ...rest
}: Setup = {}) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/chargers')) return jsonResponse({ chargers: CHARGERS });
    if (url.includes('/api/reservations/calendar')) return jsonResponse({ reservations: rest.busy ?? [] });
    if (url.includes('/api/reservation-plans')) {
      return rest.bookResponse?.() ?? jsonResponse({ planId: 'p1', hours: 3, reservations: [] }, 201);
    }
    if (url.includes('/api/charging-plan')) return rest.planResponse?.() ?? jsonResponse(plan);
    throw new Error(`unexpected ${init?.method ?? 'GET'} ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const planUrls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map(([url]) => url as string).filter((url) => url.includes('/api/charging-plan'));

// "Now" is fixed, because a deadline has to be in the future and at most 31 days ahead.
const NOW = new Date('2026-12-03T10:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// A reservation as the server returns it.
const BOOKED = {
  id: 'r1',
  chargerId: 'c1',
  charger: { code: 'EV-01', name: 'Jeden', location: 'Londyn' },
  start: '2026-12-06T02:00:00.000Z',
  end: '2026-12-06T04:00:00.000Z',
  hours: 2,
  planId: 'p1',
  plan: { part: 1, total: 2 },
  createdAt: '2026-12-05T10:00:00.000Z',
};

describe('PlanPanel', () => {
  it('searches at once with every part allowed and shows the variants', async () => {
    const fetchMock = stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);

    expect(await screen.findByText('Ciągłe ładowanie')).toBeVisible();
    expect(screen.getByText('Z przerwami, jedna ładowarka')).toBeVisible();
    expect(screen.getByText('Z przerwami i zmianą ładowarki')).toBeVisible();
    expect(planUrls(fetchMock)).toEqual(['http://localhost:3001/api/charging-plan?hours=3&maxParts=3']);
  });

  it('asks for the reservations around all the plans once, not once per plan', async () => {
    const fetchMock = stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);
    await screen.findByText('Ciągłe ładowanie');
    await screen.findByText('Z przerwami, jedna ładowarka');

    const calendars = fetchMock.mock.calls.filter(([url]) => (url as string).includes('/calendar'));

    expect(calendars).toHaveLength(1);
  });

  it('shows how much cleaner each variant is than the continuous one', async () => {
    stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);

    expect(await screen.findByText(/\+6,5 p\.p\. względem ciągłego/)).toBeVisible();
    expect(screen.getByText(/\+10,0 p\.p\. względem ciągłego/)).toBeVisible();
  });

  it('lists the parts with the charger codes', async () => {
    stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);

    await screen.findByText('Z przerwami i zmianą ładowarki');
    await waitFor(() => expect(screen.getAllByText(/EV-02/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(/· 2 h · EV-01/).length).toBe(2);
  });

  it('shows the other variants when there is no continuous one', async () => {
    stub({ plan: makePlan({ variants: [WITH_BREAKS] }) });
    renderWithProviders(<PlanPanel params={PARAMS} />);

    expect(await screen.findByText('Z przerwami, jedna ładowarka')).toBeVisible();
    expect(screen.queryByText('Ciągłe ładowanie')).not.toBeInTheDocument();
    expect(screen.queryByText(/p\.p\. względem ciągłego/)).not.toBeInTheDocument();
  });

  it('shows a loading placeholder while the plans are searched', async () => {
    vi.stubGlobal('fetch', (url: string) =>
      url.endsWith('/api/chargers')
        ? Promise.resolve(jsonResponse({ chargers: CHARGERS }))
        : new Promise<Response>(() => undefined),
    );
    renderWithProviders(<PlanPanel params={PARAMS} />);

    expect(await screen.findByText('Szukam planów…')).toBeInTheDocument();
  });

  it('asks again with the chosen number of parts', async () => {
    const fetchMock = stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);
    await screen.findByText('Ciągłe ładowanie');

    await userEvent.selectOptions(screen.getByLabelText('Najwięcej części'), '2');

    await waitFor(() =>
      expect(planUrls(fetchMock)).toContain('http://localhost:3001/api/charging-plan?hours=3&maxParts=2'),
    );
  });

  it('searches in the chosen city only, and in any city by default', async () => {
    const fetchMock = stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);
    await screen.findByText('Ciągłe ładowanie');
    expect(planUrls(fetchMock).every((url) => !url.includes('city='))).toBe(true);

    await userEvent.selectOptions(
      await screen.findByRole('option', { name: 'Londyn' }).then(() => screen.getByLabelText('Miasto planu')),
      'Londyn',
    );

    await waitFor(() =>
      expect(
        planUrls(fetchMock).some((url) => url.includes('city=%C5%81') || url.includes('city=Lond')),
      ).toBe(true),
    );
  });

  describe('start and stay length', () => {
    const chooseStay = async () => {
      await userEvent.selectOptions(screen.getByLabelText('Termin'), 'stay');
    };

    it('asks for a plan that starts at the chosen time and ends after the stay', async () => {
      const fetchMock = stub();
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Ciągłe ładowanie');
      await chooseStay();

      // London in December is UTC.
      await userEvent.type(screen.getByLabelText('Dzień startu'), '061226');
      await userEvent.selectOptions(screen.getByLabelText('Godzina startu'), '07:30');
      await userEvent.selectOptions(screen.getByLabelText('Czas postoju'), '5');

      await waitFor(() =>
        expect(
          planUrls(fetchMock).some(
            (url) =>
              url.includes('from=2026-12-06T07%3A30%3A00.000Z') &&
              url.includes('readyBy=2026-12-06T12%3A30%3A00.000Z'),
          ),
        ).toBe(true),
      );
    });

    it('does not offer a stay shorter than the charge', async () => {
      stub();
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Ciągłe ładowanie');
      await chooseStay();

      const options = within(screen.getByLabelText('Czas postoju')).getAllByRole('option');

      expect(options[0]).toHaveTextContent('3 h');
    });

    it('refuses a start in the past without asking the server', async () => {
      const fetchMock = stub();
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Ciągłe ładowanie');
      await chooseStay();
      const before = planUrls(fetchMock).length;

      await userEvent.type(screen.getByLabelText('Dzień startu'), '021226');

      expect(await screen.findByRole('alert')).toHaveTextContent('w przyszłości');
      expect(planUrls(fetchMock)).toHaveLength(before);
    });
  });

  it('converts the "ready by" time from the chosen zone to UTC', async () => {
    const fetchMock = stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);
    await screen.findByText('Ciągłe ładowanie');

    // London in December is UTC.
    await userEvent.type(screen.getByLabelText('Gotowe do'), '061226');
    await userEvent.selectOptions(screen.getByLabelText('Godzina'), '07:30');

    await waitFor(() =>
      expect(planUrls(fetchMock).some((url) => url.includes('readyBy=2026-12-06T07%3A30%3A00.000Z'))).toBe(
        true,
      ),
    );
  });

  it('refuses a deadline in the past or more than 31 days ahead, without asking the server', async () => {
    const fetchMock = stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);
    await screen.findByText('Ciągłe ładowanie');
    const before = planUrls(fetchMock).length;

    await userEvent.type(screen.getByLabelText('Gotowe do'), '021226');
    expect(await screen.findByRole('alert')).toHaveTextContent('w przyszłości');

    await userEvent.clear(screen.getByLabelText('Gotowe do'));
    await userEvent.type(screen.getByLabelText('Gotowe do'), '040127');
    expect(await screen.findByRole('alert')).toHaveTextContent('najwyżej 31 dni');
    expect(planUrls(fetchMock)).toHaveLength(before);
  });

  it('only offers days from today to 31 days ahead in the date of the deadline', async () => {
    stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);
    await screen.findByText('Ciągłe ładowanie');

    await userEvent.type(screen.getByLabelText('Gotowe do'), '040127');

    expect(screen.getByText(/Data poza zakresem: od 03.12.26 do 03.01.27/)).toBeVisible();
  });

  it('warns about a time that does not exist instead of asking the server', async () => {
    const fetchMock = stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);
    await screen.findByText('Ciągłe ładowanie');
    const before = planUrls(fetchMock).length;

    // The clocks in London skip 01:00-02:00 on 2027-03-28.
    // The time comes first: with the date alone (and midnight) the search would be legitimate.
    await userEvent.selectOptions(screen.getByLabelText('Godzina'), '01:30');
    await userEvent.type(screen.getByLabelText('Gotowe do'), '280327');

    expect(await screen.findByRole('alert')).toBeVisible();
    expect(planUrls(fetchMock)).toHaveLength(before);
  });

  it('notes that the plan was cut where the forecast ends', async () => {
    stub({
      plan: makePlan({
        variants: [WITH_BREAKS],
        searchRange: { until: '2026-12-06T12:00:00.000Z', complete: false },
      }),
    });
    renderWithProviders(<PlanPanel params={PARAMS} />);

    expect(await screen.findByRole('note')).toHaveTextContent(/Prognoza sięga tylko do/);
  });

  it('shows no note when the whole range was searched', async () => {
    stub();
    renderWithProviders(<PlanPanel params={PARAMS} />);
    await screen.findByText('Ciągłe ładowanie');

    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('offers a retry when the search fails', async () => {
    let calls = 0;
    stub({
      planResponse: () =>
        ++calls === 1
          ? jsonResponse({ code: 'NOT_ENOUGH_DATA', message: 'x' }, 422)
          : jsonResponse(makePlan({ variants: [CONTINUOUS] })),
    });
    renderWithProviders(<PlanPanel params={PARAMS} />);

    const alert = await screen.findByRole('alert');
    await userEvent.click(within(alert).getByRole('button', { name: 'Spróbuj ponownie' }));

    expect(await screen.findByText('Ciągłe ładowanie')).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  describe('booking', () => {
    it('reserves all the parts of a plan in one request', async () => {
      const fetchMock = stub({
        bookResponse: () =>
          jsonResponse(
            {
              planId: 'p1',
              hours: 3,
              reservations: [
                { ...BOOKED, id: 'r1', chargerId: 'c1', hours: 2 },
                { ...BOOKED, id: 'r2', chargerId: 'c2', hours: 1 },
              ],
            },
            201,
          ),
      });
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Z przerwami i zmianą ładowarki');

      const card = screen.getByText('Z przerwami i zmianą ładowarki').closest('article')!;
      await userEvent.click(within(card).getByRole('button', { name: 'Zarezerwuj ten plan' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj plan' }));

      expect(await screen.findByRole('status')).toHaveTextContent('Zarezerwowano plan: 2 części, razem 3 h.');
      const [, init] = fetchMock.mock.calls.find(([url]) =>
        (url as string).includes('/api/reservation-plans'),
      )!;
      expect(init?.method).toBe('POST');
      expect(JSON.parse(init!.body as string)).toEqual({
        parts: [
          { chargerId: 'c1', start: '2026-12-06T02:00:00.000Z', hours: 2 },
          { chargerId: 'c2', start: '2026-12-06T12:00:00.000Z', hours: 1 },
        ],
      });
    });

    it('searches again after a plan has been reserved', async () => {
      const fetchMock = stub();
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Z przerwami i zmianą ładowarki');
      const before = planUrls(fetchMock).length;

      const card = screen.getByText('Z przerwami, jedna ładowarka').closest('article')!;
      await userEvent.click(within(card).getByRole('button', { name: 'Zarezerwuj ten plan' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj plan' }));

      await waitFor(() => expect(planUrls(fetchMock).length).toBeGreaterThan(before));
    });

    it('says which parts were taken when somebody was faster', async () => {
      stub({
        bookResponse: () => jsonResponse({ code: 'SLOT_TAKEN', message: 'x', details: { parts: [1] } }, 409),
      });
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Z przerwami, jedna ładowarka');

      const card = screen.getByText('Z przerwami, jedna ładowarka').closest('article')!;
      await userEvent.click(within(card).getByRole('button', { name: 'Zarezerwuj ten plan' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj plan' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Zajęte części: 2.');
    });

    it('explains an invalid plan', async () => {
      stub({ bookResponse: () => jsonResponse({ code: 'INVALID_PLAN', message: 'raw text' }, 422) });
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Z przerwami, jedna ładowarka');

      const card = screen.getByText('Z przerwami, jedna ładowarka').closest('article')!;
      await userEvent.click(within(card).getByRole('button', { name: 'Zarezerwuj ten plan' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Tak, zarezerwuj plan' }));

      const alert = await screen.findByRole('alert');
      expect(alert).not.toHaveTextContent('raw text');
      expect(alert).not.toHaveTextContent('Zajęte części');
    });

    it('hands a plan of one block to the booking form', async () => {
      stub();
      const onBook = vi.fn();
      renderWithProviders(<PlanPanel params={PARAMS} onBook={onBook} />);

      await userEvent.click(await screen.findByRole('button', { name: 'Zarezerwuj EV-01' }));

      expect(onBook).toHaveBeenCalledWith({
        start: '2026-12-06T10:00:00.000Z',
        hours: 3,
        chargerId: 'c1',
      });
    });

    it('offers no button for a plan of one block when there is no booking form', async () => {
      stub();
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Ciągłe ładowanie');

      const card = screen.getByText('Ciągłe ładowanie').closest('article')!;
      // The only button is the one that folds the card.
      expect(within(card).getAllByRole('button')).toHaveLength(1);
      expect(within(card).queryByRole('button', { name: /zarezerwuj/i })).not.toBeInTheDocument();
    });
  });

  describe('folding a plan', () => {
    it('folds a plan away, keeping its share in view, and unfolds it again', async () => {
      stub();
      renderWithProviders(<PlanPanel params={PARAMS} />);
      await screen.findByText('Ciągłe ładowanie');
      const card = screen.getByText('Ciągłe ładowanie').closest('article')!;
      const toggle = within(card).getByRole('button', { name: /Ciągłe ładowanie/ });

      await userEvent.click(toggle);

      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toHaveTextContent('60,0%');
      expect(within(card).queryByText(/Części: 1/)).not.toBeVisible();

      await userEvent.click(toggle);
      expect(within(card).getByText(/Części: 1/)).toBeVisible();
    });
  });

  describe('confirmation', () => {
    it('asks before booking a plan, listing its parts, and books nothing on no', async () => {
      const fetchMock = stub();
      renderWithProviders(<PlanPanel params={PARAMS} />);
      const card = (await screen.findByText('Z przerwami, jedna ładowarka')).closest('article')!;

      await userEvent.click(within(card).getByRole('button', { name: 'Zarezerwuj ten plan' }));

      const dialog = screen.getByRole('alertdialog', { name: 'Potwierdź rezerwację planu' });
      expect(dialog).toHaveTextContent('2 części, razem 3 h');
      expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
      await userEvent.click(within(dialog).getByRole('button', { name: 'Nie, wróć' }));
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('reservation-plans'))).toHaveLength(
        0,
      );
    });
  });

  describe('preview and overlaps', () => {
    it('draws every part on its charger, without red when nothing is taken', async () => {
      stub();
      renderWithProviders(<PlanPanel params={PARAMS} />);

      expect(
        await screen.findAllByRole('img', { name: /EV-01: podgląd Twojej rezerwacji/ }),
      ).not.toHaveLength(0);
      expect(screen.getAllByRole('img', { name: /EV-02: podgląd Twojej rezerwacji/ })).toHaveLength(1);
      expect(screen.queryByRole('img', { name: /nakłada się/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Tego planu nie można zarezerwować/)).not.toBeInTheDocument();
    });

    it('marks a part that overlaps a reservation in red and blocks only that plan', async () => {
      // Overlaps the second part (12:00-13:00 on EV-01) of the plan with breaks, not the plan with a change.
      stub({
        busy: [
          {
            chargerId: 'c1',
            start: '2026-12-06T12:30:00.000Z',
            end: '2026-12-06T14:00:00.000Z',
            mine: false,
          },
        ],
      });
      renderWithProviders(<PlanPanel params={PARAMS} />);

      expect(
        await screen.findAllByRole('img', { name: /EV-01: nakłada się na istniejącą rezerwację/ }),
      ).not.toHaveLength(0);
      const blocked = screen.getByText('Z przerwami, jedna ładowarka').closest('article')!;
      const free = screen.getByText('Z przerwami i zmianą ładowarki').closest('article')!;

      expect(within(blocked).getByRole('button', { name: 'Zarezerwuj ten plan' })).toBeDisabled();
      expect(within(blocked).getByRole('alert')).toHaveTextContent('Tego planu nie można zarezerwować');
      expect(within(free).getByRole('button', { name: 'Zarezerwuj ten plan' })).toBeEnabled();
    });

    it('also blocks a plan of one part, which goes through the form', async () => {
      stub({
        plan: makePlan({ variants: [CONTINUOUS] }),
        busy: [
          { chargerId: 'c1', start: '2026-12-06T09:00:00.000Z', end: '2026-12-06T11:00:00.000Z', mine: true },
        ],
      });
      renderWithProviders(<PlanPanel params={PARAMS} onBook={vi.fn()} />);

      const button = await screen.findByRole('button', { name: 'Zarezerwuj EV-01' });
      await waitFor(() => expect(button).toBeDisabled());
    });
  });
});
