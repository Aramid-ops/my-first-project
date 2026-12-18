// §162. Live շուկայի մասեր՝ քարտ, ձևեր, հետաքրքրվածներ (առանձնացված market.tsx-ից)

import { t } from '@/lib/i18n';
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { colorFor } from '@/lib/mappers';
import { pickAndUpload } from '@/lib/media';
import { formatDayTime } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Chips, Logo, styles } from '@/lib/ui';


export type Req = {
  id: string; text: string; category: string | null; price_hint: number | null; created_at: string; shop_name: string | null; district: string | null; hidden?: boolean;
  phone: string | null; mine: boolean; my_offer: string | null; offers: number; qty: number | null; unit: string | null; blocked: boolean; photo_url: string | null; shop_logo: string | null;
  /** §209. գնորդը նույնականացված է (ՀՎՀՀ…) */
  verified?: boolean;
};
export type Deal = {
  id: string; firm_id: string | null; firm_name: string; firm_logo: string | null; text: string; category: string | null; price: number | null; created_at: string;
  employee_name: string | null; phone: string | null; mine: boolean; interested: boolean; interests: number | null; qty: number | null; unit: string | null; audience: 'all' | 'clients'; photo_url: string | null;
};

export type Tab = 'wants' | 'offers';

// Մուգ ժապավենի գույները. կանաչ՝ պահանջարկ, բորդո՝ առաջարկ
export const BG = '#11151C';
export const MUTED = '#AEB6BF';
export const tone = {
  wants: { glow: 'rgba(34,142,92,0.22)', acc: '#5FD39A', btn: '#228E5C' },
  offers: { glow: 'rgba(122,35,56,0.32)', acc: '#E8A0B0', btn: '#8C2F45' },
};
const units = ['հատ', 'կգ', 'լ', 'տուփ', 'արկղ', 'բլոկ'];
export const HINT_KEY = 'matakarar.liveHint';

/** «հենց հիմա», «5 ր առաջ», «2 ժ առաջ», հետո՝ ամսաթիվ */
export function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return t('հենց հիմա');
  if (m < 60) return t('{m} ր առաջ', { m });
  if (m < 24 * 60) return t('{a} ժ առաջ', { a: Math.round(m / 60) });
  return formatDayTime(iso);
}

export function Glow({ color }: { color: string }) {
  const blob = (size: number, pos: object) => (
    <View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color }, pos]} />
  );
  return (
    <>
      {blob(420, { top: -220, left: -200 })}
      {blob(300, { top: -150, left: -130 })}
      {blob(380, { bottom: -200, right: -190 })}
      {blob(260, { bottom: -130, right: -120 })}
    </>
  );
}

export type Key = { label: string; onPress: () => void; main?: boolean };
export function Card(p: {
  emoji: string; photo: string | null; box: { b: string; s: string } | null; kind: string; title: string; meta: string; tab: Tab;
  extra?: ReactNode; keys: Key[]; who: { name: string; sub: string; logo: string | null; id: string }; onWho?: () => void; onCall?: () => void;
}) {
  const tn = tone[p.tab];
  const c = colorFor(p.who.id);
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 16 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
      {/* Նկար կամ ապրանքի նշանը լուսավոր շրջանում */}
      <View style={{ alignSelf: 'center', width: 190, height: 190, borderRadius: 95, borderWidth: 5, borderColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 160, height: 160, borderRadius: 80, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', shadowColor: tn.btn, shadowOpacity: 0.8, shadowRadius: 30 }}>
          {p.photo ? <Image source={{ uri: p.photo }} style={{ width: 160, height: 160 }} contentFit="cover" accessibilityLabel={p.title} /> : <Text style={{ fontSize: 76 }}>{p.emoji}</Text>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        {p.box ? (
          <View style={{ minWidth: 76, height: 76, paddingHorizontal: 8, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '400' }}>{p.box.b}</Text>
            <Text style={{ color: MUTED, fontSize: 11 }}>{p.box.s}</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: tn.acc, fontWeight: '400', fontSize: 12 }}>{p.kind}</Text>
          <Text style={{ color: '#fff', fontSize: 25, fontWeight: '400' }} numberOfLines={3}>{p.title}</Text>
        </View>
      </View>
      {p.meta ? <Text style={{ color: MUTED, fontSize: 13, textAlign: 'center' }}>{p.meta}</Text> : null}
      {p.extra}
      {p.keys.length ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {p.keys.map((k) => (
            <Pressable key={k.label} accessibilityRole="button" onPress={k.onPress}
              style={{ flex: 1, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, backgroundColor: k.main ? tn.btn : '#262D36', borderBottomWidth: 4, borderBottomColor: 'rgba(0,0,0,0.35)' }}>
              <Text style={{ color: '#fff', fontWeight: '400', fontSize: 15 }} numberOfLines={1}>{k.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {/* Ով է */}
      <Pressable disabled={!p.onWho} onPress={p.onWho} accessibilityRole={p.onWho ? 'button' : undefined}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
        <Logo name={p.who.name} uri={p.who.logo ?? undefined} bg={c.bg} fg={c.fg} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '400' }} numberOfLines={1}>{p.who.name}</Text>
          {p.who.sub ? <Text style={{ color: MUTED, fontSize: 12 }} numberOfLines={1}>{p.who.sub}</Text> : null}
        </View>
        {p.onCall ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Զանգել")} onPress={p.onCall} hitSlop={8} style={{ padding: 6 }}>
            <Text style={{ fontSize: 20 }}>📞</Text>
          </Pressable>
        ) : null}
        {p.onWho ? <Text style={{ color: MUTED, fontSize: 20 }}>›</Text> : null}
      </Pressable>
    </ScrollView>
  );
}

const field = () => ({ minHeight: 48, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 16, backgroundColor: colors.card, color: colors.text }) as const;

export function PostForm({ isShop, folder, onSubmit }: {
  isShop: boolean; folder: string;
  onSubmit: (row: { text: string; qty: number | null; unit: string | null; price: number | null; photo: string | null; audience: 'all' | 'clients'; hidden: boolean }) => Promise<string | null>;
}) {
  const [text, setText] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState<string>('հատ');
  const [price, setPrice] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [audience, setAudience] = useState<'all' | 'clients'>('all');
  // §74. 🙈 Թաքցնել անունս. մյուսները տեսնում են միայն թաղամասը / ոլորտը
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const send = async () => {
    const txt = text.trim();
    if (txt.length < 2) return setMsg(t('Գրեք ապրանքը'));
    const q = qty ? Number(qty.replace(',', '.')) : null;
    if (q !== null && !(q > 0)) return setMsg(t('Քանակը պետք է լինի 0-ից մեծ թիվ'));
    setBusy(true);
    const err = await onSubmit({ text: txt, qty: q, unit: q ? unit : null, price: price ? Number(price) : null, photo, audience, hidden });
    setBusy(false);
    setMsg(err);
  };
  return (
    <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
      <Text style={[styles.strong, { fontSize: 18 }]}>{isShop ? t('➕ Ի՞նչ եք ուզում') : t('➕ Ի՞նչ եք առաջարկում')}</Text>
      <TextInput value={text} onChangeText={setText} placeholder={isShop ? t('Օր.՝ Ձեթ արևածաղկի, 20 լ') : t('Օր.՝ Կարագ 82%, առաքում ամեն օր')} placeholderTextColor={colors.textMuted}
        accessibilityLabel={t("Ապրանքը")} autoFocus importantForAutofill="no" style={field()} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={qty} onChangeText={(v) => setQty(v.replace(/[^\d.,]/g, ''))} placeholder={t("Քանակ")} placeholderTextColor={colors.textMuted} keyboardType="decimal-pad"
          accessibilityLabel={t("Քանակ")} importantForAutofill="no" style={[field(), { flex: 1 }]} />
        <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ''))} placeholder={`${isShop ? t('Ցանկալի գին') : t('Գին')}, ֏/${t(unit)}`} placeholderTextColor={colors.textMuted}
          keyboardType="number-pad" accessibilityLabel={t("Գին")} importantForAutofill="no" style={[field(), { flex: 1.3 }]} />
      </View>
      <Chips options={units.map((u) => ({ value: u, label: t(u) }))} value={unit} onChange={setUnit} />
      {!isShop ? (
        <Chips options={[{ value: 'all', label: t('🌍 Բոլոր գնորդներին') }, { value: 'clients', label: t('🤝 Միայն իմ հաճախորդներին') }]} value={audience} onChange={setAudience} />
      ) : null}
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: hidden }} onPress={() => setHidden(!hidden)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: radius.md, borderWidth: 1, borderColor: hidden ? colors.primary : colors.borderStrong, backgroundColor: hidden ? colors.primarySoft : colors.card }}>
        <Text style={{ fontSize: 18 }}>{hidden ? '🙈' : '👁'}</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.strong, { fontSize: 14 }]}>{hidden ? t('✓ Անունս թաքնված է') : t('Թաքցնել անունս')}</Text>
          <Text style={styles.muted}>{t('{a}. չաթում էլ՝ մինչև «🤝 Համագործակցել»', { a: isShop ? t('կերևա միայն թաղամասը') : t('կերևա միայն ոլորտը') })}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={async () => { const r = await pickAndUpload(folder); if (r.error) setMsg(r.error); if (r.url) setPhoto(r.url); }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: colors.card }}>
        {photo ? <Image source={{ uri: photo }} style={{ width: 40, height: 40, borderRadius: 10 }} contentFit="cover" /> : null}
        <Text style={[styles.body, { flex: 1 }]}>{photo ? t('📷 Նկարը կա · փոխել') : t('📷 Ավելացնել նկար (ըստ ցանկության)')}</Text>
        {photo ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Հանել նկարը")} onPress={() => setPhoto(null)} hitSlop={8}>
            <Text style={{ color: colors.textMuted, fontSize: 18 }}>✕</Text>
          </Pressable>
        ) : null}
      </Pressable>
      <Text style={styles.muted}>{t('Նկար չլինելու դեպքում կերևա ապրանքի նշանը (🥚, 🥩…)։ Կատեգորիան ընտրվում է ինքնաշխատ։')}</Text>
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <Button label={busy ? t('Հրապարակվում է…') : t('📣 Հրապարակել')} disabled={busy} onPress={send} />
    </ScrollView>
  );
}

export function OfferForm({ req, onSubmit }: { req: Req; onSubmit: (text: string, price: number | null) => Promise<string | null> }) {
  const [text, setText] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <View style={{ gap: 10 }}>
      <Text style={[styles.strong, { fontSize: 18 }]}>{t('🏷 Առաջարկ՝ «{a}»', { a: req.text })}</Text>
      <TextInput value={text} onChangeText={setText} placeholder={t("Օր.՝ Ունենք, առաքում վաղը")} placeholderTextColor={colors.textMuted} multiline autoFocus
        accessibilityLabel={t("Ձեր առաջարկը")} importantForAutofill="no" style={[field(), { minHeight: 80, paddingVertical: 10, textAlignVertical: 'top' }]} />
      <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ''))} placeholder={`${t('Գին')}, ֏${req.unit ? `/${t(req.unit ?? '')}` : ''} (${t('ըստ ցանկ.')})`} placeholderTextColor={colors.textMuted}
        keyboardType="number-pad" accessibilityLabel={t("Առաջարկի գինը")} importantForAutofill="no" style={field()} />
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <Button label={busy ? t('Ուղարկվում է…') : t('Ուղարկել')} disabled={busy || !text.trim()}
        onPress={async () => { setBusy(true); setMsg(await onSubmit(text.trim(), price ? Number(price) : null)); setBusy(false); }} />
    </View>
  );
}

export function WhoList({ deal }: { deal: Deal }) {
  const [who, setWho] = useState<{ shop_id: string; name: string; district: string | null; phone: string | null }[] | null>(null);
  useEffect(() => {
    supabase.rpc('deal_interested_shops', { p_deal: deal.id }).then(({ data }) => setWho((data ?? []) as NonNullable<typeof who>));
  }, [deal.id]);
  return (
    <View style={{ gap: 8 }}>
      <Text style={[styles.strong, { fontSize: 18 }]}>{t('🙋 Հետաքրքրված են՝ «{a}»', { a: deal.text })}</Text>
      {who === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
      {who && !who.length ? <Text style={styles.muted}>{t('Դեռ ոչ ոք')}</Text> : null}
      {(who ?? []).map((w) => (
        <View key={w.shop_id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 6 }}>
          <Text style={[styles.body, { flex: 1 }]}>{w.name}{w.district ? ` · ${w.district}` : ''}</Text>
          {w.phone ? (
            <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${w.phone}`)} hitSlop={8}>
              <Text style={{ color: colors.primaryText, fontWeight: '400' }}>📞 {w.phone}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}
