/**
 * Empire Walk theme — luxury monochrome: white on black (dark) and black on white (light).
 * Hairlines instead of frames, generous space, one editorial serif for names.
 *
 * `colors` is a live object: `applyScheme()` swaps every value in place and the app re-mounts
 * (see state/theme.tsx), so components simply read `colors.x` while rendering.
 * The `gold*` names are the accent ramp (historically gold, now white/black) and are kept so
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
  // Red is reserved for errors and destructive actions.
  crimson: '#E5484D',
  crimsonDeep: '#8A1F22',
  danger: '#E5484D',
};

const DARK = {
  ...shared,
  bg: '#000000',
  bgElevated: '#0A0A0A',
  surface: '#0E0E0E',
  surfaceHi: '#161616',
  stone: '#1F1F1F',
  border: '#FFFFFF14',     // hairline
  hairline: '#FFFFFF1F',
  text: '#F5F5F5',
  textDim: '#A3A3A3',
  textMute: '#6B6B6B',
  textShadow: '#00000000',
  gold: '#FFFFFF',        // accent: white on black
  goldLight: '#FFFFFF',
  goldDeep: '#8A8A8A',
  goldDark: '#FFFFFF1A',  // hairlines & input borders
  onAccent: '#000000',
  royal: '#D4D4D4',
  sapphire: '#A3A3A3',
  jade: '#FFFFFF',
  success: '#FFFFFF',
  inset: '#141414',
  bar: '#0B0B0BE6',
  chip: '#FFFFFF0F',
  scrim: '#000000B3',
  backdrop: ['#000000', '#000000', '#000000'] as string[],
  lattice: 0,
  panel: ['#0E0E0E', '#0E0E0E', '#0E0E0E'] as string[],
  mineBubble: '#FFFFFF',
  mineText: '#000000',
  rallyBg: '#161616',
  systemBanner: '#0E0E0E',
  selected: '#1F1F1F',
  atmo: '#2A2A2A',
  atmoHigh: '#0A0A0A',
  space: '#000000',
  mapBrightness: 0.7,
  panelGlow: 0,
  glass: '#0A0A0AB3',
};

const LIGHT: typeof DARK = {
  ...shared,
  bg: '#FFFFFF',
  bgElevated: '#FFFFFF',
  surface: '#F6F6F6',
  surfaceHi: '#EFEFEF',
  stone: '#E8E8E8',
  border: '#0000000F',
  hairline: '#0000001A',
  text: '#0A0A0A',
  textDim: '#5C5C5C',
  textMute: '#9A9A9A',
  textShadow: '#FFFFFF00',
  gold: '#000000',        // accent: black on white
  goldLight: '#000000',
  goldDeep: '#707070',
  goldDark: '#00000014',
  onAccent: '#FFFFFF',
  royal: '#3D3D3D',
  sapphire: '#6B6B6B',
  jade: '#000000',
  success: '#000000',
  inset: '#EFEFEF',
  bar: '#FFFFFFE6',
  chip: '#0000000A',
  scrim: '#00000066',
  backdrop: ['#FFFFFF', '#FFFFFF', '#FFFFFF'] as string[],
  lattice: 0,
  panel: ['#F6F6F6', '#F6F6F6', '#F6F6F6'] as string[],
  mineBubble: '#000000',
  mineText: '#FFFFFF',
  rallyBg: '#EFEFEF',
  systemBanner: '#F6F6F6',
  selected: '#E8E8E8',
  atmo: '#E6E6E6',
  atmoHigh: '#CFCFCF',
  space: '#F2F2F2',
  mapBrightness: 1,
  panelGlow: 0,
  glass: '#FFFFFFC7',
};

export const colors = { ...DARK, cyan: DARK.gold, magenta: DARK.goldDeep, purple: DARK.royal, lime: DARK.jade, orange: DARK.bronze };
export let scheme: Scheme = 'dark';

/** Accent gradient used by primary buttons and frames. */
export const goldGradient: string[] = ['#FFFFFF', '#FFFFFF'];
/** Panel body gradient. */
export const panelGradient: string[] = [...DARK.panel];

export function applyScheme(s: Scheme) {
  scheme = s;
  const p = s === 'light' ? LIGHT : DARK;
  Object.assign(colors, p, { cyan: p.gold, magenta: p.goldDeep, purple: p.royal, lime: p.jade, orange: p.bronze });
  goldGradient.splice(0, goldGradient.length, ...(s === 'light' ? ['#000000', '#000000'] : ['#FFFFFF', '#FFFFFF']));
  panelGradient.splice(0, panelGradient.length, ...p.panel);
}

export const fonts = {
  // Editorial serif for names and hero moments; a tight grotesk for everything else.
  serif: 'InstrumentSerif_400Regular',
  serifItalic: 'InstrumentSerif_400Regular_Italic',
  display: 'InstrumentSerif_400Regular',
  displayBold: 'InterTight_600SemiBold',
  heading: 'InterTight_500Medium',
  body: 'InterTight_400Regular',
  bodyMedium: 'InterTight_500Medium',
  bodyBold: 'InterTight_600SemiBold',
  number: 'InterTight_500Medium',
  light: 'InterTight_300Light',
};

export const radius = { sm: 10, md: 14, lg: 22, pill: 999 };
export const space = (n: number) => n * 4;

/** Shared text styles. */
export const typo = {
  eyebrow: { fontFamily: 'InterTight_500Medium', fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase' as const },
  num: { fontVariant: ['tabular-nums'] as any },
};

/** Soft elevation. Light mode gets a gentle drop shadow; dark mode stays flat (no neon glows). */
export const glow = (_color?: string, strength = 0.6) => scheme === 'light'
  ? { shadowColor: '#000000', shadowOpacity: 0.08 * Math.min(1, strength * 1.6), shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 }
  : {};

/** Banner colours players can choose for crests. */
export const TINCTURES = [
  '#F2F2F2', '#E8263D', '#1E4FA8', '#1D7A4C', '#5B2A86', '#0E7C86',
  '#8C1C5A', '#2F3B4C', '#C9A227', '#6B2E1F', '#3E6B1F', '#141414',
];

/** Mapbox styles for unlockable map themes (all satellite-based). */
export const mapThemes: Record<string, { style: string; tint: string; tintOpacity: number }> = {
  neon_night: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#000000', tintOpacity: 0.25 },
  synthwave: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#2A0B3D', tintOpacity: 0.35 },
  emerald_realm: { style: 'mapbox://styles/mapbox/satellite-v9', tint: '#03251A', tintOpacity: 0.3 },
  molten_core: { style: 'mapbox://styles/mapbox/satellite-v9', tint: '#3A0E05', tintOpacity: 0.35 },
  imperial_gold: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#3A2A08', tintOpacity: 0.3 },
};
