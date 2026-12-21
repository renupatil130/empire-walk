import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator, Image, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextStyle,
  View, ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, glow, radius, space, typo } from './theme';

/**
 * Empire Walk UI kit — luxury monochrome.
 * Rules: one surface level, hairlines instead of frames, no gradients or glows,
 * big confident numbers, an editorial serif for names, sentence-case buttons.
 */

// ───────────────────────── Backdrop ─────────────────────────

export function Backdrop() {
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} pointerEvents="none" />;
}

export function Screen({ children, scroll = true, padded = true, style }: { children: React.ReactNode; scroll?: boolean; padded?: boolean; style?: StyleProp<ViewStyle> }) {
  const inner = <View style={[padded && { paddingHorizontal: space(5), paddingTop: space(4) }, { gap: space(5) }, style]}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: 140 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

// ───────────────────────── Type ─────────────────────────

/** Editorial serif headline. */
export function H1({ children, style, size = 34 }: { children: React.ReactNode; style?: StyleProp<TextStyle>; size?: number }) {
  return <Text style={[{ fontFamily: fonts.serif, color: colors.text, fontSize: size, lineHeight: size * 1.08, letterSpacing: -0.3 }, style]}>{children}</Text>;
}

/** Small uppercase label. */
export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[typo.eyebrow, { color: colors.textMute }, style]}>{children}</Text>;
}
export const Eyebrow = H2;

export function T({ children, dim, mute, size = 15, bold, color, style, numberOfLines }: {
  children: React.ReactNode; dim?: boolean; mute?: boolean; size?: number; bold?: boolean; color?: string; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={[{
      fontFamily: bold ? fonts.bodyBold : fonts.body, fontSize: size, lineHeight: size * 1.4, letterSpacing: -0.1,
      color: color ?? (mute ? colors.textMute : dim ? colors.textDim : colors.text),
    }, style]}>{children}</Text>
  );
}

/** A big tabular number with an optional unit. */
export function BigNumber({ value, unit, size = 56, color, style }: { value: string; unit?: string; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[{ fontFamily: fonts.light, fontSize: size, lineHeight: size * 1.05, letterSpacing: -size * 0.035, color: color ?? colors.text }, typo.num, style]}>
      {value}{unit ? <Text style={{ fontFamily: fonts.body, fontSize: size * 0.32, letterSpacing: 0, color: colors.textDim }}>{' ' + unit}</Text> : null}
    </Text>
  );
}

/** Section heading: eyebrow on the left, optional action on the right. */
export function Section({ title, right, action, onAction }: { title: string; right?: React.ReactNode; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space(3) }}>
      <H2>{title}</H2>
      {right ?? (action ? (
        <Pressable onPress={onAction} hitSlop={10}><Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.text }}>{action}</Text></Pressable>
      ) : null)}
    </View>
  );
}

// ───────────────────────── Surfaces ─────────────────────────

/** The standard panel: one flat surface, a hairline, generous radius. `title` renders as an eyebrow inside. */
export function Card({ children, style, onPress, title, padding = space(5), flush, right }: {
  children: React.ReactNode; accent?: string; style?: StyleProp<ViewStyle>; onPress?: () => void; title?: string; padding?: number; flush?: boolean; right?: React.ReactNode;
}) {
  const body = (
    <View style={[{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border,
      padding: flush ? 0 : padding, gap: space(3), overflow: 'hidden' }, glow(), style]}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: flush ? padding : 0, paddingTop: flush ? padding : 0 }}>
          <H2>{title}</H2>
          {right ?? (onPress ? <Ionicons name="arrow-forward" size={16} color={colors.textMute} /> : null)}
        </View>
      ) : null}
      {children}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>{body}</Pressable> : body;
}

/** Kept for compatibility: a quiet label tag. */
export function Ribbon({ text }: { text: string; color?: string }) {
  return <H2>{text}</H2>;
}

/** A list row: leading icon/node, title + subtitle, trailing value or chevron, hairline below. */
export function ListRow({ icon, leading, title, subtitle, value, onPress, last, chevron = !!onPress }: {
  icon?: keyof typeof Ionicons.glyphMap; leading?: React.ReactNode; title: string; subtitle?: string; value?: React.ReactNode; onPress?: () => void; last?: boolean; chevron?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 15, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth * 2, borderColor: colors.border }}>
        {leading ?? (icon ? (
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={17} color={colors.text} />
          </View>
        ) : null)}
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.bodyMedium, fontSize: 15.5, color: colors.text, letterSpacing: -0.2 }}>{title}</Text>
          {subtitle ? <Text numberOfLines={2} style={{ fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textDim }}>{subtitle}</Text> : null}
        </View>
        {typeof value === 'string' ? <Text style={[{ fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.text }, typo.num]}>{value}</Text> : value}
        {chevron ? <Ionicons name="chevron-forward" size={16} color={colors.textMute} /> : null}
      </View>
    </Pressable>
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

/**
 * Pill button. Solid = inverted (white on black / black on white); outline = hairline; ghost = text.
 * A non-accent `color` (e.g. danger) tints solid/outline buttons.
 */
export function Button({ title, onPress, color, variant = 'solid', icon, loading, disabled, style, size = 'md', arrow }: {
  title: string; onPress?: () => void; color?: string; variant?: 'solid' | 'outline' | 'ghost'; icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; size?: 'sm' | 'md' | 'lg'; arrow?: boolean;
}) {
  const accent = !color || color === colors.gold || color === colors.jade;
  const tint = accent ? colors.text : color!;
  const bg = variant === 'solid' ? tint : 'transparent';
  const fg = variant === 'solid' ? (accent ? colors.bg : '#FFFFFF') : tint;
  const h = size === 'sm' ? 36 : size === 'lg' ? 58 : 48;
  const showArrow = arrow ?? size === 'lg';
  return (
    <Pressable onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [{ opacity: disabled ? 0.35 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.985 : 1 }] }, style]}>
      <View style={{ height: h, borderRadius: radius.pill, backgroundColor: bg, borderWidth: variant === 'outline' ? 1 : 0, borderColor: accent ? colors.hairline : tint,
        flexDirection: 'row', alignItems: 'center', justifyContent: showArrow ? 'space-between' : 'center', gap: 8,
        paddingLeft: showArrow ? 24 : size === 'sm' ? 14 : 20, paddingRight: showArrow ? 8 : size === 'sm' ? 14 : 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
          {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={size === 'sm' ? 14 : 17} color={fg} /> : null}
          <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.bodyBold, fontSize: size === 'sm' ? 13 : size === 'lg' ? 16.5 : 15, letterSpacing: -0.2, color: fg }}>{title}</Text>
        </View>
        {showArrow && (
          <View style={{ width: h - 16, height: h - 16, borderRadius: radius.pill, backgroundColor: variant === 'solid' ? fg : tint, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="arrow-forward" size={18} color={variant === 'solid' ? bg : colors.bg} />
          </View>
        )}
      </View>
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 8 }}>
      {props.label ? <H2>{props.label}</H2> : null}
      <TextInput
        placeholderTextColor={colors.textMute}
        {...props}
        style={[{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
          paddingHorizontal: 16, paddingVertical: 14, color: colors.text, fontFamily: fonts.body, fontSize: 16 }, props.style]}
      />
    </View>
  );
}

/** A stat: big number over a quiet label. Put several in a <StatRow> for hairline separators. */
export function Stat({ label, value, iconNode, first, size = 24 }: {
  label: string; value: string; color?: string; icon?: keyof typeof Ionicons.glyphMap; iconNode?: React.ReactNode; first?: boolean; size?: number;
}) {
  return (
    <View style={{ flex: 1, minWidth: 80, gap: 4, paddingLeft: first ? 0 : 14, borderLeftWidth: first ? 0 : StyleSheet.hairlineWidth * 2, borderColor: colors.hairline }}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: fonts.bodyMedium, color: colors.text, fontSize: value.length > 7 ? size - 4 : size, letterSpacing: -0.6 }, typo.num]}>{value}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        {iconNode}
        <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.body, color: colors.textDim, fontSize: 12.5 }}>{label}</Text>
      </View>
    </View>
  );
}

export function StatRow({ children }: { children: React.ReactNode }) {
  const kids = React.Children.toArray(children).filter(Boolean) as React.ReactElement<any>[];
  return <View style={{ flexDirection: 'row' }}>{kids.map((k, i) => React.cloneElement(k, { first: i === 0, key: i }))}</View>;
}

export function Progress({ value, color, height = 3 }: { value: number; color?: string; height?: number }) {
  const v = Math.max(0.015, Math.min(1, value));
  return (
    <View style={{ height, backgroundColor: colors.hairline, borderRadius: height, overflow: 'hidden' }}>
      <View style={{ width: `${v * 100}%`, height: '100%', borderRadius: height, backgroundColor: color && color !== colors.gold && color !== colors.jade ? color : colors.text }} />
    </View>
  );
}

export function Avatar({ uri, name, color, size = 44 }: { uri?: string | null; name: string; color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceHi, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
      borderWidth: color && color !== colors.gold ? 1.5 : 0, borderColor: color }}>
      {uri ? <Image source={{ uri }} style={{ width: size, height: size }} /> :
        <Text style={{ fontFamily: fonts.serif, color: colors.text, fontSize: size * 0.46 }}>{name.slice(0, 1).toUpperCase()}</Text>}
    </View>
  );
}

/** Selector chip. */
export function Pill({ label, active, onPress }: { label: string; color?: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={{
      paddingHorizontal: 14, height: 34, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1,
      borderColor: active ? colors.text : colors.hairline, backgroundColor: active ? colors.text : 'transparent',
    }}>
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, letterSpacing: -0.1, color: active ? colors.bg : colors.textDim }}>{label}</Text>
    </Pressable>
  );
}

/** Segmented control. */
export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, padding: 4, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.border }}>
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <Pressable key={t.key} onPress={() => onChange(t.key)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', height: 34, borderRadius: radius.pill,
            backgroundColor: on ? colors.text : 'transparent' }}>
            <Text numberOfLines={1} style={{ fontFamily: fonts.bodyMedium, color: on ? colors.bg : colors.textDim, fontSize: 13, letterSpacing: -0.1 }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Row({ children, gap = 8, style }: { children: React.ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline }, style]} />;
}

export function Empty({ icon = 'map-outline', text }: { icon?: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 36, paddingHorizontal: 24, gap: 12 }}>
      <Ionicons name={icon} size={26} color={colors.textMute} />
      <T dim size={14} style={{ textAlign: 'center' }}>{text}</T>
    </View>
  );
}

export function Loading() {
  return <View style={{ padding: 32 }}><ActivityIndicator color={colors.text} /></View>;
}
