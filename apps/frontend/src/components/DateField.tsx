import { useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { displayDate, isWithin, maskDate, parseDate } from '../lib/dateField';

interface DateFieldProps {
  id: string;
  // A calendar date as YYYY-MM-DD; the field shows it as dd.mm.rr.
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
}

// A date typed as dd.mm.rr (dd.mm.rrrr is understood too), with a button for the calendar of the
// browser. The browser's own date field is not used for typing, as it shows the date in the order
// of the system, which here may be the American one.
export function DateField({ id, value, onChange, min, max, required }: DateFieldProps) {
  const { t } = useI18n();
  // What is being typed. Null: show the value, which is the case whenever the field is not focused.
  const [draft, setDraft] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const shown = draft ?? displayDate(value);
  const complete = draft !== null && /^\d{2}\.\d{2}\.(\d{2}|\d{4})$/.test(draft);
  const parsed = complete ? parseDate(draft) : null;
  const problem =
    complete && parsed === null
      ? 'date.invalid'
      : parsed && !isWithin(parsed, min, max)
        ? 'date.outOfRange'
        : null;

  const handleChange = (text: string) => {
    const masked = maskDate(text);
    setDraft(masked);
    const iso = parseDate(masked);
    // A date outside the range is passed on as well: the field only points out that it is outside,
    // and the screen that owns the date decides what to do about it.
    if (iso) onChange(iso);
  };

  return (
    <div className="date-field">
      <div className="date-field__row">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={t('date.placeholder')}
          value={shown}
          required={required}
          maxLength={10}
          aria-invalid={problem !== null}
          aria-describedby={problem ? `${id}-problem` : undefined}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={() => setDraft(null)}
        />
        <button
          type="button"
          className="secondary date-field__pick"
          aria-label={t('date.pick')}
          onClick={() => picker.current?.showPicker?.()}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
            focusable="false"
          >
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
        </button>
        <input
          ref={picker}
          type="date"
          className="date-field__native"
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          min={min}
          max={max}
          onChange={(event) => {
            if (event.target.value) {
              setDraft(null);
              onChange(event.target.value);
            }
          }}
        />
      </div>
      {problem && (
        <small id={`${id}-problem`} className="date-field__problem">
          {t(problem, { min: min ? displayDate(min) : '', max: max ? displayDate(max) : '' })}
        </small>
      )}
    </div>
  );
}
