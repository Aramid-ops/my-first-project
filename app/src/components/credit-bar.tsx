// 💳 Կրեդիտի սահմանաչափ (SPEC §83). «Սահմանաչափ · պարտք · մնացել է» + գույնով գիծ (🟢 <80%, 🟠 80–100%, 🔴 անցել է)
// Երևում է գնորդին/պահեստին (պահեստում՝ պահեստապետ/տնօրեն) և մատակարարին։ Արգելքը՝ միայն եթե մատակարարը միացրել է
import { t } from '@/lib/i18n';
import { Text, View } from 'react-native';

import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

/** adding՝ զամբյուղի գումարը (ցույց տալու, թե որքան կմնա) */
export function CreditBar({ shopId, firmId, adding = 0 }: { shopId: string; firmId: string; adding?: number }) {
  const { credit } = useStore();
  const c = (credit ?? []).find((x) => x.shopId === shopId && x.firmId === firmId);
  if (!c) return null;
  const used = c.used + adding;
  // 0 սահմանաչափ (միայն կանխավճար)՝ ցանկացած պարտք = գերազանցում
  const share = c.limit > 0 ? used / c.limit : used > 0 ? 2 : 0;
  const tone = share > 1 ? colors.warnText : share >= 0.8 ? colors.accent : colors.primary;
  const left = c.limit - used;
  return (
    <View style={{ gap: 4 }}>
      <Text style={[styles.muted, { fontSize: 13 }]}>
        {t('Սահմանաչափ՝ {sum}', { sum: formatAmd(c.limit) })} · {adding ? t('այս պատվերով՝ ') : t('օգտագործված՝ ')}{formatAmd(Math.max(0, used))} ·{' '}
        <Text style={{ color: tone, fontWeight: '400' }}>{left >= 0 ? t('մնացել է՝ {sum}', { sum: formatAmd(left) }) : t('🔴 գերազանցված է՝ {sum}', { sum: formatAmd(-left) })}</Text>
      </Text>
      <View style={{ height: 6, borderRadius: radius.sm, backgroundColor: colors.border, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(100, Math.max(0, share * 100))}%`, height: 6, backgroundColor: tone }} />
      </View>
      {left < 0 && c.block ? <Text style={{ color: colors.warnText, fontSize: 13 }}>{t('🔴 Սահմանաչափը լրացել է. վճարեք կամ կապվեք մատակարարի հետ')}</Text> : null}
    </View>
  );
}
