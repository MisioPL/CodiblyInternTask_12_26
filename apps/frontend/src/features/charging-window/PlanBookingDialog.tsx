import type { PlanVariant } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useI18n } from '../../i18n/I18nContext';
import { formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

interface PlanBookingDialogProps {
  variant: PlanVariant;
  codeOf: (chargerId: string) => string;
  onConfirm: () => void;
  onCancel: () => void;
}

// The question before a plan of several parts is booked, with all of its parts.
export function PlanBookingDialog({ variant, codeOf, onConfirm, onCancel }: PlanBookingDialogProps) {
  const { t } = useI18n();
  const { timeZone } = useTimeZone();

  return (
    <ConfirmDialog
      title={t('confirm.planTitle')}
      confirmLabel={t('confirm.planYes')}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        {t('confirm.planText', {
          parts: variant.parts.length,
          hours: variant.parts.reduce((sum, part) => sum + part.hours, 0),
        })}
      </p>
      <ul>
        {variant.parts.map((part) => (
          <li key={part.start}>
            {codeOf(part.chargerId)}: {formatWindowRange(part.start, part.end, timeZone)}
          </li>
        ))}
      </ul>
    </ConfirmDialog>
  );
}
