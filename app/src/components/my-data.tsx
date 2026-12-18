// SPEC §194. «Իմ տվյալները»՝ փոքր քարտ «Ես» էջի վերևում. սեղմելիս՝ պատուհան, տվյալները՝ միայն կարդալու,
// «✏️ Փոխել»-ից հետո՝ ձևը (պատահական փոփոխությունից պաշտպանված)։ `login`՝ էլ. փոստ + 🔑 գաղտնաբառ՝ նույն պատուհանում։
import { t } from '@/lib/i18n';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PasswordChange } from '@/components/password-change';
import { cap, thin } from '@/components/thin';
import { colors } from '@/lib/theme';
import { Button, styles } from '@/lib/ui';

type Props = {
  title: string;
  name: string;
  line?: string;
  avatar?: ReactNode;
  rows: [string, string | null | undefined][];
  /** ձևը. `done()`՝ պահելուց կամ չեղարկելուց հետո (վերադառնում է կարդալու ռեժիմ) */
  edit?: (done: () => void) => ReactNode;
  /** լրացված չէ՝ բացվում է միանգամից խմբագրելու ռեժիմով */
  incomplete?: boolean;
  login?: boolean;
};

export function DataSheet({ title, name, line, avatar, rows, edit, incomplete, login }: Props) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const insets = useSafeAreaInsets();
  const show = () => { setEditing(!!(incomplete && edit)); setOpen(true); };
  const filled = rows.filter(([, v]) => v);

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}՝ ${name}`} onPress={show}
        style={[thin(), { flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: incomplete ? colors.accent : colors.border }]}>
        {avatar}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={cap()}>{title.toUpperCase()}</Text>
          <Text style={{ fontSize: 18, color: colors.text }} numberOfLines={1}>{name}</Text>
          {incomplete ? <Text style={{ fontSize: 12, color: colors.warnText }}>{t('Լրացրեք տվյալները ›')}</Text>
            : line ? <Text style={[styles.muted, { fontSize: 12 }]} numberOfLines={1}>{line}</Text> : null}
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 20 }}>›</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 12, paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
            <Text style={{ flex: 1, fontSize: 24, fontWeight: '300', color: colors.text }}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("Փակել")} hitSlop={12} onPress={() => setOpen(false)}>
              <Text style={{ fontSize: 22, color: colors.textMuted }}>✕</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: insets.bottom + 32 }}>
            {editing && edit ? edit(() => setEditing(false)) : (
              <>
                <View style={[thin(), { gap: 0, paddingVertical: 4 }]}>
                  {avatar ? <View style={{ alignItems: 'center', paddingVertical: 12 }}>{avatar}</View> : null}
                  {filled.map(([k, v], i) => (
                    <View key={k} style={{ paddingVertical: 10, borderTopWidth: i || avatar ? 1 : 0, borderColor: colors.border, gap: 2 }}>
                      <Text style={cap()}>{k}</Text>
                      <Text style={{ fontSize: 16, color: colors.text }}>{v}</Text>
                    </View>
                  ))}
                </View>
                {edit ? <Button kind="outline" label={t("✏️ Փոխել")} onPress={() => setEditing(true)} /> : null}
              </>
            )}
            {login && !editing ? (
              <>
                <Text style={[cap(), { marginTop: 8, marginLeft: 4 }]}>{t('ՄՈՒՏՔ ԵՎ ԳԱՂՏՆԱԲԱՌ')}</Text>
                <PasswordChange />
              </>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
