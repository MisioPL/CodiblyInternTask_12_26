import type { BookingRequest, ChargingWindowResult, WindowDto } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime, formatPercent, formatWindowRange, formatDecimal } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

function Comparison({ label, window, best }: { label: string; window: WindowDto; best: number }) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  return (
    <li>
      <span className="comparison__label">{label}</span>
      <span className="comparison__value">{formatPercent(window.cleanShare, locale)}</span>
      <span className="comparison__hint">
        {formatWindowRange(window.start, window.end, timeZone)}
        {window.cleanShare < best &&
          ` · ${t('window.lessBy', { diff: t('common.percentPoints', { n: formatDecimal(best - window.cleanShare, locale) }) })}`}
      </span>
    </li>
  );
}

interface WindowResultProps {
  result: ChargingWindowResult;
  onBook?: (booking: BookingRequest) => void;
}

export function WindowResult({ result, onBook }: WindowResultProps) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  const { comparison } = result;

  return (
    <div className="window-result">
      <p className="window-result__title">{t('window.resultTitle', { n: result.hours })}</p>
      <p className="window-result__range">{formatWindowRange(result.start, result.end, timeZone)}</p>
      <p className="window-result__value">{formatPercent(result.cleanShare, locale)}</p>
      <p className="day-card__label">{t('window.averageShare')}</p>

      {onBook && (
        <button type="button" onClick={() => onBook({ start: result.start, hours: result.hours })}>
          {t('window.book')}
        </button>
      )}

      {!result.searchRange.complete && (
        <p className="warning" role="note">
          {t('window.partialForecast', { until: formatDateTime(result.searchRange.until, timeZone) })}
        </p>
      )}

      {result.ties.length > 0 && (
        <div className="window-ties">
          <p className="day-card__label">{t('window.tiesTitle', { n: result.ties.length })}</p>
          <ul className="comparison">
            {result.ties.map((tie) => {
              const range = formatWindowRange(tie.start, tie.end, timeZone);
              return (
                <li key={tie.start}>
                  <span className="comparison__value">{formatPercent(tie.cleanShare, locale)}</span>
                  <span className="comparison__hint">{range}</span>
                  {onBook && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => onBook({ start: tie.start, hours: result.hours })}
                    >
                      {t('window.tieBook', { range })}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ul className="comparison">
        {comparison.fromNow ? (
          <Comparison label={t('window.fromNow')} window={comparison.fromNow} best={result.cleanShare} />
        ) : (
          <li>
            <span className="comparison__label">{t('window.fromNow')}</span>
            <span className="comparison__hint">{t('window.fromNowMissing')}</span>
          </li>
        )}
        <Comparison label={t('window.worst')} window={comparison.worst} best={result.cleanShare} />
      </ul>
    </div>
  );
}
