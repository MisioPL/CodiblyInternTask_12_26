import { useState } from 'react';
import { useEnergyIntervals } from '../../api/energy';
import type { Fuel } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { dayStarts, summarize, toSourcePoints } from '../../lib/stats';
import { SourceSelector } from './SourceSelector';
import { SourceStatsChart } from './SourceStatsChart';
import { SourceSummary } from './SourceSummary';

const DEFAULT_FUEL: Fuel = 'wind';

export function SourceStatsSection() {
  const { t } = useI18n();
  const [fuel, setFuel] = useState<Fuel>(DEFAULT_FUEL);
  const { data, error, isPending, isError, isFetching, refetch } = useEnergyIntervals();

  const points = data ? toSourcePoints(data.intervals, fuel) : [];
  const summary = summarize(points);

  return (
    <section aria-labelledby="source-stats-title">
      <h2 id="source-stats-title">{t('stats.title')}</h2>
      <SourceSelector value={fuel} onChange={setFuel} />

      {isPending && <Skeleton label={t('common.loadingData')} height={340} />}
      {isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error, t)}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {data && summary && (
        <>
          <SourceSummary summary={summary} />
          <SourceStatsChart fuel={fuel} points={points} days={dayStarts(data.intervals)} />
        </>
      )}
      {data && !summary && <p role="status">{t('stats.noData')}</p>}
    </section>
  );
}
