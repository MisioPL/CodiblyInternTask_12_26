import { useChargers } from '../../api/reservations';
import type { AvailableWindowDto, AvailableWindowResult, BookingRequest } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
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

// "1.2 p.p." style difference between the ideal window and an alternative.
const lessBy = (ideal: number, other: number) => `${(ideal - other).toFixed(1)} p.p.`;

export function AvailabilityPanel({ availability, error, isPending, onRetry, onBook }: AvailabilityPanelProps) {
  const { t } = useI18n();
  const chargers = useChargers();
  const codeOf = (id: string) =>
    chargers.data?.find((charger) => charger.id === id)?.code ?? t('availability.charger');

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
            {t('availability.book', { code: codeOf(chargerId) })}
          </button>
        ))}
      </div>
    );

  return (
    <div className="availability">
      <h3>{t('availability.title')}</h3>
      {isPending && <Skeleton label={t('availability.checking')} height={64} />}
      {error != null && !availability && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error, t)}</p>
          <button type="button" onClick={onRetry}>
            {t('common.retry')}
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
  const { t, locale } = useI18n();
  const { ideal, bestAvailable, idealShorter, hours } = availability;
  const range = (window: { start: string; end: string }) =>
    formatWindowRange(window.start, window.end, timeZone, locale);
  const idealParams = { range: range(ideal), share: formatPercent(ideal.cleanShare) };

  if (ideal.available) {
    return (
      <div className="availability__option">
        <p>
          {t('availability.idealFree', idealParams)} <strong>{ideal.chargerIds.map(codeOf).join(', ')}</strong>.
        </p>
        {bookButtons(ideal, hours)}
      </div>
    );
  }

  return (
    <>
      <p role="note" className="warning">
        {t('availability.idealTaken', idealParams)}
      </p>

      {bestAvailable ? (
        <div className="availability__option">
          <p>
            <strong>{t('availability.best')}</strong>{' '}
            {t('availability.bestDetails', {
              range: range(bestAvailable),
              share: formatPercent(bestAvailable.cleanShare),
              diff: lessBy(ideal.cleanShare, bestAvailable.cleanShare),
            })}
          </p>
          {bookButtons(bestAvailable, hours)}
        </div>
      ) : (
        <p>{t('availability.noneFree')}</p>
      )}

      {idealShorter && (
        <div className="availability__option">
          <p>
            <strong>{t('availability.shorter')}</strong>{' '}
            {t('availability.shorterDetails', {
              range: range(idealShorter),
              hours: idealShorter.hours,
              share: formatPercent(idealShorter.cleanShare),
            })}
          </p>
          {bookButtons(idealShorter, idealShorter.hours)}
        </div>
      )}
    </>
  );
}
