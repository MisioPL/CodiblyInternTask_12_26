import type { Fuel } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import { FUEL_ORDER, SOURCES } from '../../lib/sources';

interface SourceSelectorProps {
  value: Fuel;
  onChange: (fuel: Fuel) => void;
}

export function SourceSelector({ value, onChange }: SourceSelectorProps) {
  const { t } = useI18n();

  return (
    <fieldset className="field">
      <legend>{t('stats.source')}</legend>
      <div className="chips">
        {FUEL_ORDER.map((fuel) => (
          <label key={fuel} className="chip">
            <input
              type="radio"
              name="stats-source"
              checked={value === fuel}
              onChange={() => onChange(fuel)}
            />
            <span style={{ borderColor: SOURCES[fuel].color }}>{t(`fuel.${fuel}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
