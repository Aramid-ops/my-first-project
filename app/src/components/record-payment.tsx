// SPEC §173. ➕ Ֆիրման ինքն է գրանցում ստացված վճարումը (միանգամից հաստատված, գնորդին՝ ծանուցում)
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { formatAmd } from '@/lib/rules';
import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Field, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

type ShopOpt = { id: string; name: string; debt: number };
const METHODS = [
  { value: 'transfer', label: '🏦 Փոխանցում' },
  { value: 'cash_manager', label: '💵 Կանխիկ' },
  { value: 'cash_driver', label: '🚚 Կանխիկ վարորդին' },
] as const;

export function RecordPayment({ shops, fixed }: { shops: ShopOpt[]; fixed?: boolean }) {
  const { reload } = useStore();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<ShopOpt | null>(fixed ? shops[0] ?? null : null);
  const [q, setQ] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<(typeof METHODS)[number]['value']>('transfer');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!shops.length) return null;
  if (!open) return <Button kind="outline" label="➕ Գրանցել ստացված վճարում" onPress={() => { setOpen(true); setMsg(null); }} />;

  const save = async () => {
    if (!pick) return;
    setBusy(true);
    const { error } = await supabase.rpc('firm_record_payment', { p_shop: pick.id, p_amount: Number(amount), p_method: method, p_note: note });
    setBusy(false);
    if (error) return setMsg(error.message);
    setMsg(`✓ Գրանցված է՝ ${pick.name}, ${formatAmd(Number(amount))}`);
    setAmount(''); setNote(''); if (!fixed) setPick(null);
    reload();
  };
  const list = shops.filter((x) => !q.trim() || matches(x.name, q)).slice(0, 8);
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;

  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={head()}>➕ Ստացված վճարում</Text>
        <Pressable accessibilityRole="button" onPress={() => setOpen(false)} hitSlop={8}><Text style={{ color: colors.textMuted, fontSize: 18 }}>✕</Text></Pressable>
      </View>
      {pick ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.strong}>{pick.name}</Text>
            <Text style={styles.muted}>{pick.debt > 0 ? `պարտք՝ ${formatAmd(pick.debt)}` : 'պարտք չունի'}</Text>
          </View>
          {fixed ? null : <Pressable accessibilityRole="button" onPress={() => setPick(null)} hitSlop={8}><Text style={{ color: colors.primaryText, fontWeight: '700' }}>Փոխել</Text></Pressable>}
        </View>
      ) : (
        <>
          <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Գնորդ" placeholder="🔎 Ո՞ր գնորդից" value={q} onChangeText={setQ} style={input} />
          {list.map((x) => (
            <Pressable key={x.id} accessibilityRole="button" onPress={() => { setPick(x); setAmount(x.debt > 0 ? String(Math.round(x.debt)) : ''); }}
              style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={styles.body} numberOfLines={1}>{x.name}</Text>
              <Text style={styles.muted}>{x.debt > 0 ? formatAmd(x.debt) : ''}</Text>
            </Pressable>
          ))}
        </>
      )}
      {pick ? (
        <>
          <Field label="Գումար, ֏" value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ''))} keyboardType="number-pad" />
          <Chips options={METHODS.map((m) => ({ ...m }))} value={method} onChange={setMethod} />
          <Field label="Նշում (ըստ ցանկության)" value={note} onChangeText={setNote} placeholder="օր.՝ Ֆակտուրա № 125" />
          <Button kind="dark" label={busy ? 'Գրանցվում է…' : '✓ Գրանցել'} disabled={busy || !(Number(amount) > 0)} onPress={save} />
        </>
      ) : null}
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
    </Card>
  );
}
