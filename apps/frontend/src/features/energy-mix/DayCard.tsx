import type { DayMix } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import { formatDayLabel, formatPercent } from '../../lib/format';

interface DayCardProps {
  day: DayMix;
  isCleanest: boolean;
}

export function DayCard({ day, isCleanest }: DayCardProps) {
  const { t, locale } = useI18n();

  return (
    <article className={`day-card${isCleanest ? ' day-card--cleanest' : ''}`}>
      <header className="day-card__header">
        <h3>{formatDayLabel(day.date, locale)}</h3>
        {isCleanest && <span className="badge">{t('energy.cleanest')}</span>}
      </header>
      <p className="day-card__value">
        {day.cleanShare === null ? t('energy.noData') : formatPercent(day.cleanShare, locale)}
      </p>
      <p className="day-card__label">{t('energy.cleanEnergy')}</p>
      {!day.complete && day.slots > 0 && (
        <p className="warning" role="status">
          {t('energy.incomplete', { slots: day.slots, expected: day.expectedSlots })}
        </p>
      )}
    </article>
  );
}
