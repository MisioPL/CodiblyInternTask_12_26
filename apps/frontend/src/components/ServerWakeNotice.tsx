import { useEnergyMix } from '../api/energy';
import { useI18n } from '../i18n/I18nContext';
import { useDelayedFlag } from '../lib/useDelayedFlag';

// The free hosting (and the free database) sleep when idle. When the first request is still
// pending after a few seconds, the page says why instead of looking broken.
export const WAKE_NOTICE_DELAY_MS = 4000;

export function ServerWakeNotice() {
  const { t } = useI18n();
  const { isPending } = useEnergyMix();
  const slow = useDelayedFlag(isPending, WAKE_NOTICE_DELAY_MS);

  if (!slow) return null;
  return (
    <p className="wake-notice" role="status">
      {t('wake.notice')}
    </p>
  );
}
