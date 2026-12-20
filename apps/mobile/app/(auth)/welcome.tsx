import { Link } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGrad, Polygon, Stop } from 'react-native-svg';
import { colors, fonts } from '../../src/theme';
import { Button, Screen, T } from '../../src/ui';

function HexLogo() {
  const hex = (cx: number, cy: number, r: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
    }).join(' ');
  const cells: [number, number, string][] = [
    [100, 100, 'a'], [100, 48, 'b'], [145, 74, 'a'], [145, 126, 'c'], [100, 152, 'b'], [55, 126, 'a'], [55, 74, 'c'],
  ];
  return (
    <Svg width={200} height={200} viewBox="0 0 200 200">
      <Defs>
        <SvgGrad id="a" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.cyan} stopOpacity="0.9" /><Stop offset="1" stopColor={colors.purple} stopOpacity="0.5" /></SvgGrad>
        <SvgGrad id="b" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.magenta} stopOpacity="0.85" /><Stop offset="1" stopColor={colors.purple} stopOpacity="0.4" /></SvgGrad>
        <SvgGrad id="c" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.gold} stopOpacity="0.8" /><Stop offset="1" stopColor={colors.magenta} stopOpacity="0.3" /></SvgGrad>
      </Defs>
      {cells.map(([x, y, g], i) => (
        <Polygon key={i} points={hex(x, y, 28)} fill={`url(#${g})`} stroke={colors.bg} strokeWidth={3} />
      ))}
    </Svg>
  );
}

export default function Welcome() {
  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: 40, gap: 16 }}>
        <HexLogo />
        <Text style={{ fontFamily: fonts.display, fontSize: 34, color: colors.text, letterSpacing: 3, textAlign: 'center' }}>EMPIRE{'\n'}WALK</Text>
        <T dim size={16} style={{ textAlign: 'center', maxWidth: 300 }}>
          Every step builds your empire. Walk the streets, claim the land, rule your city.
        </T>
      </View>
      <View style={{ gap: 12, marginTop: 32 }}>
        <Link href="/(auth)/login?mode=register" asChild><Button title="Found your empire" icon="flag" /></Link>
        <Link href="/(auth)/login?mode=login" asChild><Button title="I already rule" variant="outline" /></Link>
      </View>
      <T mute size={12} style={{ textAlign: 'center', marginTop: 16 }}>
        Territory can only be claimed in public spaces. Never enter private property or restricted areas.
      </T>
    </Screen>
  );
}
