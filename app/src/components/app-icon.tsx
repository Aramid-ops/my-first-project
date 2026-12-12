// SPEC §75. Գծային իկոններ էմոջիների փոխարեն (առանց ֆոնի, վառ գույնով)։
// Կոդը մնում է էմոջիով (օր.՝ icon: '💳'), իսկ այստեղ այն դառնում է իկոն. անծանոթը՝ մնում է էմոջի։
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Text, View } from 'react-native';

import { colors } from '@/lib/theme';

type Ion = ComponentProps<typeof Ionicons>['name'];
type Tone = 'muted' | 'truck' | 'green' | 'blue' | 'orange' | 'gold' | 'red';
type Spec = { ion?: Ion; mci?: ComponentProps<typeof MaterialCommunityIcons>['name']; tone: Tone; filled?: Ion } | 'truck' | 'live';

const MAP: Record<string, Spec> = {
  '🏠': { ion: 'home-outline', filled: 'home', tone: 'muted' },
  '🧾': { ion: 'receipt-outline', tone: 'muted' },
  '🛒': { ion: 'cart-outline', tone: 'muted' },
  '💬': { ion: 'chatbubble-ellipses-outline', tone: 'muted' },
  '👤': { ion: 'person-outline', tone: 'muted' },
  '🏭': 'truck',
  '🟢': 'live',
  '💳': { ion: 'wallet-outline', tone: 'blue' },
  '📊': { ion: 'bar-chart-outline', tone: 'blue' },
  '📒': { ion: 'book-outline', tone: 'gold' },
  '📦': { ion: 'cube-outline', tone: 'gold' },
  '⚠️': { ion: 'alert-circle-outline', tone: 'orange' },
  '💼': { ion: 'briefcase-outline', tone: 'green' },
  '❤️': { ion: 'heart-outline', tone: 'red' },
  '🤝': { mci: 'handshake-outline', tone: 'green' },
  '🔎': { ion: 'search-outline', tone: 'blue' },
  '🕵️': { mci: 'account-tie-hat-outline', tone: 'blue' },   // Հետախույզ օգնական (SPEC §88.6)
  '👥': { ion: 'people-outline', tone: 'truck' },
  '🏪': { ion: 'storefront-outline', tone: 'green' },
  '🏢': { ion: 'business-outline', tone: 'truck' },
  '🛣': { ion: 'git-network-outline', tone: 'gold' },
  '📲': { ion: 'phone-portrait-outline', tone: 'blue' },
  '🕓': { ion: 'time-outline', tone: 'muted' },
  '🧭': { ion: 'navigate-outline', tone: 'muted' },
  '➕': { ion: 'add', tone: 'muted' },
  '📋': { ion: 'clipboard-outline', tone: 'blue' },
  '🗑': { ion: 'trash-outline', tone: 'orange' },
  '⬇️': { ion: 'download-outline', tone: 'green' },
  // §77. 2-րդ փուլ
  '🗄': { ion: 'archive-outline', tone: 'orange' },
  '📥': { ion: 'file-tray-full-outline', tone: 'blue' },
  '📣': { ion: 'megaphone-outline', tone: 'orange' },
  '🔑': { ion: 'key-outline', tone: 'gold' },
  '👑': { mci: 'crown-outline', tone: 'gold' },
  '🔗': { ion: 'link-outline', tone: 'blue' },
  '↩️': { ion: 'return-down-back-outline', tone: 'orange' },
  '📅': { ion: 'calendar-outline', tone: 'blue' },
  '🔁': { ion: 'repeat-outline', tone: 'green' },
  '🖨': { ion: 'print-outline', tone: 'muted' },
  '⚙️': { ion: 'settings-outline', tone: 'muted' },
  '📞': { ion: 'call-outline', tone: 'green' },
  '📍': { ion: 'location-outline', tone: 'red' },
  '🔔': { ion: 'notifications-outline', tone: 'gold' },
  '🧮': { ion: 'calculator-outline', tone: 'blue' },
  '🎁': { ion: 'gift-outline', tone: 'red' },
  '📈': { ion: 'trending-up-outline', tone: 'green' },
  '🏆': { ion: 'trophy-outline', tone: 'gold' },
  '🗺': { ion: 'map-outline', tone: 'blue' },
  '💰': { ion: 'cash-outline', tone: 'green' },
  '🚚': 'truck',
  '📤': { ion: 'share-social-outline', tone: 'green' },
};

/** «📊 Ամփոփում» → ['📊', 'Ամփոփում'], եթե էմոջին ունի իկոն; այլապես՝ [null, text] */
export function splitIcon(text: string): [string | null, string] {
  const k = Object.keys(MAP).find((e) => text.startsWith(e + ' '));
  return k ? [k, text.slice(k.length + 1)] : [null, text];
}

const toneColor = (t: Tone) =>
  ({ muted: colors.textMuted, truck: colors.iconTruck, green: colors.primaryText, blue: colors.iconBlue, orange: colors.iconOrange, gold: colors.iconGold, red: colors.danger })[t];

/** color՝ բոլորին մեկ գույն (ներքևի գոտի); active՝ կանաչ և լցված */
export function AppIcon({ emoji, size = 26, color, active }: { emoji: string; size?: number; color?: string; active?: boolean }) {
  const spec = MAP[emoji];
  if (!spec) return <Text style={{ fontSize: size * 0.8, color }}>{emoji}</Text>;
  if (spec === 'truck') return <Truck size={size} color={color} />;
  if (spec === 'live') return <LiveDot size={size} color={color ?? (active ? colors.primaryText : undefined)} />;
  const c = color ?? (active ? colors.primaryText : toneColor(spec.tone));
  if (spec.mci) return <MaterialCommunityIcons name={spec.mci} size={size} color={c} />;
  return <Ionicons name={(active && spec.filled) || spec.ion!} size={size} color={c} />;
}

/** 🟢 Live՝ կանաչ կետ, շուրջը բաց օղակ */
function LiveDot({ size, color }: { size: number; color?: string }) {
  const c = color ?? colors.primaryText;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: Math.max(2, size * 0.08), borderColor: c, opacity: 0.35 }} />
      <View style={{ width: size * 0.52, height: size * 0.52, borderRadius: size, backgroundColor: c }} />
    </View>
  );
}

/** 🚚 Մատակարար՝ լոգոյի երկու սլաքը բեռնատարի թափքում (նկարված View-երով, 60×48 ցանցով) */
function Truck({ size, color }: { size: number; color?: string }) {
  const w = size * 1.45;
  const k = w / 60;
  const body = color ?? colors.iconTruck;
  const hole = colors.card;
  const bar = (cx: number, cy: number, deg: number, c: string) => (
    <View style={{ position: 'absolute', left: (cx - 9.4) * k, top: (cy - 3) * k, width: 18.8 * k, height: 6 * k, borderRadius: 3 * k, backgroundColor: c, transform: [{ rotate: `${deg}deg` }] }} />
  );
  const chev = (x: number, c: string) => (
    <>
      {bar(x + 4.5, 13.5, 45, c)}
      {bar(x + 4.5, 22.5, -45, c)}
    </>
  );
  const wheel = (cx: number) => (
    <View style={{ position: 'absolute', left: (cx - 5) * k, top: 35 * k, width: 10 * k, height: 10 * k, borderRadius: 5 * k, backgroundColor: body, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 3.6 * k, height: 3.6 * k, borderRadius: 2 * k, backgroundColor: hole }} />
    </View>
  );
  return (
    <View style={{ width: w, height: 48 * k }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {chev(6, body)}
      {chev(18, color ?? colors.primaryText)}
      <View style={{ position: 'absolute', left: 37 * k, top: 12 * k, width: 20 * k, height: 22 * k, backgroundColor: body, borderTopLeftRadius: 2 * k, borderTopRightRadius: 9 * k }} />
      <View style={{ position: 'absolute', left: 41 * k, top: 16 * k, width: 9 * k, height: 6.5 * k, backgroundColor: hole, opacity: 0.9, borderTopRightRadius: 5 * k }} />
      <View style={{ position: 'absolute', left: 54 * k, top: 27 * k, width: 3 * k, height: 3 * k, borderRadius: 1 * k, backgroundColor: colors.gold }} />
      <View style={{ position: 'absolute', left: 3 * k, top: 32.5 * k, width: 54 * k, height: 3 * k, borderRadius: 1.5 * k, backgroundColor: body }} />
      {wheel(15)}
      {wheel(47)}
    </View>
  );
}
