import { useState, type FormEvent } from 'react';
import type { CleanSource, WindowParams } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import {
  CLEAN_SOURCES,
  DEFAULT_CHARGING_HOURS,
  MAX_CHARGING_HOURS,
  MIN_CHARGING_HOURS,
  SOURCES,
} from '../../lib/sources';

interface ChargingWindowFormProps {
  onSubmit: (params: WindowParams) => void;
  isLoading: boolean;
}

export function ChargingWindowForm({ onSubmit, isLoading }: ChargingWindowFormProps) {
  const { t } = useI18n();
  const [hours, setHours] = useState(DEFAULT_CHARGING_HOURS);
  const [sources, setSources] = useState<CleanSource[]>([...CLEAN_SOURCES]);

  const toggle = (source: CleanSource) =>
    setSources((current) =>
      current.includes(source) ? current.filter((item) => item !== source) : [...current, source],
    );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (sources.length === 0) return;
    onSubmit({ hours, sources: CLEAN_SOURCES.filter((source) => sources.includes(source)) });
  };

  return (
    <form className="window-form" onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="charging-hours">
          {t('window.hoursLabel')} <strong>{t('common.hours', { n: hours })}</strong>
        </label>
        <input
          id="charging-hours"
          type="range"
          min={MIN_CHARGING_HOURS}
          max={MAX_CHARGING_HOURS}
          step={1}
          value={hours}
          onChange={(event) => setHours(Number(event.target.value))}
        />
      </div>

      <fieldset className="field">
        <legend>{t('window.sources')}</legend>
        <div className="chips">
          {CLEAN_SOURCES.map((source) => (
            <label key={source} className="chip">
              <input
                type="checkbox"
                checked={sources.includes(source)}
                onChange={() => toggle(source)}
              />
              <span style={{ borderColor: SOURCES[source].color }}>{t(`fuel.${source}`)}</span>
            </label>
          ))}
        </div>
        {sources.length === 0 && <p role="alert" className="warning">{t('window.pickSource')}</p>}
      </fieldset>

      <button type="submit" disabled={sources.length === 0 || isLoading}>
        {t('window.submit')}
      </button>
    </form>
  );
}
