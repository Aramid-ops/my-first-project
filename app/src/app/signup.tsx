// Գրանցում (SPEC §39–41). Քայլ 1՝ «Ո՞վ եք», քայլ 2՝ միայն նվազագույնը + մուտքի տվյալներ։
// ՀՎՀՀ, նկար, վարորդական կարգեր և այլն՝ հետո («բարեխիղճ օղակի» ցանկ)։ Հրավերի հղումով (?code=)՝ միանգամից քայլ 2։
//   🏪 Գնորդ — տեսակ, ցուցանակի անուն (կամ ֆիրմայի/ԱՁ-ի անուն), հասցե [Երևան → թաղամաս] / [Մարզ → քաղաք]
//   👔 Մենեջեր — թաղամասեր; ֆիրմա ցանկից (ղեկավարը հաստատում է), նոր, կամ «ինքնուրույն եմ»
//   🏢 Ֆիրմա — անուն (կարող է «վերցնել» մենեջերների ստեղծածը)
//   🚗 Վարորդ, 🧮 Հաշվետար — միայն անուն և հեռախոս
//   🔑 Ֆիրմայի աշխատող — հրավերի կոդ (48 ժամ)
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { CategorySelect, suggestCategory } from '@/components/category-select';
import { categories } from '@/lib/categories';
import { districts, regions } from '@/lib/districts';
import { currentPoint, type Point } from '@/lib/geo';
import { authError, isValidPhone, normalizePhone } from '@/lib/rules';
import { startsWithWord } from '@/lib/search';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { StatusBar } from 'expo-status-bar';
import { AuthTitle, GhostButton, LangPill, OrLine } from '@/components/auth-kit';
import { Button, Card, Chips, Field, MultiChips, Screen, styles, Title } from '@/lib/ui';
import { AddressField } from '@/components/address-field';
import { useStore } from '@/lib/store';

type Kind = 'shop' | 'manager' | 'firm' | 'driver' | 'accountant' | 'employee';
type PubFirm = { id: string; name: string; category: string | null; status: string };

const kinds = (): { value: Kind; icon: string; label: string; hint: string }[] => [
  { value: 'shop', icon: '🛒', label: t('Գնորդ'), hint: t('խանութ, սուպերմարկետ, ռեստորան, սրճարան, ճաշարան, ընկերություն և այլն') },
  { value: 'manager', icon: '👔', label: t('Մատակարար (մենեջեր)'), hint: t('կարող եմ լինել առանց ֆիրմայի') },
  { value: 'firm', icon: '🏢', label: t('Ֆիրմա'), hint: t('ղեկավար, թիմ, գծեր') },
  { value: 'driver', icon: '🚗', label: t('Վարորդ'), hint: t('աշխատավայրը՝ հետո') },
  { value: 'accountant', icon: '🧮', label: t('Հաշվետար'), hint: t('ազատ մասնագետ') },
  { value: 'employee', icon: '🔑', label: t('Ֆիրմայի աշխատող'), hint: t('հրավերի կոդով') },
];
const shopKinds = ['Խանութ', 'Սուպերմարկետ', 'Ռեստորան', 'Սրճարան', 'Ճաշարան', 'Ընկերություն', 'Այլ'];   // §147. գնորդի տեսակը (տվյալ, ոչ դեր)

const emailOk = (e: string) => /^\S+@\S+\.\S+$/.test(e);

export default function SignUp() {
  useStore(); // §205. թեմա/լեզու փոխելիս՝ վերանկարվի
  // §154. mgr՝ մենեջերի հրավերի հղումից (գնորդը գրանցվելիս՝ միանալու հայտ այդ մենեջերին)
  const { code: linkCode, dcode, mgr } = useLocalSearchParams<{ code?: string; dcode?: string; mgr?: string }>();
  // 👑 Տնօրենի կոդով (§63)՝ միանգամից «Ֆիրմա», մենեջերի ֆիրման ընտրված
  const [kind, setKind] = useState<Kind | null>(linkCode ? 'employee' : dcode ? 'firm' : mgr ? 'shop' : null);
  const [dFirm, setDFirm] = useState<{ firm_id: string; name: string } | null | undefined>(dcode ? undefined : null);
  const [point, setPoint] = useState<Point | null>(null);
  const [locating, setLocating] = useState(false);
  const [f, setF] = useState({
    name: '', phone: '', email: '', password: '',
    shop_kind: '', shop_name: '', legal_name: '', region: '', city: '', district: '', address: '',
    firm_id: '', firm_name: '', category: '', tax_id: '', firm_address: '', firm_phone: '', code: (linkCode ?? '').replace(/\D/g, '').slice(0, 6),
  });
  const [noName, setNoName] = useState(false);
  const [inYerevan, setInYerevan] = useState(true);
  const [solo, setSolo] = useState(false);
  const [areas, setAreas] = useState<string[]>([]);
  const [firms, setFirms] = useState<PubFirm[]>([]);
  const [firmQuery, setFirmQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sentTo, setSentTo] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  // §131. հասցեն՝ ցանկից (Photon). ընտրվածի տեքստը, որ խմբագրելիս տեղը չմնա սխալ
  const [picked, setPicked] = useState('');
  // §131. կոդով՝ «Բարև, Անի». անունը (և հեռախոսը) հրավերից, նորից չենք հարցնում
  const [invite, setInvite] = useState<{ name: string; firm: string; role: string; has_phone: boolean } | null>(null);
  useEffect(() => {
    if (kind !== 'employee' || f.code.length !== 6) return;
    let on = true;
    supabase.rpc('invite_preview', { p_code: f.code }).then(({ data }) => { if (on) setInvite((data as typeof invite) ?? null); });
    return () => { on = false; };
  }, [kind, f.code]);
  const inv = kind === 'employee' && f.code.length === 6 ? invite : null;

  useEffect(() => {
    if (!dcode) return;
    supabase.rpc('director_code_firm', { p_code: dcode }).then(({ data }) => {
      const x = ((data ?? []) as { firm_id: string; name: string }[])[0] ?? null;
      setDFirm(x);
      if (x) setF((y) => ({ ...y, firm_id: x.firm_id, firm_name: x.name }));
    });
  }, [dcode]);

  useEffect(() => {
    supabase.rpc('public_firms').then(({ data }) => setFirms((data ?? []) as PubFirm[]));
  }, []);

  const chosenFirm = firms.find((x) => x.id === f.firm_id);
  const account = !inv && !f.name.trim() ? t('Լրացրեք ձեր անունը') : !inv?.has_phone && !isValidPhone(f.phone) ? t('Հեռախոսը սխալ է (օր.՝ +374 77 123456)') : !emailOk(f.email) ? t('Լրացրեք էլ. փոստը') : f.password.length < 8 ? t('Գաղտնաբառը՝ առնվազն 8 նիշ') : null;
  const problem = !kind
    ? t('Ընտրեք, թե ով եք')
    : kind === 'employee' ? (f.code.length !== 6 ? t('Գրեք 6-նիշ կոդը') : account)
    : kind === 'shop'
      ? (!f.shop_kind ? t('Ընտրեք տեսակը') : noName ? (!f.legal_name.trim() ? t('Գրեք ֆիրմայի կամ ԱՁ-ի անունը') : null) : !f.shop_name.trim() ? t('Գրեք ցուցանակի անունը') : null)
        ?? (inYerevan ? (!f.district ? t('Ընտրեք թաղամասը') : null) : !f.region || !f.city.trim() ? t('Ընտրեք մարզը և գրեք քաղաքը') : null)
        ?? (!f.address.trim() ? t('Գրեք փողոցը և տունը') : account)
    : kind === 'manager' ? (areas.length === 0 ? t('Ընտրեք, որտեղ եք աշխատում') : !solo && !f.firm_id && !f.firm_name.trim() ? t('Ընտրեք կամ գրեք ֆիրման, կամ նշեք «ինքնուրույն եմ»') : account)
    : kind === 'firm' ? (!f.firm_name.trim() ? t('Լրացրեք ֆիրմայի անունը')
      : dFirm ? (f.tax_id.replace(/\D/g, '').length !== 8 ? t('ՀՎՀՀ-ն՝ 8 թիվ') : f.firm_address.trim().length < 3 ? t('Գրեք ֆիրմայի հասցեն') : !isValidPhone(f.firm_phone) ? t('Գրեք ֆիրմային պատկանող հեռախոսը') : account)
      : account)
    : account;

  const metadata = () => {
    const phone = normalizePhone(f.phone);
    switch (kind) {
      case 'shop':
        return {
          kind, shop_kind: f.shop_kind, name: noName ? '' : f.shop_name.trim(), legal_name: noName ? f.legal_name.trim() : '',
          city: inYerevan ? 'Երևան' : `${f.city.trim()}, ${f.region}`, district: inYerevan ? f.district : f.region, address: f.address.trim(),
          phone, email: f.email, contact_person: f.name, lat: point?.lat ?? null, lng: point?.lng ?? null, mgr: mgr ?? null,
        };
      case 'manager':
        return { kind, name: f.name, phone, firm_id: solo ? null : f.firm_id || null, firm_name: solo ? '' : f.firm_name, category: f.category, districts: areas };
      case 'firm':
        return dFirm
          ? { kind, name: f.name, phone, firm_id: dFirm.firm_id, firm_name: f.firm_name.trim(), legal_name: f.firm_name.trim(), tax_id: f.tax_id.replace(/\D/g, ''),
              address: f.firm_address.trim(), firm_phone: normalizePhone(f.firm_phone), via: 'director_code' }
          : { kind, name: f.name, phone, firm_id: f.firm_id || null, firm_name: f.firm_name, legal_name: f.firm_name, category: f.category };
      case 'employee':
        return { kind, code: f.code, name: inv ? '' : f.name, phone: inv?.has_phone ? '' : phone };
      default:
        return { kind, name: f.name, phone };
    }
  };

  const firmOptions = firms
    .filter((x) => (kind === 'firm' ? x.status === 'unclaimed' : true))
    .filter((x) => !firmQuery.trim() || startsWithWord(x.name, firmQuery))
    .slice(0, 5);

  // ── Քայլ 1. Ո՞վ եք ── (§196. բորդո, ինչպես մուտքը)
  if (!kind) {
    return (
      <Screen bg={colors.dark}>
        <StatusBar style="light" />
        <ScrollView contentContainerStyle={{ gap: 14, paddingVertical: 24 }}>
          <LangPill />
          <AuthTitle title={t("Ո՞վ եք")} sub={t("Քայլ 1 / 2 · մնացածը կլրացնեք հետո")} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {kinds().map((k) => (
              <Pressable key={k.value} accessibilityRole="button" accessibilityLabel={k.label} onPress={() => { setKind(k.value); setMsg(null); }}
                style={({ pressed }) => ({ width: '48%', flexGrow: 1, minHeight: 104, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', borderRadius: 22, padding: 14, gap: 4, opacity: pressed ? 0.7 : 1 })}>
                <Text style={{ fontSize: 24 }}>{k.icon}</Text>
                <Text style={{ color: '#FFFFFF', fontSize: 16 }}>{k.label}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 13, fontWeight: '300' }}>{k.hint}</Text>
              </Pressable>
            ))}
          </View>
          <OrLine />
          <GhostButton label={t("Արդեն ունեմ հաշիվ · Մուտք")} onPress={() => router.replace('/')} />
        </ScrollView>
      </Screen>
    );
  }

  const k = kinds().find((x) => x.value === kind)!;
  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {!linkCode && !dcode ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => setKind(null)} hitSlop={12}>
              <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
            </Pressable>
          ) : null}
          <Title sub={t("Քայլ 2 / 2 · միայն նվազագույնը")}>{`${k.icon} ${k.label}`}</Title>
        </View>

        {kind === 'employee' ? (
          <Card style={{ gap: 12 }}>
            <Text style={styles.muted}>{t('Կոդը (կամ հղումը) տալիս է ձեր ղեկավարը. այն որոշում է ֆիրման և ձեր բաժինը։ Գործում է 48 ժամ։')}</Text>
            <Field label={t("Հրավերի կոդ")} value={f.code} onChangeText={(v) => set('code')(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder={t("6 նիշ")} />
            {inv ? (
              <View style={{ backgroundColor: colors.primarySoft, borderRadius: 14, padding: 12 }}>
                <Text style={[styles.strong, { fontSize: 17 }]}>👋 Բարև, {inv.name}</Text>
                <Text style={styles.muted}>{inv.firm} · {inv.role}</Text>
                <Text style={styles.muted}>{inv.has_phone ? t('Անունը և հեռախոսը՝ հրավերից') : t('Անունը՝ հրավերից')}</Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        {kind === 'shop' ? (
          <>
            <Card style={{ gap: 12 }}>
              <Text style={styles.muted}>{t('Տեսակ')}</Text>
              <Chips options={shopKinds.map((x) => ({ value: x, label: t(x) }))} value={f.shop_kind} onChange={set('shop_kind')} />
              {!noName ? <Field label={t("Ի՞նչ է գրված ձեր ցուցանակին")} value={f.shop_name} onChangeText={set('shop_name')} placeholder={t("օր.՝ Կետ")} /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <Text style={[styles.body, { flex: 1 }]}>{t('Անուն / ցուցանակ չունենք')}</Text>
                <Switch value={noName} onValueChange={setNoName} accessibilityLabel={t("Անուն չունենք")} />
              </View>
              {noName ? <Field label={t("Ձեր ֆիրմայի կամ ԱՁ-ի անունը")} value={f.legal_name} onChangeText={set('legal_name')} placeholder={t("օր.՝ ԱՁ Արամ Պետրոսյան")} /> : null}
            </Card>
            <Card style={{ gap: 12 }}>
              <Text style={styles.muted}>{t('Հասցե')}</Text>
              <Chips options={[{ value: 'y', label: t('Երևան') }, { value: 'm', label: t('Մարզ') }]} value={inYerevan ? 'y' : 'm'} onChange={(v) => setInYerevan(v === 'y')} />
              {inYerevan ? (
                <>
                  <Text style={styles.muted}>{t('Թաղամաս')}</Text>
                  <Chips options={districts.map((d) => ({ value: d, label: t(d) }))} value={f.district} onChange={set('district')} />
                </>
              ) : (
                <>
                  <Text style={styles.muted}>{t('Մարզ')}</Text>
                  <Chips options={regions.map((d) => ({ value: d, label: t(d) }))} value={f.region} onChange={set('region')} />
                  <Field label={t("Քաղաք / գյուղ")} value={f.city} onChangeText={set('city')} placeholder={t("օր.՝ Վանաձոր")} />
                </>
              )}
              <AddressField value={f.address} picked={!!picked && picked === f.address}
                onChangeText={(v) => { if (picked) { setPicked(''); setPoint(null); } set('address')(v); }}
                onPick={(a) => {
                  setPicked(a.address);
                  setPoint({ lat: a.lat, lng: a.lng });
                  setInYerevan(!!a.district);
                  setF((x) => ({ ...x, address: a.address, district: a.district ?? x.district, city: a.district ? x.city : a.city, region: a.region ?? x.region }));
                }} />
              {picked && picked === f.address ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={[styles.body, { flex: 1 }]}>{point ? t('📍 Տեղը նշված է ✓') : t('📍 Եթե հիմա տեղում եք՝ նշեք տեղը')}</Text>
                <Button kind="outline" label={locating ? t('Որոշվում է…') : point ? t('Թարմացնել') : t('Ես այստեղ եմ')} disabled={locating}
                  onPress={async () => { setLocating(true); setPoint(await currentPoint()); setLocating(false); }} />
              </View>}
            </Card>
          </>
        ) : null}

        {kind === 'manager' ? (
          <Card style={{ gap: 12 }}>
            <Text style={styles.muted}>{t('Որտե՞ղ եք աշխատում (կարելի է մի քանիսը)')}</Text>
            <MultiChips options={[...districts, ...regions]} value={areas} onChange={setAreas} />
          </Card>
        ) : null}

        {dcode ? (
          <Card style={{ gap: 12 }}>
            {dFirm === undefined ? <Text style={styles.muted}>{t('Ստուգում ենք կոդը…')}</Text> : null}
            {dFirm === null ? <Text style={{ color: colors.warnText }}>{t('Տնօրենի կոդը սխալ է կամ ժամկետն անցել է. խնդրեք մենեջերից նորը')}</Text> : null}
            {dFirm ? (
              <>
                <Text style={styles.strong}>👑 Տնօրեն՝ «{dFirm.name}»</Text>
                <Text style={styles.muted}>{t('Լրացրեք ֆիրմայի տվյալները. մենք կստուգենք 24 ժամում, և ֆիրման կստանա «✓ Ստուգված» նշանը։')}</Text>
                <Field label={t("Ֆիրմայի անունը")} value={f.firm_name} onChangeText={set('firm_name')} />
                <Field label={t("ՀՎՀՀ")} value={f.tax_id} onChangeText={(v) => set('tax_id')(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" />
                <Field label={t("Ֆիրմայի հասցեն")} value={f.firm_address} onChangeText={set('firm_address')} />
                <Field label={t("Ֆիրմային պատկանող հեռախոս")} value={f.firm_phone} onChangeText={set('firm_phone')} keyboardType="phone-pad" />
              </>
            ) : null}
          </Card>
        ) : null}

        {(kind === 'manager' || kind === 'firm') && !dcode ? (
          <Card style={{ gap: 12 }}>
            {kind === 'manager' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <Text style={[styles.body, { flex: 1 }]}>{t('Ֆիրմա չունեմ, ինքնուրույն եմ')}</Text>
                <Switch value={solo} onValueChange={setSolo} accessibilityLabel={t("Ինքնուրույն եմ")} />
              </View>
            ) : null}
            {!solo ? (
              <>
                <Field label={kind === 'manager' ? t('Ո՞ր ֆիրմայում եք աշխատում') : t('Ֆիրմայի անուն')} value={f.firm_name} placeholder={t("Սկսեք գրել անունը")}
                  onChangeText={(v) => { setF((x) => ({ ...x, firm_name: v, firm_id: '' })); setFirmQuery(v); }} />
                {chosenFirm ? (
                  <Text style={{ color: colors.primaryText, fontWeight: '400' }}>
                    ✓ {chosenFirm.name}{kind === 'manager' && chosenFirm.status !== 'unclaimed' ? t(' · ղեկավարը կստանա ձեր հայտը և կհաստատի') : ''}
                  </Text>
                ) : firmQuery.trim() && firmOptions.length ? (
                  <View style={{ gap: 6 }}>
                    <Text style={styles.muted}>{kind === 'manager' ? t('Ձեր ֆիրման ցուցակում է՞ սեղմեք') : t('Ձեր մենեջերներն արդեն գրանցե՞լ են ֆիրման. սեղմեք')}</Text>
                    {firmOptions.map((x) => (
                      <Pressable key={x.id} accessibilityRole="button" onPress={() => setF((y) => ({ ...y, firm_id: x.id, firm_name: x.name }))}
                        style={{ minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, paddingHorizontal: 14, justifyContent: 'center' }}>
                        <Text style={styles.body}>{x.name}{x.category ? <Text style={styles.muted}> · {x.category}</Text> : null}</Text>
                      </Pressable>
                    ))}
                    <Text style={styles.muted}>Եթե ցուցակում չկա՝ կստեղծվի նոր ֆիրմա «{f.firm_name.trim()}» անունով</Text>
                  </View>
                ) : null}
                {kind === 'manager' && !f.firm_id ? (
                  <View style={{ gap: 4 }}>
                    <Text style={styles.muted}>{t('Ինչ եք մատակարարում (մեկ կամ մի քանի)')}</Text>
                    <CategorySelect multi value={f.category ? f.category.split('; ') : []} onChange={(v) => setF((y) => ({ ...y, category: v.join('; ') }))}
                      suggest={suggestCategory(f.firm_name, categories)} />
                    <Text style={[styles.muted, { fontSize: 12 }]}>{t('Չգտա՞ք ձերը՝ ընտրեք «Այլ», և մենք կավելացնենք նոր կատեգորիա')}</Text>
                  </View>
                ) : null}
              </>
            ) : null}
            {kind === 'firm' ? <Text style={styles.muted}>{t('ՀՎՀՀ, պահեստ, առաքման տարածք՝ գրանցվելուց հետո։')}</Text> : null}
          </Card>
        ) : null}

        <Card style={{ gap: 12 }}>
          {inv ? null : <Field label={kind === 'shop' ? t('Ձեր անունը (կոնտակտային անձ)') : t('Ձեր անունը')} value={f.name} onChangeText={set('name')} autoComplete="name" placeholder={t("օր.՝ Անի")} />}
          {inv?.has_phone ? null : <Field label={t("Հեռախոս")} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />}
          <Field label={t("Էլ. փոստ (մուտքի համար)")} value={f.email} onChangeText={set('email')} keyboardType="email-address" />
          <Field label={t("Գաղտնաբառ")} value={f.password} onChangeText={set('password')} secure autoComplete="new-password" placeholder={t("առնվազն 8 նիշ")} />
        </Card>

        {msg ? <Text style={{ color: msg.ok ? colors.primary : colors.warnText, textAlign: 'center' }}>{msg.text}</Text> : null}
        {sentTo ? (
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={async () => {
            setBusy(true);
            const { error } = await supabase.auth.resend({ type: 'signup', email: sentTo });
            setBusy(false);
            setMsg(error ? { ok: false, text: authError(error) } : { ok: true, text: `✓ Նամակը կրկին ուղարկվեց՝ ${sentTo}` });
          }}>
            <Text style={{ textAlign: 'center', color: colors.primaryText, fontWeight: '400', paddingVertical: 8 }}>{t('📩 Նամակը չե՞կավ. ուղարկել կրկին')}</Text>
          </Pressable>
        ) : null}
        {problem && (f.email || f.name) ? <Text style={[styles.muted, { textAlign: 'center' }]}>{problem}</Text> : null}
        <Button
          label={busy ? t('Գրանցում…') : t('Ավարտել գրանցումը')}
          disabled={busy || !!problem}
          onPress={async () => {
            setBusy(true);
            if (kind === 'employee') {
              const { data: ok } = await supabase.rpc('check_invite_code', { p_code: f.code });
              if (!ok) {
                setBusy(false);
                setMsg({ ok: false, text: t('Կոդը սխալ է կամ ժամկետն անցել է (48 ժամ). խնդրեք ղեկավարից նորը') });
                return;
              }
            }
            const { data: res, error } = await supabase.auth.signUp({ email: f.email.trim(), password: f.password, options: { data: metadata() } });
            setBusy(false);
            if (error) setMsg({ ok: false, text: authError(error) });
            // §169. հաստատումը միացված լինելիս Supabase-ը զբաղված փոստի դեպքում սխալ չի տալիս, այլ դատարկ identities
            else if (res.user && !res.user.identities?.length) setMsg({ ok: false, text: authError({ message: 'already registered' }) });
            else if (!res.session) { setSentTo(f.email.trim()); setMsg({ ok: true, text: t('📩 Գրեթե պատրաստ է. բացեք նամակը և հաստատեք փոստը (ստուգեք նաև Spam-ը), հետո մուտք գործեք') }); }
            else router.replace('/');
          }}
        />
      </ScrollView>
    </Screen>
  );
}
