/**
 * Empire Walk theme — monochrome: white on black (dark) and black on white (light).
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
  bgElevated: '#0D0D0D',
  surface: '#111111',
  surfaceHi: '#1A1A1A',
  stone: '#262626',
  border: '#2A2A2A',
  text: '#FFFFFF',
  textDim: '#B3B3B3',
  textMute: '#737373',
  textShadow: '#000000',
  gold: '#FFFFFF',        // accent: white on black
  goldLight: '#FFFFFF',
  goldDeep: '#BDBDBD',
  goldDark: '#2E2E2E',    // hairlines & input borders
  onAccent: '#000000',
  royal: '#D4D4D4',
  sapphire: '#A3A3A3',
  jade: '#FFFFFF',        // "complete" progress
  success: '#FFFFFF',
  inset: '#080808',
  bar: '#000000',
  chip: '#000000B3',
  scrim: '#000000B3',
  backdrop: ['#161616', '#060606', '#000000'] as string[],
  lattice: 0.05,
  panel: ['#151515', '#0C0C0C', '#080808'] as string[],
  mineBubble: '#1F1F1F',
  rallyBg: '#262626',
  systemBanner: '#121212',
  selected: '#262626',
  atmo: '#2A2A2A',
  atmoHigh: '#0A0A0A',
  space: '#000000',
  mapBrightness: 0.75,
  panelGlow: 0.08,
};

const LIGHT: typeof DARK = {
  ...shared,
  bg: '#FFFFFF',
  bgElevated: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceHi: '#F7F7F7',
  stone: '#EBEBEB',
  border: '#E3E3E3',
  text: '#0A0A0A',
  textDim: '#525252',
  textMute: '#9E9E9E',
  textShadow: '#FFFFFF00',
  gold: '#000000',        // accent: black on white
  goldLight: '#000000',
  goldDeep: '#3D3D3D',
  goldDark: '#D9D9D9',
  onAccent: '#FFFFFF',
  royal: '#3D3D3D',
  sapphire: '#6B6B6B',
  jade: '#000000',
  success: '#000000',
  inset: '#FAFAFA',
  bar: '#FFFFFF',
  chip: '#FFFFFFE6',
  scrim: '#00000066',
  backdrop: ['#F2F2F2', '#FFFFFF', '#FAFAFA'] as string[],
  lattice: 0.05,
  panel: ['#FFFFFF', '#FFFFFF', '#FAFAFA'] as string[],
  mineBubble: '#F0F0F0',
  rallyBg: '#EBEBEB',
  systemBanner: '#F7F7F7',
  selected: '#EBEBEB',
  atmo: '#E6E6E6',
  atmoHigh: '#CFCFCF',
  space: '#F2F2F2',
  mapBrightness: 1,
  panelGlow: 0.08,
};

export const colors = { ...DARK, cyan: DARK.gold, magenta: DARK.crimson, purple: DARK.royal, lime: DARK.jade, orange: DARK.bronze };
export let scheme: Scheme = 'dark';

/** Accent gradient used by primary buttons and frames. */
export const goldGradient: string[] = ['#FFFFFF', '#EDEDED', '#CFCFCF'];
/** Panel body gradient. */
export const panelGradient: string[] = [...DARK.panel];

export function applyScheme(s: Scheme) {
  scheme = s;
  const p = s === 'light' ? LIGHT : DARK;
  Object.assign(colors, p, { cyan: p.gold, magenta: p.crimson, purple: p.royal, lime: p.jade, orange: p.bronze });
  goldGradient.splice(0, goldGradient.length, ...(s === 'light' ? ['#3A3A3A', '#141414', '#000000'] : ['#FFFFFF', '#EDEDED', '#CFCFCF']));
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
