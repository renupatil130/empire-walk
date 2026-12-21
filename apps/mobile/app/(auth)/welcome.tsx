import { Link } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Crest } from '../../src/components/heraldry';
import { colors, fonts } from '../../src/theme';
import { Button, Screen, T } from '../../src/ui';

function HexLogo() {
  return (
    <View style={{ alignItems: 'center' }}>
      <Crest crest={{ shield: 'heater', division: 'per-pale', emblem: 'lion', primary: '#F2F2F2', secondary: '#141414', metal: 'silver' }} size={84} />
    </View>
  );
}
export default function Welcome() {
  return (
    <Screen>
      <View style={{ marginTop: 56, gap: 20 }}>
        <View style={{ alignItems: 'flex-start' }}><HexLogo /></View>
        <Text style={{ fontFamily: fonts.serif, fontSize: 72, lineHeight: 72, letterSpacing: -1.5, color: colors.text }}>Empire{'\n'}<Text style={{ fontFamily: fonts.serifItalic }}>Walk</Text></Text>
        <T dim size={17} style={{ maxWidth: 320, lineHeight: 25 }}>
          Every step builds your dynasty. March the streets, claim the land, gather treasure and rule your city.
        </T>
      </View>
      <View style={{ gap: 12, marginTop: 40 }}>
        <Link href="/(auth)/login?mode=register" asChild><Button title="Found your empire" size="lg" /></Link>
        <Link href="/(auth)/login?mode=login" asChild><Button title="I already rule" variant="outline" /></Link>
      </View>
      <T mute size={12} style={{ marginTop: 8 }}>
        Territory can only be claimed in public spaces. Never enter private property or restricted areas.
      </T>
    </Screen>
  );
}
