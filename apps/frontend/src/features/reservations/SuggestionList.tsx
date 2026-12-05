import type { Suggestion } from '../../api/types';
import { formatWindowRange } from '../../lib/format';

interface SuggestionListProps {
  suggestions: Suggestion[];
  onPick: (suggestion: Suggestion) => void;
}

function describe(suggestion: Suggestion): string {
  const range = formatWindowRange(suggestion.start, suggestion.end);
  return suggestion.kind === 'NEAREST_FREE_SLOT'
    ? `${suggestion.charger.code}, najbliższy wolny termin: ${range}`
    : `${suggestion.charger.code} (${suggestion.charger.location}), wolna w tym terminie: ${range}`;
}

export function SuggestionList({ suggestions, onPick }: SuggestionListProps) {
  if (suggestions.length === 0) return null;

  return (
    <div className="suggestions">
      <p>Możesz zamiast tego wybrać:</p>
      <ul>
        {suggestions.map((suggestion) => (
          <li key={`${suggestion.kind}-${suggestion.chargerId}-${suggestion.start}`}>
            <button type="button" className="suggestion" onClick={() => onPick(suggestion)}>
              {describe(suggestion)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
