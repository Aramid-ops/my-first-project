// SPEC §141. ⛔ Ադմինը սահմանափակել է գնորդը (shops.blocked_until). պատվեր տալ չի կարող, տեսնում է պատճառը և ժամկետը
import { t } from '@/lib/i18n';
import { Text, View } from 'react-native';

import { colors, radius } from '@/lib/theme';
import type { Shop } from '@/lib/types';
import { styles } from '@/lib/ui';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('ru-RU');

const isShopBlocked = (s?: Shop) => !!s?.blockedUntil && new Date(s.blockedUntil).getTime() > Date.now();

export function ShopBlocked({ shop }: { shop?: Shop }) {
  if (!shop || !isShopBlocked(shop)) return null;
  const forever = new Date(shop.blockedUntil!).getFullYear() > 2090;
  return (
    <View style={{ backgroundColor: colors.warnBg, borderRadius: radius.lg, padding: 14, gap: 4, marginBottom: 8 }}>
      <Text style={[styles.strong, { color: colors.warnText }]}>{t('⛔ Ձեր հաշիվը ժամանակավորապես սահմանափակված է')}{forever ? '' : t(' մինչև {d}', { d: fmt(shop.blockedUntil!) })}</Text>
      {shop.blockedNote ? <Text style={styles.body}>{t('Պատճառը՝ {x}', { x: shop.blockedNote })}</Text> : null}
      <Text style={styles.muted}>{t('Այս ընթացքում պատվեր տալ հնարավոր չէ։ Հարցերի համար՝ գրեք «Մատակարար»-ին։')}</Text>
    </View>
  );
}
