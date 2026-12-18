// Ֆիրմայի պրոֆիլ (ղեկավար). ինչ ենք մատակարարում (կատեգորիաներ), որտեղ ենք առաքում ([Երևան] / [Մարզեր]), գրասենյակի հասցե, կոնտակտ։
// Կատեգորիաները և տարածքը համակարգը «հասկանում է». որոնում, «Մոտիկից», «Հետախույզ օգնական», «Փնտրում եմ մատակարար» ծանուցումներ
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { useState } from 'react';
import { Text } from 'react-native';

import { ALL_YEREVAN, districts, regions } from '@/lib/districts';
import { normalizePhone } from '@/lib/rules';
import { CategorySelect } from '@/components/category-select';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import type { Firm } from '@/lib/types';
import { Button, Chips, Field, MultiChips, styles } from '@/lib/ui';

export function FirmProfile({ firm }: { firm: Firm }) {
  const { products, updateFirm, categories } = useStore();
  const init = () => ({
    categories: firm.categories ?? [],
    areas: firm.serviceAreas ?? [],
    district: firm.district ?? '',
    street: firm.address ?? '',
    description: firm.description ?? '',
    phone: firm.phone ?? '',
    min: String(firm.minOrderAmount ?? 0),
  });
  const [f, setF] = useState(init);
  const [msg, setMsg] = useState<string | null>(null);
  const [areaTab, setAreaTab] = useState<'yvn' | 'reg'>((firm.serviceAreas ?? []).some((a) => regions.includes(a)) && !(firm.serviceAreas ?? []).some((a) => a === ALL_YEREVAN || districts.includes(a)) ? 'reg' : 'yvn');
  const [placeTab, setPlaceTab] = useState<'yvn' | 'reg'>(firm.district && regions.includes(firm.district) ? 'reg' : 'yvn');
  const [editPlace, setEditPlace] = useState(false);
  // Ապրանքներից առաջարկվող կատեգորիաները
  const fromProducts = [...new Set(products.filter((p) => p.firmId === firm.id && !p.archived && p.category && p.category !== 'Այլ').map((p) => p.category!))];
  const suggest = fromProducts.filter((c) => !f.categories.includes(c));
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });

  return (
    <>
      <Text style={head()}>{t('Ինչ ենք մատակարարում')}</Text>
      {suggest.length ? (
        <Text style={{ color: colors.primaryText }} onPress={() => set({ categories: [...f.categories, ...suggest] })}>
          {t('Ձեր ապրանքներից՝ {a} · ավելացնել →', { a: suggest.map((c) => t(c)).join(', ') })}
        </Text>
      ) : null}
      <CategorySelect multi value={f.categories.filter((c) => categories.includes(c))} onChange={(v) => set({ categories: v })} label={t("Կատեգորիաներ")} />

      <Text style={[styles.strong, { marginTop: 8 }]}>{t('Որտեղ ենք առաքում')}</Text>
      <Chips options={[{ value: 'yvn', label: t('Երևան') }, { value: 'reg', label: t('Մարզեր') }]} value={areaTab} onChange={setAreaTab} />
      {areaTab === 'yvn' ? (
        <>
          <MultiChips options={[ALL_YEREVAN]} value={f.areas} onChange={(v) => set({ areas: v })} />
          {!f.areas.includes(ALL_YEREVAN) ? <MultiChips options={districts} value={f.areas} onChange={(v) => set({ areas: v })} /> : null}
        </>
      ) : (
        <MultiChips options={regions} value={f.areas} onChange={(v) => set({ areas: v })} />
      )}
      <Text style={styles.muted}>{t('Ընտրված՝ {a}', { a: f.areas.length ? f.areas.join(', ') : t('դեռ ոչինչ') })}</Text>

      <Text style={[styles.strong, { marginTop: 8 }]}>{t('Գրասենյակի հասցե')}</Text>
      <Text style={styles.muted}>{t('Ցույց է տրվում գնորդներին։ Պահեստի տեղը (վարորդի կիլոմետրերի համար)՝ ներքևում «📍 Պահեստ»։')}</Text>
      {f.district && !editPlace ? (
        <Text style={styles.body}>
          📍 {f.district}{' '}
          <Text style={{ color: colors.primaryText, fontWeight: '400' }} onPress={() => setEditPlace(true)}>
            {t('· փոխել')}
          </Text>
        </Text>
      ) : (
        <>
          <Chips options={[{ value: 'yvn', label: t('Երևան') }, { value: 'reg', label: t('Մարզ') }]} value={placeTab} onChange={setPlaceTab} />
          <Chips
            options={(placeTab === 'yvn' ? districts : regions).map((d) => ({ value: d, label: t(d) }))}
            value={f.district}
            onChange={(v) => { set({ district: v }); setEditPlace(false); }}
          />
        </>
      )}
      <Field label={t("Փողոց, շենք")} value={f.street} onChangeText={(v) => set({ street: v })} autoComplete="off" />

      <Field label={t("Մեր մասին (ըստ ցանկության, օր.՝ ընտանեկան ֆերմա, 15 տարի)")} value={f.description} onChangeText={(v) => set({ description: v })} autoComplete="off" />
      <Field label={t("Հեռախոս")} value={f.phone} onChangeText={(v) => set({ phone: v })} keyboardType="phone-pad" />
      <Field label={t("Նվազագույն պատվեր, ֏")} value={f.min} onChangeText={(v) => set({ min: v.replace(/\D/g, '') })} keyboardType="number-pad" />
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primary : colors.warnText }}>{msg}</Text> : null}
      <Button
        label={t("Պահել")}
        onPress={async () => {
          const err = await updateFirm({
            categories: f.categories,
            category: f.categories.join(', ') || null,
            service_areas: f.areas.includes(ALL_YEREVAN) ? f.areas.filter((a) => !districts.includes(a)) : f.areas,
            district: f.district || null,
            address: f.street.trim() || null,
            description: f.description.trim() || null,
            phone: f.phone.replace(/\D/g, '').length > 3 ? normalizePhone(f.phone) : null,
            min_order_amount: Number(f.min || 0),
          });
          setMsg(err ?? t('✓ Պահված է'));
        }}
      />
    </>
  );
}
