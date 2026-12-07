import { useChargers } from '../api/reservations';
import { useI18n } from '../i18n/I18nContext';

// The code of a charger by its id ("EDI-01"). Until the chargers are loaded (or when the id is
// unknown) it is the word "charger" in the language in use, never a bare placeholder.
export function useChargerCode(): (chargerId: string) => string {
  const { t } = useI18n();
  const chargers = useChargers();
  return (chargerId) =>
    chargers.data?.find((charger) => charger.id === chargerId)?.code ?? t('availability.charger');
}
