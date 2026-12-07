import { DateField } from '../../components/DateField';
import { useI18n } from '../../i18n/I18nContext';
import { useTimeZone } from '../../lib/timeZoneContext';
import { MAX_STAY_HOURS, PART_CHOICES } from './planInput';
import { START_TIMES, formatMinutes } from '../reservations/slot';

export type PlanMode = 'deadline' | 'stay';

interface PlanControlsProps {
  cities: string[];
  // Empty: any city.
  city: string;
  onCity: (city: string) => void;
  mode: PlanMode;
  onMode: (mode: PlanMode) => void;
  // The deadline in the "ready by" mode, the start in the "stay" mode.
  date: string;
  onDate: (date: string) => void;
  time: string;
  onTime: (time: string) => void;
  // The length of the stay, in hours (the "stay" mode).
  stayHours: number;
  onStayHours: (hours: number) => void;
  // The shortest stay that still fits the charge.
  minStayHours: number;
  maxParts: number;
  onMaxParts: (parts: number) => void;
  // The first and the last day the date may be on.
  minDate: string;
  maxDate: string;
}

// Where the plan may be (city), when (a deadline, or a start and a stay) and into how many parts the charge may be split.
export function PlanControls(props: PlanControlsProps) {
  const { t } = useI18n();
  const { timeZone } = useTimeZone();
  const stay = props.mode === 'stay';
  const stayChoices = Array.from(
    { length: Math.max(0, MAX_STAY_HOURS - props.minStayHours + 1) },
    (_, index) => props.minStayHours + index,
  );

  return (
    <>
      <div className="plan__controls">
        <div className="field">
          <label htmlFor="plan-city">{t('plan.city')}</label>
          <select id="plan-city" value={props.city} onChange={(event) => props.onCity(event.target.value)}>
            <option value="">{t('plan.anyCity')}</option>
            {props.cities.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="plan-mode">{t('plan.mode')}</label>
          <select
            id="plan-mode"
            value={props.mode}
            onChange={(event) => props.onMode(event.target.value as PlanMode)}
          >
            <option value="deadline">{t('plan.modeDeadline')}</option>
            <option value="stay">{t('plan.modeStay')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="plan-ready-by">{stay ? t('plan.stayStartDate') : t('plan.readyBy')}</label>
          <div className="plan__ready-by">
            <DateField
              id="plan-ready-by"
              value={props.date}
              min={props.minDate}
              max={props.maxDate}
              onChange={props.onDate}
            />
            <select
              aria-label={stay ? t('plan.stayStartTime') : t('plan.readyByTime')}
              value={props.time}
              onChange={(event) => props.onTime(event.target.value)}
            >
              {START_TIMES.map((minutes) => (
                <option key={minutes} value={formatMinutes(minutes)}>
                  {formatMinutes(minutes)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {stay && (
          <div className="field">
            <label htmlFor="plan-stay-hours">{t('plan.stayDuration')}</label>
            <select
              id="plan-stay-hours"
              value={props.stayHours}
              onChange={(event) => props.onStayHours(Number(event.target.value))}
            >
              {stayChoices.map((value) => (
                <option key={value} value={value}>
                  {t('common.hours', { n: value })}
                </option>
              ))}
            </select>
          </div>
        )}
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
      <p className="hint">{t(stay ? 'plan.stayHint' : 'plan.readyByHint', { zone: timeZone })}</p>
    </>
  );
}
