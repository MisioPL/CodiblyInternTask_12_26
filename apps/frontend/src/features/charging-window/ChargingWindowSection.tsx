import { useState } from 'react';
import { ErrorBlock } from '../../components/ErrorBlock';
import { useChargingWindow } from '../../api/chargingWindow';
import type { BookingRequest, WindowParams } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { ChargingWindowForm } from './ChargingWindowForm';
import { FoundWindow } from './FoundWindow';
import { PlanPanel } from './PlanPanel';

interface ChargingWindowSectionProps {
  onBook?: (booking: BookingRequest) => void;
}

export function ChargingWindowSection({ onBook }: ChargingWindowSectionProps) {
  const { t } = useI18n();
  const [params, setParams] = useState<WindowParams | null>(null);
  const { data, error, isFetching, isError, refetch } = useChargingWindow(params);

  return (
    <section aria-labelledby="charging-window-title">
      <h2 id="charging-window-title">{t('window.title')}</h2>
      <ChargingWindowForm onSubmit={setParams} isLoading={isFetching} />

      {isFetching && !data && <Skeleton label={t('window.searching')} height={180} />}
      {isError && <ErrorBlock error={error} onRetry={() => void refetch()} retrying={isFetching} />}
      {data && !isError && params && <FoundWindow result={data} params={params} onBook={onBook} />}
      {/* Always there: the plans appear once the window is found (its hours and sources). */}
      <PlanPanel params={data && !isError ? params : null} onBook={onBook} />
    </section>
  );
}
