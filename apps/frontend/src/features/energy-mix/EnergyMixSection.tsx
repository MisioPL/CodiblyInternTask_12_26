import { useEnergyMix } from '../../api/energy';
import { ErrorBlock } from '../../components/ErrorBlock';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { DayCard } from './DayCard';
import { EnergyMixChart } from './EnergyMixChart';

export function EnergyMixSection() {
  const { t } = useI18n();
  const { data, error, isPending, isError, isFetching, refetch } = useEnergyMix();

  return (
    <section aria-labelledby="energy-mix-title">
      <h2 id="energy-mix-title">{t('energy.title')}</h2>
      {isPending && <Skeleton label={t('common.loadingData')} height={280} />}
      {isError && <ErrorBlock error={error} onRetry={() => void refetch()} retrying={isFetching} />}
      {data && (
        <>
          <div className="day-cards">
            {data.days.map((day) => (
              <DayCard key={day.date} day={day} isCleanest={day.date === data.cleanestDate} />
            ))}
          </div>
          <EnergyMixChart days={data.days} />
        </>
      )}
    </section>
  );
}
