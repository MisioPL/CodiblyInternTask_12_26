import { DateField } from '../../components/DateField';
import { useI18n } from '../../i18n/I18nContext';
import { useTimeZone } from '../../lib/timeZoneContext';
import { PART_CHOICES } from './planInput';

interface PlanControlsProps {
  readyByDate: string;
  onReadyByDate: (date: string) => void;
  readyByTime: string;
  onReadyByTime: (time: string) => void;
  maxParts: number;
  onMaxParts: (parts: number) => void;
  // The first and the last day the deadline may be on.
  minDate: string;
  maxDate: string;
}

// When the car has to be ready and into how many parts the charge may be split.
export function PlanControls(props: PlanControlsProps) {
  const { t } = useI18n();
  const { timeZone } = useTimeZone();

  return (
    <>
      <div className="plan__controls">
        <div className="field">
          <label htmlFor="plan-ready-by">{t('plan.readyBy')}</label>
          <div className="plan__ready-by">
            <DateField
              id="plan-ready-by"
              value={props.readyByDate}
              min={props.minDate}
              max={props.maxDate}
              onChange={props.onReadyByDate}
            />
            <input
              type="time"
              aria-label={t('plan.readyByTime')}
              value={props.readyByTime}
              onChange={(event) => props.onReadyByTime(event.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="plan-max-parts">{t('plan.maxParts')}</label>
          <select
            id="plan-max-parts"
            value={props.maxParts}
            onChange={(event) => props.onMaxParts(Number(event.target.value))}
          >
            {PART_CHOICES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="hint">{t('plan.readyByHint', { zone: timeZone })}</p>
    </>
  );
}
