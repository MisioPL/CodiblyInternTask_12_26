import { formatDateTime, formatPercent } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';
import type { SourceSummary as Summary } from '../../lib/stats';

export function SourceSummary({ summary }: { summary: Summary }) {
  const { timeZone } = useTimeZone();
  return (
    <dl className="summary">
      <div>
        <dt>Średnia</dt>
        <dd>{formatPercent(summary.average)}</dd>
      </div>
      <div>
        <dt>Maksimum</dt>
        <dd>
          {formatPercent(summary.max.value)} <small>{formatDateTime(summary.max.t, timeZone)}</small>
        </dd>
      </div>
      <div>
        <dt>Minimum</dt>
        <dd>
          {formatPercent(summary.min.value)} <small>{formatDateTime(summary.min.t, timeZone)}</small>
        </dd>
      </div>
    </dl>
  );
}
