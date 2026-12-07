import { useState } from 'react';
import { Collapsible } from '../../components/Collapsible';
import { ErrorBlock } from '../../components/ErrorBlock';
import { useEnergyIntervals } from '../../api/energy';
import type { Fuel } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { dayStarts, summarize, toCombinedPoints, toStatsRows } from '../../lib/stats';
import { hasCleanSource, usableMeasures, type Measure } from '../../lib/statsSeries';
import { MeasureToggle } from './MeasureToggle';
import { SourceSelector } from './SourceSelector';
import { SourceStatsChart } from './SourceStatsChart';
import { SourceSummary } from './SourceSummary';

const DEFAULT_FUELS: Fuel[] = ['wind'];

export function SourceStatsSection() {
  const { t } = useI18n();
  const [fuels, setFuels] = useState<Fuel[]>(DEFAULT_FUELS);
  const { data, error, isPending, isError, isFetching, refetch } = useEnergyIntervals();

  const [chosen, setChosen] = useState<Measure>('mix');
  // The share in the clean energy needs a clean source; with none chosen the share in the mix is shown.
  const measures = usableMeasures([chosen], fuels);

  const rows = data ? toStatsRows(data.intervals, fuels) : [];
  // The summary is of the first share that is shown.
  const summary = summarize(toCombinedPoints(rows, measures[0]));

  return (
    <section aria-labelledby="source-stats-title">
      <Collapsible level={2} headingId="source-stats-title" title={t('stats.title')}>
        <SourceSelector value={fuels} onChange={setFuels} />
        <MeasureToggle
          value={measures[0] ?? 'mix'}
          onChange={setChosen}
          cleanAvailable={hasCleanSource(fuels)}
        />

        {isPending && <Skeleton label={t('common.loadingData')} height={340} />}
        {isError && <ErrorBlock error={error} onRetry={() => void refetch()} retrying={isFetching} />}
        {data && summary && (
          <>
            <SourceSummary summary={summary} />
            <SourceStatsChart
              fuels={fuels}
              measures={measures}
              rows={rows}
              days={dayStarts(data.intervals)}
            />
          </>
        )}
        {data && !summary && <p role="status">{t('stats.noData')}</p>}
      </Collapsible>
    </section>
  );
}
