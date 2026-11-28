import { useTranslation } from 'react-i18next';

import { Placeholder } from '@/components/Placeholder';

export default function Screen() {
  const { t } = useTranslation();
  return <Placeholder title={t('tabs.shopping')} />;
}
