import { Link } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Glow, Crest, Ornament } from '../../src/components/heraldry';
import { colors, fonts, glow } from '../../src/theme';
import { Button, Screen, T } from '../../src/ui';

function HexLogo() {
  return (
    <View style={{ alignItems: 'center' }}>
      <Glow size={150} strength={0.6}><Crest crest={{ shield: 'heater', division: 'per-pale', emblem: 'lion', primary: '#F2F2F2', secondary: '#141414', metal: 'silver' }} size={150} /></Glow>
    </View>
  );
}
export default function Welcome() {
  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: 40, gap: 16 }}>
        <HexLogo />
        <Text style={{ fontFamily: fonts.display, fontSize: 38, color: colors.gold, letterSpacing: 2, textAlign: 'center', textShadowColor: colors.textShadow, textShadowRadius: 12 }}>Empire{'\n'}Walk</Text>
        <Ornament width={200} />
        <T dim size={16} style={{ textAlign: 'center', maxWidth: 300 }}>
          Every step builds your dynasty. March the streets, claim the land, gather treasure and rule your city.
        </T>
      </View>
      <View style={{ gap: 12, marginTop: 32 }}>
        <Link href="/(auth)/login?mode=register" asChild><Button title="Found your empire" icon="flag" size="lg" /></Link>
        <Link href="/(auth)/login?mode=login" asChild><Button title="I already rule" variant="outline" /></Link>
      </View>
      <T mute size={12} style={{ textAlign: 'center', marginTop: 16 }}>
        Territory can only be claimed in public spaces. Never enter private property or restricted areas.
      </T>
    </Screen>
  );
}
