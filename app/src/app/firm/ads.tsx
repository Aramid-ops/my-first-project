// SPEC §73, §140. 📣 Գովազդ. «Գովազդային միավոր» բալանս (1 ֏ = 1), լիցքավորում բանկով, ֆիրման ինքն է միացնում.
// 👁 ցուցադրում (ֆիրմա / կատեգորիա / ապրանք)՝ ամեն դիտման համար view_price, մինչև գումարը վերջանա (կանգնեցնել չկա);
// 🔔 ծանուցում՝ push_price ամեն ստացող գնորդի համար։ Կառավարում է ղեկավարը, առանց ղեկավարի՝ մենեջերը։
import { t } from '@/lib/i18n';
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { netOf, useAdSettings } from '@/lib/ads';
import { useCompany } from '@/lib/company';
import { pickAndUpload } from '@/lib/media';
import { firmHasAdmin, formatAmd } from '@/lib/rules';
import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, confirm, CopyRow, Field, Logo, Screen, styles, Title } from '@/lib/ui';
import {  head, thin, big } from '@/components/thin';
import { HelpBox } from '@/components/guide';

type Move = { id: string; delta: number; reason: 'activation' | 'topup' | 'ad' | 'star' | 'admin'; days: number | null; created_at: string };
type Topup = { id: string; amount: number; status: 'pending' | 'approved' | 'rejected'; created_at: string };
type Camp = {
  id: string; kind: 'show' | 'push'; target: Target; category: string | null; product_id: string | null; body: string | null;
  budget: number; spent: number; views: number; clicks: number; sent: number; status: 'active' | 'done' | 'blocked'; created_at: string;
};
type Kind = 'show' | 'push';
type Target = 'firm' | 'category' | 'product';

const reasonLabel: Record<Move['reason'], string> = { activation: '🏦 Ակտիվացում', topup: '🏦 Լիցքավորում', ad: '📣 Գովազդ', star: '⭐ Առաջադրում', admin: '🛡 «Մատակարար»-ից' };
const fmtDate = (d: string) => d.slice(0, 10).split('-').reverse().join('.');
/** միավորներ՝ «5 000 միավոր» */
const pts = (n: number) => t('{a} միավոր', { a: Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ') });
const digits = (v: string) => v.replace(/\D/g, '');

async function fetchAds(firmId: string) {
  const [{ data: b }, { data: m }, { data: t }, { data: c }] = await Promise.all([
    supabase.rpc('ad_balance', { p_firm: firmId }),
    supabase.from('ad_moves').select('id, delta, reason, days, created_at').eq('firm_id', firmId).order('created_at', { ascending: false }).limit(30),
    supabase.from('ad_topups').select('id, amount, status, created_at').eq('firm_id', firmId).order('created_at', { ascending: false }).limit(5),
    supabase.from('ad_campaigns').select('id, kind, target, category, product_id, body, budget, spent, views, clicks, sent, status, created_at').eq('firm_id', firmId).order('created_at', { ascending: false }).limit(20),
  ]);
  return { balance: Number(b ?? 0), moves: (m ?? []) as Move[], topups: (t ?? []) as Topup[], camps: (c ?? []) as Camp[] };
}

export default function Ads() {
  const { session, employees, firms, products } = useStore();
  const ads = useAdSettings();
  const company = useCompany();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const firm = me ? firms.find((f) => f.id === me.firmId) : undefined;
  const [balance, setBalance] = useState<number | null>(null);
  const [moves, setMoves] = useState<Move[]>([]);
  const [topups, setTopups] = useState<Topup[]>([]);
  const [camps, setCamps] = useState<Camp[]>([]);
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<Kind>('show');
  const [target, setTarget] = useState<Target>('firm');
  const [category, setCategory] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [pq, setPq] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [budget, setBudget] = useState('');
  const [daily, setDaily] = useState('');
  const [text, setText] = useState('');
  const [maxShops, setMaxShops] = useState('');
  const [preview, setPreview] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const firmId = firm?.id;

  const apply = (r: Awaited<ReturnType<typeof fetchAds>>) => {
    setBalance(r.balance);
    setMoves(r.moves);
    setTopups(r.topups);
    setCamps(r.camps);
  };
  const load = async () => { if (firmId) apply(await fetchAds(firmId)); };
  useEffect(() => {
    let live = true;
    if (firmId) fetchAds(firmId).then((r) => { if (live) apply(r); });
    return () => { live = false; };
  }, [firmId]);

  const canAds = !!me && !!firm && (me.role === 'admin' || (me.role === 'manager' && !firmHasAdmin(employees, firm)));
  if (!canAds || !firm) return <Redirect href="/" />;

  const mine = products.filter((p) => p.firmId === firm.id && !p.archived);
  const cats = [...new Set(mine.map((p) => p.category).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'hy'));
  const product = mine.find((p) => p.id === productId);
  const found = pq.trim() ? mine.filter((p) => matches(`${p.name} ${p.sku ?? ''}`, pq)).slice(0, 6) : [];
  const targetOk = target === 'firm' || (target === 'category' && !!category) || (target === 'product' && !!product);
  const shownImage = image ?? (target === 'product' ? product?.imageUrl : undefined) ?? firm.logoUrl;
  const sum = Number(budget) || 0;
  const minBudget = Math.max(1000, ads.view_price * 10);
  const pushCount = preview == null ? 0 : Math.min(preview, Number(maxShops) || preview);
  const pending = topups.find((t) => t.status === 'pending');
  const lastRejected = topups[0]?.status === 'rejected' ? topups[0] : null;
  const top = Number(amount) || 0;
  const titleOf = (c: Camp) => (c.target === 'firm' ? firm.name : c.target === 'category' ? `📂 ${c.category}` : `🏷 ${mine.find((p) => p.id === c.product_id)?.name ?? t('Ապրանք')}`);
  const ok = (m: string | null) => !!m && (m.startsWith('✓') || m.startsWith('⏳'));

  const done = async (error: { message: string } | null, okMsg: string) => {
    setBusy(false);
    setMsg(error ? error.message : okMsg);
    if (!error) {
      setBudget(''); setDaily(''); setText(''); setMaxShops(''); setImage(null); setPreview(null);
      load();
    }
  };
  const startShow = async () => {
    if (!(await confirm(t('Միացնելուց հետո գովազդը հնարավոր չէ կանգնեցնել։\n{a}՝ մոտ {b} դիտում։ Միացնե՞լ', { a: pts(sum), b: Math.floor(sum / ads.view_price) })))) return;
    setBusy(true);
    const { error } = await supabase.rpc('start_show_ad', {
      p_target: target, p_category: category, p_product: productId, p_image: image, p_budget: sum, p_daily: Number(daily) || null,
    });
    done(error, t('✓ Գովազդը միացված է'));
  };
  const checkPush = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('ad_push_preview', { p_target: target, p_category: category, p_product: productId });
    setBusy(false);
    if (error) return setMsg(error.message);
    setPreview(Number((data as { shops: number }[])?.[0]?.shops ?? 0));
  };
  const sendPush = async () => {
    if (!(await confirm(t('Ուղարկե՞լ {pushCount} գնորդի՝ {a}։ Ուղարկելուց հետո հետ կանչել հնարավոր չէ։', { pushCount, a: pts(pushCount * ads.push_price) })))) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('send_push_ad', { p_target: target, p_category: category, p_product: productId, p_text: text.trim(), p_max: Number(maxShops) || null });
    done(error, t('✓ Ուղարկված է {a} գնորդի', { a: data ?? '' }));
  };
  const topup = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('request_ad_topup', { p_amount: top });
    setBusy(false);
    setMsg(error ? error.message : t('⏳ Ստուգում ենք փոխանցումը (1–2 օր), կստանաք ծանուցում'));
    if (!error) setAmount('');
    load();
  };
  // թիրախը փոխվեց → ստացողների թիվը նորից
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPreview(null); };
  const pickImage = async () => {
    const r = await pickAndUpload(`firm/${firm.id}`);
    if (r.error) setMsg(r.error);
    if (r.url) setImage(r.url);
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={firm.name}>{t('📣 Գովազդ')}</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        <HelpBox id="ads" />
        {msg ? <Text style={{ color: ok(msg) ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}

        <Card style={{ ...thin(), gap: 6 }}>
          <Text style={styles.muted}>{t('📣 Գովազդային միավորներ')}</Text>
          <Text style={[styles.strong, { fontSize: 28 }]}>{balance == null ? '…' : pts(balance)}</Text>
          <Text style={styles.muted}>{t('1 ֏ = 1 միավոր։ Միավորները ծախսվում են միայն գովազդի վրա։')}</Text>
        </Card>

        <Card style={{ ...thin(), gap: 10 }}>
          <Text style={head()}>{t('Նոր գովազդ')}</Text>
          <Chips<Kind> value={kind} onChange={reset(setKind)} options={[
            { value: 'show', label: t('👁 Ցուցադրում'), hint: t('{a} / դիտում', { a: ads.view_price }) },
            { value: 'push', label: t('🔔 Ծանուցում'), hint: t('{a} / գնորդ', { a: ads.push_price }) },
          ]} />
          <Text style={styles.muted}>{kind === 'show'
            ? t('Երևում է Live շուկայում, «🔥 Առաջարկվող»-ում և որոնման մեջ։')
            : t('Առաջարկը կգա ծանուցումով այս ապրանքը գնող գնորդներին։')}</Text>

          <Text style={styles.muted}>{t('Ի՞նչ եք գովազդում')}</Text>
          <Chips<Target> value={target} onChange={reset(setTarget)} options={[
            { value: 'firm', label: t('🏢 Ամբողջ ֆիրման') },
            { value: 'category', label: t('📂 Կատեգորիա') },
            { value: 'product', label: t('🏷 Ապրանք') },
          ]} />
          {target === 'category' ? (
            cats.length ? <Chips value={category} onChange={reset(setCategory)} options={cats.map((c) => ({ value: c, label: t(c) }))} />
              : <Text style={{ color: colors.warnText }}>{t('Ձեր ապրանքներին կատեգորիա նշված չէ')}</Text>
          ) : null}
          {target === 'product' ? (
            <>
              {product ? <Text style={[styles.strong, { color: colors.primaryText }]}>✓ {product.name}</Text> : null}
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Որոնել ապրանք")} placeholder={t("Որոնել ձեր ապրանքը")} value={pq} onChangeText={setPq}
                style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text }} />
              {found.map((p) => (
                <Pressable key={p.id} accessibilityRole="button" onPress={() => { setProductId(p.id); setPq(''); setPreview(null); }} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Text style={styles.body}>{p.name}</Text>
                </Pressable>
              ))}
            </>
          ) : null}

          {kind === 'show' ? (
            <>
              <Text style={styles.muted}>{t('Նկար (Live շուկայի և քարտերի համար)')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {shownImage ? <Image source={{ uri: shownImage }} style={{ width: 72, height: 72, borderRadius: radius.md }} contentFit="cover" />
                  : <Logo name={firm.name} bg={firm.color.bg} fg={firm.color.fg} size={72} />}
                <Button kind="outline" label={t("📷 Այլ նկար")} onPress={pickImage} />
              </View>
              {image ? <Text style={styles.muted}>{t('📷 Ձեր ընտրած նկարը')}</Text>
                : target === 'product' && product?.imageUrl ? <Text style={[styles.muted, { color: colors.primaryText }]}>{t('✓ Ապրանքի նկարը')}</Text>
                : target === 'product' && product ? <Text style={[styles.muted, { color: colors.warnText }]}>{t('⚠️ Այս ապրանքը նկար չունի. ավելացրեք «🛒 Ապրանքներ»-ում կամ ընտրեք այլ նկար')}</Text> : null}
              <Field label={t('Գումար, միավոր (նվազագույնը {minBudget})', { minBudget })} value={budget} onChangeText={(v) => setBudget(digits(v))} keyboardType="number-pad" placeholder={t("օր.՝ 5000")} />
              {sum && ads.view_price ? <Text style={styles.muted}>{t('≈ {a} դիտում։ Գովազդը կերևա, մինչև գումարը վերջանա։', { a: Math.floor(sum / ads.view_price) })}</Text> : null}
              <Field label={t("Օրական սահման (ըստ ցանկության)")} value={daily} onChangeText={(v) => setDaily(digits(v))} keyboardType="number-pad" placeholder={t("օր.՝ 1000")} />
              <Button label={busy ? '…' : t('📣 Միացնել · {a}', { a: pts(sum) })} disabled={busy || !targetOk || sum < minBudget || balance == null || balance < sum} onPress={startShow} />
            </>
          ) : (
            <>
              <Field label={t('Առաջարկ ({a}/150)', { a: text.length })} value={text} onChangeText={(v) => setText(v.slice(0, 150))} placeholder={t("օր.՝ Այս շաբաթ պանիրը 10% զեղչով")} />
              {preview == null ? (
                <Button kind="outline" label={busy ? '…' : t('🔎 Քանի՞ գնորդ կստանա')} disabled={busy || !targetOk} onPress={checkPush} />
              ) : (
                <>
                  <Text style={head()}>{t('Կստանա {pushCount} գնորդ · {a}', { pushCount, a: pts(pushCount * ads.push_price) })}</Text>
                  {preview > 0 ? <Field label={t('Առավելագույնը քանի գնորդ (մինչև {preview})', { preview })} value={maxShops} onChangeText={(v) => setMaxShops(digits(v))} keyboardType="number-pad" placeholder={String(preview)} /> : null}
                  <Text style={[styles.muted, { fontSize: 13 }]}>{t('Գնորդը շաբաթը ստանում է ամենաշատը 2 գովազդ, ձեզանից՝ 1։')}</Text>
                  <Button label={busy ? '…' : t('🔔 Ուղարկել · {a}', { a: pts(pushCount * ads.push_price) })}
                    disabled={busy || !pushCount || text.trim().length < 5 || balance == null || balance < pushCount * ads.push_price} onPress={sendPush} />
                </>
              )}
            </>
          )}
          {balance != null && kind === 'show' && sum > balance ? <Text style={{ color: colors.warnText }}>{t('Միավորները բավարար չեն. լիցքավորեք ներքևում։')}</Text> : null}
        </Card>

        {camps.length ? <Text style={[styles.strong, { fontSize: 16 }]}>{t('Իմ գովազդները')}</Text> : null}
        {camps.map((c) => (
          <Card key={c.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Text style={[big(), { flex: 1 }]} numberOfLines={1}>{c.kind === 'show' ? '👁' : '🔔'} {titleOf(c)}</Text>
              <Text style={{ color: c.status === 'active' ? colors.primaryText : c.status === 'blocked' ? colors.warnText : colors.textMuted, fontWeight: '400' }}>
                {c.status === 'active' ? t('● Ակտիվ') : c.status === 'blocked' ? t('⛔ Արգելափակված') : t('✓ Ավարտված')}
              </Text>
            </View>
            {c.kind === 'show' ? (
              <Text style={styles.body}>{t('👁 {a} դիտում · 👆 {b} սեղմում · մնաց {c}', { a: c.views, b: c.clicks, c: pts(c.budget - c.spent) })}</Text>
            ) : (
              <>
                <Text style={styles.body}>💬 {c.body}</Text>
                <Text style={styles.body}>{t('🔔 {a} գնորդ · {b}', { a: c.sent, b: pts(c.spent) })}</Text>
              </>
            )}
            <Text style={styles.muted}>{fmtDate(c.created_at)}</Text>
          </Card>
        ))}

        <Card style={{ ...thin(), gap: 10 }}>
          <Text style={head()}>{t('Լիցքավորել')}</Text>
          {pending ? (
            <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('⏳ {a}՝ ստուգում ենք փոխանցումը (1–2 օր)։', { a: formatAmd(pending.amount) })}</Text>
          ) : (
            <>
              {lastRejected ? <Text style={{ color: colors.warnText }}>{t('Նախորդ փոխանցումը ({a}) չգտանք։ Ստուգեք կոդը և գումարը։', { a: formatAmd(lastRejected.amount) })}</Text> : null}
              <Text style={styles.body}>
                {t('Փոխանցեք գումարը մեր հաշվին (ֆիրմայի հաշվից, քարտից կամ տերմինալից)՝ նպատակում նշելով ֆիրմայի կոդը, հետո սեղմեք «Վճարել եմ»։ Ստուգելուց հետո կստանաք նույնքան միավոր։')}
                {ads.tax_pct ? ` ${t('Բալանսին կնստի հարկը ({n}%) հանած գումարը', { n: ads.tax_pct })}${top ? `՝ ${pts(netOf(top, ads.tax_pct))}` : ''}.` : ''}
              </Text>
              <Text style={[styles.muted, { fontSize: 13 }]}>{t('Ֆիրմայի հաշվից վճարելիս կստանաք հաշիվ-ապրանքագիր։')}</Text>
              <CopyRow label={t("Կոդ (նպատակ)")} value={firm.code ?? '—'} />
              {company.ready ? (
                <>
                  <CopyRow label={t("Ստացող")} value={company.name} />
                  {company.tax_id ? <CopyRow label={t("ՀՎՀՀ")} value={company.tax_id} /> : null}
                  <CopyRow label={t("Բանկ")} value={company.bank} />
                  <CopyRow label={t("Հաշիվ")} value={company.account} />
                </>
              ) : (
                <Text style={{ color: colors.warnText }}>{t('Մեր բանկային հաշվի տվյալները շուտով կավելացվեն (մանրամասները՝ ադմինից)։')}</Text>
              )}
              <Field label={t("Գումար, ֏")} value={amount} onChangeText={(v) => setAmount(digits(v))} keyboardType="number-pad" placeholder={t("օր.՝ 20000")} />
              <Button label={t("Վճարել եմ ✓")} disabled={busy || !company.ready || top < 1000} onPress={topup} />
            </>
          )}
        </Card>

        {moves.length ? (
          <Card style={{ ...thin(), gap: 8 }}>
            <Text style={head()}>{t('Պատմություն')}</Text>
            {moves.map((m) => (
              <View key={m.id} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]}>
                  {t(reasonLabel[m.reason])}
                  {m.days ? t(' · {a} օր', { a: m.days }) : ''}
                  <Text style={styles.muted}> · {fmtDate(m.created_at)}</Text>
                </Text>
                <Text style={{ fontWeight: '400', color: m.delta > 0 ? colors.primaryText : colors.text }}>{m.delta > 0 ? '+' : '−'}{pts(Math.abs(m.delta))}</Text>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
