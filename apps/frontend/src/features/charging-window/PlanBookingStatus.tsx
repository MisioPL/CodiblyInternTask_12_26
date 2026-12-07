import type { useCreateReservationPlan } from '../../api/reservations';
import { ErrorBlock } from '../../components/ErrorBlock';
import { SuccessMessage } from '../../components/SuccessMessage';
import { useI18n } from '../../i18n/I18nContext';
import { takenParts } from './planInput';

// What came of booking a plan: the confirmation, or the error with the parts that were taken.
export function PlanBookingStatus({ book }: { book: ReturnType<typeof useCreateReservationPlan> }) {
  const { t } = useI18n();
  const taken = takenParts(book.error);

  return (
    <>
      {book.isSuccess && (
        <SuccessMessage>
          {t('plan.booked', { parts: book.data.reservations.length, hours: book.data.hours })}
        </SuccessMessage>
      )}
      {book.isError && (
        <ErrorBlock error={book.error}>
          {taken.length > 0 && (
            <p>{t('plan.partsTaken', { parts: taken.map((part) => part + 1).join(', ') })}</p>
          )}
        </ErrorBlock>
      )}
    </>
  );
}
