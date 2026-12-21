import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import {
  ActivityIndicator, Image, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, glow, radius, space } from './theme';

export function Screen({ children, scroll = true, padded = true, style }: { children: React.ReactNode; scroll?: boolean; padded?: boolean; style?: StyleProp<ViewStyle> }) {
  const inner = <View style={[padded && { padding: space(4) }, { gap: space(4) }, style]}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <LinearGradient colors={['#120A2A', colors.bg, colors.bg]} style={StyleSheet.absoluteFill} />
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: 120 }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ fontFamily: fonts.display, color: colors.text, fontSize: 24, letterSpacing: 1 }, style]}>{children}</Text>;
}

export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ fontFamily: fonts.displayBold, color: colors.text, fontSize: 15, letterSpacing: 1.5, textTransform: 'uppercase' }, style]}>{children}</Text>;
}

export function T({ children, dim, mute, size = 15, bold, color, style, numberOfLines }: {
  children: React.ReactNode; dim?: boolean; mute?: boolean; size?: number; bold?: boolean; color?: string; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={[{
      fontFamily: bold ? fonts.bodyBold : fonts.body, fontSize: size,
      color: color ?? (mute ? colors.textMute : dim ? colors.textDim : colors.text),
    }, style]}>{children}</Text>
  );
}

export function Card({ children, accent, style, onPress }: { children: React.ReactNode; accent?: string; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const body = (
    <LinearGradient
      colors={[colors.surfaceHi, colors.surface]}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[{ borderRadius: radius.lg, padding: space(4), borderWidth: 1, borderColor: accent ? accent + '66' : colors.border, gap: space(2) },
        accent ? glow(accent, 0.25) : null, style]}
    >
      {children}
    </LinearGradient>
  );
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>{body}</Pressable> : body;
}

export function Button({ title, onPress, color = colors.cyan, variant = 'solid', icon, loading, disabled, style }: {
  title: string; onPress?: () => void; color?: string; variant?: 'solid' | 'outline' | 'ghost'; icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const solid = variant === 'solid';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 18,
        borderRadius: radius.md, backgroundColor: solid ? color : 'transparent', borderWidth: variant === 'outline' ? 1.5 : 0,
        borderColor: color, opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
      }, solid && glow(color, 0.45), style]}
    >
      {loading ? <ActivityIndicator color={solid ? colors.bg : color} /> : icon ? <Ionicons name={icon} size={18} color={solid ? colors.bg : color} /> : null}
      <Text style={{ fontFamily: fonts.displayBold, fontSize: 13, letterSpacing: 1.2, color: solid ? colors.bg : color, textTransform: 'uppercase' }}>{title}</Text>
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {props.label ? <T dim size={13}>{props.label}</T> : null}
      <TextInput
        placeholderTextColor={colors.textMute}
        {...props}
        style={[{ backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
          paddingHorizontal: 14, paddingVertical: 12, color: colors.text, fontFamily: fonts.body, fontSize: 16 }, props.style]}
      />
    </View>
  );
}

export function Stat({ label, value, color = colors.cyan, icon }: { label: string; value: string; color?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={{ flex: 1, minWidth: 96, backgroundColor: colors.bgElevated, borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: color + '33', gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {icon ? <Ionicons name={icon} size={14} color={color} /> : null}
        <T mute size={11} numberOfLines={1} style={{ flexShrink: 1, textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</T>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.displayBold, color: colors.text, fontSize: value.length > 6 ? 15 : 18 }}>{value}</Text>
    </View>
  );
}

export function Progress({ value, color = colors.cyan, height = 8 }: { value: number; color?: string; height?: number }) {
  return (
    <View style={{ height, backgroundColor: colors.bgElevated, borderRadius: height, overflow: 'hidden' }}>
      <LinearGradient colors={[color, color + '99']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
        style={{ width: `${Math.max(2, Math.min(100, value * 100))}%`, height: '100%', borderRadius: height }} />
    </View>
  );
}

export function Avatar({ uri, name, color = colors.cyan, size = 44 }: { uri?: string | null; name: string; color?: string; size?: number }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: color, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, overflow: 'hidden' }, glow(color, 0.4)]}>
      {uri ? <Image source={{ uri }} style={{ width: size, height: size }} /> :
        <Text style={{ fontFamily: fonts.display, color, fontSize: size * 0.4 }}>{name.slice(0, 1).toUpperCase()}</Text>}
    </View>
  );
}

export function Pill({ label, color = colors.cyan, active, onPress }: { label: string; color?: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1,
      borderColor: active ? color : colors.border, backgroundColor: active ? color + '22' : 'transparent' }}>
      <T size={13} bold={active} color={active ? color : colors.textDim}>{label}</T>
    </Pressable>
  );
}

export function Row({ children, gap = 8, style }: { children: React.ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Empty({ icon = 'planet-outline', text }: { icon?: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 24, gap: 8 }}>
      <Ionicons name={icon} size={36} color={colors.textMute} />
      <T mute style={{ textAlign: 'center' }}>{text}</T>
    </View>
  );
}

export function Loading() {
  return <View style={{ padding: 32 }}><ActivityIndicator color={colors.cyan} /></View>;
}
