/**
 * Empire Walk theme — neon orange on black (dark) and neon orange on beige-white (light).
 *
 * `colors` is a live object: `applyScheme()` swaps every value in place and the app re-mounts
 * (see state/theme.tsx), so components simply read `colors.x` while rendering.
 * The `gold*` names are the accent ramp (historically gold, now neon orange) and are kept so
 * every screen picks up the new palette without renaming.
 */
export type Scheme = 'dark' | 'light';

const shared = {
  // Metal colours for coins & medals stay metallic in both modes.
  coinGold: '#FFC83D',
  coinSilver: '#D9DEE8',
  coinBronze: '#D08A4E',
  silver: '#D9DEE8',
  silverDeep: '#8D96A8',
  bronze: '#D9803F',
  bronzeDeep: '#7E4A22',
  crimson: '#E8263D',
  crimsonDeep: '#8A0F1F',
  // Secondary accents stay in the orange family so the palette reads as one brand.
  royal: '#FF8A1F',      // amber
  jade: '#18C27A',       // success / completed only
  sapphire: '#FFB020',   // saffron
  danger: '#E5484D',
  success: '#18C27A',
};

const DARK = {
  ...shared,
  bg: '#070707',
  bgElevated: '#111111',
  surface: '#161412',
  surfaceHi: '#1F1B17',
  stone: '#2A241F',
  border: '#33291F',
  text: '#FFF4E6',
  textDim: '#C9BBAA',
  textMute: '#857767',
  textShadow: '#000000',
  gold: '#FF6A00',        // neon orange
  goldLight: '#FF9D4D',   // bright accent text on black
  goldDeep: '#C24A00',
  goldDark: '#4D2208',    // hairlines & input borders
  onAccent: '#140800',
  inset: '#0B0A09',
  bar: '#0B0A09',
  chip: '#000000AA',
  scrim: '#000000B3',
  backdrop: ['#1E0C02', '#0A0908', '#050505'] as string[],
  lattice: 0.06,
  panel: ['#1A1612', '#100E0C', '#0A0909'] as string[],
  mineBubble: '#2B1606',
  rallyBg: '#3A1208',
  systemBanner: '#1A120B',
  selected: '#2B1606',
  atmo: '#3A1E0A',
  atmoHigh: '#140A04',
  space: '#050505',
  mapBrightness: 0.72,
  panelGlow: 0.14,
};

const LIGHT: typeof DARK = {
  ...shared,
  bg: '#FBF6EE',          // beige white
  bgElevated: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceHi: '#FFF8EF',
  stone: '#EFE4D4',
  border: '#EADCC8',
  text: '#1F1811',
  textDim: '#6B5D4F',
  textMute: '#A09383',
  textShadow: '#FFFFFF00',
  gold: '#FF5F00',        // neon orange
  goldLight: '#E35300',   // accent text, deep enough to read on beige
  goldDeep: '#C94700',
  goldDark: '#F4CFAA',    // soft peach hairlines
  onAccent: '#FFFFFF',
  inset: '#FFF9F2',
  bar: '#FFFFFF',
  chip: '#FFFFFFE6',
  scrim: '#2A1A0A66',
  backdrop: ['#FFE9D4', '#FBF6EE', '#F6EEE2'] as string[],
  lattice: 0.08,
  panel: ['#FFFFFF', '#FFFCF8', '#FCF5EC'] as string[],
  mineBubble: '#FFE3CC',
  rallyBg: '#FFE1D6',
  systemBanner: '#FFF1E3',
  selected: '#FFE3CC',
  atmo: '#FFD9B8',
  atmoHigh: '#BFE0FF',
  space: '#DCEBFF',
  mapBrightness: 1,
  panelGlow: 0.1,
};

export const colors = { ...DARK, cyan: DARK.gold, magenta: DARK.crimson, purple: DARK.royal, lime: DARK.jade, orange: DARK.bronze };
export let scheme: Scheme = 'dark';

/** Accent gradient used by primary buttons and frames. */
export const goldGradient: string[] = ['#FFB066', '#FF7A1A', '#E85500'];
/** Panel body gradient. */
export const panelGradient: string[] = [...DARK.panel];

export function applyScheme(s: Scheme) {
  scheme = s;
  const p = s === 'light' ? LIGHT : DARK;
  Object.assign(colors, p, { cyan: p.gold, magenta: p.crimson, purple: p.royal, lime: p.jade, orange: p.bronze });
  goldGradient.splice(0, goldGradient.length, ...(s === 'light' ? ['#FF9A47', '#FF6A00', '#F05400'] : ['#FFB066', '#FF7A1A', '#E85500']));
  panelGradient.splice(0, panelGradient.length, ...p.panel);
}

export const fonts = {
  display: 'CinzelDecorative_700Bold',
  displayBold: 'Cinzel_700Bold',
  heading: 'Cinzel_600SemiBold',
  body: 'Rajdhani_500Medium',
  bodyMedium: 'Rajdhani_600SemiBold',
  bodyBold: 'Rajdhani_700Bold',
  number: 'Rajdhani_700Bold',
};

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };
export const space = (n: number) => n * 4;

export const glow = (color: string, strength = 0.6) => ({
  shadowColor: color,
  shadowOpacity: scheme === 'light' ? strength * 0.6 : strength,
  shadowRadius: scheme === 'light' ? 10 : 16,
  shadowOffset: { width: 0, height: scheme === 'light' ? 4 : 0 },
  elevation: 8,
});

/** Banner colours players can choose for crests. */
export const TINCTURES = [
  '#FF6A00', '#E8263D', '#1E4FA8', '#1D7A4C', '#5B2A86', '#0E7C86',
  '#8C1C5A', '#2F3B4C', '#C9A227', '#6B2E1F', '#3E6B1F', '#141414',
];

/** Mapbox styles for unlockable map themes (all satellite-based). */
export const mapThemes: Record<string, { style: string; tint: string; tintOpacity: number }> = {
  neon_night: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#FF6A00', tintOpacity: 0.25 },
  synthwave: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#2A0B3D', tintOpacity: 0.35 },
  emerald_realm: { style: 'mapbox://styles/mapbox/satellite-v9', tint: '#03251A', tintOpacity: 0.3 },
  molten_core: { style: 'mapbox://styles/mapbox/satellite-v9', tint: '#3A0E05', tintOpacity: 0.35 },
  imperial_gold: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#3A2A08', tintOpacity: 0.3 },
};
