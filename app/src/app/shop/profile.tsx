// Իմ տվյալները. այն, ինչ մատակարարը տեսնում է միանալու հայտում և «Բոլոր գնորդները» ցուցակում
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';

import { districts } from '@/lib/districts';
import { currentPoint } from '@/lib/geo';
import { isValidPhone, normalizePhone } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { RowCard } from '@/components/home-kit';
import { DangerZone } from '@/components/danger-zone';
import { MyCodes } from '@/components/my-code';
import { DataSheet } from '@/components/my-data';
import { ThemeSwitch } from '@/components/theme-switch';
import { ScoreCardView } from '@/components/score';
import { pickAndUpload } from '@/lib/media';
import { colors } from '@/lib/theme';
import { Button, Card, Chips, Field, Screen, ShopLogo, styles } from '@/lib/ui';
import { head, PageHead, thin } from '@/components/thin';
import { AddressField } from '@/components/address-field';

/** ✏️ գնորդի տվյալների ձևը (բացվում է «Իմ տվյալները» պատուհանում «Փոխել»-ից հետո) */
function ShopForm({ onDone }: { onDone: () => void }) {
  const { session, shops, updateShop } = useStore();
  const shop = session?.kind === 'shop' ? shops.find((s) => s.id === session.shopId) : undefined;
  const [f, setF] = useState({
    name: shop?.name ?? '',
    legal_name: shop?.legalName ?? '',
    tax_id: shop?.taxId ?? '',
    district: shop?.district ?? '',
    address: shop?.address ?? '',
    phone: shop?.phone ?? '',
    email: shop?.email ?? '',
    contact_person: shop?.contactPerson ?? '',
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [locating, setLocating] = useState(false);
  // §131. ցանկից ընտրված հասցեի տեղը (պահվում է «Պահել»-ով)
  const [pick, setPick] = useState<{ address: string; lat: number; lng: number } | null>(null);
  if (!shop) return null;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const phoneBad = f.phone.replace(/\D/g, '').length > 3 && !isValidPhone(f.phone);

  return (
      <>
        <Card style={{ ...thin(), gap: 12 }}>
          <Text style={styles.muted}>Մատակարարները տեսնում են սրանք միանալու հայտում և «Բոլոր գնորդները» ցուցակում</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <ShopLogo name={shop.name} uri={shop.logoUrl} size={56} />
            <Text style={[styles.body, { flex: 1 }]}>{shop.logoUrl ? 'Լոգո' : 'Նկար կամ լոգո'}{'\n'}<Text style={styles.muted}>Երևում է մատակարարներին և վարորդին</Text></Text>
            <Button
              kind="outline"
              label={shop.logoUrl ? 'Փոխել' : 'Ավելացնել'}
              onPress={async () => {
                const r = await pickAndUpload(`shop/${shop.id}`);
                if (r.error) return setMsg({ ok: false, text: r.error });
                if (r.url) { const err = await updateShop({ logo_url: r.url }); setMsg(err ? { ok: false, text: err } : { ok: true, text: 'Նկարը պահված է ✓' }); }
              }}
            />
          </View>
          <Field label="Ցուցանակի անուն" value={f.name} onChangeText={set('name')} />
          <Field label="Իրավաբանական անվանում" value={f.legal_name} onChangeText={set('legal_name')} />
          <Field label="ՀՎՀՀ" value={f.tax_id} onChangeText={(v) => set('tax_id')(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" />
          <Text style={styles.muted}>Թաղամաս</Text>
          <Chips options={districts.map((d) => ({ value: d, label: d }))} value={f.district} onChange={set('district')} />
          <AddressField value={f.address} picked={pick?.address === f.address} onChangeText={(v) => { setPick(null); set('address')(v); }}
            onPick={(a) => { setPick({ address: a.address, lat: a.lat, lng: a.lng }); setF((x) => ({ ...x, address: a.address, district: a.district ?? x.district })); }} />
          {/* Տեղը քարտեզի վրա՝ մոտակա մատակարարներին գտնելու և վարորդի երթուղու համար */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={[styles.body, { flex: 1 }]}>{shop.addrCheckedAt ? '📍 Տեղը ստուգված է առաքմամբ ✓' : shop.lat != null ? '📍 Տեղը նշված է ✓' : '📍 Տեղը դեռ նշված չէ'}</Text>
            <Button
              kind="outline"
              label={locating ? 'Որոշվում է…' : shop.lat != null ? 'Թարմացնել' : 'Նշել իմ տեղը'}
              disabled={locating}
              onPress={async () => {
                setLocating(true);
                const p = await currentPoint();
                setLocating(false);
                if (!p) return setMsg({ ok: false, text: 'Չհաջողվեց որոշել տեղը. թույլ տվեք տեղորոշումը և փորձեք տեղում' });
                const err = await updateShop({ lat: p.lat, lng: p.lng });
                setMsg(err ? { ok: false, text: err } : { ok: true, text: 'Տեղը պահված է ✓' });
              }}
            />
          </View>
          <Text style={styles.muted}>Սեղմեք, երբ գտնվում եք տեղում (գնորդ, ռեստորան…)։</Text>
          <Field label="Հեռախոս" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
          <Field label="Էլ. փոստ" value={f.email} onChangeText={set('email')} keyboardType="email-address" />
          <Field label="Կոնտակտային անձ" value={f.contact_person} onChangeText={set('contact_person')} autoComplete="name" />
        </Card>
        {msg ? <Text style={{ color: msg.ok ? colors.primary : colors.warnText, textAlign: 'center' }}>{msg.text}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="outline" label="Չեղարկել" onPress={onDone} style={{ flex: 1 }} />
        <Button
          style={{ flex: 1 }}
          label="Պահել"
          disabled={!/^\d{8}$/.test(f.tax_id) || !f.name || phoneBad}
          onPress={async () => {
            const err = await updateShop({ ...f, ...(pick?.address === f.address ? { lat: pick.lat, lng: pick.lng } : {}), phone: f.phone.replace(/\D/g, '').length > 3 ? normalizePhone(f.phone) : '' });
            if (err) setMsg({ ok: false, text: err }); else onDone();
          }}
        />
        </View>
      </>
  );
}

export default function ShopProfile() {
  const { session, shops, updateShop, signOut } = useStore();
  const shop = session?.kind === 'shop' ? shops.find((s) => s.id === session.shopId) : undefined;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!shop) return <Redirect href="/" />;

  return (
    <Screen>
      <PageHead title="Ես" />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        {/* §194. «Իմ տվյալները»՝ փոքր քարտ, սեղմելիս՝ պատուհան (կարդալու ռեժիմ → ✏️ Փոխել) */}
        <DataSheet title="Իմ տվյալները" name={shop.name} login
          line={[shop.district, shop.address, shop.phone].filter(Boolean).join(' · ')}
          avatar={<ShopLogo name={shop.name} uri={shop.logoUrl} size={48} />}
          incomplete={!/^\d{8}$/.test(shop.taxId ?? '') || !shop.address}
          rows={[
            ['Ցուցանակի անուն', shop.name],
            ['Իրավաբանական անվանում', shop.legalName],
            ['ՀՎՀՀ', shop.taxId],
            ['Թաղամաս', shop.district],
            ['Հասցե', shop.address],
            ['Տեղը', shop.addrCheckedAt ? '📍 ստուգված է առաքմամբ ✓' : shop.lat != null ? '📍 նշված է ✓' : null],
            ['Հեռախոս', shop.phone],
            ['Էլ. փոստ', shop.email],
            ['Կոնտակտային անձ', shop.contactPerson],
          ]}
          edit={(done) => <ShopForm onDone={done} />} />
        <ScoreCardView key={`${shop.taxId}${shop.phone}${shop.lat}${shop.legalName}${shop.logoUrl}`} kind="shop" id={shop.id} />
        <MyCodes />
        <Card style={{ ...thin(), flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={head()}>Երևալ մատակարարներին</Text>
            <Text style={styles.muted}>Մատակարարները կտեսնեն ձեզ «Բոլոր գնորդները» ցուցակում և կարող են զանգել առաջարկով</Text>
          </View>
          <Switch
            value={shop.listed !== false}
            onValueChange={async (v) => {
              const err = await updateShop({ listed: v });
              if (err) setMsg({ ok: false, text: err });
            }}
          />
        </Card>
        {msg ? <Text style={{ color: colors.warnText, textAlign: 'center' }}>{msg.text}</Text> : null}
        <Card style={thin()}>
          <ThemeSwitch />
        </Card>
        <View style={{ marginTop: 12 }}><RowCard thin title="🚩 Բողոք / խնդիր" sub="ապրանքի կամ ծրագրի մասին՝ ադմինին" onPress={() => router.push('/complaints')} /></View>
        <View style={{ marginTop: 12 }}><RowCard thin title="💲 Գների փոփոխություններ" sub="ձեր գնած ապրանքների գները և զեղչերը" onPress={() => router.push('/shop/prices')} /></View>
        <View style={{ marginTop: 12 }}><RowCard thin title="🗄 Արխիվ" sub="թաքցվածը՝ վերականգնել կամ ջնջել" onPress={() => router.push('/archive')} /></View>
        <DangerZone />
        <Button kind="outline" label="Դուրս գալ" onPress={() => { signOut(); router.replace('/'); }} />
      </ScrollView>
    </Screen>
  );
}
