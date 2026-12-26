import type { Masjid } from '@/data/contract';
import { useLocale } from '@/i18n';

/** The Arabic name in Arabic, where there is one. */
export function useMasjidName() {
  const { language } = useLocale();
  return (m: Pick<Masjid, 'name' | 'nameAr'>) => (language === 'ar' && m.nameAr) || m.name;
}
