import type { CalendarEntry, Charger } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import { useTimeZone } from '../../lib/timeZoneContext';
import { DayAxis, DayTrack } from './DayTrack';
import type { DayRange, Span, Tick } from './gantt';

interface ChargerPickerProps {
  chargers: Charger[];
  chargerId: string;
  onPick: (id: string) => void;
  // Chargers that are taken for any part of the chosen slot.
  busy: ReadonlySet<string>;
  selectedIsBusy: boolean;
  // The chosen day on each charger's own chart; without it only the list is shown.
  day: DayRange | null;
  ticks: Tick[];
  now: Date;
  dayEntries: readonly CalendarEntry[] | undefined;
  // The new reservation, drawn on the chart of the chosen charger.
  draft: Span | null;
}

// The chargers of a city as radio buttons, each with its day chart and the new reservation on it.
export function ChargerPicker(props: ChargerPickerProps) {
  const { t } = useI18n();
  const { timeZone } = useTimeZone();
  const { day, ticks, now } = props;

  return (
    <fieldset className="field">
      <legend>{t('reservation.charger')}</legend>
      <p className="hint">{t('reservation.chartsHint', { zone: timeZone })}</p>
      <div className="chargers">
        {props.chargers.map((charger) => {
          const taken = props.busy.has(charger.id);
          const chosen = props.chargerId === charger.id;
          return (
            <div key={charger.id} className="charger-block">
              <label className={taken ? 'charger charger--busy' : 'charger'}>
                <input
                  type="radio"
                  name="charger"
                  value={charger.id}
                  checked={chosen}
                  onChange={() => props.onPick(charger.id)}
                />
                <span>
                  <strong>{charger.code}</strong> {charger.name}, {charger.location}
                  {taken && t('reservation.busySuffix')}
                </span>
              </label>
              {day && props.dayEntries && (
                <>
                  <DayAxis ticks={ticks} range={day} now={now} />
                  <div className="gantt__row">
                    <DayTrack
                      code={charger.code}
                      range={day}
                      ticks={ticks}
                      now={now}
                      entries={props.dayEntries.filter((entry) => entry.chargerId === charger.id)}
                      draft={chosen ? props.draft : null}
                    />
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
      <p className="gantt__legend">
        <span className="gantt__swatch gantt__swatch--draft" /> {t('gantt.legendDraft')}{' '}
        <span className="gantt__swatch gantt__swatch--clash" /> {t('gantt.legendClash')}{' '}
        <span className="gantt__swatch gantt__swatch--mine" /> {t('gantt.legendMine')}{' '}
        <span className="gantt__swatch" /> {t('gantt.legendBusy')}
      </p>
      {props.selectedIsBusy && (
        <p role="alert" className="warning">
          {t('reservation.selectedBusy')}
        </p>
      )}
    </fieldset>
  );
}
