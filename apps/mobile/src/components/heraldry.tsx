import type { Crest as CrestSpec } from '@empire/shared';
import React, { useId } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, fonts } from '../theme';

// ───────────────────────── Crests ─────────────────────────

export const SHIELDS: Record<NonNullable<CrestSpec['shield']>, string> = {
  heater: 'M10 8 H90 V55 C90 85 70 102 50 114 C30 102 10 85 10 55 Z',
  round: 'M50 10 A48 48 0 1 1 49.99 10 Z',
  kite: 'M50 6 C74 6 90 22 90 46 C90 76 66 100 50 116 C34 100 10 76 10 46 C10 22 26 6 50 6 Z',
  banner: 'M14 6 H86 V112 L50 92 L14 112 Z',
};

/** Emblems are drawn in a 100×100 box and placed in the shield's upper-middle. */
const EMBLEMS: Record<NonNullable<CrestSpec['emblem']>, (fill: string, field: string) => React.ReactNode> = {
  crown: (f) => (
    <G>
      <Path d="M22 66 L25 36 L38 52 L50 28 L62 52 L75 36 L78 66 Z" fill={f} />
      <Rect x={22} y={68} width={56} height={9} rx={2} fill={f} />
      <Circle cx={25} cy={33} r={4} fill={f} /><Circle cx={50} cy={25} r={4.5} fill={f} /><Circle cx={75} cy={33} r={4} fill={f} />
    </G>
  ),
  tower: (f, field) => (
    <G>
      <Path d="M30 78 V42 H34 V32 H41 V40 H47 V32 H53 V40 H59 V32 H66 V42 H70 V78 Z" fill={f} />
      <Path d="M44 78 V64 A6 6 0 0 1 56 64 V78 Z" fill={field} />
      <Rect x={47} y={48} width={6} height={8} rx={3} fill={field} />
    </G>
  ),
  sun: (f) => (
    <G>
      {Array.from({ length: 12 }, (_, i) => (
        <Polygon key={i} points="50,14 54,30 46,30" fill={f} transform={`rotate(${i * 30} 50 50)`} />
      ))}
      <Circle cx={50} cy={50} r={17} fill={f} />
    </G>
  ),
  star: (f) => <Polygon points="50,14 59,40 87,40 64,56 73,84 50,67 27,84 36,56 13,40 41,40" fill={f} />,
  swords: (f) => (
    <G>
      {[45, -45].map((r) => (
        <G key={r} transform={`rotate(${r} 50 50)`}>
          <Path d="M47 10 L50 4 L53 10 V64 H47 Z" fill={f} />
          <Rect x={38} y={64} width={24} height={5} rx={2} fill={f} />
          <Rect x={47.5} y={69} width={5} height={14} fill={f} />
          <Circle cx={50} cy={86} r={4} fill={f} />
        </G>
      ))}
    </G>
  ),
  lion: (f, field) => (
    <G>
      {Array.from({ length: 16 }, (_, i) => (
        <Path key={i} d="M50 10 C55 20 56 26 50 34 C44 26 45 20 50 10 Z" fill={f} transform={`rotate(${i * 22.5} 50 52)`} />
      ))}
      <Circle cx={50} cy={52} r={20} fill={f} />
      <Circle cx={37} cy={36} r={5} fill={f} stroke={field} strokeWidth={1.5} />
      <Circle cx={63} cy={36} r={5} fill={f} stroke={field} strokeWidth={1.5} />
      <Path d="M39 47 L46 49 L39 51 Z" fill={field} />
      <Path d="M61 47 L54 49 L61 51 Z" fill={field} />
      <Path d="M44 56 H56 L50 63 Z" fill={field} />
      <Path d="M50 63 V67 M50 67 C47 70 43 70 41 67 M50 67 C53 70 57 70 59 67" stroke={field} strokeWidth={2} fill="none" strokeLinecap="round" />
    </G>
  ),
  eagle: (f) => <Path d="M50 22 L57 38 L86 30 L68 48 L78 51 L60 58 L56 80 L50 70 L44 80 L40 58 L22 51 L32 48 L14 30 L43 38 Z" fill={f} />,
  flame: (f, field) => (
    <G>
      <Path d="M50 12 C62 30 76 42 72 62 C69 78 59 86 50 86 C41 86 31 78 28 62 C25 46 36 40 40 28 C44 40 48 42 50 12 Z" fill={f} />
      <Path d="M50 46 C56 56 62 62 60 72 C58 80 54 82 50 82 C46 82 42 80 40 72 C38 64 46 58 50 46 Z" fill={field} />
    </G>
  ),
  mountain: (f, field) => (
    <G>
      <Path d="M8 80 L38 30 L56 58 L66 44 L92 80 Z" fill={f} />
      <Path d="M38 30 L46 43 L40 40 L34 46 L31 42 Z" fill={field} />
    </G>
  ),
  lotus: (f) => (
    <G>
      {[-60, -30, 0, 30, 60].map((r) => (
        <Path key={r} d="M50 76 C40 60 42 38 50 22 C58 38 60 60 50 76 Z" fill={f} transform={`rotate(${r} 50 76)`} opacity={r === 0 ? 1 : 0.9} />
      ))}
      <Rect x={26} y={76} width={48} height={5} rx={2.5} fill={f} />
    </G>
  ),
};

export const EMBLEM_KEYS = Object.keys(EMBLEMS) as NonNullable<CrestSpec['emblem']>[];
export const SHIELD_KEYS = Object.keys(SHIELDS) as NonNullable<CrestSpec['shield']>[];
export const DIVISION_KEYS: NonNullable<CrestSpec['division']>[] = ['plain', 'per-pale', 'per-fess', 'quarterly', 'chevron', 'bend'];

function division(kind: CrestSpec['division'], c: string) {
  switch (kind) {
    case 'per-pale': return <Rect x={50} y={0} width={50} height={120} fill={c} />;
    case 'per-fess': return <Rect x={0} y={56} width={100} height={64} fill={c} />;
    case 'quarterly': return <G><Rect x={50} y={0} width={50} height={56} fill={c} /><Rect x={0} y={56} width={50} height={64} fill={c} /></G>;
    case 'chevron': return <Path d="M0 120 L0 92 L50 52 L100 92 L100 120 L80 120 L50 84 L20 120 Z" fill={c} />;
    case 'bend': return <Path d="M0 0 L26 0 L100 88 L100 120 L74 120 L0 32 Z" fill={c} />;
    default: return null;
  }
}

/** A heraldic crest: shield shape, field division, emblem, gold or silver trim. */
export function Crest({ crest, fallbackColor = colors.crimson, size = 64 }: { crest?: CrestSpec | null; fallbackColor?: string; size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const c: Required<CrestSpec> = {
    shield: crest?.shield ?? 'heater', division: crest?.division ?? 'plain', emblem: crest?.emblem ?? 'crown',
    primary: crest?.primary ?? fallbackColor, secondary: crest?.secondary ?? '#1C1C1C', metal: crest?.metal ?? 'gold',
  };
  const metal = c.metal === 'gold' ? [colors.goldLight, colors.gold, colors.goldDeep] : ['#FFFFFF', colors.silver, colors.silverDeep];
  const path = SHIELDS[c.shield];
  return (
    <Svg width={size} height={size * 1.2} viewBox="0 0 100 120">
      <Defs>
        <ClipPath id={`clip${id}`}><Path d={path} /></ClipPath>
        <LinearGradient id={`metal${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={metal[0]} /><Stop offset="0.45" stopColor={metal[1]} /><Stop offset="1" stopColor={metal[2]} />
        </LinearGradient>
        <LinearGradient id={`shade${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.22" /><Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0" />
          <Stop offset="1" stopColor="#000000" stopOpacity="0.35" />
        </LinearGradient>
      </Defs>
      <G clipPath={`url(#clip${id})`}>
        <Rect x={0} y={0} width={100} height={120} fill={c.primary} />
        {division(c.division, c.secondary)}
        <G transform="translate(18 14) scale(0.64)">{EMBLEMS[c.emblem](`url(#metal${id})`, c.primary)}</G>
        <Rect x={0} y={0} width={100} height={120} fill={`url(#shade${id})`} />
      </G>
      <Path d={path} fill="none" stroke={`url(#metal${id})`} strokeWidth={5} />
      <Path d={path} fill="none" stroke="#000" strokeOpacity={0.4} strokeWidth={1} transform="translate(50 60) scale(0.9) translate(-50 -60)" />
    </Svg>
  );
}

// ───────────────────────── Coins ─────────────────────────

const COIN = {
  gold: { stops: ['#FFF2C2', '#F2C75C', '#B8861F', '#6E4C0E'], mark: 'crown' as const },
  silver: { stops: ['#FFFFFF', '#DDE2EA', '#9AA3B5', '#5C6474'], mark: 'star' as const },
  bronze: { stops: ['#FFD3A6', '#D88B4A', '#9A5523', '#5A2E10'], mark: 'shield' as const },
};

export type CoinKind = keyof typeof COIN;

export function Coin({ kind, size = 22 }: { kind: CoinKind; size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const s = COIN[kind].stops;
  const mark = COIN[kind].mark;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id={`face${id}`} cx="35%" cy="30%" r="75%">
          <Stop offset="0" stopColor={s[0]} /><Stop offset="0.45" stopColor={s[1]} /><Stop offset="1" stopColor={s[2]} />
        </RadialGradient>
        <LinearGradient id={`rim${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={s[1]} /><Stop offset="1" stopColor={s[3]} />
        </LinearGradient>
      </Defs>
      <Circle cx={50} cy={50} r={48} fill={`url(#rim${id})`} />
      <Circle cx={50} cy={50} r={40} fill={`url(#face${id})`} />
      <Circle cx={50} cy={50} r={34} fill="none" stroke={s[3]} strokeOpacity={0.45} strokeWidth={2} strokeDasharray="3 3" />
      {mark === 'crown' && <Path d="M30 64 L32 40 L42 52 L50 34 L58 52 L68 40 L70 64 Z" fill={s[3]} fillOpacity={0.75} />}
      {mark === 'star' && <Polygon points="50,28 56,44 73,44 59,54 64,71 50,61 36,71 41,54 27,44 44,44" fill={s[3]} fillOpacity={0.7} />}
      {mark === 'shield' && <Path d="M34 32 H66 V52 C66 64 58 71 50 75 C42 71 34 64 34 52 Z" fill={s[3]} fillOpacity={0.7} />}
      <Path d="M22 34 A32 32 0 0 1 46 18" stroke="#FFF" strokeOpacity={0.55} strokeWidth={4} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

export function CoinCount({ kind, value, size = 18 }: { kind: CoinKind; value: string | number; size?: number }) {
  const tint = kind === 'gold' ? colors.goldLight : kind === 'silver' ? colors.silver : colors.bronze;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Coin kind={kind} size={size} />
      <Text style={{ fontFamily: fonts.number, fontSize: size * 0.85, color: tint }}>{value}</Text>
    </View>
  );
}

// ───────────────────────── Level medallion ─────────────────────────

/** Gilded ring showing progress to the next dynasty rank, with the level in the middle. */
export function Medallion({ level, progress, size = 56, color = colors.gold, children }: {
  level?: number; progress: number; size?: number; color?: string; children?: React.ReactNode;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const r = 44;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.goldLight} /><Stop offset="1" stopColor={colors.goldDeep} />
          </LinearGradient>
        </Defs>
        <Circle cx={50} cy={50} r={r} stroke={colors.goldDark} strokeWidth={7} fill={colors.bgElevated} />
        <Circle cx={50} cy={50} r={r} stroke={color} strokeWidth={7} fill="none" strokeLinecap="round"
          strokeDasharray={`${circ * Math.max(0.02, Math.min(1, progress))} ${circ}`} transform="rotate(-90 50 50)" />
        <Circle cx={50} cy={50} r={36} stroke={`url(#g${id})`} strokeWidth={1.5} fill="none" />
      </Svg>
      {children ?? <Text style={{ fontFamily: fonts.displayBold, color: colors.goldLight, fontSize: size * 0.32 }}>{level}</Text>}
    </View>
  );
}

/** Small diamond-and-line ornament used to separate sections. */
export function Ornament({ width = 160, color = colors.goldDeep }: { width?: number; color?: string }) {
  return (
    <Svg width={width} height={12} viewBox={`0 0 ${width} 12`}>
      <Path d={`M0 6 H${width / 2 - 12}`} stroke={color} strokeWidth={1} />
      <Path d={`M${width / 2 + 12} 6 H${width}`} stroke={color} strokeWidth={1} />
      <Polygon points={`${width / 2},0 ${width / 2 + 7},6 ${width / 2},12 ${width / 2 - 7},6`} fill={color} />
      <Circle cx={width / 2 - 16} cy={6} r={2} fill={color} /><Circle cx={width / 2 + 16} cy={6} r={2} fill={color} />
    </Svg>
  );
}

/** Soft radial halo behind a crest or coin (a real glow on every platform, no square shadows). */
export function Glow({ color = colors.gold, size, strength = 0.55, children }: { color?: string; size: number; strength?: number; children: React.ReactNode }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const s = size * 1.7;
  return (
    <View style={{ width: s, height: s, margin: -(s - size) / 2, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={s} height={s} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
        <Defs>
          <RadialGradient id={`h${id}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={strength} />
            <Stop offset="0.55" stopColor={color} stopOpacity={strength * 0.35} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={s / 2} cy={s / 2} r={s / 2} fill={`url(#h${id})`} />
      </Svg>
      {children}
    </View>
  );
}
