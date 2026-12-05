import type { Suggestion } from '../../api/types';
import { formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

interface SuggestionListProps {
  suggestions: Suggestion[];
  onPick: (suggestion: Suggestion) => void;
}

function describe(suggestion: Suggestion, timeZone: string): string {
  const range = formatWindowRange(suggestion.start, suggestion.end, timeZone);
  return suggestion.kind === 'NEAREST_FREE_SLOT'
    ? `${suggestion.charger.code}, najbliższy wolny termin: ${range}`
    : `${suggestion.charger.code} (${suggestion.charger.location}), wolna w tym terminie: ${range}`;
}

export function SuggestionList({ suggestions, onPick }: SuggestionListProps) {
  const { timeZone } = useTimeZone();
  if (suggestions.length === 0) return null;

  return (
    <div className="suggestions">
      <p>Możesz zamiast tego wybrać:</p>
      <ul>
        {suggestions.map((suggestion) => (
          <li key={`${suggestion.kind}-${suggestion.chargerId}-${suggestion.start}`}>
            <button type="button" className="suggestion" onClick={() => onPick(suggestion)}>
              {describe(suggestion, timeZone)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
