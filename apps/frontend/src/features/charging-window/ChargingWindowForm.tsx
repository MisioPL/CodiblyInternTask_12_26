import { useState, type FormEvent } from 'react';
import type { CleanSource, WindowParams } from '../../api/types';
import { SourceChips } from '../../components/SourceChips';
import { useI18n } from '../../i18n/I18nContext';
import {
  CLEAN_SOURCES,
  DEFAULT_CHARGING_HOURS,
  MAX_CHARGING_HOURS,
  MIN_CHARGING_HOURS,
} from '../../lib/sources';

interface ChargingWindowFormProps {
  onSubmit: (params: WindowParams) => void;
  isLoading: boolean;
}

export function ChargingWindowForm({ onSubmit, isLoading }: ChargingWindowFormProps) {
  const { t } = useI18n();
  const [hours, setHours] = useState(DEFAULT_CHARGING_HOURS);
  const [sources, setSources] = useState<CleanSource[]>([...CLEAN_SOURCES]);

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

      <SourceChips
        legend={t('window.sources')}
        hint={t('window.sourcesHint')}
        options={CLEAN_SOURCES}
        selected={sources}
        onChange={setSources}
        allowEmpty
      />
      {sources.length === 0 && (
        <p role="alert" className="warning">
          {t('window.pickSource')}
        </p>
      )}

      <button type="submit" disabled={sources.length === 0 || isLoading}>
        {t('window.submit')}
      </button>
    </form>
  );
}
