import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useId, useState } from 'react';
import {
  ActivityIndicator, Image, LayoutChangeEvent, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextStyle,
  View, ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Pattern, Polygon, Rect, Stop } from 'react-native-svg';
import { Ornament } from './components/heraldry';
import { colors, fonts, glow, goldGradient, panelGradient, radius, space } from './theme';

// ───────────────────────── Backdrop ─────────────────────────

/** Deep night backdrop with a faint hex lattice, like a war-table map. */
export function Backdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={colors.backdrop as any} style={StyleSheet.absoluteFill} />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <Pattern id="hexbg" width="56" height="48" patternUnits="userSpaceOnUse">
            <Path d="M14 0 H42 L56 24 L42 48 H14 L0 24 Z" fill="none" stroke={colors.gold} strokeOpacity={colors.lattice} strokeWidth={1} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#hexbg)" />
      </Svg>
    </View>
  );
}

export function Screen({ children, scroll = true, padded = true, style }: { children: React.ReactNode; scroll?: boolean; padded?: boolean; style?: StyleProp<ViewStyle> }) {
  const inner = <View style={[padded && { padding: space(4) }, { gap: space(4) }, style]}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <Backdrop />
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: 130 }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

// ───────────────────────── Type ─────────────────────────

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[{ fontFamily: fonts.display, color: colors.text, fontSize: 24, letterSpacing: 0.5,
      textShadowColor: colors.textShadow, textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } }, style]}>{children}</Text>
  );
}

export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ fontFamily: fonts.displayBold, color: colors.gold, fontSize: 13, letterSpacing: 2.2, textTransform: 'uppercase' }, style]}>{children}</Text>;
}

export function T({ children, dim, mute, size = 15, bold, color, style, numberOfLines }: {
  children: React.ReactNode; dim?: boolean; mute?: boolean; size?: number; bold?: boolean; color?: string; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={[{
      fontFamily: bold ? fonts.bodyBold : fonts.body, fontSize: size, lineHeight: size * 1.3,
      color: color ?? (mute ? colors.textMute : dim ? colors.textDim : colors.text),
    }, style]}>{children}</Text>
  );
}

/** Section heading with a gilt diamond. */
export function Section({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Svg width={10} height={10} viewBox="0 0 10 10"><Polygon points="5,0 10,5 5,10 0,5" fill={colors.gold} /></Svg>
        <H2>{title}</H2>
      </View>
      {right}
    </View>
  );
}

// ───────────────────────── Frames ─────────────────────────

/** Chamfered gilt border drawn over any box. */
function GiltFrame({ w, h, accent, notch = 10, thickness = 1.5 }: { w: number; h: number; accent?: string; notch?: number; thickness?: number }) {
  const uid = 'gf' + useId().replace(/[^a-zA-Z0-9]/g, '');
  if (!w || !h) return null;
  const n = notch;
  const d = `M${n} 0.75 H${w - n} L${w - 0.75} ${n} V${h - n} L${w - n} ${h - 0.75} H${n} L0.75 ${h - n} V${n} Z`;
  const inner = `M${n + 3} 4 H${w - n - 3} L${w - 4} ${n + 3} V${h - n - 3} L${w - n - 3} ${h - 4} H${n + 3} L4 ${h - n - 3} V${n + 3} Z`;
  const a = accent ?? colors.gold;
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <SvgGradient id={uid} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={accent ?? colors.goldLight} /><Stop offset="0.5" stopColor={a} stopOpacity={0.85} />
          <Stop offset="1" stopColor={accent ?? colors.goldDeep} stopOpacity={0.9} />
        </SvgGradient>
      </Defs>
      <Path d={d} fill="none" stroke={`url(#${uid})`} strokeWidth={thickness} />
      <Path d={inner} fill="none" stroke={a} strokeOpacity={0.18} strokeWidth={1} />
      {[[n, 0], [w - n, 0], [n, h], [w - n, h]].map(([x, y], i) => (
        <Polygon key={i} points={`${x},${y - 3} ${x + 3},${y} ${x},${y + 3} ${x - 3},${y}`} fill={accent ?? colors.goldLight} />
      ))}
    </Svg>
  );
}

function useSize() {
  const [s, set] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - s.w) > 0.5 || Math.abs(height - s.h) > 0.5) set({ w: width, h: height });
  };
  return [s, onLayout] as const;
}

/** The standard panel: dark lacquer body inside a chamfered gilt frame, optional ribbon title. */
export function Card({ children, accent, style, onPress, title, padding = space(4) }: {
  children: React.ReactNode; accent?: string; style?: StyleProp<ViewStyle>; onPress?: () => void; title?: string; padding?: number;
}) {
  const [size, onLayout] = useSize();
  const body = (
    <View style={[{ marginTop: title ? 12 : 0 }, glow(accent ?? colors.gold, accent ? colors.panelGlow + 0.06 : colors.panelGlow)]}>
      <View onLayout={onLayout}>
        <LinearGradient colors={panelGradient as any} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }}
          style={[{ padding, gap: space(2.5), paddingTop: title ? padding + 8 : padding, borderRadius: 6 }, style]}>
          {children}
        </LinearGradient>
        <GiltFrame w={size.w} h={size.h} accent={accent} />
      </View>
      {title ? <View pointerEvents="none" style={{ position: 'absolute', top: -12, left: 0, right: 0, alignItems: 'center' }}><Ribbon text={title} /></View> : null}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.88 : 1 })}>{body}</Pressable> : body;
}

/** A crimson ribbon banner carrying a title. */
export function Ribbon({ text, color }: { text: string; color?: string }) {
  const c = color ?? colors.gold;
  const [size, onLayout] = useSize();
  const uid = 'rb' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View onLayout={onLayout} style={{ paddingHorizontal: 26, paddingVertical: 4 }}>
      {size.w > 0 && (
        <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill}>
          <Defs>
            <SvgGradient id={uid} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={lighten(c, 0.2)} /><Stop offset="1" stopColor={darken(c, 0.15)} />
            </SvgGradient>
          </Defs>
          <Path d={`M0 0 H${size.w} L${size.w - 12} ${size.h / 2} L${size.w} ${size.h} H0 L12 ${size.h / 2} Z`} fill={`url(#${uid})`} stroke={lighten(c, 0.4)} strokeWidth={1} />
        </Svg>
      )}
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 11, letterSpacing: 2, color: colors.onAccent, textTransform: 'uppercase' }}>{text}</Text>
    </View>
  );
}

// ───────────────────────── Controls ─────────────────────────

function shade(hex: string, f: number) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f))));
  return `#${[c(n >> 16), c((n >> 8) & 255), c(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
export const lighten = (h: string, f = 0.25) => shade(h, f);
export const darken = (h: string, f = 0.35) => shade(h, -f);

/** Beveled gilt (or crimson / jade …) button with a chamfered outline. */
export function Button({ title, onPress, color = colors.gold, variant = 'solid', icon, loading, disabled, style, size = 'md' }: {
  title: string; onPress?: () => void; color?: string; variant?: 'solid' | 'outline' | 'ghost'; icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; size?: 'sm' | 'md' | 'lg';
}) {
  const [s, onLayout] = useSize();
  const isGold = color === colors.gold;
  const fill = variant === 'solid' ? (isGold ? [...goldGradient] : [lighten(color), color, darken(color)]) : [colors.inset + 'CC', colors.inset + 'CC'];
  const fg = variant === 'solid' ? (isGold ? colors.onAccent : '#FFFFFF') : color;
  const pad = size === 'sm' ? 8 : size === 'lg' ? 17 : 12;
  return (
    <Pressable onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [{ opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, variant === 'solid' && glow(color, 0.35), style]}>
      <View onLayout={onLayout}>
        <LinearGradient colors={fill as any} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }}
          style={{ borderRadius: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: pad, paddingHorizontal: 16 }}>
          {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={size === 'sm' ? 14 : 18} color={fg} /> : null}
          <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, fontSize: size === 'sm' ? 10.5 : size === 'lg' ? 15 : 12.5, letterSpacing: 1.5, color: fg, textTransform: 'uppercase' }}>{title}</Text>
        </LinearGradient>
        {variant !== 'ghost' && <GiltFrame w={s.w} h={s.h} notch={6} accent={variant === 'solid' && isGold ? colors.goldDark : color} thickness={1.2} />}
        {variant === 'solid' && <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, top: 2, height: 1, backgroundColor: '#FFFFFF55' }} />}
      </View>
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {props.label ? <Text style={{ fontFamily: fonts.heading, color: colors.textDim, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase' }}>{props.label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.textMute}
        {...props}
        style={[{ backgroundColor: colors.inset, borderWidth: 1, borderColor: colors.goldDark, borderRadius: radius.sm,
          paddingHorizontal: 14, paddingVertical: 12, color: colors.text, fontFamily: fonts.bodyMedium, fontSize: 16 }, props.style]}
      />
    </View>
  );
}

/** Engraved stat plaque. */
export function Stat({ label, value, color = colors.gold, icon, iconNode }: {
  label: string; value: string; color?: string; icon?: keyof typeof Ionicons.glyphMap; iconNode?: React.ReactNode;
}) {
  return (
    <View style={{ flex: 1, minWidth: 92, backgroundColor: colors.inset, borderRadius: radius.sm, paddingVertical: 10, paddingHorizontal: 10,
      borderWidth: 1, borderColor: colors.goldDark, borderTopColor: color, borderTopWidth: 2, gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        {iconNode ?? (icon ? <Ionicons name={icon} size={13} color={color} /> : null)}
        <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.heading, color: colors.textMute, fontSize: 9.5, letterSpacing: 1.2, textTransform: 'uppercase' }}>{label}</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.number, color: colors.text, fontSize: value.length > 7 ? 18 : 22 }}>{value}</Text>
    </View>
  );
}

export function Progress({ value, color = colors.gold, height = 8 }: { value: number; color?: string; height?: number }) {
  const v = Math.max(0.02, Math.min(1, value));
  return (
    <View style={{ height, backgroundColor: colors.inset, borderRadius: height, borderWidth: 1, borderColor: colors.goldDark, overflow: 'hidden' }}>
      <LinearGradient colors={[lighten(color), color, darken(color)]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ width: `${v * 100}%`, height: '100%' }} />
    </View>
  );
}

export function Avatar({ uri, name, color = colors.gold, size = 44 }: { uri?: string | null; name: string; color?: string; size?: number }) {
  return (
    <LinearGradient colors={[...goldGradient] as any} style={{ width: size, height: size, borderRadius: size / 2, padding: 2 }}>
      <View style={{ flex: 1, borderRadius: size / 2, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1.5, borderColor: color }}>
        {uri ? <Image source={{ uri }} style={{ width: size, height: size }} /> :
          <Text style={{ fontFamily: fonts.display, color: colors.goldLight, fontSize: size * 0.4 }}>{name.slice(0, 1).toUpperCase()}</Text>}
      </View>
    </LinearGradient>
  );
}

/** Selector chip. */
export function Pill({ label, color = colors.gold, active, onPress }: { label: string; color?: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={{
      paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderRadius: 3,
      borderColor: active ? color : colors.border, backgroundColor: active ? color : colors.inset,
    }}>
      <Text style={{ fontFamily: active ? fonts.displayBold : fonts.heading, fontSize: 10.5, letterSpacing: 1, color: active ? (color === colors.gold ? colors.onAccent : '#FFFFFF') : colors.textDim, textTransform: 'uppercase' }}>{label}</Text>
    </Pressable>
  );
}

/** Segmented tabs with a gilt underline on the active tab. */
export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.goldDark }}>
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <Pressable key={t.key} onPress={() => onChange(t.key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10 }}>
            <Text numberOfLines={1} style={{ fontFamily: on ? fonts.displayBold : fonts.heading, color: on ? colors.goldLight : colors.textMute, fontSize: 11.5, letterSpacing: 1.2, textTransform: 'uppercase' }}>{t.label}</Text>
            {on && <LinearGradient colors={['transparent', colors.gold, 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', bottom: -1, left: 6, right: 6, height: 2 }} />}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Row({ children, gap = 8, style }: { children: React.ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider() {
  return <View style={{ alignItems: 'center', paddingVertical: 2 }}><Ornament width={180} /></View>;
}

export function Empty({ icon = 'map-outline', text }: { icon?: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 24, gap: 10 }}>
      <Ionicons name={icon} size={34} color={colors.goldDeep} />
      <T dim style={{ textAlign: 'center' }}>{text}</T>
    </View>
  );
}

export function Loading() {
  return <View style={{ padding: 32 }}><ActivityIndicator color={colors.gold} /></View>;
}
