// SPEC §126. Գլխավոր քարտի պատկերները (`docs/design/cards-all.png`)՝ SVG, կիսաթափանցիկ
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { ARM_MARZ, ARM_OUTLINE, ARM_VIEWBOX } from '@/components/armenia-paths';

export type ArtKind = 'shop' | 'firm' | 'account' | 'warehouse' | 'driver' | 'loader' | 'map';

const OPACITY: Record<ArtKind, number> = { shop: 0.45, firm: 0.6, account: 0.55, warehouse: 0.55, driver: 0.5, loader: 0.55, map: 0.35 };

export function HeroArt({ kind }: { kind: ArtKind }) {
  // 👑 տնօրեններ՝ Հայաստանի քարտեզը (մարզերը՝ բարակ գծերով), քարտը կտրում է եզրից
  if (kind === 'map') {
    return (
      <Svg viewBox={ARM_VIEWBOX} width={250} height={250} pointerEvents="none" style={{ position: 'absolute', right: -24, bottom: -14, opacity: OPACITY.map }}>
        <Path d={ARM_MARZ} fill="none" stroke="#fff" strokeWidth={0.8} strokeOpacity={0.7} strokeLinejoin="round" />
        <Path d={ARM_OUTLINE} fill="#fff" fillOpacity={0.06} stroke="#fff" strokeWidth={2.2} strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <Svg viewBox="0 0 120 120" width={150} height={150} pointerEvents="none"
      style={{ position: 'absolute', right: -10, bottom: 40, opacity: OPACITY[kind], transform: [{ rotate: '-9deg' }] }}>
      <Defs>
        <LinearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#fff" stopOpacity={0.95} /><Stop offset="1" stopColor="#fff" stopOpacity={0.55} /></LinearGradient>
        <LinearGradient id="rg" x1="0" y1="1" x2="1" y2="0"><Stop offset="0" stopColor="#FF5A6E" /><Stop offset="1" stopColor="#FFB3BE" /></LinearGradient>
        <LinearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#3B2F1A" stopOpacity={0.55} /><Stop offset="1" stopColor="#3B2F1A" stopOpacity={0.25} /></LinearGradient>
      </Defs>
      {kind === 'shop' ? (
        <>
          <Path d="M8 22h16l13 52h56l11-38H31" fill="none" stroke="url(#wg)" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M38 46h60M41 60h50" stroke="#fff" strokeOpacity={0.55} strokeWidth={5} strokeLinecap="round" />
          <Circle cx={45} cy={92} r={9} fill="url(#wg)" />
          <Circle cx={85} cy={92} r={9} fill="url(#wg)" />
        </>
      ) : kind === 'firm' ? (
        <>
          <Rect x={14} y={14} width={92} height={92} rx={8} fill="#fff" fillOpacity={0.12} stroke="#fff" strokeOpacity={0.35} strokeWidth={2} />
          <Path d="M14 37h92M14 60h92M14 83h92M37 14v92M60 14v92M83 14v92" stroke="#fff" strokeOpacity={0.22} strokeWidth={1.5} />
          <Path d="M20 94l24-26 16 12 34-44" fill="none" stroke="url(#rg)" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M80 32h18v18" fill="none" stroke="#FFB3BE" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : kind === 'account' ? (
        <>
          <Path d="M30 10h44l22 22v74a6 6 0 0 1-6 6H30a6 6 0 0 1-6-6V16a6 6 0 0 1 6-6z" fill="#fff" fillOpacity={0.18} stroke="url(#wg)" strokeWidth={5} />
          <Path d="M74 10v22h22" fill="none" stroke="#fff" strokeOpacity={0.8} strokeWidth={5} strokeLinejoin="round" />
          <Path d="M38 44h30M38 56h40" stroke="#fff" strokeOpacity={0.5} strokeWidth={5} strokeLinecap="round" />
          <Path d="M40 80l14 13 28-30" fill="none" stroke="#fff" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : kind === 'loader' ? (
        <>
          <Path d="M20 40l40-18 40 18v44l-40 18-40-18z" fill="#fff" fillOpacity={0.18} stroke="#fff" strokeOpacity={0.85} strokeWidth={5} strokeLinejoin="round" />
          <Path d="M20 40l40 18 40-18M60 58v44" fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={5} strokeLinejoin="round" />
          <Path d="M40 31l40 18" stroke="#fff" strokeOpacity={0.6} strokeWidth={5} />
        </>
      ) : kind === 'warehouse' ? (
        <>
          <Path d="M60 12l44 22v52l-44 22-44-22V34z" fill="url(#dg)" fillOpacity={0.35} stroke="#3B2F1A" strokeOpacity={0.55} strokeWidth={5} strokeLinejoin="round" />
          <Path d="M16 34l44 22 44-22M60 56v52" fill="none" stroke="#3B2F1A" strokeOpacity={0.55} strokeWidth={5} strokeLinejoin="round" />
          <Path d="M38 23l44 22" stroke="#fff" strokeOpacity={0.8} strokeWidth={6} />
        </>
      ) : (
        <>
          <Rect x={8} y={34} width={62} height={44} rx={6} fill="#3B2A08" fillOpacity={0.18} stroke="#3B2A08" strokeOpacity={0.6} strokeWidth={5} />
          <Path d="M70 48h22l16 16v14H70z" fill="#3B2A08" fillOpacity={0.18} stroke="#3B2A08" strokeOpacity={0.6} strokeWidth={5} strokeLinejoin="round" />
          <Circle cx={30} cy={84} r={10} fill="#fff" stroke="#3B2A08" strokeOpacity={0.6} strokeWidth={5} />
          <Circle cx={88} cy={84} r={10} fill="#fff" stroke="#3B2A08" strokeOpacity={0.6} strokeWidth={5} />
          <Path d="M16 44h40" stroke="#fff" strokeOpacity={0.8} strokeWidth={5} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}
