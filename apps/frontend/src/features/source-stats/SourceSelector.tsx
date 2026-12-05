import type { Fuel } from '../../api/types';
import { SourceChips } from '../../components/SourceChips';
import { useI18n } from '../../i18n/I18nContext';
import { FUEL_ORDER } from '../../lib/sources';

interface SourceSelectorProps {
  value: Fuel[];
  onChange: (fuels: Fuel[]) => void;
}

export function SourceSelector({ value, onChange }: SourceSelectorProps) {
  const { t } = useI18n();

  return <SourceChips legend={t('stats.source')} options={FUEL_ORDER} selected={value} onChange={onChange} />;
}
