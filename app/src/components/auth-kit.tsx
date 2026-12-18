// SPEC §196. Մուտք / գրանցում / վերականգնում՝ բորդո ֆոնի վրա (Գ տարբերակ). թափանցիկ քարտ բարակ եզրով,
// դաշտերը՝ միայն տակի գծով, մուտքը՝ լոգոյի սլաքներով կլոր կոճակ (լրացնելուց հետո՝ վառ և թեթև շարժվում է)։
import { currentLang, setLang, t, type Lang } from '@/lib/i18n';
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useStore } from '@/lib/store';

const W = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.65)';
const LINE = 'rgba(255,255,255,0.35)';
const GREEN = '#3DBA72';

/** §201. ՀԱՅ · РУС՝ մուտքի/գրանցման էջի վերևի աջ անկյունում */
export function LangPill() {
  useStore(); // §205. թեմա/լեզու փոխելիս՝ վերանկարվի
  const cur = currentLang();
  const opt = (l: Lang, label: string) => (
    <Pressable key={l} accessibilityRole="button" accessibilityState={{ selected: cur === l }} accessibilityLabel={label} hitSlop={8}
      onPress={() => setLang(l)}
      style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: cur === l ? 'rgba(255,255,255,0.22)' : 'transparent' }}>
      <Text style={{ color: cur === l ? W : MUTED, fontSize: 13, letterSpacing: 1 }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ alignSelf: 'flex-end', flexDirection: 'row', borderRadius: 999, borderWidth: 1, borderColor: LINE, padding: 2 }}>
      {opt('hy', 'ՀԱՅ')}{opt('ru', 'РУС')}
    </View>
  );
}

export function AuthTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 6, marginBottom: 8 }}>
      <Text style={{ color: W, fontSize: 34, fontWeight: '300' }}>{title}</Text>
      {sub ? <Text style={{ color: MUTED, fontSize: 15, fontWeight: '300', textAlign: 'center' }}>{sub}</Text> : null}
    </View>
  );
}

export function GlassCard({ children }: { children: ReactNode }) {
  return <View style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', borderRadius: 22, padding: 20, gap: 16 }}>{children}</View>;
}

export function AuthField({ label, value, onChangeText, secure, keyboardType, autoComplete }: {
  label: string; value: string; onChangeText: (v: string) => void; secure?: boolean;
  keyboardType?: 'default' | 'email-address'; autoComplete?: TextInputProps['autoComplete'];
}) {
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color: MUTED, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: LINE }}>
        <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} secureTextEntry={secure && hidden}
          keyboardType={keyboardType} autoCapitalize="none" autoCorrect={false}
          autoComplete={autoComplete ?? (secure ? 'password' : keyboardType === 'email-address' ? 'email' : 'off')}
          style={[{ flex: 1, minHeight: 46, color: W, fontSize: 17, fontWeight: '300', paddingHorizontal: 2 }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]} />
        {secure ? (
          <Pressable accessibilityRole="button" accessibilityLabel={hidden ? t('Ցույց տալ գաղտնաբառը') : t('Թաքցնել գաղտնաբառը')} hitSlop={10} onPress={() => setHidden(!hidden)}>
            <Text style={{ fontSize: 18, opacity: hidden ? 0.6 : 1 }}>👁</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Լոգոյի սլաքները՝ որպես կոճակ. `on`՝ դաշտերը լրացված են (վառ, կանաչ փայլ, թեթև շարժ) */
export function ArrowGo({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!on) return x.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(x, { toValue: 5, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(x, { toValue: 0, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.delay(900),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on, x]);
  // §197. փայլը՝ արտաքին բարակ կանաչ օղակով (Android-ի ստվերը թափանցիկ ֆոնի միջով բորդո բիծ էր տալիս)
  return (
    <View style={{ alignSelf: 'center', width: 106, height: 106, borderRadius: 53, alignItems: 'center', justifyContent: 'center',
      borderWidth: 4, borderColor: on ? 'rgba(61,186,114,0.22)' : 'transparent' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !on }} disabled={!on} onPress={onPress}
        style={({ pressed }) => ({
          width: 92, height: 92, borderRadius: 46, alignItems: 'center', justifyContent: 'center',
          borderWidth: 1, borderColor: on ? GREEN : 'rgba(255,255,255,0.25)', transform: [{ scale: pressed ? 0.94 : 1 }],
        })}>
        <Animated.View style={{ opacity: on ? 1 : 0.3, transform: [{ translateX: x }] }}>
          <Image source={require('../../assets/images/splash-icon.png')} style={{ width: 56, height: 56, marginLeft: 6 }} contentFit="contain" />
        </Animated.View>
      </Pressable>
    </View>
  );
}

/** Սպիտակ բարակ եզրով կոճակ (Ստեղծել նոր հաշիվ, Ուղարկել…) */
export function GhostButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 50, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}>
      <Text style={{ color: W, fontSize: 16, fontWeight: '300' }}>{label}</Text>
    </Pressable>
  );
}

export function AuthLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8}>
      <Text style={{ color: MUTED, fontSize: 14, fontWeight: '300', textAlign: 'center', paddingVertical: 4 }}>{label}</Text>
    </Pressable>
  );
}

export function OrLine() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.3)' }} />
      <Text style={{ color: MUTED, fontSize: 12 }}>{t('կամ')}</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.3)' }} />
    </View>
  );
}

export const authText = { color: MUTED, fontSize: 14, fontWeight: '300' as const, textAlign: 'center' as const };
export const authOk = { color: GREEN, fontSize: 14, textAlign: 'center' as const };
export const authErr = { color: '#FFB4A9', fontSize: 14, textAlign: 'center' as const };
