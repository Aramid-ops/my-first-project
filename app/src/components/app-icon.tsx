// SPEC §75, §177. Գծային իկոններ էմոջիների փոխարեն՝ երկգույն (կեսը՝ իր գույնով, կեսը՝ մոխրագույն)։
// Կոդը մնում է էմոջիով (օր.՝ icon: '💳'), իսկ այստեղ այն դառնում է իկոն. անծանոթը՝ մնում է էմոջի։
// Ցանց՝ 24×24. a՝ գունավոր մասը, b՝ մոխրագույնը, dots՝ գունավոր կետեր։
import { Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { colors } from '@/lib/theme';

type Tone = keyof typeof PAL | 'truck' | 'green';
// §183. ամեն հիմնական կոճակ՝ իր գույնով (մուգ և բաց թեմայում՝ նույնը)
const PAL = { blue: '#2563EB', sky: '#0EA5E9', teal: '#0D9488', purple: '#7C3AED', indigo: '#4F46E5', pink: '#DB2777', orange: '#F97316', amber: '#D97706', yellow: '#EAB308', red: '#DC2626', lime: '#65A30D' };
type Spec = { tone: Tone; a: string; b?: string; dots?: [number, number][] } | 'truck' | 'live' | 'pin';

const o = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const MAP: Record<string, Spec> = {
  '🏠': { tone: 'green', a: 'M3 11L12 4l9 7', b: 'M5.5 9.5V20h13V9.5M10 20v-6h4v6' },
  '🧾': { tone: 'orange', a: 'M9 8h6M9 11.5h6M9 15h4', b: 'M6 3h12v18l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.5Z' },
  '🛒': { tone: 'red', a: o(9, 19.5, 1.5) + o(17, 19.5, 1.5), b: 'M2.5 4H5l2.5 11H18l2.5-7.5H6' },
  '💬': { tone: 'blue', a: '', b: 'M12 4c5 0 8.5 3.2 8.5 7.2s-3.5 7.2-8.5 7.2c-1 0-2-.1-2.8-.4L4.5 20l1.1-4c-1.3-1.3-2.1-3-2.1-4.8C3.5 7.2 7 4 12 4Z', dots: [[8.5, 11.2], [12, 11.2], [15.5, 11.2]] },
  '👤': { tone: 'purple', a: o(12, 8, 3.8), b: 'M4.5 20.5c0-4.5 3.5-7 7.5-7s7.5 2.5 7.5 7' },
  // §199, §200. մատակարարներ (գնորդի մոտ)՝ մեծ նշիչ, մեջտեղում՝ լոգոյի պես երկգույն սլաքներ
  '🏭': 'pin',
  '🚚': 'truck',
  '🟢': 'live',
  '💳': { tone: 'sky', a: 'M15 11.5h5v4h-5Z', b: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM4 7l11-3v3' },
  '📊': { tone: 'indigo', a: 'M7 17v-6M12 17V6M17 17v-4', b: 'M3.5 20.5h17' },
  '📒': { tone: 'pink', a: 'M9 7.5h6M9 11h6', b: 'M5 19.5V4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5a1.5 1.5 0 0 0 1.5 1.5H19v-3' },
  '📦': { tone: 'amber', a: 'M12 3l8 4.5-8 4.5-8-4.5Z', b: 'M4 7.5v9l8 4.5 8-4.5v-9M12 12v9' },
  '⚠️': { tone: 'orange', a: 'M12 7.5V13', b: o(12, 12, 9), dots: [[12, 16.3]] },
  '💼': { tone: 'lime', a: 'M9 8V5.5h6V8M3.5 13h17', b: 'M3.5 8h17v11h-17Z' },
  '❤️': { tone: 'red', a: 'M7.5 8c-.8.4-1.2 1.1-1.2 1.9', b: 'M12 20c-7-4.5-9-7.5-9-10.7C3 6.6 5.1 4.5 7.6 4.5c1.8 0 3.4 1 4.4 2.5 1-1.5 2.6-2.5 4.4-2.5 2.5 0 4.6 2.1 4.6 4.8 0 3.2-2 6.2-9 10.7Z' },
  '🤝': { tone: 'green', a: 'M5 14l3.5 3.5M9.5 17.5l1.5 1.2M12 16.8l1.3 1M14 15.5l1.2 1', b: 'M2.5 9L6 6.5l3.5 1.5M21.5 9L18 6.5l-4.5 1L10 10.5c-.7.7.3 2 1.3 1.4l2.2-1.4 5.5 4.6-4 3.4' },
  '🔎': { tone: 'blue', a: 'M15.5 15.5l5 5', b: o(10.5, 10.5, 6.5) },
  '🕵️': { tone: 'blue', a: 'M6.5 9c0-4 11-4 11 0M4 9.5h16', b: o(12, 13, 3) + 'M5 21c0-3.5 3-5 7-5s7 1.5 7 5' },
  '👥': { tone: 'truck', a: o(9, 8, 3.3) + 'M3 19.5c0-4 2.7-6 6-6s6 2 6 6', b: o(16.5, 8.5, 2.8) + 'M16 13.5c3-.1 5 1.8 5 5' },
  // §199. գնորդներ՝ խանութը քարտեզի նշիչում (կանաչ)
  '🏪': { tone: 'green', a: 'M9 10.5h6v3.5H9ZM8.5 10.5l1-2.5h5l1 2.5', b: 'M12 21.5s-7-6.3-7-11.5a7 7 0 0 1 14 0c0 5.2-7 11.5-7 11.5Z' },
  '🏢': { tone: 'truck', a: 'M7 7.5h4M7 11h4M7 14.5h4M16.5 12.5h1M16.5 16h1', b: 'M4 21V4h10v17M14 9h6v12M2.5 21h19' },
  '🛣': { tone: 'yellow', a: o(6, 5, 2) + o(18, 5, 2) + o(12, 19, 2), b: 'M6 7c0 5 6 4 6 10M18 7c0 5-6 4-6 10' },
  '📲': { tone: 'blue', a: 'M10.5 18.5h3', b: 'M7 2.5h10v19H7Z' },
  '🕓': { tone: 'blue', a: 'M12 7v5l3.5 2', b: o(12, 12, 9) },
  '🧭': { tone: 'blue', a: 'M12 3.5l7.5 16-7.5-4', b: 'M12 15.5l-7.5 4 7.5-16' },
  '➕': { tone: 'green', a: 'M12 5v14M5 12h14' },
  '📋': { tone: 'blue', a: 'M9 3.5h6v3H9ZM9 11h6M9 15h4', b: 'M6 5h12v16H6Z' },
  '🗑': { tone: 'red', a: 'M3.5 7h17M9.5 7V4h5v3', b: 'M5.5 7L7 21h10l1.5-14M10 11v6M14 11v6' },
  '⬇️': { tone: 'green', a: 'M12 3.5V15M7.5 10.5 12 15l4.5-4.5', b: 'M4 15.5V20h16v-4.5' },
  '🗄': { tone: 'amber', a: 'M3 4h18v4.5H3Z', b: 'M4.5 8.5V20h15V8.5M10 12.5h4' },
  '📥': { tone: 'sky', a: 'M3.5 13h5l1.5 2.5h4l1.5-2.5h5', b: 'M3.5 13L6 4h12l2.5 9v7h-17Z' },
  '📣': { tone: 'orange', a: 'M19 9.5c1.3 1.2 1.3 3.8 0 5M7.5 14L9 20h2.5l-1-4.8', b: 'M3.5 10v4h3l9.5 5V5l-9.5 5Z' },
  '🔑': { tone: 'yellow', a: o(7.5, 12, 4), b: 'M11.5 12H21M18 12v3M15 12v2' },
  '👑': { tone: 'yellow', a: 'M4 17L3 7l5.5 4L12 5l3.5 6L21 7l-1 10Z', b: 'M4 20.5h16' },
  '🔗': { tone: 'blue', a: 'M10 14l4-4', b: 'M8.5 11.5 6 14a3.5 3.5 0 0 0 5 5l2.5-2.5M10.5 7.5 13 5a3.5 3.5 0 0 1 5 5l-2.5 2.5' },
  '↩️': { tone: 'orange', a: 'M9 9l-4.5 4.5L9 18', b: 'M4.5 13.5H15a4.5 4.5 0 0 0 0-9h-4' },
  '📅': { tone: 'sky', a: 'M4 10h16M8 3v4M16 3v4', b: 'M4 5.5h16v15H4Z' },
  '🔁': { tone: 'green', a: 'M17 3l3.5 3.5L17 10M7 21l-3.5-3.5L7 14', b: 'M20.5 6.5h-13a4 4 0 0 0-4 4v1M3.5 17.5h13a4 4 0 0 0 4-4v-1' },
  '🖨': { tone: 'indigo', a: 'M7 9V3.5h10V9M7 14h10v7H7Z', b: 'M6 17H4V9h16v8h-2' },
  '⚙️': { tone: 'indigo', a: o(12, 12, 2.5), b: o(12, 12, 6.5) + 'M12 2.8v2.7M12 18.5v2.7M2.8 12h2.7M18.5 12h2.7M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M5.5 18.5l1.9-1.9M16.6 7.4l1.9-1.9' },
  '📞': { tone: 'green', a: 'M14.5 3.5a6 6 0 0 1 6 6M14.5 7A2.5 2.5 0 0 1 17 9.5', b: 'M5 3.5h3.5L10 8 8 9.5c1 2.5 4 5.5 6.5 6.5l1.5-2 4.5 1.5V19c0 1-1 1.8-2 1.6-7.7-1-14.1-7.4-15.1-15.1C3.2 4.5 4 3.5 5 3.5Z' },
  '📍': { tone: 'red', a: o(12, 9.5, 2.5), b: 'M12 21.5c-5-5.5-7-9-7-12a7 7 0 0 1 14 0c0 3-2 6.5-7 12Z' },
  '🔔': { tone: 'yellow', a: 'M10 21h4M12 3v2', b: 'M6 17v-6a6 6 0 0 1 12 0v6l1.5 1.5h-15Z' },
  '🧮': { tone: 'indigo', a: 'M8.5 6h7v3.5h-7Z', b: 'M5.5 3h13v18h-13Z', dots: [[9, 13.5], [12, 13.5], [15, 13.5], [9, 17], [12, 17], [15, 17]] },
  '🎁': { tone: 'pink', a: 'M12 7.5V21M12 7.5c-2-4.5-5.5-3-4 0M12 7.5c2-4.5 5.5-3 4 0', b: 'M4 11h16v10H4ZM3 7.5h18V11H3Z' },
  '📈': { tone: 'green', a: 'M3.5 17l6-6 3.5 3.5 7.5-7.5M15 7h5.5v5.5', b: 'M3.5 20.5h17' },
  '🏆': { tone: 'yellow', a: 'M7 4h10v6a5 5 0 0 1-10 0Z', b: 'M7 6H4c0 3 1.5 4.5 3.5 4.5M17 6h3c0 3-1.5 4.5-3.5 4.5M12 15v3M9.5 18h5v3h-5ZM8 21h8' },
  '🗺': { tone: 'teal', a: 'M9 4v14M15 6v14', b: 'M3.5 6 9 4l6 2 5.5-2v14L15 20l-6-2-5.5 2Z' },
  '💰': { tone: 'green', a: o(12, 12, 2.8), b: 'M2.5 6.5h19v11h-19Z', dots: [[6, 12], [18, 12]] },
  '📤': { tone: 'green', a: o(18, 5.5, 2.3) + o(6, 12, 2.3) + o(18, 18.5, 2.3), b: 'M8 11l8-4.4M8 13l8 4.4' },
};

/** «📊 Ամփոփում» → ['📊', 'Ամփոփում'], եթե էմոջին ունի իկոն; այլապես՝ [null, text] */
export function splitIcon(text: string): [string | null, string] {
  const k = Object.keys(MAP).find((e) => text.startsWith(e + ' '));
  return k ? [k, text.slice(k.length + 1)] : [null, text];
}

const toneColor = (t: Tone) => (t === 'truck' ? colors.iconTruck : t === 'green' ? colors.primaryText : PAL[t]);

/** Իկոնի գույնը (ներքևի գոտու ակտիվ անվան համար) */
export function iconColor(emoji: string): string {
  const spec = MAP[emoji];
  return !spec || spec === 'live' || spec === 'pin' ? colors.primaryText : spec === 'truck' ? colors.iconTruck : toneColor(spec.tone);
}

/** color՝ ամբողջը մեկ գույն; active՝ ամբողջը իր գույնով; այլապես՝ երկգույն */
export function AppIcon({ emoji, size = 26, color, active }: { emoji: string; size?: number; color?: string; active?: boolean }) {
  const spec = MAP[emoji];
  if (!spec) return <Text style={{ fontSize: size * 0.8, color }}>{emoji}</Text>;
  if (spec === 'truck') return <Truck size={size} color={color} />;
  if (spec === 'live') return <LiveDot size={size} color={color} />;
  if (spec === 'pin') return <PinArrows size={size} color={color} active={active} />;
  const a = color ?? toneColor(spec.tone);
  const b = color ?? (active ? a : colors.textMuted);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      {spec.b ? <Path d={spec.b} stroke={b} /> : null}
      {spec.a ? <Path d={spec.a} stroke={a} /> : null}
      {spec.dots?.map(([x, y]) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={1.25} fill={a} />)}
    </Svg>
  );
}

/** 🟢 Live՝ կանաչ կետ, շուրջը բաց օղակ */
/** §200. նշիչ + մեր սլաքները (առաջինը՝ բորդո / մուգում սպիտակ, երկրորդը՝ կանաչ), միշտ գունավոր */
function PinArrows({ size, color, active }: { size: number; color?: string; active?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 22.5c-1.2-1.2-8.5-7.4-8.5-12.5a8.5 8.5 0 0 1 17 0c0 5.1-7.3 11.3-8.5 12.5Z" stroke={color ?? (active ? colors.primaryText : colors.textMuted)} />
      <Path d="M8.3 7l3 3-3 3" stroke={color ?? colors.iconTruck} />
      <Path d="M12.7 7l3 3-3 3" stroke={color ?? colors.primaryText} />
    </Svg>
  );
}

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
