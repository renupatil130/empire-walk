import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { onExpand } from '../tracker';
import { colors, fonts } from '../theme';

/**
 * "+1 TERRITORY" burst shown over the map whenever the walker enters an unclaimed hex.
 * Several bursts can overlap when walking quickly; each animates independently.
 */
export function ExpansionBurst({ color = colors.cyan }: { color?: string }) {
  const [bursts, setBursts] = useState<{ id: number }[]>([]);
  const total = useRef(0);
  const [count, setCount] = useState(0);

  useEffect(() => onExpand(() => {
    total.current += 1;
    setCount(total.current);
    const id = Date.now() + Math.random();
    setBursts((b) => [...b.slice(-3), { id }]);
    setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 1600);
  }), []);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {bursts.map((b) => <Burst key={b.id} color={color} n={count} />)}
    </View>
  );
}

function Burst({ color, n }: { color: string; n: number }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: 1500, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [t]);
  const scale = t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.3, 1.15, 1.6] });
  const opacity = t.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 0.8, 0] });
  const rise = t.interpolate({ inputRange: [0, 1], outputRange: [0, -70] });
  const hex = '50,4 92,28 92,72 50,96 8,72 8,28';
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <Animated.View style={{ opacity, transform: [{ scale }] }}>
        <Svg width={140} height={140} viewBox="0 0 100 100">
          <Polygon points={hex} fill={color + '33'} stroke={color} strokeWidth={3} />
        </Svg>
      </Animated.View>
      <Animated.View style={{ position: 'absolute', opacity, transform: [{ translateY: rise }] }}>
        <Text style={{ fontFamily: fonts.serif, color: '#FFFFFF', fontSize: 30, textShadowColor: '#000', textShadowRadius: 8 }}>+1 territory</Text>
        <Text style={{ fontFamily: fonts.bodyBold, color: colors.text, fontSize: 13, textAlign: 'center' }}>{n} new this walk</Text>
      </Animated.View>
    </View>
  );
}
