import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

interface ForecastWarningProps {
  forecastEnd: Date;
  confirmed: boolean;
  onConfirmedChange: (confirmed: boolean) => void;
}

// A slot that ends after the forecast has to be confirmed by the user.
export function ForecastWarning({ forecastEnd, confirmed, onConfirmedChange }: ForecastWarningProps) {
  const { t } = useI18n();
  const { timeZone } = useTimeZone();

  return (
    <div className="forecast-warning" role="note">
      <p>{t('reservation.beyondForecast', { until: formatDateTime(forecastEnd.toISOString(), timeZone) })}</p>
      <label>
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(event) => onConfirmedChange(event.target.checked)}
        />{' '}
        {t('reservation.confirmBeyond')}
      </label>
    </div>
  );
}
