// §219. «Իմ թաղամասերը». նշում է → «💾 Պահպանել» (առանց սեղմելու չի պահպանվում; առաջ ամեն սեղմում ամբողջ ցանկն էր ուղարկում, և արագ սեղմելիս կորչում էր)
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { districts } from '@/lib/districts';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button } from '@/lib/ui';

export function MyDistricts({ employeeId, saved }: { employeeId: string; saved: string[] }) {
  const { patch, sync } = useStore();
  const [draft, setDraft] = useState<string[]>(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = draft.length !== saved.length || draft.some((d) => !saved.includes(d));
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('set_my_districts', { p_districts: draft });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    patch((x) => ({ employees: x.employees.map((e) => (e.id === employeeId ? { ...e, districts: draft } : e)) }));
    setMsg({ ok: true, text: t('✓ Պահպանված է') });
    sync();
  };
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {districts.map((d) => {
          const on = draft.includes(d);
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }}
              onPress={() => { setMsg(null); setDraft(on ? draft.filter((x) => x !== d) : [...draft, d]); }}
              style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? colors.dark : colors.card, borderWidth: 1, borderColor: on ? colors.dark : colors.borderStrong }}>
              <Text style={{ color: on ? '#FFFFFF' : colors.text }}>{on ? '✓ ' : ''}{t(d)}</Text>
            </Pressable>
          );
        })}
      </View>
      {changed ? <Button label={busy ? '…' : t('💾 Պահպանել')} disabled={busy} onPress={save} /> : null}
      {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}
    </>
  );
}
