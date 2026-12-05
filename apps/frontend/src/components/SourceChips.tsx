import type { Fuel } from '../api/types';
import { useI18n } from '../i18n/I18nContext';
import { SOURCES } from '../lib/sources';

interface SourceChipsProps<T extends Fuel> {
  legend: string;
  // The sources on offer, in the order they are shown.
  options: readonly T[];
  selected: readonly T[];
  onChange: (selected: T[]) => void;
  // False: the last source that is selected cannot be unticked, so there is always one.
  allowEmpty?: boolean;
  hint?: string;
}

// Sources to tick, with a button to tick all of them and one that leaves just one.
export function SourceChips<T extends Fuel>({
  legend,
  options,
  selected,
  onChange,
  allowEmpty = false,
  hint,
}: SourceChipsProps<T>) {
  const { t } = useI18n();
  // Always in the order of the options, whatever order they were ticked in.
  const inOrder = (items: readonly T[]) => options.filter((option) => items.includes(option));

  const toggle = (source: T) => {
    const next = selected.includes(source)
      ? selected.filter((item) => item !== source)
      : [...selected, source];
    if (next.length === 0 && !allowEmpty) return;
    onChange(inOrder(next));
  };

  // The first source in the list stays: the quickest way to start choosing from one.
  const clear = () => onChange(inOrder(selected).slice(0, 1));

  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      {hint && <p className="hint">{hint}</p>}
      <div className="chips">
        {options.map((source) => (
          <label key={source} className="chip">
            <input
              type="checkbox"
              checked={selected.includes(source)}
              onChange={() => toggle(source)}
            />
            <span style={{ borderColor: SOURCES[source].color }}>{t(`fuel.${source}`)}</span>
          </label>
        ))}
      </div>
      <div className="chips__actions">
        <button
          type="button"
          className="secondary"
          disabled={selected.length === options.length}
          onClick={() => onChange([...options])}
        >
          {t('sources.selectAll')}
        </button>
        <button type="button" className="secondary" disabled={selected.length <= 1} onClick={clear}>
          {t('sources.clear')}
        </button>
      </div>
    </fieldset>
  );
}
