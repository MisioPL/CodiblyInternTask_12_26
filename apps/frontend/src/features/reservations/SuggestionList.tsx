import type { Suggestion } from '../../api/types';
import { useI18n } from '../../i18n/I18nContext';
import type { Translate } from '../../i18n/translate';
import { formatWindowRange } from '../../lib/format';
import { useTimeZone } from '../../lib/timeZoneContext';

interface SuggestionListProps {
  suggestions: Suggestion[];
  onPick: (suggestion: Suggestion) => void;
}

function describe(suggestion: Suggestion, timeZone: string, locale: string, t: Translate): string {
  const range = formatWindowRange(suggestion.start, suggestion.end, timeZone, locale);
  const { code, location } = suggestion.charger;
  return suggestion.kind === 'NEAREST_FREE_SLOT'
    ? t('reservation.suggestionNearest', { code, range })
    : t('reservation.suggestionOther', { code, location, range });
}

export function SuggestionList({ suggestions, onPick }: SuggestionListProps) {
  const { timeZone } = useTimeZone();
  const { t, locale } = useI18n();
  if (suggestions.length === 0) return null;

  return (
    <div className="suggestions">
      <p>{t('reservation.suggestionsIntro')}</p>
      <ul>
        {suggestions.map((suggestion) => (
          <li key={`${suggestion.kind}-${suggestion.chargerId}-${suggestion.start}`}>
            <button type="button" className="suggestion" onClick={() => onPick(suggestion)}>
              {describe(suggestion, timeZone, locale, t)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
