import { useI18n } from '../../i18n/I18nContext';
import type { Measure } from '../../lib/statsSeries';

interface MeasureToggleProps {
  // The shares that are drawn; at least one stays.
  value: readonly Measure[];
  onChange: (measures: Measure[]) => void;
  // False: none of the chosen sources is clean, so there is no share in the clean energy to show.
  cleanAvailable: boolean;
}

const ORDER: readonly Measure[] = ['mix', 'clean'];

// Switches between the share in the mix and the share in the clean energy; both can be on.
export function MeasureToggle({ value, onChange, cleanAvailable }: MeasureToggleProps) {
  const { t } = useI18n();

  const toggle = (measure: Measure) => {
    const next = value.includes(measure) ? value.filter((item) => item !== measure) : [...value, measure];
    if (next.length === 0) return;
    onChange(ORDER.filter((item) => next.includes(item)));
  };

  return (
    <fieldset className="field">
      <legend>{t('stats.measureLabel')}</legend>
      <div className="chips">
        {ORDER.map((measure) => {
          const unavailable = measure === 'clean' && !cleanAvailable;
          return (
            <label key={measure} className="chip">
              <input
                type="checkbox"
                checked={value.includes(measure) && !unavailable}
                disabled={unavailable}
                onChange={() => toggle(measure)}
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
