import { useState } from 'react';
import { useEnergyIntervals } from '../../api/energy';
import type { Fuel } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { dayStarts, summarize, toCombinedPoints, toStatsRows } from '../../lib/stats';
import { SourceSelector } from './SourceSelector';
import { SourceStatsChart } from './SourceStatsChart';
import { SourceSummary } from './SourceSummary';

const DEFAULT_FUELS: Fuel[] = ['wind'];

export function SourceStatsSection() {
  const { t } = useI18n();
  const [fuels, setFuels] = useState<Fuel[]>(DEFAULT_FUELS);
  const { data, error, isPending, isError, isFetching, refetch } = useEnergyIntervals();

  const rows = data ? toStatsRows(data.intervals, fuels) : [];
  const summary = summarize(toCombinedPoints(rows));

  return (
    <section aria-labelledby="source-stats-title">
      <h2 id="source-stats-title">{t('stats.title')}</h2>
      <SourceSelector value={fuels} onChange={setFuels} />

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
          {fuels.length > 1 && <p className="hint">{t('stats.summaryOfMany')}</p>}
          <SourceSummary summary={summary} />
          <SourceStatsChart fuels={fuels} rows={rows} days={dayStarts(data.intervals)} />
        </>
      )}
      {data && !summary && <p role="status">{t('stats.noData')}</p>}
    </section>
  );
}
