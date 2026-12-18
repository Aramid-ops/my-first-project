// Մատակարարի էջ (դեռ միացած չեմ). տվյալներ, տեսականի ընդհանուր գներով և «Միանալ» հայտ
import { t } from '@/lib/i18n';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { PriceTag, ProductPhoto } from '@/components/product-photo';
import { offPct } from '@/lib/prices';
import { BadgeLine, HeartMark } from '@/components/score';
import { formatAmd } from '@/lib/rules';
import { useHealthy, useScoreCard } from '@/lib/scores';
import { ShopForm } from '@/components/firm-identity';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Logo, Pill, Screen, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

type Item = { id: string; sku: string | null; name: string; image_url: string | null; unit: string; pack_note: string | null; in_stock: boolean; price: number; old_price: number };

export default function FirmProfile() {
  const { id, p: hitId } = useLocalSearchParams<{ id: string; p?: string }>();
  const { session, firms, links, requestJoin } = useStore();
  const [items, setItems] = useState<Item[] | null>(null);
  const healthy = useHealthy();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // §209. առաջին հայտից առաջ՝ ֆիրմայի նույնականացում (ՀՎՀՀ՝ ֆակտուրայի համար), նույն տեղում
  const card = useScoreCard('shop', session?.kind === 'shop' ? session.shopId : undefined);
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    supabase.rpc('firm_assortment', { p_firm: id }).then(({ data }) => setItems((data ?? []) as Item[]));
  }, [id]);
  if (session?.kind !== 'shop') return <Redirect href="/" />;
  const f = firms.find((x) => x.id === id);
  if (!f) return null;
  const st = links.find((l) => l.shopId === session.shopId && l.firmId === f.id)?.status;
  if (st === 'active') return <Redirect href={`/shop/supplier/${f.id}`} />;

  const rows: [string, string | undefined][] = [
    [t('Մատակարարում է'), f.categories?.length ? f.categories.map((c) => t(c)).join(', ') : undefined],
    [t('Առաքում է'), f.serviceAreas?.length ? f.serviceAreas.join(', ') : undefined],
    [t('Իրավաբանական անվանում'), f.legalName],
    [t('ՀՎՀՀ'), f.taxId],
    [t('Հասցե'), [f.district, f.address].filter(Boolean).join(', ') || undefined],
    [t('Նվազագույն պատվեր'), f.minOrderAmount ? formatAmd(f.minOrderAmount) : undefined],
  ];

  // §146. որոնումից եկած ապրանքը՝ վերևում, տակը՝ առաջարկի կոճակը
  const hit = hitId ? items?.find((x) => x.id === hitId) : undefined;
  const join = (
    <>
      {st === 'pending' ? (
        <Pill text={t("Հայտը ուղարկված է. մենեջերը կկապվի ձեզ հետ")} tone="info" />
      ) : ask ? (
        <>
          <Text style={styles.body}>{t('Մատակարարը ֆակտուրայի համար պետք է ձեր ֆիրմայի տվյալները։ Լրացրեք մեկ անգամ. հաջորդ մատակարարների համար այլևս չենք հարցնի։')}</Text>
          <ShopForm onCancel={() => setAsk(false)} onDone={async () => { setAsk(false); setMsg(await requestJoin(f.id)); }} />
        </>
      ) : (
        <Button
          label={busy ? t('Ուղարկվում է…') : t('📨 Ուղարկել համագործակցության առաջարկ')}
          disabled={busy}
          onPress={async () => {
            if (card && !card.verified) return setAsk(true);
            setBusy(true);
            setMsg(await requestJoin(f.id));
            setBusy(false);
          }}
        />
      )}
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <Text style={styles.muted}>{t('Մենեջերը կկապվի ձեզ հետ։ Հայտի հետ մատակարարը կտեսնի ձեր տվյալները (անվանում, ՀՎՀՀ, հասցե, հեռախոս)։ Միանալուց հետո կպատվիրեք ձեր գնով։')}</Text>
    </>
  );

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={56} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 22, fontWeight: '300', color: colors.text }} numberOfLines={2}>{f.name}</Text>
          {f.category ? <Text style={styles.muted}>{t(f.category)}</Text> : null}
          <BadgeLine kind="firm" id={f.id} />
        </View>
      </View>

      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        {hit ? (
          <>
            <Card style={{ ...thin(), gap: 8, borderColor: colors.primary }}>
              <Text style={{ fontSize: 12, fontWeight: '400', color: colors.primaryText }}>{t('🔍 Դուք փնտրում էիք')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {hit.image_url ? <ProductPhoto uri={hit.image_url} width={76} height={76} label={hit.name} off={offPct(Number(hit.price), Number(hit.old_price))} /> : null}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.strong}>{hit.name}</Text>
                  <Text style={styles.muted}>{t(hit.unit ?? '')}{hit.pack_note ? ` · ${hit.pack_note}` : ''}{hit.in_stock ? '' : t(' · Չկա')}</Text>
                  <View style={{ alignSelf: 'flex-start' }}><PriceTag price={Number(hit.price)} base={Number(hit.old_price)} /></View>
                </View>
              </View>
            </Card>
            {join}
          </>
        ) : null}
        {f.description ? <Text style={styles.body}>{f.description}</Text> : null}
        <Card style={{ ...thin(), gap: 8 }}>
          {rows.map(([k, v]) =>
            v ? (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Text style={styles.muted}>{k}</Text>
                <Text style={[styles.body, { flexShrink: 1, textAlign: 'right' }]}>{v}</Text>
              </View>
            ) : null,
          )}
          {f.phone ? (
            <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${f.phone}`)} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.muted}>{t('Հեռախոս')}</Text>
              <Text style={{ color: colors.primaryText, fontWeight: '400' }}>📞 {f.phone}</Text>
            </Pressable>
          ) : null}
          {rows.every(([, v]) => !v) && !f.phone ? <Text style={styles.muted}>{t('Մատակարարը դեռ չի լրացրել իր տվյալները')}</Text> : null}
        </Card>

        {hit ? null : join}

        <Text style={[head(), { marginTop: 4 }]}>{t('Տեսականի')}{items ? ` · ${items.length}` : ''}</Text>
        {items?.length === 0 ? <Text style={styles.muted}>{t('Ապրանքներ դեռ չկան')}</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {(items ?? []).map((p) => (
            <View key={p.id} style={[thin(), { padding: 12, width: '47%', flexGrow: 1, gap: 6, opacity: p.in_stock ? 1 : 0.55 }]}>
              {p.image_url ? (
                <ProductPhoto uri={p.image_url} width="100%" height={90} radius={radius.sm} label={p.name} off={offPct(Number(p.price), Number(p.old_price))} />
              ) : null}
              <Text style={styles.body} numberOfLines={3}>{p.name}{healthy.has(p.id) ? <> <HeartMark size={13} /></> : null}</Text>
              <View style={{ alignSelf: 'flex-start' }}><PriceTag price={Number(p.price)} base={Number(p.old_price)} suffix={` / ${t(p.unit ?? '')}`} /></View>
              <Text style={styles.muted}>
                {p.pack_note ?? ''}
                {p.in_stock ? '' : t(' · Չկա')}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
