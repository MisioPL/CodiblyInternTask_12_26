import { useChargers } from '../../api/reservations';
import type { AvailableWindowDto, AvailableWindowResult, BookingRequest } from '../../api/types';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatPercent, formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

interface AvailabilityPanelProps {
  availability: AvailableWindowResult | undefined;
  error: unknown;
  isPending: boolean;
  onRetry: () => void;
  onBook?: (booking: BookingRequest) => void;
}

// "-1.2 p.p." style difference between the ideal window and an alternative.
const lessBy = (ideal: number, other: number) => `${(ideal - other).toFixed(1)} p.p.`;

export function AvailabilityPanel({ availability, error, isPending, onRetry, onBook }: AvailabilityPanelProps) {
  const chargers = useChargers();
  const codeOf = (id: string) => chargers.data?.find((charger) => charger.id === id)?.code ?? 'ładowarka';

  const bookButtons = (option: AvailableWindowDto, hours: number) =>
    onBook && (
      <div className="book-buttons">
        {option.chargerIds.map((chargerId) => (
          <button
            key={chargerId}
            type="button"
            className="secondary"
            onClick={() => onBook({ start: option.start, hours, chargerId })}
          >
            Zarezerwuj {codeOf(chargerId)}
          </button>
        ))}
      </div>
    );

  return (
    <div className="availability">
      <h3>Dostępność ładowarek</h3>
      {isPending && <p role="status">Sprawdzam dostępność ładowarek…</p>}
      {error != null && !availability && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error)}</p>
          <button type="button" onClick={onRetry}>
            Spróbuj ponownie
          </button>
        </div>
      )}
      {availability && <AvailabilityBody availability={availability} bookButtons={bookButtons} codeOf={codeOf} />}
    </div>
  );
}

interface BodyProps {
  availability: AvailableWindowResult;
  bookButtons: (option: AvailableWindowDto, hours: number) => React.ReactNode;
  codeOf: (id: string) => string;
}

function AvailabilityBody({ availability, bookButtons, codeOf }: BodyProps) {
  const { timeZone } = useTimeZone();
  const { ideal, bestAvailable, idealShorter, hours } = availability;
  const idealRange = formatWindowRange(ideal.start, ideal.end, timeZone);

  if (ideal.available) {
    return (
      <div className="availability__option">
        <p>
          Idealne okno ({idealRange}, {formatPercent(ideal.cleanShare)}) jest wolne na:{' '}
          <strong>{ideal.chargerIds.map(codeOf).join(', ')}</strong>.
        </p>
        {bookButtons(ideal, hours)}
      </div>
    );
  }

  return (
    <>
      <p role="note" className="warning">
        Idealne okno ({idealRange}, {formatPercent(ideal.cleanShare)}) jest zajęte na wszystkich ładowarkach.
      </p>

      {bestAvailable ? (
        <div className="availability__option">
          <p>
            <strong>Najlepsze dostępne okno:</strong> {formatWindowRange(bestAvailable.start, bestAvailable.end, timeZone)},{' '}
            {formatPercent(bestAvailable.cleanShare)} (o {lessBy(ideal.cleanShare, bestAvailable.cleanShare)} mniej niż
            idealne).
          </p>
          {bookButtons(bestAvailable, hours)}
        </div>
      ) : (
        <p>Żadna ładowarka nie jest wolna przez pełny czas ładowania w zakresie prognozy.</p>
      )}

      {idealShorter && (
        <div className="availability__option">
          <p>
            <strong>Albo krótszy, wolny fragment idealnego okna:</strong>{' '}
            {formatWindowRange(idealShorter.start, idealShorter.end, timeZone)} ({idealShorter.hours} h,{' '}
            {formatPercent(idealShorter.cleanShare)}).
          </p>
          {bookButtons(idealShorter, idealShorter.hours)}
        </div>
      )}
    </>
  );
}
