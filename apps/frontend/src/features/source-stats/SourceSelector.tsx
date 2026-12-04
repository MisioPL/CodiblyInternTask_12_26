import type { Fuel } from '../../api/types';
import { FUEL_ORDER, SOURCES } from '../../lib/sources';

interface SourceSelectorProps {
  value: Fuel;
  onChange: (fuel: Fuel) => void;
}

export function SourceSelector({ value, onChange }: SourceSelectorProps) {
  return (
    <fieldset className="field">
      <legend>Źródło energii</legend>
      <div className="chips">
        {FUEL_ORDER.map((fuel) => (
          <label key={fuel} className="chip">
            <input
              type="radio"
              name="stats-source"
              checked={value === fuel}
              onChange={() => onChange(fuel)}
            />
            <span style={{ borderColor: SOURCES[fuel].color }}>{SOURCES[fuel].label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
