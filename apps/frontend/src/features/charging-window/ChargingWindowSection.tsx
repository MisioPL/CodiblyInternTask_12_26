import { useState } from 'react';
import { useChargingWindow } from '../../api/chargingWindow';
import type { BookingRequest, WindowParams } from '../../api/types';
import { Skeleton } from '../../components/Skeleton';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { ChargingWindowForm } from './ChargingWindowForm';
import { FoundWindow } from './FoundWindow';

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
      {isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(error, t)}</p>
          <button type="button" onClick={() => void refetch()} disabled={isFetching}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {data && !isError && params && <FoundWindow result={data} params={params} onBook={onBook} />}
    </section>
  );
}
