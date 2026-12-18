// Փոքր, կրկնվող UI մասեր
import { t } from '@/lib/i18n';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon, splitIcon } from '@/components/app-icon';
import { PlaceStrip } from '@/components/place-strip';

import { colors, radius, touch } from './theme';
import { isValidPhone } from './rules';

/** §161. «Այո/Ոչ» հարց (վեբում՝ confirm, հեռախոսում՝ Alert). «Այո»-ի դեպքում՝ onYes */
export function confirm(question: string, onYes?: () => void): Promise<boolean> {
  return new Promise<boolean>((ok) => {
    if (Platform.OS === 'web') return ok(window.confirm(question));
    Alert.alert(question, undefined, [{ text: t('Ոչ'), style: 'cancel', onPress: () => ok(false) }, { text: t('Այո'), onPress: () => ok(true) }], { onDismiss: () => ok(false) });
  }).then((yes) => {
    if (yes) onYes?.();
    return yes;
  });
}

/** Հաղորդագրություն (վեբում էլ է երևում) */
export const say = (text: string) => (Platform.OS === 'web' ? window.alert(text) : Alert.alert(text));


/** `bg`՝ ֆոնի այլ գույն (օր.՝ մուտքի էջը՝ բորդո, SPEC §50) */
export function Screen({ children, bg }: { children: ReactNode; bg?: string }) {
  return (
    <SafeAreaView style={[styles.screen, bg ? { backgroundColor: bg } : null]} edges={['top', 'left', 'right']}>
      {/* SPEC §74. ստեղնաշարը բացվելիս էջը բարձրանում է, գրվող դաշտը մնում է երևացող (Android edge-to-edge՝ նույնպես) */}
      <PlaceStrip />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <View style={styles.inner}>{children}</View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** §195. Էջի վերնագիր՝ «նուրբ» (բարակ, առանց էմոջիի) բոլոր էջերում */
export function Title({ children, sub }: { children: ReactNode; sub?: string }) {
  const text = typeof children === 'string' ? children.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '') : children;
  return (
    <View style={{ gap: 2, marginBottom: 12, flexShrink: 1 }}>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      <Text style={[styles.title, { flexShrink: 1 }]}>{text}</Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Լոգո կամ գունավոր տառ */
export function Logo({ name, bg, fg, size = 52, uri }: { name: string; bg: string; fg: string; size?: number; uri?: string }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size * 0.28 }} contentFit="cover" accessibilityLabel={name} />;
  return (
    <View style={[styles.logo, { width: size, height: size, borderRadius: size * 0.28, backgroundColor: bg }]}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: size * 0.4 }}>{(name ?? '').slice(0, 1)}</Text>
    </View>
  );
}

/** Գնորդի լոգո (կամ առաջին տառը) — մատակարարի, մենեջերի, վարորդի էջերում (SPEC §52, կետ 6) */
export function ShopLogo({ name, uri, size = 40 }: { name: string; uri?: string; size?: number }) {
  return <Logo name={name} uri={uri} bg={colors.warmBg} fg={colors.brandText} size={size} />;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  style,
  icon,
}: {
  label: string;
  /** էմոջի-բանալի → գծային իկոն (SPEC §75) */
  icon?: string;
  onPress: () => void;
  /** warn՝ նարնջագույն «խնդիր» (օր.՝ «↩ Սխալ է բարձված») */
  kind?: 'primary' | 'dark' | 'outline' | 'warn';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const bg = kind === 'primary' ? colors.primary : kind === 'dark' ? colors.dark : kind === 'warn' ? colors.warnBg : colors.card;
  const fg = kind === 'outline' ? colors.text : kind === 'warn' ? colors.warnText : '#FFFFFF';
  const [ic, text] = icon ? [icon, label] : splitIcon(label);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.85 : 1 },
        kind === 'outline' && { borderWidth: 1, borderColor: colors.borderStrong },
        kind === 'warn' && { borderWidth: 1.5, borderColor: colors.accent },
        style,
      ]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {ic ? <AppIcon emoji={ic} size={19} color={kind === 'outline' ? undefined : fg} /> : null}
        <Text numberOfLines={Platform.OS === 'web' ? undefined : 1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.3} style={{ color: fg, fontSize: 15, fontWeight: '700', paddingHorizontal: 4, flexShrink: 1 }}>
          {text}
        </Text>
      </View>
    </Pressable>
  );
}

export function Pill({ text, tone = 'ok' }: { text: string; tone?: 'ok' | 'warn' | 'info' }) {
  const map = {
    ok: [colors.primarySoft, colors.primaryText],
    warn: [colors.warnBg, colors.warnText],
    info: [colors.infoBg, colors.infoText],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12 },
  title: { fontSize: 24, fontWeight: '300', color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
  },
  logo: { alignItems: 'center', justifyContent: 'center' },
  button: {
    minHeight: touch + 8,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  muted: { fontSize: 13, color: colors.textMuted },
  body: { fontSize: 15, color: colors.text },
  strong: { fontSize: 16, color: colors.text },
});

/** Ընդհանուր ոճեր. վերակառուցվում են թեման կիրառելուց հետո (live binding) */
export let styles = makeStyles();
export function rebuildStyles() {
  styles = makeStyles();
}

/** Ընտրության կոճակներ (մեկ ընտրված) */
export function Chips<T extends string>({
  options,
  value,
  onChange,
  green,
}: {
  options: { value: T; label: string; hint?: string; icon?: string }[];
  value?: T | null;
  onChange: (v: T) => void;
  /** գնորդի էջերում՝ ընտրվածը կանաչ */
  green?: boolean;
}) {
  const onBg = green ? colors.primary : colors.dark;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{
              minHeight: 40,
              paddingHorizontal: 12,
              borderRadius: 999,
              justifyContent: 'center',
              backgroundColor: on ? onBg : colors.card,
              borderWidth: 1,
              borderColor: on ? onBg : colors.borderStrong,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {o.icon ? <AppIcon emoji={o.icon} size={17} color={on ? '#FFFFFF' : colors.textMuted} /> : null}
            <Text style={{ color: on ? '#FFFFFF' : colors.text, fontSize: 14, fontWeight: on ? '700' : '400' }}>
              {o.label}
              {o.hint ? <Text style={{ color: on ? colors.onDarkMuted : colors.textMuted, fontSize: 12 }}> · {o.hint}</Text> : null}
            </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Դաշտ՝ վերնագրով */
export function Field({
  label,
  value,
  onChangeText,
  secure,
  keyboardType,
  placeholder,
  autoComplete,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  secure?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'number-pad' | 'decimal-pad';
  placeholder?: string;
  /** Հեռախոսի ավտոլրացում. լռելյայն՝ միայն էլ. փոստ, գաղտնաբառ, հեռախոս, մնացածը՝ անջատված */
  autoComplete?: TextInputProps['autoComplete'];
}) {
  const [hidden, setHidden] = useState(true);
  const [touched, setTouched] = useState(false);
  const phone = keyboardType === 'phone-pad';
  const phoneBad = phone && touched && value.replace(/\D/g, '').length > 3 && !isValidPhone(value);
  const auto = autoComplete ?? (keyboardType === 'email-address' ? 'email' : secure ? 'password' : keyboardType === 'phone-pad' ? 'tel' : 'off');
  return (
    <View style={{ gap: 4, minWidth: 0 }}>
      <Text style={styles.muted}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, backgroundColor: colors.card }}>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secure && hidden}
          keyboardType={keyboardType}
          placeholder={placeholder ?? (phone ? '+374 77 123456' : undefined)}
          placeholderTextColor={colors.textMuted}
          // հեռախոսի դաշտում +374-ը գրվում է ինքնաբերաբար
          onFocus={() => phone && !value && onChangeText('+374 ')}
          onBlur={() => setTouched(true)}
          autoComplete={auto}
          importantForAutofill={auto === 'off' ? 'no' : 'auto'}
          autoCapitalize={keyboardType === 'email-address' || secure ? 'none' : 'sentences'}
          autoCorrect={false}
          style={{ flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 14, fontSize: 16, color: colors.text }}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? t('Ցույց տալ գաղտնաբառը') : t('Թաքցնել գաղտնաբառը')}
            onPress={() => setHidden(!hidden)}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 18 }}>{hidden ? '👁' : '🙈'}</Text>
          </Pressable>
        ) : null}
      </View>
      {phoneBad ? <Text style={{ color: colors.warnText, fontSize: 13 }}>{t('Համարը սխալ է։ Օրինակ՝ +374 77 123456')}</Text> : null}
    </View>
  );
}

/** Տող՝ պատճենելու կոճակով (📋) */
export function CopyRow({ label, value }: { label: string; value?: string | null }) {
  const [done, setDone] = useState(false);
  if (!value) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={[styles.muted, { width: 96 }]}>{label}</Text>
      <Text style={[styles.body, { flex: 1 }]} selectable>
        {value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Պատճենել ${label}`}
        onPress={async () => {
          await Clipboard.setStringAsync(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }}
        style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
        <Text>{done ? '✓' : '📋'}</Text>
      </Pressable>
    </View>
  );
}

/** Մի քանի ընտրությամբ կոճակներ (օր.՝ կատեգորիաներ, թաղամասեր) */
export function MultiChips({ options, value, onChange }: { options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <Pressable
            key={o}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={t(o)}
            onPress={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? colors.dark : colors.card, borderWidth: 1, borderColor: on ? colors.dark : colors.borderStrong }}>
            <Text style={{ color: on ? '#FFFFFF' : colors.text }}>{on ? '✓ ' : ''}{t(o)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
