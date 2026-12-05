import { en } from './en';
import { pl, type MessageKey, type Messages } from './pl';

export type Language = 'pl' | 'en';
export const LANGUAGES: readonly Language[] = ['pl', 'en'];
export const DEFAULT_LANGUAGE: Language = 'pl';

const DICTIONARIES: Record<Language, Messages> = { pl, en };

export type Params = Record<string, string | number>;
export type Translate = (key: MessageKey, params?: Params) => string;

// Fills `{name}` placeholders. An unknown placeholder is left visible rather than hidden.
function fill(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

export function translatorFor(language: Language): Translate {
  const dictionary = DICTIONARIES[language];
  return (key, params) => fill(dictionary[key], params);
}

// The locale used for names of weekdays and months.
export function localeFor(language: Language): string {
  return language === 'pl' ? 'pl-PL' : 'en-GB';
}
