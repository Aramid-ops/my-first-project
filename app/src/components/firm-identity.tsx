// §209. 🏢 Ֆիրմայի (գնորդի) նույնականացման ձևը. «Ես» էջում և մատակարարին առաջին հայտն ուղարկելիս։
// ✅՝ ամեն լրացված դաշտի կողքին, «Պահել»՝ երբ բոլոր պարտադիր դաշտերը լրացված են (նույնը, ինչ բազայի «Ստուգված» կետերը)։
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { AddressField } from '@/components/address-field';
import { thin } from '@/components/thin';
import { districts } from '@/lib/districts';
import { currentPoint } from '@/lib/geo';
import { pickAndUpload } from '@/lib/media';
import { isValidPhone, normalizePhone } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Button, Card, Chips, Field, ShopLogo, styles } from '@/lib/ui';

const ok = (b: boolean) => (b ? ' ✅' : '');
const emailOk = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim());
/** Ֆիրմայի նույնականացման պարտադիր դաշտերը (նույնը, ինչ բազայի «Ստուգված» կետերը) */
export const firmDone = (x: { tax_id: string; legal_name: string; address: string; phone: string; email: string }) =>
  /^\d{8}$/.test(x.tax_id) && !!x.legal_name.trim() && !!x.address.trim() && isValidPhone(x.phone) && emailOk(x.email);

/** ✏️ ֆիրմայի նույնականացման ձևը (նորեկի մոտ՝ միանգամից բաց, հետո՝ «Փոխել»-ից) */
export function ShopForm({ onDone, onCancel }: { onDone?: () => void; onCancel?: () => void }) {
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
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [locating, setLocating] = useState(false);
  // §131. ցանկից ընտրված հասցեի տեղը (պահվում է «Պահել»-ով)
  const [pick, setPick] = useState<{ address: string; lat: number; lng: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  if (!shop) return null;
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  return (
      <>
        <Card style={{ ...thin(), gap: 12 }}>
          <Text style={styles.muted}>{t('ՀՎՀՀ-ն պետք է մատակարարին ֆակտուրայի համար։ Ֆիրմայի հեռախոսն ու փոստը՝ ֆիրմային պատկանող (ոչ անձնական). աշխատողները փոխվում են, իսկ դրանք մնում են։')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <ShopLogo name={shop.name} uri={shop.logoUrl} size={56} />
            <Text style={[styles.body, { flex: 1 }]}>{shop.logoUrl ? t('Լոգո') + ' ✅' : t('Նկար կամ լոգո')}{'\n'}<Text style={styles.muted}>{t('ոչ պարտադիր · երևում է մատակարարներին և վարորդին')}</Text></Text>
            <Button
              kind="outline"
              label={uploading ? t('Բեռնվում է…') : shop.logoUrl ? t('Փոխել') : t('Ավելացնել')}
              disabled={uploading}
              onPress={async () => {
                setUploading(true);
                const r = await pickAndUpload(`shop/${shop.id}`);
                setUploading(false);
                if (r.error) return setMsg({ ok: false, text: r.error });
                if (r.url) { const err = await updateShop({ logo_url: r.url }); setMsg(err ? { ok: false, text: err } : { ok: true, text: t('Նկարը պահված է ✓') }); }
              }}
            />
          </View>
          <Field label={t("Ցուցանակի անուն") + ok(!!f.name.trim())} value={f.name} onChangeText={set('name')} />
          <Field label={t("Իրավաբանական անվանում") + ok(!!f.legal_name.trim())} value={f.legal_name} onChangeText={set('legal_name')} />
          <Field label={t("ՀՎՀՀ") + ok(/^\d{8}$/.test(f.tax_id))} value={f.tax_id} onChangeText={(v) => set('tax_id')(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" />
          <Text style={styles.muted}>{t('Թաղամաս')}</Text>
          <Chips options={districts.map((d) => ({ value: d, label: t(d) }))} value={f.district} onChange={set('district')} />
          <Text style={styles.muted}>{t('Հասցե') + ok(!!f.address.trim())}</Text>
          <AddressField value={f.address} picked={pick?.address === f.address} onChangeText={(v) => { setPick(null); set('address')(v); }}
            onPick={(a) => { setPick({ address: a.address, lat: a.lat, lng: a.lng }); setF((x) => ({ ...x, address: a.address, district: a.district ?? x.district })); }} />
          {/* Տեղը քարտեզի վրա՝ մոտակա մատակարարներին գտնելու և վարորդի երթուղու համար */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={[styles.body, { flex: 1 }]}>{shop.addrCheckedAt ? t('📍 Տեղը ստուգված է առաքմամբ ✓') : shop.lat != null ? t('📍 Տեղը նշված է ✓') : t('📍 Տեղը քարտեզում (ոչ պարտադիր)')}</Text>
            <Button
              kind="outline"
              label={locating ? t('Որոշվում է…') : shop.lat != null ? t('Թարմացնել') : t('Նշել իմ տեղը')}
              disabled={locating}
              onPress={async () => {
                setLocating(true);
                const p = await currentPoint();
                setLocating(false);
                if (!p) return setMsg({ ok: false, text: t('Չհաջողվեց որոշել տեղը. թույլ տվեք տեղորոշումը և փորձեք տեղում') });
                const err = await updateShop({ lat: p.lat, lng: p.lng });
                setMsg(err ? { ok: false, text: err } : { ok: true, text: t('Տեղը պահված է ✓') });
              }}
            />
          </View>
          <Text style={styles.muted}>{t('Սեղմեք, երբ գտնվում եք տեղում (գնորդ, ռեստորան…)։')}</Text>
          <Field label={t("Ֆիրմայի հեռախոս") + ok(isValidPhone(f.phone))} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
          <Field label={t("Ֆիրմայի էլ. փոստ") + ok(emailOk(f.email))} value={f.email} onChangeText={set('email')} keyboardType="email-address" />
        </Card>
        {msg ? <Text style={{ color: msg.ok ? colors.primary : colors.warnText, textAlign: 'center' }}>{msg.text}</Text> : null}
        {!firmDone(f) || !f.name.trim() ? <Text style={[styles.muted, { textAlign: 'center' }]}>{t('«Պահել»-ը կբացվի, երբ բոլոր պարտադիր դաշտերը ✅ լինեն')}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
        {onCancel ? <Button kind="outline" label={t("Չեղարկել")} onPress={onCancel} style={{ flex: 1 }} /> : null}
        <Button
          style={{ flex: 1 }}
          label={t("Պահել")}
          disabled={!firmDone(f) || !f.name.trim()}
          onPress={async () => {
            const err = await updateShop({ ...f, email: f.email.trim(), ...(pick?.address === f.address ? { lat: pick.lat, lng: pick.lng } : {}), phone: normalizePhone(f.phone) });
            if (err) setMsg({ ok: false, text: err }); else if (onDone) onDone(); else setMsg({ ok: true, text: t('✓ Ֆիրման նույնականացված է') });
          }}
        />
        </View>
      </>
  );
}
