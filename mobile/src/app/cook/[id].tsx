import { useTranslation } from 'react-i18next';

import { Placeholder } from '@/components/Placeholder';

/** Stands in for "v3 · Cocinar" until it's built. */
export default function Screen() {
  const { t } = useTranslation();
  return <Placeholder title={t('screens.cook')} back />;
}
