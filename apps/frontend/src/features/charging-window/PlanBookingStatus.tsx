import type { useCreateReservationPlan } from '../../api/reservations';
import { useI18n } from '../../i18n/I18nContext';
import { getErrorMessage } from '../../lib/errorMessages';
import { takenParts } from './planInput';

// What came of booking a plan: the confirmation, or the error with the parts that were taken.
export function PlanBookingStatus({ book }: { book: ReturnType<typeof useCreateReservationPlan> }) {
  const { t } = useI18n();
  const taken = takenParts(book.error);

  return (
    <>
      {book.isSuccess && (
        <p role="status" className="success">
          {t('plan.booked', { parts: book.data.reservations.length, hours: book.data.hours })}
        </p>
      )}
      {book.isError && (
        <div className="error" role="alert">
          <p>{getErrorMessage(book.error, t)}</p>
          {taken.length > 0 && (
            <p>{t('plan.partsTaken', { parts: taken.map((part) => part + 1).join(', ') })}</p>
          )}
        </div>
      )}
    </>
  );
}
