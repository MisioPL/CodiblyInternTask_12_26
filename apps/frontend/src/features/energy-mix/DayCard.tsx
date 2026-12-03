import type { DayMix } from '../../api/types';
import { formatDayLabel, formatPercent } from '../../lib/format';

interface DayCardProps {
  day: DayMix;
  isCleanest: boolean;
}

export function DayCard({ day, isCleanest }: DayCardProps) {
  return (
    <article className={`day-card${isCleanest ? ' day-card--cleanest' : ''}`}>
      <header className="day-card__header">
        <h3>{formatDayLabel(day.date)}</h3>
        {isCleanest && <span className="badge">Najczystszy dzień</span>}
      </header>
      <p className="day-card__value">
        {day.cleanShare === null ? 'Brak danych' : formatPercent(day.cleanShare)}
      </p>
      <p className="day-card__label">czystej energii</p>
      {!day.complete && day.slots > 0 && (
        <p className="warning" role="status">
          Niepełne dane: {day.slots} z {day.expectedSlots} przedziałów
        </p>
      )}
    </article>
  );
}
