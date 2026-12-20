export const colors = {
  bg: '#07070F',
  bgElevated: '#0D0D1A',
  surface: '#141428',
  surfaceHi: '#1C1C36',
  border: '#2A2A4A',
  text: '#F2F3FF',
  textDim: '#9A9CC0',
  textMute: '#5E6088',
  cyan: '#00F0FF',
  magenta: '#FF2E88',
  purple: '#9D4EDD',
  lime: '#39FF14',
  gold: '#FFB800',
  orange: '#FF5F1F',
  danger: '#FF3864',
  success: '#39FF14',
};

export const fonts = {
  display: 'Orbitron_800ExtraBold',
  displayBold: 'Orbitron_700Bold',
  body: 'ChakraPetch_400Regular',
  bodyMedium: 'ChakraPetch_500Medium',
  bodyBold: 'ChakraPetch_700Bold',
};

export const radius = { sm: 8, md: 14, lg: 22, pill: 999 };
export const space = (n: number) => n * 4;

export const glow = (color: string, strength = 0.6) => ({
  shadowColor: color,
  shadowOpacity: strength,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 0 },
  elevation: 8,
});

/** Map themes unlocked in the shop (Google Maps style JSON; Apple Maps uses dark mode). */
const base = (land: string, road: string, water: string, label: string) => [
  { elementType: 'geometry', stylers: [{ color: land }] },
  { elementType: 'labels.text.fill', stylers: [{ color: label }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: land }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#0E1A14' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: road }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: water }] },
];

export const mapThemes: Record<string, object[]> = {
  neon_night: base('#0A0A16', '#1E1E3C', '#050510', '#6A6C9A'),
  synthwave: base('#140A24', '#3A1650', '#0A0518', '#B07CD8'),
  emerald_realm: base('#06140E', '#123828', '#03100C', '#5FB08A'),
  molten_core: base('#120808', '#3A1408', '#080303', '#D07A50'),
  imperial_gold: base('#100D06', '#3A2E10', '#080602', '#D8B46A'),
};
