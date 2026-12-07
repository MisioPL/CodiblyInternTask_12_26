import { useI18n } from '../../i18n/I18nContext';
import { formatDateTime, formatPercent } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import type { SourceSummary as Summary } from '../../lib/stats';

export function SourceSummary({ summary }: { summary: Summary }) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  return (
    <dl className="summary">
      <div>
        <dt>{t('stats.average')}</dt>
        <dd>{formatPercent(summary.average, locale)}</dd>
      </div>
      <div>
        <dt>{t('stats.max')}</dt>
        <dd>
          {formatPercent(summary.max.value, locale)} <small>{formatDateTime(summary.max.t, timeZone)}</small>
        </dd>
      </div>
      <div>
        <dt>{t('stats.min')}</dt>
        <dd>
          {formatPercent(summary.min.value, locale)} <small>{formatDateTime(summary.min.t, timeZone)}</small>
        </dd>
      </div>
    </dl>
  );
}
