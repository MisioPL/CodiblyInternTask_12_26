import { useI18n } from '../../i18n/I18nContext';
import type { Measure } from '../../lib/statsSeries';

interface MeasureToggleProps {
  value: Measure;
  onChange: (measure: Measure) => void;
  // False: none of the chosen sources is clean, so there is no share in the clean energy to show.
  cleanAvailable: boolean;
}

const ORDER: readonly Measure[] = ['mix', 'clean'];

// Switches between the share in the mix and the share in the clean energy; one at a time, so the chart stays readable.
export function MeasureToggle({ value, onChange, cleanAvailable }: MeasureToggleProps) {
  const { t } = useI18n();

  return (
    <fieldset className="field">
      <legend>{t('stats.measureLabel')}</legend>
      <div className="chips">
        {ORDER.map((measure) => {
          const unavailable = measure === 'clean' && !cleanAvailable;
          return (
            <label key={measure} className="chip">
              <input
                type="radio"
                name="stats-measure"
                checked={value === measure && !unavailable}
                disabled={unavailable}
                onChange={() => onChange(measure)}
              />
              <span>{t(measure === 'mix' ? 'stats.measureMix' : 'stats.measureClean')}</span>
            </label>
          );
        })}
      </div>
      {!cleanAvailable && <p className="hint">{t('stats.measureHint')}</p>}
    </fieldset>
  );
}
