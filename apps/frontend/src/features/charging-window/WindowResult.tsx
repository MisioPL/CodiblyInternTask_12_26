import type { BookingRequest, ChargingWindowResult, WindowDto } from '../../api/types';
import { formatDateTime, formatPercent, formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

function difference(best: number, other: number): string {
  return `${(best - other).toFixed(1)} p.p.`;
}

function Comparison({ label, window, best }: { label: string; window: WindowDto; best: number }) {
  const { timeZone } = useTimeZone();
  return (
    <li>
      <span className="comparison__label">{label}</span>
      <span className="comparison__value">{formatPercent(window.cleanShare)}</span>
      <span className="comparison__hint">
        {formatWindowRange(window.start, window.end, timeZone)}
        {window.cleanShare < best && ` · o ${difference(best, window.cleanShare)} mniej`}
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
  const { comparison } = result;

  return (
    <div className="window-result">
      <p className="window-result__title">Najlepsze okno ładowania ({result.hours} h)</p>
      <p className="window-result__range">{formatWindowRange(result.start, result.end, timeZone)}</p>
      <p className="window-result__value">{formatPercent(result.cleanShare)}</p>
      <p className="day-card__label">średni udział czystej energii</p>

      {onBook && (
        <button type="button" onClick={() => onBook({ start: result.start, hours: result.hours })}>
          Zarezerwuj to okno
        </button>
      )}

      {!result.searchRange.complete && (
        <p className="warning" role="note">
          Prognoza obejmuje dane tylko do {formatDateTime(result.searchRange.until, timeZone)} — okno wybrano
          z dostępnego zakresu.
        </p>
      )}

      <ul className="comparison">
        {comparison.fromNow ? (
          <Comparison label="Start od teraz" window={comparison.fromNow} best={result.cleanShare} />
        ) : (
          <li>
            <span className="comparison__label">Start od teraz</span>
            <span className="comparison__hint">brak danych prognozy na ten termin</span>
          </li>
        )}
        <Comparison label="Najgorsze okno" window={comparison.worst} best={result.cleanShare} />
      </ul>
    </div>
  );
}
