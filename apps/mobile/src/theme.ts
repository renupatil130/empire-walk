/**
 * "Dynasty" design system — obsidian and gilt, like the war table of an old empire.
 * Gold is reserved for frames, honours and currency; each empire brings its own banner colour.
 */
export const colors = {
  bg: '#07060A',
  bgElevated: '#0E0B13',
  surface: '#16111D',
  surfaceHi: '#211A2B',
  stone: '#2B2433',
  border: '#3A2F45',
  text: '#F4EAD5',          // ivory
  textDim: '#B9A98A',       // parchment
  textMute: '#7A6D5C',
  gold: '#E8C170',
  goldLight: '#FFE7A8',
  goldDeep: '#A8792E',
  goldDark: '#5E4216',
  silver: '#D9DEE8',
  silverDeep: '#8D96A8',
  bronze: '#D08A4E',
  bronzeDeep: '#7E4A22',
  crimson: '#C2263F',
  crimsonDeep: '#6E0F22',
  royal: '#6C3BAA',
  jade: '#2FBF86',
  sapphire: '#3C7DDB',
  danger: '#E5484D',
  success: '#2FBF86',
  // legacy aliases used by older screens
  cyan: '#E8C170',
  magenta: '#C2263F',
  purple: '#6C3BAA',
  lime: '#2FBF86',
  orange: '#D08A4E',
};

export const fonts = {
  display: 'CinzelDecorative_700Bold',
  displayBold: 'Cinzel_700Bold',
  heading: 'Cinzel_600SemiBold',
  body: 'Rajdhani_500Medium',
  bodyMedium: 'Rajdhani_600SemiBold',
  bodyBold: 'Rajdhani_700Bold',
  number: 'Rajdhani_700Bold',
};

export const radius = { sm: 6, md: 10, lg: 14, pill: 999 };
export const space = (n: number) => n * 4;

export const glow = (color: string, strength = 0.6) => ({
  shadowColor: color,
  shadowOpacity: strength,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 0 },
  elevation: 8,
});

export const goldGradient = [colors.goldLight, colors.gold, colors.goldDeep] as const;
export const panelGradient = ['#1E1727', '#130F1A', '#0D0A12'] as const;

/** Empire banner colours players can choose (rich, heraldic tinctures). */
export const TINCTURES = [
  '#B3122E', '#1E4FA8', '#1D7A4C', '#5B2A86', '#C96A12', '#0E7C86',
  '#8C1C5A', '#2F3B4C', '#A88A1E', '#6B2E1F', '#3E6B1F', '#1C1C1C',
];

/** Mapbox styles per unlockable map theme (all satellite-based). */
export const mapThemes: Record<string, { style: string; tint: string; tintOpacity: number }> = {
  neon_night: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#07060A', tintOpacity: 0.25 },
  synthwave: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#2A0B3D', tintOpacity: 0.35 },
  emerald_realm: { style: 'mapbox://styles/mapbox/satellite-v9', tint: '#03251A', tintOpacity: 0.3 },
  molten_core: { style: 'mapbox://styles/mapbox/satellite-v9', tint: '#3A0E05', tintOpacity: 0.35 },
  imperial_gold: { style: 'mapbox://styles/mapbox/satellite-streets-v12', tint: '#3A2A08', tintOpacity: 0.3 },
};
